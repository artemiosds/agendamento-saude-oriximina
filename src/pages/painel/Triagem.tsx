import React, { useState, useCallback, useMemo, useEffect, useRef } from "react";
import type { User } from "@/types";
import type { TriageQueueItem as Agendamento } from "@/components/triagem/triageTypes";
import TriageExecutionModal from "@/components/triagem/TriageExecutionModal";
import TriagemQueueCard from "@/components/triagem/TriagemQueueCard";
import { normalizeProfissaoForSoap } from "@/data/soapOptionsByProfession";
import TriageReconciliationPanel from "@/components/TriageReconciliationPanel";
import { startCareTriage } from "@/services/careFlowService";
import { examesAgendados, type ExameAgendado } from "@/lib/agendamentoSigtap";
import FilaPrioridadeToggle from "@/components/FilaPrioridadeToggle";
import { buildQueueView, mergeQueuePatient, type QueueViewMode, type QueueViewInfo } from "@/lib/queueViewFilter";
import { useQueueViewMetadata } from "@/hooks/useQueueViewMetadata";
import { usePacienteNomeResolver } from "@/hooks/usePacienteNomeResolver";
import { usePacientes } from "@/contexts/PacientesContext";
import { useAgendamentos } from "@/contexts/AgendamentosContext";
import { useFila } from "@/contexts/FilaContext";
import { useOperacional } from "@/contexts/OperacionalContext";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HeartPulse, ClipboardCheck, Search, Loader2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { compareLegalPriority, legalPriorityKey } from "@/lib/queuePriority";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { hasConfirmedTriage } from "@/lib/triageCompletion";
import { differenceInMinutes } from "date-fns";
import ChamarPacienteButton from "@/components/ChamarPacienteButton";

const EMPTY_PROCEDURES: ExameAgendado[] = [];
const TRIAGE_CATEGORY_LABELS: Record<string, string> = {
  fisioterapia: 'Fisioterapia', medicina: 'Medicina', psicologia: 'Psicologia',
  fonoaudiologia: 'Fonoaudiologia', terapia_ocupacional: 'Terapia Ocupacional',
  nutricao: 'Nutrição', enfermagem: 'Enfermagem', servico_social: 'Serviço Social',
  odontologia: 'Odontologia', outros: 'Outros / Geral',
};

// Parse DOB in ISO (YYYY-MM-DD) or BR (DD/MM/YYYY) and return {age, formatted}
const parseDob = (dob?: string): { age: number | null; formatted: string } => {
  if (!dob) return { age: null, formatted: "" };
  let d: Date | null = null;
  if (/^\d{4}-\d{2}-\d{2}/.test(dob)) {
    const [y, m, day] = dob.slice(0, 10).split("-").map(Number);
    d = new Date(y, m - 1, day);
  } else if (/^\d{2}\/\d{2}\/\d{4}/.test(dob)) {
    const [day, m, y] = dob.slice(0, 10).split("/").map(Number);
    d = new Date(y, m - 1, day);
  }
  if (!d || isNaN(d.getTime())) return { age: null, formatted: "" };
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const monthDiff = now.getMonth() - d.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < d.getDate())) age--;
  const formatted = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  return { age, formatted };
};

const STATUS_TRIAGEM_FILA = ["chegada_confirmada", "aguardando_triagem"];

