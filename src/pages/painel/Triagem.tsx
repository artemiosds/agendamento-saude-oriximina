import { normalizeProfissaoForSoap } from "@/data/soapOptionsByProfession";
import type { User } from "@/types";
import TriageReconciliationPanel from "@/components/TriageReconciliationPanel";
import { startCareTriage, saveCareTriageDraft, completeCareTriage } from "@/services/careFlowService";
import FilaPriorityMarkers from "@/components/FilaPriorityMarkers";
import PlannedProcedureChips from "@/components/agenda/PlannedProcedureChips";
import {examesAgendados,type ExameAgendado} from "@/lib/agendamentoSigtap";
import FilaPrioridadeToggle from "@/components/FilaPrioridadeToggle";
import {buildQueueView,mergeQueuePatient,type QueueViewMode,type QueueViewInfo} from "@/lib/queueViewFilter";
import {useQueueViewMetadata} from "@/hooks/useQueueViewMetadata";
import React, { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { getTriagePendingFields } from "@/lib/triagePending";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { HeartPulse, MoreVertical, ClipboardCheck, Activity, Thermometer, Droplet, Ruler, Weight, Wind, Calculator } from "lucide-react";
import { usePacienteNomeResolver } from "@/hooks/usePacienteNomeResolver";
import { usePacientes } from "@/contexts/PacientesContext";
import { useAgendamentos } from "@/contexts/AgendamentosContext";
import { useFila } from "@/contexts/FilaContext";
import { useOperacional } from "@/contexts/OperacionalContext";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Search, Loader2, Play, CheckCircle, Save, X, Plus, Clock, Trash2, FastForward } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { MANCHESTER_LEVELS, type ManchesterLevel } from "@/lib/manchesterProtocol";
import { compareLegalPriority, legalPriorityKey } from "@/lib/queuePriority";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { hasConfirmedTriage } from "@/lib/triageCompletion";
import { getTriageVitalAlerts, sanitizeVitalInput, validateTriageVitals } from "@/lib/triageVitals";
import { differenceInMinutes } from "date-fns";
import CustomFieldsRenderer from "@/components/CustomFieldsRenderer";
import { ClipboardList } from "lucide-react";
import { useCustomFields } from "@/hooks/useCustomFields";
import ChamarPacienteButton from "@/components/ChamarPacienteButton";
import CondicaoBadges from "@/components/CondicaoBadges";
import MedicamentoBusca from "@/components/triagem/MedicamentoBusca";
import AlergiaBusca from "@/components/triagem/AlergiaBusca";

const TRIAGE_CATEGORY_LABELS: Record<string, string> = {
  fisioterapia: 'Fisioterapia', medicina: 'Medicina', psicologia: 'Psicologia',
  fonoaudiologia: 'Fonoaudiologia', terapia_ocupacional: 'Terapia Ocupacional',
  nutricao: 'Nutrição', enfermagem: 'Enfermagem', servico_social: 'Serviço Social',
  odontologia: 'Odontologia', outros: 'Outros / Geral',
};

interface Agendamento {
  id: string;
  filaId: string;
  procedimentosAgendados?:ExameAgendado[];
  filaStatus: string;
  filaCriadoEm?: string;
  filaHoraChegada?: string;
  pacienteId: string;
  pacienteNome: string;
  pacienteDataNascimento?: string;
  pacienteIdade?: number | null;
  pacienteIsGestante?: boolean;
  pacienteIsPne?: boolean;
  pacienteIsAutista?: boolean;
  pacienteTipoCondicao?: string;
  pacienteMobilidade?: string;
  prioridadeLegal?: ReturnType<typeof legalPriorityKey>;
  unidadeId: string;
  profissionalId: string;
  profissionalNome: string;
  data: string;
  hora: string;
  status: string;
  tipo: string;
  cid?: string;
  descricaoClinica?: string;
  observacoes?: string;
}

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

interface Paciente {
  id: string;
  nome: string;
  cid?: string;
  descricaoClinica?: string;
  diagnostico_resumido?: string;
  justificativa?: string;
}

interface TriagemForm {
  peso: string;
  altura: string;
  pressaoArterial: string;
  temperatura: string;
  frequenciaCardiaca: string;
  saturacaoOxigenio: string;
  glicemia: string;
  dor: number;
  classificacaoRisco: string;
  queixaPrincipal: string;
  historicoQueixa: string;
  alergias: string[];
  medicamentos: string[];
  comorbidades: string[];
  sintomas30Dias: string[];
  observacoes: string;
}

const VERSAO_FLUXO_TRIAGEM = "triagem-atomica-20261023-v2";

/**
 * Textarea leve: o texto aparece na hora (estado local) e só é repassado ao
 * formulário após pausa curta ou ao sair do campo — evita re-renderizar o modal
 * inteiro a cada tecla. Mesmo campo, mesmo valor salvo.
 */
const LightTextarea = React.memo(function LightTextarea({
  value,
  onCommit,
  ...rest
}: Omit<React.ComponentProps<typeof Textarea>, "value" | "onChange"> & { value: string; onCommit: (v: string) => void }) {
  const [local, setLocal] = React.useState(value);
  const timer = React.useRef<number | undefined>(undefined);
  const commitRef = React.useRef(onCommit);
  commitRef.current = onCommit;
  const localRef = React.useRef(local);
  localRef.current = local;

  React.useEffect(() => {
    if (value !== localRef.current) setLocal(value);
  }, [value]);

  const flush = React.useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = undefined;
    commitRef.current(localRef.current);
  }, []);

  React.useEffect(() => () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      commitRef.current(localRef.current);
    }
  }, []);

  return (
    <Textarea
      {...rest}
      value={local}
      onChange={(e) => {
        const v = e.target.value;
        setLocal(v);
        localRef.current = v;
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, 250);
      }}
      onBlur={flush}
    />
  );
});

const COMORBIDADES_COMUNS = [
  "Hipertensão",
  "Diabetes",
  "Cardiopatia",
  "Asma",
  "DPOC",
  "Obesidade",
  "Dislipidemia",
  "Hipotireoidismo",
  "Hipertireoidismo",
  "Insuficiência Renal",
  "Hepatopatia",
  "Câncer",
  "Depressão",
  "Ansiedade",
  "TEA",
  "TDAH",
  "AVC prévio",
  "IAM prévio",
];

