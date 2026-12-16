import { supabase } from "@/integrations/supabase/client";
import { patientAge } from "@/lib/queuePriority";
import { classifyTreatmentCapacitySpecialty } from "@/lib/treatmentCapacityAnalytics";
import type { TreatmentDischargeCycle } from "@/components/tratamentos/AltaTratamentoDialog";

/** The deterministic id prevents a retry from duplicating the queue entry. */
export async function requeueAbandonedCycle(cycle: TreatmentDischargeCycle): Promise<void> {
  return requeueTreatmentCycle(cycle, 'outro');
}

/** Completion uses the existing authenticated scope check; it never changes discharge or carência. */
export async function requeueConcludedCycle(cycle: TreatmentDischargeCycle, reason: string): Promise<void> {
  if (!reason.trim()) throw new Error("Informe a justificativa da continuidade do cuidado.");
  const { data: actor, error: scopeError } = await (supabase as any).rpc('assert_treatment_write_scope', {
    p_professional_id: cycle.professional_id, p_unit_id: cycle.unit_id, p_manage: false,
  });
  if (scopeError || !actor || (actor.role !== 'master' && String(actor.id) !== cycle.professional_id))
    throw new Error("O encaminhamento exige o profissional titular ou Master da unidade.");
  const { data: stored, error: cycleError } = await supabase.from('treatment_cycles')
    .select('id,patient_id,professional_id,unit_id,status').eq('id', cycle.id).maybeSingle();
  if (cycleError || !stored || !['concluido', 'finalizado'].includes(stored.status)
    || stored.patient_id !== cycle.patient_id || stored.professional_id !== cycle.professional_id || stored.unit_id !== cycle.unit_id)
    throw new Error("Confira a conclusão e os dados do ciclo antes de encaminhar à fila.");
  await requeueTreatmentCycle(cycle, 'conclusao', reason.trim(), actor);
}

async function requeueTreatmentCycle(cycle: TreatmentDischargeCycle, type: 'conclusao' | 'outro', reason = '', actor?: { id: string; nome: string; role: string; usuario?: string }): Promise<void> {
  if (!cycle.id || !cycle.patient_id || !cycle.professional_id || !cycle.unit_id) throw new Error("Dados do ciclo incompletos para encaminhar à fila.");
  const id = `${type === 'conclusao' ? 'continuidade' : 'abandono'}_${cycle.id}`;
  const [patientResponse, professionalResponse, existingResponse, positionResponse] = await Promise.all([
    supabase.from("pacientes").select("id,nome,data_nascimento,is_gestante,is_pne,is_autista").eq("id", cycle.patient_id).maybeSingle(),
    supabase.from("funcionarios").select("id,profissao,custom_data").eq("id", cycle.professional_id).maybeSingle(),
    supabase.from("fila_espera").select("id,paciente_id,unidade_id,custom_data").eq("id", id).maybeSingle(),
    supabase.from("fila_espera").select("posicao").eq("unidade_id", cycle.unit_id).order("posicao", { ascending: false }).limit(1),
  ]);
  if (patientResponse.error || professionalResponse.error || existingResponse.error || positionResponse.error ||
      !patientResponse.data || !professionalResponse.data) throw new Error("Não foi possível consultar os dados necessários para a fila.");
  if (existingResponse.data) {
    const found = existingResponse.data;
    if (found.paciente_id === cycle.patient_id && found.unidade_id === cycle.unit_id &&
        (found.custom_data as Record<string, unknown>)?.ciclo_id === cycle.id) return;
    throw new Error("Não foi possível confirmar o encaminhamento existente.");
  }
  const profession = professionalResponse.data.profissao?.trim();
  if (!profession) throw new Error("A profissão do profissional do ciclo não está cadastrada.");
  // Preserve the full medical specialty; other registered professions can use
  // the application's common profession labels.
  const classified = classifyTreatmentCapacitySpecialty(profession);
  const professionalData = professionalResponse.data.custom_data as Record<string, unknown> | null;
  const cboDescription = String(professionalData?.cbo_descricao || "").trim();
  const cboCode = String(professionalData?.cbo_codigo || "").trim();
  const specialty = classified === "Medicina" ? (cboDescription || (cboCode ? `${profession} · CBO ${cboCode}` : profession)) : (classified || profession);
  if (classified === "Medicina" && /^(m[eé]dic[oa]|medicina)$/i.test(specialty))
    throw new Error("Cadastre a especialidade ou o CBO do profissional antes de encaminhar à fila.");
  if (type === 'conclusao') {
    const { data: activeEntries, error } = await supabase.from('fila_espera')
      .select('id').eq('paciente_id', cycle.patient_id).eq('unidade_id', cycle.unit_id)
      .eq('especialidade_destino', specialty).in('status', ['aguardando', 'chamado', 'em_atendimento']).limit(1);
    if (error) throw new Error('Não foi possível verificar se o paciente já está na fila desta especialidade.');
    if (activeEntries?.length) throw new Error('O paciente já está na fila desta especialidade. Nenhuma duplicação foi criada.');
  }
  const patient = patientResponse.data;
  const age = patientAge(patient.data_nascimento);
  const priority = age !== null && age >= 60 ? "idoso" : patient.is_gestante ? "gestante" :
    patient.is_pne || patient.is_autista ? "pcd" : age !== null && age < 12 ? "crianca" : "normal";
  const now = new Date();
  if (actor) {
    const { error: auditError } = await supabase.from('action_logs').insert({
      user_id: String(actor.id), user_nome: actor.nome, role: actor.role, unidade_id: cycle.unit_id,
      acao: 'solicitar_encaminhamento_pos_alta', entidade: 'fila_espera', entidade_id: id, modulo: 'tratamentos',
      paciente_id: cycle.patient_id, profissional_id: cycle.professional_id,
      detalhes: { motivo_alteracao: reason, ciclo_id: cycle.id, especialidade_destino: specialty, cbo_destino: cboCode, usuario_autor: actor.usuario || '' },
    });
    if (auditError) throw new Error('Não foi possível registrar a justificativa. O encaminhamento não foi realizado.');
  }
  const { error } = await supabase.from("fila_espera").insert({
    id, paciente_id: cycle.patient_id, paciente_nome: patient.nome, unidade_id: cycle.unit_id,
    profissional_id: "", setor: specialty, especialidade_destino: specialty, prioridade: "normal",
    prioridade_perfil: priority, status: "aguardando",
    posicao: (positionResponse.data?.[0]?.posicao || 0) + 1,
    hora_chegada: now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    criado_por: actor?.id || "sistema", observacoes: type === 'conclusao'
      ? `Continuidade após conclusão do ciclo. Carência pós-alta permanece válida. Motivo: ${reason}`
      : "Reencaminhado após encerramento do ciclo por abandono/faltas",
    custom_data: { origem_fluxo: type === 'conclusao' ? "continuidade_pos_alta" : "abandono_ciclo", ciclo_id: cycle.id, cbo_destino: cboCode },
  });
  if (error) throw new Error("A alta foi registrada, mas não foi possível encaminhar o paciente à fila. Tente novamente.");
}