const Triagem: React.FC = () => {
  const { pacientes } = usePacientes();
  const { agendamentos, applyCareFlowAgendamentoUpdate, refreshAgendamentos } = useAgendamentos();
  const { fila, refreshFila } = useFila();
  const { logAction, funcionarios = [] } = useOperacional();
  const { user, isGlobalAdmin } = useAuth();
  const resolvePaciente = usePacienteNomeResolver();

  const [especialidadeSelecionada, setEspecialidadeSelecionada] = useState('todos');
  useEffect(() => { setEspecialidadeSelecionada('todos'); }, [user?.id, user?.unidadeId, isGlobalAdmin]);
  const funcionarioPorId = useMemo(() => {
    const index = new Map<string, User>();
    for (const funcionario of funcionarios) if (!index.has(funcionario.id)) index.set(funcionario.id, funcionario);
    return index;
  }, [funcionarios]);
  const categoriaPorProfissional = useMemo(() => {
    const index = new Map<string, string>();
    for (const [id, funcionario] of funcionarioPorId) {
      const category = [funcionario.profissao, funcionario.cargo].map(normalizeProfissaoForSoap)
        .find(value => value === 'tecnico_enfermagem' || !!(value && TRIAGE_CATEGORY_LABELS[value]));
      index.set(id, category === 'tecnico_enfermagem' ? 'enfermagem' : category && TRIAGE_CATEGORY_LABELS[category] ? category : 'outros');
    }
    return index;
  }, [funcionarioPorId]);

  const [buscaInput, setBuscaInput] = useState("");
  const [busca, setBusca] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<Agendamento | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ type: 'remove' | 'release'; item: Agendamento } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [nextPatientToCall, setNextPatientToCall] = useState<Agendamento | null>(null);

  const handleRemoverDaTriagem = async (item: Agendamento) => {
    setActionLoading(true);
    try {
      // 🛡️ VERIFICAÇÃO DE SEGURANÇA SERVER-SIDE: ler status atual direto do banco
      const { data: filaAtual, error: readErr } = await supabase
        .from('fila_espera')
        .select('id, status, paciente_id, unidade_id')
        .eq('id', item.filaId)
        .maybeSingle();

      if (readErr) throw readErr;

      if (!filaAtual) {
        toast.error('Registro não encontrado na fila.');
        setConfirmAction(null);
        await Promise.all([refreshFila(), refreshAgendamentos()]);
        return;
      }

      if (filaAtual.paciente_id !== item.pacienteId || filaAtual.unidade_id !== item.unidadeId) {
        throw new Error('O vínculo da fila mudou. Atualize a fila antes de continuar.');
      }

      // Aceita apenas status da fila de triagem (chegada confirmada ou aguardando triagem)
      const STATUS_PERMITIDOS = ['aguardando_triagem', 'chegada_confirmada'];
      if (!STATUS_PERMITIDOS.includes(filaAtual.status)) {
        toast.error(
          `Não é possível excluir: o paciente está com status "${filaAtual.status}" e não está mais na fila de triagem.`
        );
        setConfirmAction(null);
        await Promise.all([refreshFila(), refreshAgendamentos()]);
        return;
      }

      if (await hasConfirmedTriage(item.filaId)) {
        toast.error('A triagem deste agendamento já foi concluída. Não é possível removê-lo da triagem.');
        setConfirmAction(null);
        await Promise.all([refreshFila(), refreshAgendamentos()]);
        return;
      }

      const statusAnterior = filaAtual.status;

      // ✅ ÚNICA alteração permitida: status da fila → 'excluido_da_fila_triagem'
      // NÃO altera agendamento, paciente, prontuário, profissional ou qualquer outra entidade
      const { data: updated, error: updErr } = await supabase
        .from('fila_espera')
        .update({ status: 'excluido_da_fila_triagem' })
        .eq('id', item.filaId)
        .eq('paciente_id', item.pacienteId)
        .eq('unidade_id', item.unidadeId)
        .in('status', STATUS_PERMITIDOS)
        .select('id').maybeSingle();

      if (updErr) throw updErr;
      if (!updated) throw new Error('A fila mudou. Atualize antes de tentar novamente.');

      await refreshFila();
      await logAction({
        acao: 'remover_da_triagem',
        entidade: 'fila_espera',
        entidadeId: item.filaId,
        modulo: 'triagem',
        user,
        detalhes: { paciente: item.pacienteNome, statusAnterior, statusNovo: 'excluido_da_fila_triagem', motivo_alteracao: 'Remoção manual confirmada na fila de triagem' },
      });
      toast.success('Paciente removido da fila de triagem.');
      setConfirmAction(null);
    } catch (err) {
      console.error('Erro ao remover da triagem:', err);
      toast.error(err instanceof Error ? err.message : 'Erro ao remover paciente da triagem.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleLiberarSemTriagem = async (item: Agendamento) => {
    setActionLoading(true);
    try {
      const { data: appointment, error: appointmentError } = await supabase.from('agendamentos')
        .select('id').eq('id', item.filaId).eq('paciente_id', item.pacienteId)
        .eq('unidade_id', item.unidadeId).maybeSingle();
      if (appointmentError) throw appointmentError;
      if (!appointment) {
        toast.error('O agendamento desta chamada não existe mais. Remova esta chamada da triagem e atualize a fila.');
        setConfirmAction(null);
        await Promise.all([refreshFila(), refreshAgendamentos()]);
        return;
      }
      if (await hasConfirmedTriage(item.filaId)) {
        toast.error('A triagem deste agendamento já foi concluída. Atualize a fila antes de continuar.');
        setConfirmAction(null);
        await Promise.all([refreshFila(), refreshAgendamentos()]);
        return;
      }
      // 🚀 Chamada otimizada: Apenas atualizamos o necessário no banco sem carregar dados extras
      const { error: updFilaErr } = await supabase
        .from('fila_espera')
        .update({ status: 'apto_atendimento' as any })
        .eq('id', item.filaId).eq('paciente_id', item.pacienteId).eq('unidade_id', item.unidadeId)
        .in('status', STATUS_TRIAGEM_FILA);

      if (updFilaErr) throw updFilaErr;

      const { error: updAgendErr } = await supabase
        .from('agendamentos')
        .update({ status: 'apto_atendimento' as any })
        .eq('id', item.filaId).eq('paciente_id', item.pacienteId).eq('unidade_id', item.unidadeId);

      if (updAgendErr) throw updAgendErr;

      logAction({
        acao: 'liberar_sem_triagem',
        entidade: 'agendamento',
        entidadeId: item.filaId,
        modulo: 'triagem',
        user,
        detalhes: { paciente: item.pacienteNome, profissional: item.profissionalNome },
      });

      toast.success('Paciente liberado para atendimento.');
      setConfirmAction(null);

      // Atualiza apenas os caches necessários ao final
      await Promise.all([refreshFila(), refreshAgendamentos()]);
    } catch (err) {
      console.error('Erro ao liberar sem triagem:', err);
      toast.error('Erro ao liberar paciente.');
    } finally {
      setActionLoading(false);
    }
  };

  // Índices para busca direta (mesmo resultado do .find: mantém sempre a PRIMEIRA ocorrência).
  const agendamentoPorId = useMemo(() => {
    const m = new Map<string, (typeof agendamentos)[number]>();
    for (const ag of agendamentos) if (!m.has(ag.id)) m.set(ag.id, ag);
    return m;
  }, [agendamentos]);

  const pacientePorId = useMemo(() => {
    const m = new Map<string, (typeof pacientes)[number]>();
    for (const p of pacientes) if (!m.has(p.id)) m.set(p.id, p);
    return m;
  }, [pacientes]);

  const filaOrdenada = useMemo(() => {

    return fila
      .filter((item) => (isGlobalAdmin || (!!user?.unidadeId && item.unidadeId === user.unidadeId)) && STATUS_TRIAGEM_FILA.includes(item.status))
      .map((item) => {
        const exact=agendamentoPorId.get(item.id);
        // A chamada pertence a este identificador, nunca a outro atendimento do paciente.
        const agendamentoRelacionado = exact?.pacienteId === item.pacienteId && exact?.unidadeId === item.unidadeId ? exact : undefined;
        const planned=exact&&exact.pacienteId===item.pacienteId&&exact.unidadeId===item.unidadeId?examesAgendados(exact.customData,exact.procedimentoSigtap,exact.nomeProcedimento):[];
        const profissionalId = agendamentoRelacionado?.profissionalId || item.profissionalId || "";

        const pac = pacientePorId.get(item.pacienteId);
        const { age, formatted } = parseDob(pac?.dataNascimento);

        return {
          id: agendamentoRelacionado?.id || item.id,
          filaId: item.id,
          procedimentosAgendados:planned,
          filaStatus: item.status,
          filaCriadoEm: item.criadoEm,
          filaHoraChegada: item.horaChegada,
          pacienteId: item.pacienteId,
          pacienteNome: agendamentoRelacionado?.pacienteNome || item.pacienteNome,
          pacienteDataNascimento: formatted,
          pacienteIdade: age,
          pacienteIsGestante: !!pac?.isGestante,
          pacienteIsPne: !!pac?.isPne,
          pacienteIsAutista: !!pac?.isAutista,
          pacienteTipoCondicao: (pac as any)?.tipo_condicao || "",
          pacienteMobilidade: (pac as any)?.mobilidade || "",
          prioridadeLegal: legalPriorityKey(pac),
          unidadeId: item.unidadeId,
          profissionalId,
          profissionalNome: agendamentoRelacionado?.profissionalNome || "—",
          data: agendamentoRelacionado?.data || "",
          hora: agendamentoRelacionado?.hora || item.horaChegada || "",
          status: agendamentoRelacionado?.status || item.status,
          tipo: agendamentoRelacionado?.tipo || "Triagem",
          cid: item.cid,
          descricaoClinica: item.descricaoClinica,
          observacoes: agendamentoRelacionado?.observacoes || item.observacoes || "",
        } as Agendamento;
      })
      .filter((item): item is Agendamento => Boolean(item))
      .sort((a, b) => {
        const prioridade = compareLegalPriority(a.prioridadeLegal!, b.prioridadeLegal!);
        if (prioridade) return prioridade;
        // Entre prioridades equivalentes, prevalece a chegada mais antiga.
        if (a.filaHoraChegada && b.filaHoraChegada && a.filaHoraChegada !== b.filaHoraChegada) {
          return a.filaHoraChegada.localeCompare(b.filaHoraChegada);
        }
        if (a.filaCriadoEm && b.filaCriadoEm) return a.filaCriadoEm.localeCompare(b.filaCriadoEm);
        return (a.hora || '').localeCompare(b.hora || '');
      });
  }, [agendamentoPorId, pacientePorId, fila, isGlobalAdmin, user?.unidadeId]);

  // One pass over the already ordered, unit-scoped queue. Search never renumbers it.
  const especialidadesFila = useMemo(() => {
    const contagens = new Map<string, number>();
    const posicoes = new Map<string, { categoria: string; geral: number; especialidade: number }>();
    filaOrdenada.forEach((item, index) => {
      const categoria = categoriaPorProfissional.get(item.profissionalId) || 'outros';
      const especialidade = (contagens.get(categoria) || 0) + 1;
      contagens.set(categoria, especialidade);
      posicoes.set(item.filaId, { categoria, geral: index + 1, especialidade });
    });
    return { contagens, posicoes };
  }, [filaOrdenada, categoriaPorProfissional]);
  const filtroEspecialidade = especialidadesFila.contagens.has(especialidadeSelecionada) ? especialidadeSelecionada : 'todos';
  useEffect(() => {
    if (especialidadeSelecionada !== 'todos' && !especialidadesFila.contagens.has(especialidadeSelecionada)) setEspecialidadeSelecionada('todos');
  }, [especialidadeSelecionada, especialidadesFila]);
  const [queueMode,setQueueMode]=useState<QueueViewMode>("all");
  const queueScope=JSON.stringify([user?.id,user?.role,user?.unidadeId,isGlobalAdmin]);
  useEffect(()=>setQueueMode("all"),[queueScope]);
  const queueMetadata=useQueueViewMetadata(filaOrdenada.map(item=>({id:item.filaId,patientId:item.pacienteId,unitId:item.unidadeId})),queueScope,!!user&&(isGlobalAdmin||!!user.unidadeId));
  const filaBaseFiltrada = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return filaOrdenada.filter(item => (!termo || item.pacienteNome.toLowerCase().includes(termo)) &&
      (filtroEspecialidade === 'todos' || especialidadesFila.posicoes.get(item.filaId)?.categoria === filtroEspecialidade));
  }, [filaOrdenada, busca, filtroEspecialidade, especialidadesFila]);
  const queueInfoById=useMemo(()=>{
    const map=new Map<string,QueueViewInfo>();
    for(const item of filaOrdenada){const m=queueMetadata.map.get(item.filaId),pac=pacientePorId.get(item.pacienteId);
      map.set(item.filaId,{waiting:true,patient:mergeQueuePatient(m?.patient,pac),patientKnown:!!pac||!!m?.patientKnown,risk:m?.risk,tea:m?.tea,arrival:item.filaHoraChegada,known:queueMetadata.complete&&!!m?.known});}
    return map;
  },[filaOrdenada,queueMetadata,pacientePorId]);
  const queueInfo=useCallback((item:Agendamento)=>queueInfoById.get(item.filaId)||{waiting:true,patientKnown:false,known:false},[queueInfoById]);
  const activeQueueMode=queueMetadata.complete?queueMode:"all";
  const queueView=useMemo(()=>buildQueueView(filaBaseFiltrada,queueInfo,activeQueueMode),[filaBaseFiltrada,queueInfo,activeQueueMode]);
  const queueUrgency=useMemo(()=>buildQueueView(filaOrdenada,queueInfo,"all").counts,[filaOrdenada,queueInfo]);
  const filaFiltrada=queueView.items;

  const [openingTriagemId, setOpeningTriagemId] = useState<string | null>(null);
  const openingTriagemRef = useRef<string | null>(null);

  const openTriagem = useCallback(
    async (ag: Agendamento) => {
      if (openingTriagemRef.current) return;
      openingTriagemRef.current = ag.filaId;
      setOpeningTriagemId(ag.filaId);
      try {
        const result = await startCareTriage(ag.id, user?.id || '', ag.pacienteId);
        applyCareFlowAgendamentoUpdate(result.agendamento);
        void refreshFila().catch(error => console.error('Erro ao atualizar a fila:', error));
      } catch (error) {
        console.error('Erro ao verificar conclusão da triagem:', error);
        toast.error(error instanceof Error ? error.message : 'Não foi possível iniciar a triagem. Tente novamente.');
        openingTriagemRef.current = null;
        setOpeningTriagemId(null);
        return;
      }
      
      // Abrir o modal imediatamente com os dados que já temos
      setSelectedItem(ag);
      setDialogOpen(true);

      openingTriagemRef.current = null;
      setOpeningTriagemId(null);
    },
    [refreshFila, applyCareFlowAgendamentoUpdate, user?.id],
  );



  const closeTriagem = useCallback(() => {
    setDialogOpen(false);
    setSelectedItem(null);
  }, []);
  const handleTriageCompleted = useCallback((item: Agendamento, prepareNext: boolean) => {
    const proximo = prepareNext ? filaOrdenada.find(row => row.filaId !== item.filaId) : null;
    setNextPatientToCall(proximo || null);
    if (prepareNext && !proximo) toast.info('Triagem concluída. Não há outro paciente aguardando na fila.');
    closeTriagem();
  }, [filaOrdenada, closeTriagem]);

  const solicitarLiberacao = useCallback((item: Agendamento) => setConfirmAction({ type: 'release', item }), []);
  const solicitarRemocao = useCallback((item: Agendamento) => setConfirmAction({ type: 'remove', item }), []);

  const queueSummary=useMemo(()=>{
    const now=new Date();let priority=0;let longest:number|null=null;
    for(const item of filaOrdenada){if(item.prioridadeLegal&&item.prioridadeLegal.tier<3)priority++;const minutes=item.filaCriadoEm?differenceInMinutes(now,new Date(item.filaCriadoEm)):NaN;if(Number.isFinite(minutes)&&minutes>=0)longest=longest===null?minutes:Math.max(longest,minutes);}
    return {priority,longest};
  },[filaOrdenada]);
  return (
    <div className="space-y-3 min-w-0">
      <header className="clinical-hub-hero space-y-3"><div className="flex items-center gap-3"><span className="clinical-patient-avatar flex items-center justify-center shrink-0"><HeartPulse className="w-6 h-6"/></span><div className="min-w-0"><p className="clinical-hub-eyebrow">Central de acolhimento</p><h1 className="clinical-hub-name font-bold font-display text-xl">Triagem de Enfermagem</h1><p className="clinical-patient-sub text-xs">Organização do fluxo assistencial</p></div></div><div className="grid grid-cols-3 gap-2">{[["Na fila de triagem",filaOrdenada.length],["Prioridade legal",queueSummary.priority],["Maior espera",queueSummary.longest===null?"—":queueSummary.longest+" min"]].map(([label,value])=><div key={label} className="triage-hero-metric"><p className="clinical-patient-sub text-xs">{label}</p><p className="text-xl sm:text-2xl font-bold tabular-nums break-words">{value}</p></div>)}</div><p className="clinical-patient-sub text-[10px]">Indicadores da fila autorizada · espera estimada na última atualização</p></header>
      <TriageReconciliationPanel />
      {nextPatientToCall && (
        <Card className="border border-primary/30 bg-primary/5">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-primary">Próximo paciente na fila de triagem</p>
              <p className="font-semibold">{resolvePaciente(nextPatientToCall.pacienteId, nextPatientToCall.pacienteNome)}</p>
              <p className="text-xs text-muted-foreground">Ordem calculada pela prioridade legal e, em seguida, pelo horário de chegada. Confirme a sala antes de enviar à TV.</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <ChamarPacienteButton
                unidadeId={nextPatientToCall.unidadeId}
                pacienteNome={resolvePaciente(nextPatientToCall.pacienteId, nextPatientToCall.pacienteNome)}
                profissionalNome={nextPatientToCall.profissionalNome}
                defaultLocal="Sala de Triagem"
                buttonLabel="Chamar próximo na TV"
                className="border border-[#2A6F97] bg-[#EAF3F8] text-[#1B4D6B] hover:bg-[#D8EAF4] hover:text-[#153F58] dark:border-sky-400 dark:bg-slate-900 dark:text-sky-200"
              />
              <Button type="button" variant="ghost" size="sm" onClick={() => setNextPatientToCall(null)}>Fechar</Button>
            </div>
          </CardContent>
        </Card>
      )}
      <div className="clinical-premium p-3 space-y-2">
      <div role="group" aria-label="Filtrar triagem por profissão" className="flex min-w-0 max-w-full overflow-x-auto no-scrollbar gap-2 pb-1">
        {[['todos', 'Todos'], ...Object.entries(TRIAGE_CATEGORY_LABELS).filter(([key]) => especialidadesFila.contagens.has(key))].map(([key, label]) => (
          <Button key={key} type="button" variant={filtroEspecialidade === key ? 'default' : 'outline'}
            aria-pressed={filtroEspecialidade === key} className="shrink-0 h-auto min-h-10 px-4 py-2"
            onClick={() => setEspecialidadeSelecionada(key)}>
            {label} ({key === 'todos' ? filaOrdenada.length : especialidadesFila.contagens.get(key) || 0})
          </Button>
        ))}
      </div>
      <div className="relative flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar paciente por nome..."
            value={buscaInput}
            onChange={(e) => setBuscaInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") setBusca(buscaInput.trim());
            }}
          />
        </div>
        <Button variant="outline" aria-label="Buscar paciente" onClick={() => setBusca(buscaInput.trim())}>
          <Search className="h-4 w-4" />
        </Button>
      </div>
      </div>
      <FilaPrioridadeToggle mode={activeQueueMode} onChange={setQueueMode} counts={queueView.counts} ready={queueMetadata.complete} urgent={queueUrgency.urgent} emergency={queueUrgency.emergency} yellow={queueUrgency.yellow}/>
      <div className="clinical-date-divider flex items-center gap-2 text-xs font-semibold text-muted-foreground">Fila de acolhimento · {filaFiltrada.length} visível(is)</div>
      {filaFiltrada.length === 0 ? (
        <Card className="clinical-premium"><CardContent className="p-6 flex flex-col items-center text-center gap-2"><span className="clinical-dock-icon clinical-tone-teal !w-12 !h-12"><ClipboardCheck className="w-6 h-6"/></span><h2 className="font-semibold">{busca.trim()||filaOrdenada.length>0?"Nenhum resultado":"Fila vazia"}</h2><p className="text-sm text-muted-foreground">{busca.trim()||filaOrdenada.length>0?"Nenhum paciente encontrado no filtro selecionado.":"Nenhum paciente aguardando triagem no momento."}</p></CardContent></Card>
      ) : (
        <div className="space-y-2">
          {filaFiltrada.map((item,index) => (
            <TriagemQueueCard
              key={item.filaId}
              item={item}
              queueInfo={queueMetadata.complete?queueInfo(item):undefined}
              viewPosition={activeQueueMode==="all"?undefined:index+1}
              especialidade={TRIAGE_CATEGORY_LABELS[especialidadesFila.posicoes.get(item.filaId)?.categoria || 'outros']}
              posicaoEspecialidade={especialidadesFila.posicoes.get(item.filaId)?.especialidade || 0}
              posicaoGeral={especialidadesFila.posicoes.get(item.filaId)?.geral || 0}
              filtroAtivo={filtroEspecialidade !== 'todos'}
              onOpen={openTriagem}
              onRelease={solicitarLiberacao}
              onRemove={solicitarRemocao}
              isOpening={openingTriagemId === item.filaId}
              isActioning={actionLoading && confirmAction?.item.filaId === item.filaId}
              pacienteNomeResolvido={resolvePaciente(item.pacienteId, item.pacienteNome)}
            />
          ))}
        </div>
      )}
      {dialogOpen && selectedItem && (isGlobalAdmin || user?.unidadeId === selectedItem.unidadeId) && (
        <TriageExecutionModal
          key={`${queueScope}:${selectedItem.filaId}`}
          selectedItem={selectedItem}
          pacienteInfo={pacientePorId.get(selectedItem.pacienteId) || null}
          procedimentosAgendados={filaOrdenada.find(x=>x.filaId===selectedItem.filaId&&x.pacienteId===selectedItem.pacienteId&&x.unidadeId===selectedItem.unidadeId)?.procedimentosAgendados || EMPTY_PROCEDURES}
          resolvePaciente={resolvePaciente}
          onClose={closeTriagem}
          onCompleted={handleTriageCompleted}
        />
      )}

      <AlertDialog open={!!confirmAction} onOpenChange={(o) => !o && !actionLoading && setConfirmAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction?.type === 'remove' ? 'Excluir paciente da triagem?' : 'Liberar paciente sem triagem?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction?.type === 'remove' ? (
                <>
                  O paciente <strong>{confirmAction?.item.pacienteNome}</strong> será removido apenas da fila de triagem.
                  O cadastro do paciente, prontuário e dados do profissional <strong>não</strong> serão afetados.
                </>
              ) : (
                <>
                  O paciente <strong>{confirmAction?.item.pacienteNome}</strong> pulará a triagem e será encaminhado diretamente
                  ao profissional <strong>{confirmAction?.item.profissionalNome}</strong> com status "Liberado para atendimento".
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actionLoading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={actionLoading}
              className={confirmAction?.type === 'remove' ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : 'bg-success text-success-foreground hover:bg-success/90'}
              onClick={(e) => {
                e.preventDefault();
                if (!confirmAction) return;
                if (confirmAction.type === 'remove') handleRemoverDaTriagem(confirmAction.item);
                else handleLiberarSemTriagem(confirmAction.item);
              }}
            >
              {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {confirmAction?.type === 'remove' ? 'Excluir' : 'Liberar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Triagem;