const ChecklistGrid = React.memo(function ChecklistGrid({
  options,
  selected,
  onToggle,
  textClass,
  spanClass,
}: {
  options: readonly string[];
  selected: string[];
  onToggle: (v: string) => void;
  textClass: string;
  spanClass: string;
}) {
  return (
    <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
      {options.map((s) => {
        const checked = selected.includes(s);
        return (
          <label
            key={s}
            className={`flex items-center gap-2 rounded-md border px-2 py-1.5 ${textClass} cursor-pointer transition-colors ${
              checked ? "border-primary bg-primary/5 text-primary" : "border-border hover:bg-muted/50"
            }`}
          >
            <input
              type="checkbox"
              className="h-3.5 w-3.5 accent-primary"
              checked={checked}
              onChange={() => onToggle(s)}
            />
            <span className={spanClass}>{s}</span>
          </label>
        );
      })}
    </div>
  );
});

const SINTOMAS_ACOLHIMENTO = [
  "alucinação", "delírios", "labilidade emocional", "embotamento afetivo", 
  "pensamento e fala alterada", "aparência alterada", "tristeza", "medo", 
  "ansiedade", "nervosismo", "falta de prazer", "perda de interesse", 
  "insônia ou sono alterado", "culpa", "agressividade", "raiva", 
  "pensamentos negativos", "autoagressão", "choro", "dificuldades em tomar decisões", 
  "baixa autoestima", "alteração do apetite", "preocupação", "tremor", 
  "falta de ar", "dor de cabeça", "tontura", "palpitação", 
  "desconforto abdominal", "cansaço", "inquietação", "angústia", 
  "irritabilidade", "memória alterada", "atenção e concentração alterada", 
  "orientação alterada de tempo e espaço", "presença de pensamento de morte"
];

const ESPECIALIDADE_LABELS: Record<string, string> = {
  // ... suas labels de especialidade
};

const STATUS_TRIAGEM_FILA = ["chegada_confirmada", "aguardando_triagem"];
const STATUS_AGENDAMENTO_TRIAGEM = [
  "confirmado_chegada",
  "aguardando_triagem",
  "aguardando_atendimento",
  "apto_atendimento",
  "aguardando_enfermagem",
];

