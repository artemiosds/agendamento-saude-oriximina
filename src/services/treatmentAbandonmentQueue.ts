import { supabase } from "@/integrations/supabase/client";
import { patientAge } from "@/lib/queuePriority";
import { classifyTreatmentCapacitySpecialty } from "@/lib/treatmentCapacityAnalytics";
import type { TreatmentDischargeCycle } from "@/components/tratamentos/AltaTratamentoDialog";

/** The deterministic id prevents a retry from duplicating the queue entry. */
export async function requeueAbandonedCycle(cycle: TreatmentDischargeCycle): Promise<void> {
  if (!cycle.id || !cycle.patient_id || !cycle.professional_id || !cycle.unit_id) throw new Error("Dados do ciclo incompletos para encaminhar à fila.");
  const id = `abandono_${cycle.id}`;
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
  const patient = patientResponse.data;
  const age = patientAge(patient.data_nascimento);
  const priority = age !== null && age >= 60 ? "idoso" : patient.is_gestante ? "gestante" :
    patient.is_pne || patient.is_autista ? "pcd" : age !== null && age < 12 ? "crianca" : "normal";
  const now = new Date();
  const { error } = await supabase.from("fila_espera").insert({
    id, paciente_id: cycle.patient_id, paciente_nome: patient.nome, unidade_id: cycle.unit_id,
    profissional_id: "", setor: specialty, especialidade_destino: specialty, prioridade: "normal",
    prioridade_perfil: priority, status: "aguardando",
    posicao: (positionResponse.data?.[0]?.posicao || 0) + 1,
    hora_chegada: now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    criado_por: "sistema", observacoes: "Reencaminhado após encerramento do ciclo por abandono/faltas",
    custom_data: { origem_fluxo: "abandono_ciclo", ciclo_id: cycle.id, cbo_destino: cboCode },
  });
  if (error) throw new Error("A alta foi registrada, mas não foi possível encaminhar o paciente à fila. Tente novamente.");
}