const TriagemItem = React.memo(({ 
  item, 
  onOpen, 
  onRelease, 
  onRemove,
  isOpening,
  isActioning,
  resolvePaciente,
  especialidade,
  posicaoEspecialidade,
  posicaoGeral,
  filtroAtivo,
  queueInfo,viewPosition,
}: { 
  item: Agendamento,
  especialidade: string,
  posicaoEspecialidade: number,
  posicaoGeral: number,
  filtroAtivo: boolean,
  queueInfo?:QueueViewInfo,
  viewPosition?:number,
  onOpen: (ag: Agendamento) => void,
  onRelease: (ag: Agendamento) => void,
  onRemove: (ag: Agendamento) => void,
  isOpening: boolean,
  isActioning: boolean,
  resolvePaciente: (id: string, nome: string) => string
}) => {
  const waitMinutes = item.filaCriadoEm ? differenceInMinutes(new Date(), new Date(item.filaCriadoEm)) : NaN;
  const waitLabel = !Number.isFinite(waitMinutes)||waitMinutes<0 ? "—" : waitMinutes >= 60 ? `${Math.floor(waitMinutes / 60)}h ${waitMinutes % 60}min` : `${waitMinutes}min`;
  const espBadge = item.profissionalId
    ? ESPECIALIDADE_LABELS[item.profissionalNome] || item.profissionalNome.toUpperCase()
    : null;

  return (
    <Card className={`clinical-premium ${item.prioridadeLegal && item.prioridadeLegal.tier<3?"triage-priority-card":""}`}>
      <CardContent className="triage-card-layout p-0">
        <div className="clinical-record-rail triage-position-rail">
          <div className="text-center min-w-0 w-full">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Posição na fila</p>
            <p className="triage-position font-bold leading-tight tabular-nums">{String(filtroAtivo ? posicaoEspecialidade : posicaoGeral).padStart(3, '0')}</p>
            <p className="text-xs font-medium text-primary">{filtroAtivo ? especialidade : 'Fila geral'}</p>
            {filtroAtivo && <p className="mt-1 text-xs text-muted-foreground">{posicaoGeral}º na fila geral</p>}
          </div>
          <span className="clinical-dock-icon clinical-tone-blue" aria-hidden="true"><ClipboardList className="w-4 h-4"/></span>
        </div>
        <div className="min-w-0 p-3 space-y-2">
          {!filtroAtivo && <p className="mb-1 text-xs text-muted-foreground">{posicaoEspecialidade}º em {especialidade}</p>}
          <p className="font-semibold text-sm sm:text-base break-words [overflow-wrap:anywhere]">{resolvePaciente(item.pacienteId, item.pacienteNome)}</p>
          <p className="clinical-record-type text-xs font-semibold">{especialidade}</p>
          <PlannedProcedureChips items={item.procedimentosAgendados||[]}/>
          {queueInfo&&<FilaPriorityMarkers info={queueInfo} position={viewPosition} showLegal={viewPosition!==undefined||!item.prioridadeLegal||item.prioridadeLegal.tier===3}/> }
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
            {item.pacienteDataNascimento && item.pacienteIdade != null ? (
              <span className={`font-medium ${item.pacienteIdade >= 60 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
                Nasc.: {item.pacienteDataNascimento} • {item.pacienteIdade} anos
              </span>
            ) : (
              <Badge variant="destructive" className="text-[10px]">Idade não informada</Badge>
            )}
            {item.pacienteIdade != null && item.pacienteIdade >= 60 && (
              <Badge className="bg-amber-500 hover:bg-amber-500 text-white text-[10px] px-1.5 py-0">PRIORIDADE IDOSO</Badge>
            )}
            {item.pacienteIsGestante && (
              <Badge className="bg-pink-500 hover:bg-pink-500 text-white text-[10px] px-1.5 py-0">PRIORIDADE GESTANTE</Badge>
            )}
            {item.pacienteIsPne && (
              <Badge className="bg-blue-500 hover:bg-blue-500 text-white text-[10px] px-1.5 py-0">PRIORIDADE PNE</Badge>
            )}
            {item.pacienteIsAutista && (
              <Badge className="bg-purple-500 hover:bg-purple-500 text-white text-[10px] px-1.5 py-0">PRIORIDADE TEA</Badge>
            )}
            <CondicaoBadges tipoCondicao={item.pacienteTipoCondicao} mobilidade={item.pacienteMobilidade} isAutista={item.pacienteIsAutista} />
          </div>
          <div className="mt-0.5 flex flex-wrap gap-1">
            {espBadge && (
              <Badge variant="outline" className="border-primary/30 text-[10px] text-primary">
                {espBadge}
              </Badge>
            )}
            {item.cid && (
              <Badge variant="outline" className="text-[10px]">
                CID: {item.cid}
              </Badge>
            )}
            <Badge variant="outline" className="text-[10px]">
              {item.filaStatus === "chegada_confirmada" ? "Chegada confirmada" : "Triagem em andamento"}
            </Badge>
          </div>
        <div className="clinical-inset rounded-lg border p-2 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs"><div><p className="clinical-field-label text-[10px] uppercase font-semibold">Chegada</p><p className="font-semibold tabular-nums">{item.filaHoraChegada||"—"}</p></div><div><p className="clinical-field-label text-[10px] uppercase font-semibold">Horário previsto</p><p className="font-semibold tabular-nums">{item.hora||"—"}</p></div><div><p className="clinical-field-label text-[10px] uppercase font-semibold">Espera</p><p className="font-semibold tabular-nums flex items-center gap-1"><Clock className="w-3 h-3"/>{waitLabel}</p></div></div>
        <div className="flex flex-wrap items-center gap-2">
          {item.unidadeId && (
            <ChamarPacienteButton
              unidadeId={item.unidadeId}
              pacienteNome={resolvePaciente(item.pacienteId, item.pacienteNome)}
              defaultLocal="Sala de Triagem"
              buttonLabel="Chamar na TV"
              className="border border-[#2A6F97] bg-[#EAF3F8] text-[#1B4D6B] hover:bg-[#D8EAF4] hover:text-[#153F58] focus-visible:ring-[#2A6F97] dark:border-sky-400 dark:bg-slate-900 dark:text-sky-200 dark:hover:bg-slate-800 dark:hover:text-sky-100"
            />
          )}
          <Button 
            size="sm" 
            className="clinical-record-action clinical-action-main" 
            onClick={() => onOpen(item)}
            disabled={isOpening || isActioning}
          >
            {isOpening ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="mr-1 h-3.5 w-3.5" />
            )}
            {isOpening ? "Abrindo..." : "Iniciar triagem"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" size="icon" variant="outline" aria-label="Mais ações da triagem" disabled={isOpening||isActioning} className="h-9 w-9">{isActioning?<Loader2 className="w-4 h-4 animate-spin"/>:<MoreVertical className="w-4 h-4"/>}</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem disabled={isOpening||isActioning} onSelect={()=>onRelease(item)}><FastForward className="w-4 h-4 mr-2"/>Liberar sem triagem</DropdownMenuItem>
              <DropdownMenuSeparator/>
              <DropdownMenuItem disabled={isOpening||isActioning} className="text-destructive" onSelect={()=>onRemove(item)}><Trash2 className="w-4 h-4 mr-2"/>Excluir da triagem</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        </div>
      </CardContent>
    </Card>
  );
});

const Triagem: React.FC = () => {
  const { pacientes } = usePacientes();
  const { agendamentos, updateAgendamento, applyCareFlowAgendamentoUpdate, refreshAgendamentos } = useAgendamentos();
  const { fila, updateFila, refreshFila } = useFila();
  const { logAction, funcionarios = [] } = useOperacional();
  const { user, isGlobalAdmin } = useAuth();
  const resolvePaciente = usePacienteNomeResolver();
  const { resolved: customConfig } = useCustomFields('triagem', user?.unidadeId);
  const [customData, setCustomData] = useState<Record<string, any>>({});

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
  const [pacienteInfo, setPacienteInfo] = useState<Paciente | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{ type: 'remove' | 'release'; item: Agendamento } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [loadingPreviousTriage, setLoadingPreviousTriage] = useState(false);
  const [previousTriageDate, setPreviousTriageDate] = useState<string | null>(null);
  const [confirmStableRoutine, setConfirmStableRoutine] = useState(false);
  const [nextPatientToCall, setNextPatientToCall] = useState<Agendamento | null>(null);
  const activeTriageIdRef = useRef<string | null>(null);
  const autoLoadHistoryRef = useRef<Agendamento | null>(null);

  const handleRemoverDaTriagem = async (item: Agendamento) => {
    setActionLoading(true);
    try {
      // 🛡️ VERIFICAÇÃO DE SEGURANÇA SERVER-SIDE: ler status atual direto do banco
      const { data: filaAtual, error: readErr } = await supabase
        .from('fila_espera')
        .select('id, status')
        .eq('id', item.filaId)
        .maybeSingle();

      if (readErr) throw readErr;

      if (!filaAtual) {
        toast.error('Registro não encontrado na fila.');
        setConfirmAction(null);
        await Promise.all([refreshFila(), refreshAgendamentos()]);
        return;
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

      if (await hasConfirmedTriage(item.id)) {
        toast.error('A triagem deste agendamento já foi concluída. Não é possível removê-lo da triagem.');
        setConfirmAction(null);
        await Promise.all([refreshFila(), refreshAgendamentos()]);
        return;
      }

      const statusAnterior = filaAtual.status;

      // ✅ ÚNICA alteração permitida: status da fila → 'excluido_da_fila_triagem'
      // NÃO altera agendamento, paciente, prontuário, profissional ou qualquer outra entidade
      const { error: updErr } = await supabase
        .from('fila_espera')
        .update({ status: 'excluido_da_fila_triagem' })
        .eq('id', item.filaId)
        .in('status', STATUS_PERMITIDOS); // dupla proteção: WHERE garante atomicidade

      if (updErr) throw updErr;

      await refreshFila();
      await logAction({
        acao: 'remover_da_triagem',
        entidade: 'fila_espera',
        entidadeId: item.filaId,
        modulo: 'triagem',
        user,
        detalhes: { paciente: item.pacienteNome, statusAnterior, statusNovo: 'excluido_da_fila_triagem' },
      });
      toast.success('Paciente removido da fila de triagem.');
      setConfirmAction(null);
    } catch (err) {
      console.error('Erro ao remover da triagem:', err);
      toast.error('Erro ao remover paciente da triagem.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleLiberarSemTriagem = async (item: Agendamento) => {
    setActionLoading(true);
    try {
      if (await hasConfirmedTriage(item.id)) {
        toast.error('A triagem deste agendamento já foi concluída. Atualize a fila antes de continuar.');
        setConfirmAction(null);
        await Promise.all([refreshFila(), refreshAgendamentos()]);
        return;
      }
      // 🚀 Chamada otimizada: Apenas atualizamos o necessário no banco sem carregar dados extras
      const { error: updFilaErr } = await supabase
        .from('fila_espera')
        .update({ status: 'apto_atendimento' as any })
        .eq('id', item.filaId);

      if (updFilaErr) throw updFilaErr;

      const { error: updAgendErr } = await supabase
        .from('agendamentos')
        .update({ status: 'apto_atendimento' as any })
        .eq('id', item.id);

      if (updAgendErr) throw updAgendErr;

      logAction({
        acao: 'liberar_sem_triagem',
        entidade: 'agendamento',
        entidadeId: item.id,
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

  const [form, setForm] = useState<TriagemForm>({
    peso: "",
    altura: "",
    pressaoArterial: "",
    temperatura: "",
    frequenciaCardiaca: "",
    saturacaoOxigenio: "",
    glicemia: "",
    dor: 0,
    classificacaoRisco: "",
    queixaPrincipal: "",
    historicoQueixa: "",
    alergias: [],
    medicamentos: [],
    comorbidades: [],
    sintomas30Dias: [],
    observacoes: "",
  });

  const toggleSintoma = useCallback((s: string) => {
    setForm((p) => ({
      ...p,
      sintomas30Dias: p.sintomas30Dias.includes(s)
        ? p.sintomas30Dias.filter((x) => x !== s)
        : [...p.sintomas30Dias, s],
    }));
  }, []);
  const toggleComorbidade = useCallback((c: string) => {
    setForm((p) => ({
      ...p,
      comorbidades: p.comorbidades.includes(c)
        ? p.comorbidades.filter((x) => x !== c)
        : [...p.comorbidades, c],
    }));
  }, []);

  const vitalValidation = useMemo(() => validateTriageVitals(form), [form.peso, form.altura, form.temperatura, form.frequenciaCardiaca, form.saturacaoOxigenio, form.glicemia]);
  const vitalAlerts = useMemo(() => getTriageVitalAlerts(form), [form.pressaoArterial, form.saturacaoOxigenio, form.glicemia]);
  const normalizarAlturaCm = (value: string) => validateTriageVitals({ ...form, altura: value }).values.altura;
  const calcularImcTriagem = (peso: string, altura: string) => {
    const result = validateTriageVitals({ ...form, peso, altura });
    return result.errors.peso || result.errors.altura || result.errors.imc ? null : result.values.imc;
  };

  const now = useMemo(() => new Date(), []);

  // Índices para busca direta (mesmo resultado do .find: mantém sempre a PRIMEIRA ocorrência).
  const agendamentoPorId = useMemo(() => {
    const m = new Map<string, (typeof agendamentos)[number]>();
    for (const ag of agendamentos) if (!m.has(ag.id)) m.set(ag.id, ag);
    return m;
  }, [agendamentos]);

  const agendamentoTriagemPorPacienteUnidade = useMemo(() => {
    const m = new Map<string, (typeof agendamentos)[number]>();
    for (const ag of agendamentos) {
      if (!STATUS_AGENDAMENTO_TRIAGEM.includes(ag.status)) continue;
      const k = `${ag.pacienteId}|${ag.unidadeId}`;
      if (!m.has(k)) m.set(k, ag);
    }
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
        const agendamentoRelacionado =
          agendamentoPorId.get(item.id)
          ?? agendamentoTriagemPorPacienteUnidade.get(`${item.pacienteId}|${item.unidadeId}`);

        const exact=agendamentoPorId.get(item.id);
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
  }, [agendamentoPorId, agendamentoTriagemPorPacienteUnidade, pacientePorId, fila, isGlobalAdmin, user?.unidadeId]);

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

  const imc = useMemo(() => {
    const value = calcularImcTriagem(form.peso, form.altura);
    if (value == null) return null;
    let label = "";
    if (value < 18.5) label = "Abaixo do peso";
    else if (value < 24.9) label = "Peso normal";
    else if (value < 29.9) label = "Sobrepeso";
    else if (value < 34.9) label = "Obesidade Grau I";
    else if (value < 39.9) label = "Obesidade Grau II";
    else label = "Obesidade Grau III";
    return { value: value.toFixed(2), label };
  }, [form.peso, form.altura]);

  const [openingTriagemId, setOpeningTriagemId] = useState<string | null>(null);

  const openTriagem = useCallback(
    async (ag: Agendamento) => {
      if (openingTriagemId) return;
      setOpeningTriagemId(ag.filaId);
      try {
        const result = await startCareTriage(ag.id, user?.id || '', ag.pacienteId);
        applyCareFlowAgendamentoUpdate(result.agendamento);
        void refreshFila().catch(error => console.error('Erro ao atualizar a fila:', error));
      } catch (error) {
        console.error('Erro ao verificar conclusão da triagem:', error);
        toast.error(error instanceof Error ? error.message : 'Não foi possível iniciar a triagem. Tente novamente.');
        setOpeningTriagemId(null);
        return;
      }
      
      // Abrir o modal imediatamente com os dados que já temos
      setSelectedItem(ag);
      setDialogOpen(true);

      const pac = pacientes.find((p) => p.id === ag.pacienteId);
      setPacienteInfo(pac || null);
      
      setForm({
        peso: "",
        altura: "",
        pressaoArterial: "",
        temperatura: "",
        frequenciaCardiaca: "",
        saturacaoOxigenio: "",
        glicemia: "",
        dor: 0,
        classificacaoRisco: "",
        queixaPrincipal: pac?.descricaoClinica || ag.observacoes || "",
        historicoQueixa: "",
        alergias: [],
        medicamentos: [],
        comorbidades: [],
        sintomas30Dias: [],
        observacoes: "",
      });
      setCustomData({});
      setPreviousTriageDate(null);
      activeTriageIdRef.current = ag.id;
      autoLoadHistoryRef.current = ag;

      setOpeningTriagemId(null);
    },
    [pacientes, openingTriagemId, refreshFila, applyCareFlowAgendamentoUpdate, user?.id],
  );



  const puxarDadosAnteriores = useCallback(async (itemArg?: Agendamento, silent = false) => {
    const target = itemArg || selectedItem;
    if (!target || loadingPreviousTriage) return;
    setLoadingPreviousTriage(true);
    try {
      // Busca somente quando solicitado, limitado ao mesmo paciente e unidade.
      const { data: agendamentosAnteriores, error: agError } = await supabase
        .from('agendamentos')
        .select('id')
        .eq('paciente_id', target.pacienteId)
        .eq('unidade_id', target.unidadeId)
        .limit(300);
      if (agError) throw agError;
      const ids = (agendamentosAnteriores || []).map((item: { id: string }) => item.id);
      if (!ids.length) {
        if (!silent) toast.info('Não há triagem anterior registrada nesta unidade.');
        return;
      }
      const { data, error } = await supabase
        .from('triage_records')
        .select('alergias,medicamentos,custom_data,confirmado_em,criado_em')
        .in('agendamento_id', ids)
        .not('confirmado_em', 'is', null)
        .order('confirmado_em', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        if (!silent) toast.info('Não há triagem anterior concluída nesta unidade.');
        return;
      }
      // Se o profissional já trocou de paciente, descarta o resultado.
      if (activeTriageIdRef.current !== target.id) return;
      const list = (value: unknown): string[] => Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string' && !!item.trim())
        : [];
      const historicalComorbidities = list((data.custom_data as Record<string, unknown> | null)?.comorbidades);
      setForm(current => ({
        ...current,
        alergias: current.alergias.length ? current.alergias : list(data.alergias),
        medicamentos: current.medicamentos.length ? current.medicamentos : list(data.medicamentos),
        comorbidades: current.comorbidades.length ? current.comorbidades : historicalComorbidities,
      }));
      setPreviousTriageDate(data.confirmado_em || data.criado_em || null);
      if (!silent) toast.success('Dados anteriores carregados nos campos vazios. Confira e confirme com o paciente.');
    } catch (error) {
      console.error('Erro ao buscar triagem anterior:', error);
      if (!silent) toast.error('Não foi possível consultar a triagem anterior.');
    } finally {
      setLoadingPreviousTriage(false);
    }
  }, [selectedItem, loadingPreviousTriage]);

  // Carrega automaticamente o histórico (alergias, medicamentos, comorbidades)
  // assim que a ficha abre — somente nos campos vazios, sem avisos intrusivos.
  useEffect(() => {
    const pendingItem = autoLoadHistoryRef.current;
    if (!dialogOpen || !pendingItem || selectedItem?.id !== pendingItem.id) return;
    autoLoadHistoryRef.current = null;
    void puxarDadosAnteriores(pendingItem, true);
  }, [dialogOpen, selectedItem, puxarDadosAnteriores]);

  const pendingFields = useMemo(() => getTriagePendingFields(form), [form.pressaoArterial, form.peso, form.temperatura, form.saturacaoOxigenio, form.queixaPrincipal, form.classificacaoRisco]);

  const salvarRascunho = async () => {
    if (!selectedItem || saving) return;
    if (!vitalValidation.valid) { toast.error(Object.values(vitalValidation.errors)[0]); return; }
    setSaving(true);
    try {
      const triagePayload: any = {
        agendamento_id: selectedItem.id,
        paciente_id_esperado: selectedItem.pacienteId,
        tecnico_id: user?.id || "",
        ...vitalValidation.values,
        pressao_arterial: form.pressaoArterial || null,
        alergias: form.alergias,
        medicamentos: form.medicamentos,
        queixa: form.queixaPrincipal || null,
        classificacao_risco: form.classificacaoRisco || '',
        observacoes: form.observacoes || '',
        custom_data: { ...customData, comorbidades: form.comorbidades, historico_queixa: form.historicoQueixa, sintomas_30_dias: form.sintomas30Dias },
        iniciado_em: new Date().toISOString(),
      };

      await saveCareTriageDraft(selectedItem.id, user?.id || '', triagePayload);
      toast.success("Rascunho da triagem salvo!");
    } catch (error) {
      console.error("Erro ao salvar rascunho:", error);
      toast.error(error instanceof Error ? error.message : "Erro ao salvar rascunho da triagem.");
    } finally {
      setSaving(false);
    }
  };

  const confirmarTriagem = async (encaminharEnfermagem: boolean, chamarProximo = false) => {
    if (!selectedItem || saving) return;
    if (!vitalValidation.valid) { toast.error(Object.values(vitalValidation.errors)[0]); return; }
    setSaving(true);
    const etapa = "transacao_triagem";

    try {
      const triagePayload: any = {
        agendamento_id: selectedItem.id,
        paciente_id_esperado: selectedItem.pacienteId,
        tecnico_id: user?.id || "",
        ...vitalValidation.values,
        pressao_arterial: form.pressaoArterial || null,
        alergias: form.alergias,
        medicamentos: form.medicamentos,
        queixa: form.queixaPrincipal || null,
        classificacao_risco: form.classificacaoRisco || '',
        observacoes: form.observacoes || '',
        custom_data: { ...customData, comorbidades: form.comorbidades, historico_queixa: form.historicoQueixa, sintomas_30_dias: form.sintomas30Dias },
        confirmado_em: new Date().toISOString(),
      };

      const result = await completeCareTriage(selectedItem.id, user?.id || '', triagePayload, encaminharEnfermagem);
      applyCareFlowAgendamentoUpdate(result.agendamento);
      if (result.already_processed) toast.info('Esta triagem já foi concluída por outro terminal. A fila foi atualizada.');
      else toast.success(encaminharEnfermagem ? 'Encaminhado para enfermagem!' : 'Encaminhado diretamente!');
      if (chamarProximo && !result.already_processed) {
        const proximo = filaOrdenada.find(item => item.filaId !== selectedItem.filaId);
        if (proximo) setNextPatientToCall(proximo);
        else {
          setNextPatientToCall(null);
          toast.info('Triagem concluída. Não há outro paciente aguardando na fila.');
        }
      } else {
        setNextPatientToCall(null);
      }
      setDialogOpen(false);
      setSelectedItem(null);

      // Atualiza caches ao final
      void Promise.allSettled([refreshFila(), refreshAgendamentos()]);
    } catch (error) {
      console.error("Erro ao finalizar triagem:", error);
      const rawCode = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      const errorCode = /^[a-zA-Z0-9_-]{1,32}$/.test(rawCode) ? rawCode : null;
      void Promise.resolve(supabase.from("action_logs").insert({
        acao: "falha_finalizar_triagem",
        modulo: "triagem",
        entidade: "agendamento",
        entidade_id: selectedItem.id,
        user_id: user?.id || "",
        user_nome: user?.nome || "",
        role: user?.role || "",
        unidade_id: user?.unidadeId || "",
        status: "erro",
        error_code: errorCode,
        error_message: `Falha em ${etapa}`,
        detalhes: {
          etapa,
          versao_fluxo: VERSAO_FLUXO_TRIAGEM,
          encaminhamento: encaminharEnfermagem ? "enfermagem" : "direto",
          valores_triagem: {
            peso: form.peso || null,
            altura_informada: form.altura || null,
            altura_cm_normalizada: normalizarAlturaCm(form.altura),
            imc_calculado: calcularImcTriagem(form.peso, form.altura),
            temperatura: form.temperatura || null,
            frequencia_cardiaca: form.frequenciaCardiaca || null,
            saturacao_oxigenio: form.saturacaoOxigenio || null,
            glicemia: form.glicemia || null,
          },
        },
      })).then(({ error: logError }) => {
        if (logError) console.error("Erro ao registrar falha da triagem:", logError);
      }).catch((logError) => console.error("Erro ao registrar falha da triagem:", logError));
      toast.error(error instanceof Error ? error.message : "Não foi possível concluir a triagem. Confira a ficha e tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  const espLabel = useMemo(() => {
    return selectedItem?.profissionalId ? `Especialidade: ${selectedItem.profissionalNome}` : "";
  }, [selectedItem]);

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
            <TriagemItem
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
              resolvePaciente={resolvePaciente}
            />
          ))}
        </div>
      )}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="triage-premium-form max-h-[90dvh] w-[96vw] max-w-3xl overflow-y-auto">
          <DialogHeader className="clinical-hub-hero flex flex-col gap-2 pr-8 space-y-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <p className="clinical-hub-eyebrow">Ficha de triagem</p><DialogTitle className="clinical-hub-name font-display break-words">{selectedItem?resolvePaciente(selectedItem.pacienteId,selectedItem.pacienteNome):"Paciente"}</DialogTitle>
              {selectedItem&&<PlannedProcedureChips items={filaOrdenada.find(x=>x.filaId===selectedItem.filaId&&x.pacienteId===selectedItem.pacienteId&&x.unidadeId===selectedItem.unidadeId)?.procedimentosAgendados||selectedItem.procedimentosAgendados||[]}/> }
            </div>
            {selectedItem?.unidadeId && (
              <ChamarPacienteButton
                unidadeId={selectedItem.unidadeId}
                pacienteNome={resolvePaciente(selectedItem.pacienteId, selectedItem.pacienteNome)}
                profissionalNome={selectedItem.profissionalNome}
                defaultLocal="Sala de Triagem"
                buttonLabel="Chamar Paciente"
                className="shrink-0 border border-[#2A6F97] bg-[#EAF3F8] text-[#1B4D6B] hover:bg-[#D8EAF4] hover:text-[#153F58] focus-visible:ring-[#2A6F97] dark:border-sky-400 dark:bg-slate-900 dark:text-sky-200 dark:hover:bg-slate-800 dark:hover:text-sky-100"
              />
            )}
          </DialogHeader>
          {(pacienteInfo || selectedItem) && (
            <div className="space-y-2">
              {espLabel && (
                <div className="rounded-lg border-2 border-primary/30 bg-primary/5 p-3">
                  <p className="text-xs text-muted-foreground">Especialidade Destino</p>
                  <p className="text-lg font-bold text-primary">{espLabel}</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/50 p-3 text-xs sm:grid-cols-3">
                {(pacienteInfo?.cid || selectedItem?.cid) && (
                  <span>
                    CID: <strong>{pacienteInfo?.cid || selectedItem?.cid}</strong>
                  </span>
                )}
                {pacienteInfo?.diagnostico_resumido && (
                  <span>
                    Diagnóstico: <strong>{pacienteInfo.diagnostico_resumido}</strong>
                  </span>
                )}
              </div>
              {pacienteInfo?.justificativa && (
                <p className="text-xs">
                  <strong>Justificativa:</strong> {pacienteInfo.justificativa}
                </p>
              )}
            </div>
          )}
          <div className="space-y-4">
            <h3 className="triage-section-title"><HeartPulse className="w-4 h-4"/>1. Sinais Vitais e Biometria</h3>
            <div className="triage-vital-grid grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div>
                <Label className="flex items-center gap-1.5"><Weight className="w-4 h-4 text-primary shrink-0"/>Peso (kg)</Label>
                <Input aria-label="Peso (kg)" type="text" inputMode="decimal" min="0.5" max="400" step="0.01" aria-invalid={!!vitalValidation.errors.peso} value={form.peso} onChange={(e) => setForm((p) => ({ ...p, peso: sanitizeVitalInput(e.target.value) }))} placeholder="70.5" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Ruler className="w-4 h-4 text-primary shrink-0"/>Altura (cm ou m)</Label>
                <Input aria-label="Altura (cm ou m)" type="text" inputMode="decimal" min="0.2" max="260" step="0.01" aria-invalid={!!vitalValidation.errors.altura} value={form.altura} onChange={(e) => setForm((p) => ({ ...p, altura: sanitizeVitalInput(e.target.value) }))} placeholder="170 ou 1.70" />
                <p className="mt-1 text-[10px] text-muted-foreground">Aceita 156 cm ou 1,56 m; o sistema normaliza automaticamente.</p>
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Calculator className="w-4 h-4 text-primary shrink-0"/>IMC</Label>
                <div className="mt-1 rounded-lg bg-muted p-2 text-sm">
                  {imc ? (
                    <span className="font-semibold">
                      {imc.value}  <span className="text-muted-foreground">{imc.label}</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Informe peso e altura</span>
                  )}
                </div>
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><HeartPulse className="w-4 h-4 text-primary shrink-0"/>Pressão Arterial</Label>
                <Input value={form.pressaoArterial} onChange={(e) => setForm((p) => ({ ...p, pressaoArterial: e.target.value }))} placeholder="120/80" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Thermometer className="w-4 h-4 text-primary shrink-0"/>Temperatura (°C)</Label>
                <Input type="number" step="0.1" min="0" max="60" value={form.temperatura} onChange={(e) => setForm((p) => ({ ...p, temperatura: e.target.value }))} placeholder="36.5" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Activity className="w-4 h-4 text-primary shrink-0"/>FC (bpm)</Label>
                <Input type="number" min="0" max="350" step="1" value={form.frequenciaCardiaca} onChange={(e) => setForm((p) => ({ ...p, frequenciaCardiaca: e.target.value }))} placeholder="72" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Wind className="w-4 h-4 text-primary shrink-0"/>SatO2 (%)</Label>
                <Input type="number" min="0" max="100" step="1" value={form.saturacaoOxigenio} onChange={(e) => setForm((p) => ({ ...p, saturacaoOxigenio: e.target.value }))} placeholder="98" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Droplet className="w-4 h-4 text-primary shrink-0"/>Glicemia (mg/dL)</Label>
                <Input type="number" step="0.01" min="0" max="9999.99" value={form.glicemia} onChange={(e) => setForm((p) => ({ ...p, glicemia: e.target.value }))} placeholder="Opcional" />
              </div>
            </div>
            {!vitalValidation.valid && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{Object.values(vitalValidation.errors).map(message => <p key={message}>{message}</p>)}</div>}
            {vitalAlerts.length > 0 && (
              <div role="status" aria-live="polite" className="space-y-2">
                {vitalAlerts.map((alert, index) => (
                  <div key={`${alert.field}-${index}`} className={`rounded-lg border p-3 text-sm ${alert.level === 'urgent' ? 'border-destructive/50 bg-destructive/10 text-destructive' : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'}`}>
                    <p className="font-semibold">{alert.level === 'urgent' ? 'Atenção clínica prioritária' : 'Atenção aos sinais vitais'}</p>
                    <p>{alert.message}</p>
                  </div>
                ))}
                <p className="text-[11px] text-muted-foreground">Avisos de apoio: não substituem avaliação profissional, não definem diagnóstico e não alteram automaticamente a classificação Manchester. Considere idade, gestação, sintomas, condições prévias e protocolo da unidade.</p>
              </div>
            )}
            <h3 className="triage-section-title"><Activity className="w-4 h-4"/>2. Avaliação Clínica e Risco</h3>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">Rotina estável</p>
                  <p className="text-xs text-muted-foreground">Atalho apenas para avaliação confirmada pelo profissional. Não preenche sinais vitais.</p>
                </div>
                <Button type="button" size="sm" variant="outline" className="border-emerald-600/40 text-emerald-700 dark:text-emerald-300" onClick={() => setConfirmStableRoutine(true)}>
                  Confirmar rotina estável
                </Button>
              </div>
            </div>
            <div>
              <Label className="text-base font-semibold">Escala de Dor (010): {form.dor}</Label>
              <Slider value={[form.dor]} onValueChange={(v) => setForm((p) => ({ ...p, dor: v[0] }))} max={10} min={0} step={1} className="mt-2" />
              <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                <span>Sem dor</span>
                <span>Dor máxima</span>
              </div>
            </div>
            <div>
              <Label className="text-base font-semibold">
                Classificação de Risco — Protocolo Manchester (opcional)
              </Label>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {MANCHESTER_LEVELS.map((m) => {
                  const isSelected = form.classificacaoRisco === m.level;
                  return (
                    <button
                      key={m.level}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, classificacaoRisco: m.level }))}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border-2 p-3 transition-all text-center ${
                        isSelected
                          ? `border-[3px] shadow-lg`
                          : 'border-muted hover:border-muted-foreground/30'
                      }`}
                      style={{
                        borderColor: isSelected ? m.color : undefined,
                        backgroundColor: isSelected ? `${m.color}15` : undefined,
                      }}
                    >
                      <span
                        className="text-xs font-bold tracking-wide"
                        style={{ color: m.color }}
                      >
                        {m.label}
                      </span>
                      <span className="text-[10px] text-muted-foreground leading-tight">{m.subtitle}</span>
                      <span className="text-[10px] text-muted-foreground">{m.tempo}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <Label>Queixa Principal</Label>
              <LightTextarea rows={2} value={form.queixaPrincipal} onCommit={(v) => setForm((p) => ({ ...p, queixaPrincipal: v }))} placeholder="Queixa principal do paciente..." />
            </div>
            <div>
              <Label>Histórico da Doença Atual (HDA)</Label>
              <LightTextarea
                rows={4}
                value={form.historicoQueixa}
                onCommit={(v) => setForm((p) => ({ ...p, historicoQueixa: v }))}
                placeholder="Detalhe a evolução dos sintomas: início, duração, fatores de melhora/piora, tratamentos prévios..."
              />
            </div>
            <h3 className="triage-section-title"><ClipboardList className="w-4 h-4"/>3. Histórico, Alergias e Medicamentos</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => puxarDadosAnteriores()} disabled={loadingPreviousTriage || !selectedItem}>
                {loadingPreviousTriage ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Clock className="mr-2 h-4 w-4" />}
                Puxar dados anteriores
              </Button>
              {previousTriageDate && <Badge variant="outline" className="border-primary/40 text-xs text-primary">✓ Histórico importado da triagem de {new Date(previousTriageDate).toLocaleDateString('pt-BR')} — confirme com o paciente</Badge>}
            </div>
            <p className="text-[11px] text-muted-foreground">Apenas alergias, medicamentos e comorbidades ainda não preenchidos serão importados. Confirme todas as informações com o paciente; registros antigos podem estar desatualizados.</p>
            <details className="group rounded-md border border-border p-2">
              <summary className="cursor-pointer select-none text-sm font-medium flex items-center justify-between">
                <span>Sintomas nos últimos 30 dias{form.sintomas30Dias.length > 0 ? ` (${form.sintomas30Dias.length} selecionado${form.sintomas30Dias.length > 1 ? "s" : ""})` : ""}</span>
                <span className="text-xs text-muted-foreground group-open:hidden">Mostrar</span>
                <span className="text-xs text-muted-foreground hidden group-open:inline">Recolher</span>
              </summary>
              <div className="mt-2">
                <ChecklistGrid
                  options={SINTOMAS_ACOLHIMENTO}
                  selected={form.sintomas30Dias}
                  onToggle={toggleSintoma}
                  textClass="text-[11px]"
                  spanClass="leading-tight capitalize"
                />
              </div>
            </details>
            <details className="group rounded-md border border-border p-2" open>
              <summary className="cursor-pointer select-none text-sm font-medium flex items-center justify-between">
                <span>Comorbidades{form.comorbidades.length > 0 ? ` (${form.comorbidades.length} selecionada${form.comorbidades.length > 1 ? "s" : ""})` : ""}</span>
                <span className="text-xs text-muted-foreground group-open:hidden">Mostrar</span>
                <span className="text-xs text-muted-foreground hidden group-open:inline">Recolher</span>
              </summary>
              <div className="mt-2">
                <ChecklistGrid
                  options={COMORBIDADES_COMUNS}
                  selected={form.comorbidades}
                  onToggle={toggleComorbidade}
                  textClass="text-xs"
                  spanClass="leading-tight"
                />
              </div>
            </details>
            {form.comorbidades.length > 0 && (
              <p className="text-[11px] text-muted-foreground -mt-2">
                Comorbidades selecionadas: <strong>{form.comorbidades.join(", ")}</strong>
              </p>
            )}
             <div>
              <Label>Alergias</Label>
              <AlergiaBusca
                onAdd={(v) => setForm((p) => (p.alergias.includes(v) ? p : { ...p, alergias: [...p.alergias, v] }))}
              />
              {form.alergias.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {form.alergias.map((a, i) => (
                    <Badge key={`alergia-${a}-${i}`} variant="destructive" className="text-xs">
                      {a}{" "}
                      <button aria-label="Remover alergia" className="ml-1" onClick={() => setForm((p) => ({ ...p, alergias: p.alergias.filter((_, j) => j !== i) }))}>
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label>Medicamentos em uso</Label>
              <MedicamentoBusca
                onAdd={(v) => setForm((p) => (p.medicamentos.includes(v) ? p : { ...p, medicamentos: [...p.medicamentos, v] }))}
              />
              {form.medicamentos.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {form.medicamentos.map((m, i) => (
                    <Badge key={`med-${m}-${i}`} variant="secondary" className="text-xs">
                      {m}{" "}
                      <button aria-label="Remover medicamento" className="ml-1" onClick={() => setForm((p) => ({ ...p, medicamentos: p.medicamentos.filter((_, j) => j !== i) }))}>
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label>Observações</Label>
              <LightTextarea rows={3} value={form.observacoes} onCommit={(v) => setForm((p) => ({ ...p, observacoes: v }))} placeholder="Observações relevantes da triagem..." />
            </div>
            {customConfig.fields.length > 0 && (
              <CustomFieldsRenderer
                fields={customConfig.fields}
                values={customData}
                onChange={(field, value) => setCustomData(prev => ({ ...prev, [field]: value }))}
              />
            )}
            {pendingFields.length > 0 && (
              <div role="status" className="flex flex-wrap items-center gap-1 rounded-md border border-dashed border-border p-2">
                <span className="text-[11px] text-muted-foreground">Ainda não registrado (opcional, não impede concluir):</span>
                {pendingFields.map(f => (
                  <Badge key={f} variant="outline" className="text-[11px] font-normal text-muted-foreground">{f} pendente</Badge>
                ))}
              </div>
            )}
            <div className="sticky -bottom-6 z-10 -mx-6 -mb-6 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t bg-background px-6 py-3 triage-action-footer">
              <Button variant="outline" onClick={salvarRascunho} disabled={saving || !vitalValidation.valid}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} <Save className="mr-2 h-4 w-4" /> Salvar Rascunho
              </Button>
              <Button variant="outline" onClick={() => confirmarTriagem(false, true)} disabled={saving || !vitalValidation.valid}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FastForward className="mr-2 h-4 w-4" />}
                Concluir e preparar próximo
              </Button>
              <Button className="sm:col-span-2" onClick={() => confirmarTriagem(false)} disabled={saving || !vitalValidation.valid}
                title="Concluir a triagem e liberar o paciente para o profissional responsável">
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} <CheckCircle className="mr-2 h-4 w-4" /> Finalizar Triagem
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmStableRoutine} onOpenChange={setConfirmStableRoutine}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar avaliação de rotina estável?</AlertDialogTitle>
            <AlertDialogDescription>
              Ao confirmar, a ficha marcará dor 0 e classificação Manchester verde. Faça isso somente após avaliar o paciente e confirmar que ele nega dor e atende aos critérios clínicos de baixa urgência. Pressão, peso, temperatura, frequência cardíaca, saturação e glicemia permanecerão sem preenchimento até serem medidos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              setForm(current => ({ ...current, dor: 0, classificacaoRisco: 'verde' }));
              setConfirmStableRoutine(false);
              toast.success('Avaliação estável selecionada. Confira a ficha antes de concluir.');
            }}>
              Confirmo a avaliação
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
