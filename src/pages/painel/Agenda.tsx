import { isPacienteIsentoBloqueio, isPacienteBloqueadoParaProfissional } from "@/lib/faltasUtils";
import ProfessionalOptionLabel from '@/components/ProfessionalOptionLabel';
import { professionalDescription, professionalLabel, professionalSearchText, professionalCommandFilter } from '@/lib/professionalPresentation';
import { AttendanceRoomDialog } from '@/components/agenda/AttendanceRoomDialog';
import { startClinicalAttendance } from '@/services/clinicalAttendance';
import AgendaProfessionalFilter from "./agenda/AgendaProfessionalFilter";
import { buildAgendaListPrint, escapeAgendaPrintMeta } from "@/lib/agendaListPrint";
import { OperationalVirtualList } from "@/components/OperationalVirtualList";
import PlannedProcedureField from '@/components/agenda/PlannedProcedureField';
import AppointmentProcedureEditor from '@/components/agenda/AppointmentProcedureEditor';
import { type ExameAgendado } from '@/lib/agendamentoSigtap';
import { EscalaProfissionais } from '@/components/EscalaProfissionais';
import { containsEvaluationSlot, readRegulationCapacity, type RegulationScope, type RegulationSelection } from "@/services/regulationCapacity";
import { isValidSearchHorizon, strictSpecialtyOf, type ManualAvailabilityScope } from "@/lib/localizarVagas";
import PatientRegistrationBoundary from '@/components/agenda/PatientRegistrationBoundary';
import TriageReconciliationPanel from "@/components/TriageReconciliationPanel";
import { confirmCareArrival } from "@/services/careFlowService";
import FilaPrioridadeToggle from "@/components/FilaPrioridadeToggle";
import {agendaDefaultStatus,buildAgendaQueuePositions,AGENDA_APTO_STATUSES} from "@/lib/agendaQueuePosition";
import {buildQueueView,clinicalRiskWeight,mergeQueuePatient,queueViewEntry,arrivalSeconds,type QueueViewInfo,type QueueViewMode,WAITING_AGENDA_STATUSES} from "@/lib/queueViewFilter";
import {useQueueViewMetadata} from "@/hooks/useQueueViewMetadata";
import React, { useState, useMemo, useCallback, useEffect } from "react";
const CadastroPacienteNaAgenda = React.lazy(() => import("@/components/agenda/CadastroPacienteNaAgenda"));
import { formatCNS, maskCNS } from '@/lib/cnsUtils';
import { getManchesterBadgeStyle } from '@/lib/manchesterProtocol';
import { compareAgendaClinicalAndLegalPriority, hasTriageTea, legalPriorityKey } from '@/lib/queuePriority';
import { usePacienteNomeResolver } from "@/hooks/usePacienteNomeResolver";
import { useActionLock } from "@/hooks/useActionLock";
import { statusOcupaVaga } from "@/lib/appointmentCapacity";
import { isAppointmentTimeSelectable, isMasterCapacityOverrideReason, isTimeWithinTurnWindow } from "@/lib/appointmentTimeSelection";
import { isSameDay } from "date-fns";
import { usePacientes } from "@/contexts/PacientesContext";
import { useAgendamentos } from "@/contexts/AgendamentosContext";
import { useFila } from "@/contexts/FilaContext";
import { useOperacional } from "@/contexts/OperacionalContext";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/contexts/PermissionsContext";
import { useGoogleCalendar } from "@/hooks/useGoogleCalendar";
import { useWebhookNotify } from "@/hooks/useWebhookNotify";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/action-button";
import { Input } from "@/components/ui/input";
import { DebouncedInput } from "@/components/ui/debounced-input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Clock,
  UserCheck,
  RotateCcw,
  Play,
  LogIn,
  Trash2,
  CalendarOff,
  Calendar as CalendarIcon,
  Eye,
  FileText,
  CheckCircle2,
  XCircle,
  Paperclip,
  Bell,
  Search,
  Pencil,
  ChevronDown,
  Printer,
  Zap,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Badge } from "@/components/ui/badge";
import DetalheDrawer, { Secao, Campo, StatusBadge, calcularIdade, formatarData } from "@/components/DetalheDrawer";
import ContactActionButton from "@/components/ContactActionButton";
import { addDaysToDateStr, cn, isoDayOfWeek, nowMinutesInBrazil, nowTimeBrazilStr, todayLocalStr } from "@/lib/utils";
import { toast } from "sonner";
import { useNavigate, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useFilaAutomatica } from "@/hooks/useFilaAutomatica";
import { useEnsurePortalAccess } from "@/hooks/useEnsurePortalAccess";
import { BuscaPaciente } from "@/components/BuscaPaciente";
import { useUnidadeFilter } from "@/hooks/useUnidadeFilter";
import { SlotInfoBadge } from "@/components/SlotInfoBadge";
import { SmartSchedulingAssist } from "@/components/agenda/SmartSchedulingAssist";
import { LocalizarVagasPanel } from "@/components/agenda/LocalizarVagasPanel";
import { RemanejarLoteDialog } from "@/components/agenda/RemanejarLoteDialog";
import { RadarBalcaoBar, EncaixeBalcaoDialog, useRelogioBalcao } from "@/components/agenda/RadarBalcao";
import PassaporteClinico from "@/components/prontuario/PassaporteClinico";
import { CalendarioAgenda } from "./CalendarioAgenda";
import { whatsappService } from "@/services/whatsappService";
import { AgendaNotificacaoIndividual, AgendaNotificacoesMassa } from "@/components/AgendaNotificacoes";
import AgendaItemCard from "./agenda/AgendaItemCard";
import { useAgendaDaySnapshot } from "./agenda/useAgendaDaySnapshot";
import { salasDeChamadaPorProfissional } from "@/lib/painelChamadas";
import { FichaImpressao, type FichaPrintMode } from "@/components/FichaImpressao";
import { buildFichaAtendimentoData, type FichaDados } from "@/lib/fichaAtendimentoData";
import { RegistrarFaltaModal } from "@/components/RegistrarFaltaModal";
import { ConferirDadosPacienteModal } from "@/components/ConferirDadosPacienteModal";
import { ConcluirAtendimentoModal, type ConcluirAtendimentoAg } from "@/components/ConcluirAtendimentoModal";
import { openPrintDocument } from "@/lib/printLayout";
import { printComprovanteAgendamento } from "@/lib/printComprovanteAgendamento";
import { getAvailableDiagnosticSlots, getDiagnosticRoomConfig, type DiagnosticRoomConfig, type DiagnosticExamConfig } from "@/lib/diagnosticExams";
import { isArrivalAlreadyProcessed } from "@/lib/triageCompletion";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/hooks/queries/queryKeys";
import { patientService } from "@/services/patientService";
import { getQuickAgePriority, getQuickCadastroPendencies, getQuickPriorityFlags, getQuickSelectionIndex, isQuickAppointmentInScope } from "@/lib/quickCheckin";

const statusActions = [
  { key: "confirmado_chegada", label: "Confirmar Chegada", icon: LogIn, color: "bg-success text-success-foreground" },
  { key: "atraso", label: "Atrasou", icon: Clock, color: "bg-warning text-warning-foreground" },
  { key: "falta", label: "Faltou", icon: X, color: "bg-destructive text-destructive-foreground" },
  { key: "concluido", label: "Atendido", icon: UserCheck, color: "bg-info text-info-foreground" },
  { key: "remarcado", label: "Remarcou", icon: RotateCcw, color: "bg-muted text-muted-foreground" },
] as const;

const statusLabels: Record<string, string> = {
  pendente: "Pendente",
  confirmado: "Confirmado",
  confirmado_chegada: "Chegou",
  cancelado: "Cancelado",
  concluido: "Concluído",
  falta: "Falta",
  atraso: "Atraso",
  remarcado: "Remarcado",
  em_atendimento: "Em Atendimento",
  aguardando_triagem: "Aguard. Triagem",
  aguardando_atendimento: "Aguard. Atendimento",
  aguardando_enfermagem: "Aguard. Enfermagem",
  apto_agendamento: "Apto p/ Agendamento",
  apto_atendimento: "Apto p/ Atendimento",
  pendente_revisao: "Pendente de Revisão",
  aguardando_multiprofissional: "Aguard. Multiprofissional",
  indeferido: "Indeferido",
};

const statusBadgeClass: Record<string, string> = {
  pendente: "bg-warning/10 text-warning",
  confirmado: "bg-success/10 text-success",
  confirmado_chegada: "bg-emerald-500/10 text-emerald-600",
  cancelado: "bg-destructive/10 text-destructive",
  concluido: "bg-info/10 text-info",
  falta: "bg-destructive/10 text-destructive",
  atraso: "bg-warning/10 text-warning",
  remarcado: "bg-muted text-muted-foreground",
  em_atendimento: "bg-primary/10 text-primary",
  aguardando_triagem: "bg-warning/10 text-warning",
  aguardando_atendimento: "bg-emerald-500/10 text-emerald-600",
  aguardando_enfermagem: "bg-orange-500/10 text-orange-600",
  apto_agendamento: "bg-success/10 text-success",
  apto_atendimento: "bg-green-500/10 text-green-600",
  pendente_revisao: "bg-warning/10 text-warning border border-warning/20",
  aguardando_multiprofissional: "bg-purple-500/10 text-purple-600",
  indeferido: "bg-destructive/10 text-destructive",
};

// Grupos de status para filtro da Agenda (mapeia status equivalentes)
const STATUS_FILTER_GROUPS: Record<string, string[]> = {
  confirmado: ["confirmado", "confirmada", "agendado"],
  chegada_confirmada: ["confirmado_chegada", "chegada_confirmada"],
  aguardando_triagem: ["aguardando_triagem"],
  triagem_concluida: ["triagem_concluida"],
  apto_atendimento: [...AGENDA_APTO_STATUSES],
  em_atendimento: ["em_atendimento"],
  concluido: ["concluido", "finalizado", "atendido", "atendimento_encerrado", "prontuario_finalizado"],
  faltou: ["faltou", "falta"],
  cancelado: ["cancelado", "cancelada"],
  pendente: ["pendente"],
};

// Status que NÃO podem existir/aparecer em uma data futura (cujo dia ainda não chegou).
// Se um registro estiver com um destes status numa data > hoje, é tratado como "confirmado"
// para fins de exibição/filtros/contadores (presentation only — não altera o dado no banco).
const STATUS_INCOMPATIVEIS_DATA_FUTURA = new Set([
  "confirmado_chegada",
  "chegada_confirmada",
  "aguardando_triagem",
  "triagem_concluida",
  "aguardando_atendimento",
  "aguardando_profissional",
  "apto_atendimento",
  "apto",
  "em_atendimento",
  "concluido",
  "finalizado",
  "atendido",
  "atendimento_encerrado",
  "prontuario_finalizado",
]);

/**
 * Retorna o status efetivo para EXIBIÇÃO/FILTRO/CONTAGEM.
 * Não altera o status persistido. Apenas neutraliza inconsistências
 * (ex.: registro marcado como "concluído" em data futura) para que a UI
 * mostre "Confirmado" enquanto a data não chegar.
 */
const getDisplayStatus = (ag: { status?: string; data?: string }, todayStr: string): string => {
  const raw = String(ag?.status || "").toLowerCase();
  if (!raw) return raw;
  if (ag?.data && ag.data > todayStr && STATUS_INCOMPATIVEIS_DATA_FUTURA.has(raw)) {
    return "confirmado";
  }
  return raw;
};


const STATUS_FILTER_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "confirmado", label: "Confirmado" },
  { value: "chegada_confirmada", label: "Chegou / Presente (Confirmou na recepção)" },
  { value: "aguardando_triagem", label: "Aguardando triagem" },
  { value: "triagem_concluida", label: "Triagem concluída" },
  { value: "apto_atendimento", label: "Apto p/ Atendimento (Triagem realizada)" },
  { value: "em_atendimento", label: "Em Atendimento (No consultório)" },
  { value: "concluido", label: "Concluído (Atendimento finalizado)" },
  { value: "faltou", label: "Falta / Não compareceu" },
  { value: "cancelado", label: "Cancelado" },
  { value: "pendente", label: "Pendente (Aguardando chegada)" },
];

const TURNO_FILTER_OPTIONS = [
  { value: "all", label: "Todos os turnos" },
  { value: "manha", label: "Manhã (07:00 às 12:00)" },
  { value: "tarde", label: "Tarde (12:00 às 18:00)" },
  { value: "noite", label: "Noite (após as 18:00)" },
];

const TIPO_FILTER_OPTIONS = [
  { value: "all", label: "Todos os tipos" },
  { value: "Consulta", label: "Primeira Consulta (Caso novo)" },
  { value: "Retorno", label: "Retorno (Acompanhamento)" },
  { value: "Exame", label: "Exame (Diagnóstico)" },
  { value: "Procedimento", label: "Procedimento" },
  { value: "Sessão de Tratamento", label: "Sessão de Tratamento (Ciclo terapêutico)" },
  { value: "Urgência", label: "Urgência (Encaixe prioritário)" },
  { value: "Visita Domiciliar", label: "Visita Domiciliar" },
];

const STATUS_QUICK_CHIPS: { value: string; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "confirmado", label: "Confirmados" },
  { value: "apto_atendimento", label: "Aptos" },
  { value: "em_atendimento", label: "Em atendimento" },
  { value: "concluido", label: "Concluídos" },
  { value: "faltou", label: "Faltou" },
  { value: "cancelado", label: "Cancelados" },
  { value: "pendente", label: "Pendentes" },
];

const tipoBadge: Record<string, { label: string; class: string; icon: string }> = {
  Consulta: { label: "1ª Consulta", class: "bg-success/15 text-success border border-success/30", icon: "🟢" },
  Retorno: { label: "Retorno", class: "bg-info/15 text-info border border-info/30", icon: "🔵" },
  Exame: { label: "Exame", class: "bg-warning/15 text-warning border border-warning/30", icon: "🟡" },
  Procedimento: {
    label: "Procedimento",
    class: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30",
    icon: "🟣",
  },
  Urgência: { label: "Urgência", class: "bg-destructive/15 text-destructive border border-destructive/30", icon: "🔴" },
  "Sessão de Tratamento": {
    label: "Sessão",
    class: "bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30",
    icon: "🟠",
  },
  "Visita Domiciliar": {
    label: "Visita Domiciliar",
    class: "bg-teal-500/15 text-teal-600 dark:text-teal-400 border border-teal-500/30",
    icon: "🏠",
  },

};

// eslint-disable-next-line react-refresh/only-export-components
export const getAgendaDayListState = (
  date: string,
  completeDates: ReadonlySet<string>,
  hydratedDayKey: string,
  dayPatientKey: string,
  rangeError: { date: string; generation: number } | null,
  hydrationError: { key: string; generation: number } | null,
  generation: number,
  visibleCount: number,
): 'loading' | 'error' | 'empty' | 'results' => {
  if (!completeDates.has(date)) {
    return rangeError?.date === date && rangeError.generation === generation ? 'error' : 'loading';
  }
  if (hydratedDayKey === dayPatientKey) return visibleCount === 0 ? 'empty' : 'results';
  return hydrationError?.key === dayPatientKey && hydrationError.generation === generation ? 'error' : 'loading';
};

const Agenda: React.FC = () => {
  const { user, isGlobalAdmin } = useAuth();
  const isProfissional = user?.role === "profissional";

  const { pacientes, hydrateAgendaPatients, applyCreatedPaciente, applySavedPaciente } = usePacientes();
  const {
    agendamentos,
    addAgendamento,
    addAgendamentoTransactionally,
    updateAgendamento,
    applyCareFlowAgendamentoUpdate,
    applyPlannedProceduresUpdate,
    refreshAgendamentos,
    loadAgendaRange,
    completeAgendaDates,
    setAgendaSelectedDate,
    loadAgendaExceptions,
  } = useAgendamentos();
  const [startTarget, setStartTarget] = useState<(typeof agendamentos)[number] | null>(null);
  const [startBusy, setStartBusy] = useState(false);
  const startLock = React.useRef(false);
  const { fila, addToFila, updateFila, refreshFila } = useFila();
  const {
    funcionarios,
    unidades,
    salas,
    bloqueios,
    configuracoes,
    disponibilidades,
    logAction,
    getAvailableSlots,
    getAvailableDates,
    getTurnoInfo,
  } = useOperacional();
  const [lastProntuarios, setLastProntuarios] = React.useState<
    Record<string, { data: string; profissional: string; procedimentos: string; queixa: string; tipo: string }>
  >({});
  
  const { can } = usePermissions();
  const gcal = useGoogleCalendar();
  const { notify } = useWebhookNotify();
  const { handleVagaLiberada } = useFilaAutomatica();
  const { ensurePortalAccess } = useEnsurePortalAccess();
  const navigate = useNavigate();
  const location = useLocation();
  const patientLink = location.state?.quickPatient as import("@/lib/quickSearch").QuickSearchPatientLink | undefined;
  const agendaSearchPatient = patientLink && patientLink.userId === user?.id && patientLink.unitId === (user?.unidadeId || "")
    ? patientLink : undefined;
  const quickPatientId = agendaSearchPatient?.id;
  const requested = location.state?.regulation as (RegulationScope & { requestId?: string }) | undefined;
  const requestedManual = location.state?.manualAvailability as ManualAvailabilityScope | undefined;
  const [regulatedBooking, setRegulatedBooking] = useState<RegulationSelection>();
  const [manualBookingScope, setManualBookingScope] = useState<ManualAvailabilityScope>();
  const resolvePaciente = usePacienteNomeResolver();
  const [selectedDate, setSelectedDate] = useState(todayLocalStr());
  const [remanejarOpen, setRemanejarOpen] = useState(false);
  const selectedDateRef = React.useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const selectionGenerationRef = React.useRef(0);
  const rangeRequestRef = React.useRef(0);
  const [rangeError, setRangeError] = useState<{ date: string; generation: number } | null>(null);
  const [hydrationError, setHydrationError] = useState<{ key: string; generation: number } | null>(null);
  const selectAgendaDate = useCallback((date: string) => {
    if (date !== selectedDateRef.current) {
      selectionGenerationRef.current += 1;
      selectedDateRef.current = date;
    }
    setSelectedDate(date);
  }, []);

  // Índices locais derivados dos dados já carregados. Mantêm os mesmos objetos
  // dos contextos, mas evitam buscas lineares repetidas durante filtros e ordenação.
  const pacienteById = React.useMemo(() => {
    const map = new Map<string, any>();
    pacientes.forEach((p) => {
      // Array.find retornava a primeira ocorrência; preserve essa semântica.
      if (!map.has(p.id)) map.set(p.id, p);
    });
    return map;
  }, [pacientes]);
  const unidadeById = React.useMemo(() => {
    const map = new Map<string, any>();
    unidades.forEach((u) => {
      if (!map.has(u.id)) map.set(u.id, u);
    });
    return map;
  }, [unidades]);
  const salaChamadaByProfissional = React.useMemo(
    () => salasDeChamadaPorProfissional(funcionarios, salas),
    [funcionarios, salas],
  );

  const rawAgendamentosDoDia = React.useMemo(
    () => agendamentos.filter((ag) => ag.data === selectedDate),
    [agendamentos, selectedDate],
  );
  const dayPatientKey = React.useMemo(() =>
    `${user?.id || ''}|${user?.role || ''}|${user?.unidadeId || ''}|${selectedDate}|${selectionGenerationRef.current}|${rawAgendamentosDoDia.map(a => a.pacienteId).sort().join(',')}`,
    [user?.id, user?.role, user?.unidadeId, selectedDate, rawAgendamentosDoDia]);
  const [hydratedDayKey, setHydratedDayKey] = useState('');
  useEffect(() => {
    let cancelled = false;
    const ids = rawAgendamentosDoDia.map(a => a.pacienteId).filter(Boolean);
    if (!completeAgendaDates.has(selectedDate)) return;
    const generation = selectionGenerationRef.current;
    setHydrationError(null);
    void hydrateAgendaPatients(ids).then(() => {
      if (!cancelled) setHydratedDayKey(dayPatientKey);
    }).catch(error => {
      console.error('Erro ao carregar pacientes do dia da Agenda:', error);
      if (!cancelled && generation === selectionGenerationRef.current) {
        setHydrationError({ key: dayPatientKey, generation });
      }
    });
    return () => { cancelled = true; };
  }, [rawAgendamentosDoDia, selectedDate, completeAgendaDates, hydrateAgendaPatients, dayPatientKey]);
  const dayReady = completeAgendaDates.has(selectedDate) && hydratedDayKey === dayPatientKey;
  const dayScope = `${user?.id || ''}|${user?.role || ''}|${user?.unidadeId || ''}|${user?.usuario || ''}|${selectedDate}|${selectionGenerationRef.current}`;
  const { rows: agendamentosDoDia, retained: retainingDaySnapshot } = useAgendaDaySnapshot(dayScope, rawAgendamentosDoDia, dayReady);
  const dayAgIds = React.useMemo(
    () => agendamentosDoDia.map((ag) => ag.id).sort(),
    [agendamentosDoDia],
  );
  const dayAgIdsKey = React.useMemo(() => dayAgIds.join(","), [dayAgIds]);

  useEffect(() => {
    setAgendaSelectedDate(selectedDate);
  }, [selectedDate, setAgendaSelectedDate]);

  const handleAgendaVisibleRangeChange = useCallback((startDate: string, endDate: string) => {
    const date = selectedDateRef.current;
    const generation = selectionGenerationRef.current;
    const request = ++rangeRequestRef.current;
    if (date >= startDate && date <= endDate) setRangeError(null);
    void loadAgendaRange(startDate, endDate, { visible: true })
      .catch(error => {
        console.error('Erro ao carregar intervalo visível da Agenda:', error);
        if (request === rangeRequestRef.current && generation === selectionGenerationRef.current &&
            selectedDateRef.current === date && date >= startDate && date <= endDate) {
          setRangeError({ date, generation });
        }
      });
  }, [loadAgendaRange]);
  const [filterUnit, setFilterUnit] = useState("all");
  useEffect(() => {
    void loadAgendaExceptions('online')
      .catch(error => console.error('Erro ao consultar pendentes online:', error));
  }, [loadAgendaExceptions]);
  const [filterProf, setFilterProf] = useState(isProfissional ? (user?.id || "all") : "all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [retornoDialogOpen, setRetornoDialogOpen] = useState(false);
  const [retornoAg, setRetornoAg] = useState<{ pacienteId: string; pacienteNome: string } | null>(null);
  const [retornoForm, setRetornoForm] = useState({ data: "", hora: "" });
  const [exames, setExames] = useState<ExameAgendado[]>([]);
  useEffect(() => {
    if (!dialogOpen) { setExames([]); }
  }, [dialogOpen]);
  const [newAg, setNewAg] = useState({
    pacienteId: "",
    profissionalId: filterProf !== "all" ? filterProf : "",
    salaId: "",
    hora: "",
    tipo: "Consulta",
    obs: "",
  });
  const [diagnosticRoomConfig, setDiagnosticRoomConfig] = useState<DiagnosticRoomConfig | null>(null);
  const [selectedDiagnosticExamId, setSelectedDiagnosticExamId] = useState("");
  const [diagnosticRoomAppointments, setDiagnosticRoomAppointments] = useState<any[]>([]);
  const [diagnosticRoomLoading, setDiagnosticRoomLoading] = useState(false);
  const [detalheOpen, setDetalheOpen] = useState(false);
  const [detalheAg, setDetalheAg] = useState<(typeof agendamentos)[0] | null>(null);

  // NOVO: rejeição com motivo
  const [rejeicaoTarget, setRejeicaoTarget] = useState<(typeof agendamentos)[0] | null>(null);
  const [rejeicaoMotivo, setRejeicaoMotivo] = useState("");

  // CANCELAMENTO com motivo obrigatório
  const [cancelTarget, setCancelTarget] = useState<(typeof agendamentos)[0] | null>(null);
  const [cancelMotivo, setCancelMotivo] = useState("");
  const [cancelLoading, setCancelLoading] = useState(false);

  // FALTA com justificativa
  const [faltaTarget, setFaltaTarget] = useState<(typeof agendamentos)[0] | null>(null);
  const [faltaTipoInicial, setFaltaTipoInicial] = useState<"justificada" | "injustificada">("injustificada");
  const [encaixeVaga, setEncaixeVaga] = useState<(typeof agendamentos)[0] | null>(null);
  const relogioBalcao = useRelogioBalcao();
  const [confirmStatusTarget, setConfirmStatusTarget] = useState<{ ag: (typeof agendamentos)[0]; status: string } | null>(null);

  // Concluir Atendimento (Master)
  const [concluirTarget, setConcluirTarget] = useState<ConcluirAtendimentoAg | null>(null);
  const [alertaMinutosEmAtendimento, setAlertaMinutosEmAtendimento] = useState<number>(60);
  const [coordenadorPodeConcluir, setCoordenadorPodeConcluir] = useState<boolean>(false);
  const [agendamentosRaw, setAgendamentosRaw] = useState<Record<string, { iniciado_em: string | null; concluido_em: string | null }>>({});
  const [cancelConfig, setCancelConfig] = useState<{
    prazo_minimo_horas: number;
    limite_cancelamentos_mes: number;
    dias_bloqueio_apos_limite: number;
    motivos: string[];
    notificar_profissional: boolean;
    liberar_vaga_automaticamente: boolean;
  }>({
    prazo_minimo_horas: 24,
    limite_cancelamentos_mes: 3,
    dias_bloqueio_apos_limite: 7,
    motivos: ['Compromisso pessoal', 'Problema de saúde', 'Falta de transporte', 'Horário incompatível', 'Outro'],
    notificar_profissional: true,
    liberar_vaga_automaticamente: true,
  });

  // Load cancel config
  React.useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase
          .from('system_config')
          .select('configuracoes')
          .eq('id', 'config_cancelamentos')
          .maybeSingle();
        if (data?.configuracoes) {
          setCancelConfig(prev => ({ ...prev, ...(data.configuracoes as any) }));
        }
      } catch {}
    })();
  }, []);

  // Load fluxo de atendimento config (alert minutes / coordinator)
  React.useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase
          .from('system_config')
          .select('configuracoes')
          .eq('id', 'default')
          .maybeSingle();
        const cfg = (data?.configuracoes as any)?.config_fluxo_atendimento;
        if (cfg) {
          if (typeof cfg.alerta_minutos_em_atendimento === 'number') setAlertaMinutosEmAtendimento(cfg.alerta_minutos_em_atendimento);
          if (typeof cfg.coordenador_pode_concluir === 'boolean') setCoordenadorPodeConcluir(cfg.coordenador_pode_concluir);
        }
      } catch {}
    })();
  }, []);

  // Load raw iniciado_em only for visible, new or changed appointments.
  // Results are merged into a per-ID cache instead of replacing the whole map.
  const rawSignatureByIdRef = React.useRef(new Map<string, string>());
  React.useEffect(() => {
    const candidates = agendamentosDoDia.filter(
      (a) => a.status === 'em_atendimento' || a.status === 'concluido',
    );
    const changedIds = candidates.flatMap((a) => {
      const signature = [
        a.status,
        (a as any).atualizadoEm,
        (a as any).atualizado_em,
        (a as any).updated_at,
      ].filter(Boolean).join('|');
      if (rawSignatureByIdRef.current.get(a.id) === signature) return [];
      rawSignatureByIdRef.current.set(a.id, signature);
      return [a.id];
    });
    if (changedIds.length === 0) return;
    let cancelled = false;
    (async () => {
      const map: Record<string, { iniciado_em: string | null; concluido_em: string | null }> = {};
      const chunk = 500;
      for (let i = 0; i < changedIds.length; i += chunk) {
        const slice = changedIds.slice(i, i + chunk);
        const { data } = await supabase
          .from('agendamentos')
          .select('id, iniciado_em, concluido_em')
          .in('id', slice);
        (data || []).forEach((r: any) => { map[r.id] = { iniciado_em: r.iniciado_em, concluido_em: r.concluido_em }; });
      }
      if (!cancelled && Object.keys(map).length > 0) {
        setAgendamentosRaw((prev) => ({ ...prev, ...map }));
      }
    })();
    return () => { cancelled = true; };
  }, [agendamentosDoDia]);

  // ── Triage records + arrival times for priority sorting ──
  const [triageMap, setTriageMap] = useState<Record<string, { risco: string; tea: boolean }>>({});
  const [arrivalMap, setArrivalMap] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    if (dayAgIds.length === 0) { setTriageMap({}); setArrivalMap({}); return; }
    (async () => {
      const [triageRes, filaRes] = await Promise.all([
        supabase
          .from("triage_records")
          .select("agendamento_id, classificacao_risco, custom_data")
          .in("agendamento_id", dayAgIds),
        supabase
          .from("fila_espera" as any)
          .select("id, hora_chegada")
          .in("id", dayAgIds),
      ]);
      if (!cancelled) {
        if (triageRes.data) {
          const m: Record<string, { risco: string; tea: boolean }> = {};
          for (const r of triageRes.data as any[]) {
            const comorb: any[] = Array.isArray(r?.custom_data?.comorbidades) ? r.custom_data.comorbidades : [];
            const tea = hasTriageTea(comorb);
            m[r.agendamento_id] = { risco: (r.classificacao_risco || "").toLowerCase(), tea };
          }
          setTriageMap(m);
        }
        if (filaRes.data) {
          const a: Record<string, string> = {};
          for (const f of filaRes.data as any[]) {
            if (f.hora_chegada) a[f.id] = f.hora_chegada;
          }
          setArrivalMap(a);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [dayAgIdsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Realtime: refletir imediatamente nova classificação de risco da triagem
  useEffect(() => {
    if (dayAgIds.length === 0) return;
    const visibleIds = new Set(dayAgIds);
    const channel = supabase
      .channel(`triage-agenda-${selectedDate}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "triage_records" },
        (payload) => {
          const row: any = (payload.new as any) || (payload.old as any);
          if (!row?.agendamento_id) return;
          if (!visibleIds.has(row.agendamento_id)) return;
          setTriageMap((prev) => {
            const comorb: any[] = Array.isArray(row?.custom_data?.comorbidades) ? row.custom_data.comorbidades : [];
            const tea = hasTriageTea(comorb);
            return {
              ...prev,
              [row.agendamento_id]: { risco: String(row.classificacao_risco || "").toLowerCase(), tea },
            };
          });
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [dayAgIdsKey, selectedDate]); // eslint-disable-line react-hooks/exhaustive-deps

  // Aba de pendentes online e agenda
  const [abaAtiva, setAbaAtiva] = useState<"agenda" | "pendentes">("agenda");

  // BUSCA na agenda
  const [searchTerm, setSearchTerm] = useState("");
  // Default only on entry/date/profile change. A manual selection wins until the scope changes.
  const statusScope=JSON.stringify([user?.id,user?.role,user?.unidadeId,selectedDate,quickPatientId||""]);
  const [statusSelection,setStatusSelection]=useState<{scope:string;value:string}|null>(null);
  const statusFilter=statusSelection?.scope===statusScope?statusSelection.value:agendaDefaultStatus(user?.role,selectedDate,todayLocalStr(),!!quickPatientId);
  const setStatusFilter=useCallback((value:string)=>setStatusSelection({scope:statusScope,value}),[statusScope]);
  useEffect(()=>setStatusSelection(prev=>prev?.scope===statusScope?prev:null),[statusScope]);
  const [turnoFilter, setTurnoFilter] = useState<string>("all");
  const [tipoFilter, setTipoFilter] = useState<string>("all");
  const deferredSearchTerm = React.useDeferredValue(searchTerm.trim().toLowerCase());

  // ── Horário atual (atualiza a cada 60s) para reordenação dinâmica da fila ──
  const [nowMinutes, setNowMinutes] = useState<number>(() => nowMinutesInBrazil());
  React.useEffect(() => {
    const id = setInterval(() => setNowMinutes(nowMinutesInBrazil()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Load turnos globais (custom block names like "Eco") into a window cache so
  // DataContext.getTurnoInfo can resolve `descricao` for the agenda blocks.
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { supabase } = await import('@/integrations/supabase/client');
        const { data } = await supabase
          .from('system_config')
          .select('configuracoes')
          .eq('id', 'default')
          .maybeSingle();
        if (cancelled) return;
        const cfg = (data?.configuracoes as any) || {};
        const turnos = cfg?.config_fluxo_atendimento?.turnos || [];
        (window as any).__turnosGlobaisCached = turnos;
      } catch {
        /* silent */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // EDIÇÃO de agendamento
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editAg, setEditAg] = useState<{
    id: string;
    tipo: string;
    data: string;
    hora: string;
    profissionalId: string;
    unidadeId: string;
    observacoes: string;
  } | null>(null);
  const canEdit = can('agenda', 'can_edit');
  const [editProceduresPending,setEditProceduresPending]=useState(false);
  const [quickProceduresPending,setQuickProceduresPending]=useState(false);

  // ── Modal de conferência de dados (Novo Agendamento + Confirmar Chegada) ──
  const [conferenciaModal, setConferenciaModal] = useState<{
    open: boolean;
    pacienteId: string;
    modo: "agendamento" | "chegada";
    agendamentoInfo?: {
      data: string;
      hora: string;
      tipo: string;
      profissionalNome: string;
      profissionalEspecialidade?: string;
      profissionalCbo?: string;
      unidadeNome?: string;
    };
    onConfirm: () => void | Promise<void>;
  }>({ open: false, pacienteId: "", modo: "agendamento", onConfirm: () => {} });

  // Pacientes já conferidos durante a sessão atual do diálogo de Novo Agendamento
  const [pacientesConferidos, setPacientesConferidos] = useState<Set<string>>(new Set());
  const [novoAgStep, setNovoAgStep] = useState<'agendamento' | 'cadastro_paciente'>('agendamento');
  const [termoInicialCadastro, setTermoInicialCadastro] = useState('');
  const [savingPacienteNovo, setSavingPacienteNovo] = useState(false);


  // Dispara o modal de conferência ASSIM que o paciente é selecionado.
  // Se o usuário cancelar a conferência ou desmarcar o checkbox, o paciente é removido da seleção.
  const handlePacienteSelecionadoNovoAg = (pacienteId: string) => {
    if (!pacienteId) {
      setNewAg((p) => ({ ...p, pacienteId: "" }));
      return;
    }
    // Atualiza imediatamente o paciente selecionado
    setNewAg((p) => ({ ...p, pacienteId }));
    void hydrateAgendaPatients([pacienteId])
      .catch(error => console.error('Erro ao consultar paciente selecionado:', error));
    // Se já foi conferido nesta sessão, não reabre o modal
    if (pacientesConferidos.has(pacienteId)) return;
    setConferenciaModal({
      open: true,
      pacienteId,
      modo: "agendamento",
      onConfirm: () => {
        setPacientesConferidos((prev) => {
          const next = new Set(prev);
          next.add(pacienteId);
          return next;
        });
      },
    });
  };

  const { isMaster, unidadesVisiveis, profissionaisVisiveis, salasVisiveis, showUnitSelector } = useUnidadeFilter();
  // isProfissional já definido no topo

  const canRetorno = isProfissional && user?.podeAgendarRetorno === true;
  const canAprovar = can('agenda', 'can_execute');
  const profissionais = profissionaisVisiveis;
  const canRegulate = !!user && ["master","recepcao","coordenador","gestao"].includes(user.role)
    && can("agenda","can_view") && can("agenda","can_create");
  const scopeAllowed = (scope: RegulationScope) => canRegulate && isValidSearchHorizon(scope.days)
    && (isGlobalAdmin || (!!user?.unidadeId && scope.unitId === user.unidadeId))
    && unidadesVisiveis.some(u=>u.id === scope.unitId)
    && ["Fisioterapia","Fonoaudiologia"].includes(scope.specialty)
    && profissionais.some(p=>p.id===scope.professionalId && strictSpecialtyOf(p.profissao)===scope.specialty
      && (p.unidadeId===scope.unitId || disponibilidades.some(d=>d.profissionalId===p.id && d.unidadeId===scope.unitId)));
  const regulation = requested && !!requested.candidates?.length && scopeAllowed(requested) && (!requested.requestId || can("fila","can_view")) ? requested : undefined;
  const scopeAllowedManual = (scope: ManualAvailabilityScope) => canRegulate && isValidSearchHorizon(scope.days)
    && (isGlobalAdmin || (!!user?.unidadeId && scope.unitId === user.unidadeId))
    && unidadesVisiveis.some(u=>u.id === scope.unitId)
    && Array.isArray(scope.candidates) && scope.candidates.length === 0
    && profissionais.some(p=>p.id===scope.professionalId && strictSpecialtyOf(p.profissao)===scope.specialty
      && (p.unidadeId===scope.unitId || disponibilidades.some(d=>d.profissionalId===p.id && d.unidadeId===scope.unitId)));
  // Navegações antigas com fila vazia também podem abrir a busca manual, sem vincular solicitação.
  const emptyQueueScope: ManualAvailabilityScope | undefined = requested && Array.isArray(requested.candidates) && requested.candidates.length === 0
    ? { professionalId: requested.professionalId, unitId: requested.unitId, specialty: requested.specialty, days: requested.days as 7 | 15 | 30, candidates: [] }
    : undefined;
  const manualCandidate = requestedManual || emptyQueueScope;
  const manualScope = manualCandidate && scopeAllowedManual(manualCandidate) ? manualCandidate : undefined;
  const searchScope = regulation || manualScope;
  const dismissRegulation = () => navigate(location.pathname + location.search, { replace:true, state:null });


  const normalizeString = (str: string) => {
    return str
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  };

  const [novoAgProfOpen, setNovoAgProfOpen] = useState(false);
  const profissionaisAgrupadosNovoAg = React.useMemo(() => Object.entries(
    [...profissionais]
      .sort((a, b) => a.nome.localeCompare(b.nome))
      .reduce((acc, p) => {
        const cat = p.profissao || p.cargo || "Outros";
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(p);
        return acc;
      }, {} as Record<string, typeof profissionais>)
  ), [profissionais]);

  // NOVO: agendamentos online pendentes de aprovação
  const agendamentosPendentesOnline = React.useMemo(() => {
    return agendamentos
      .filter((a) => {
        if (a.origem !== "online" || a.status !== "pendente") return false;
        if (user?.unidadeId && user?.usuario !== 'admin.sms' && a.unidadeId !== user.unidadeId) return false;
        return true;
      })
      .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  }, [agendamentos, user]);
  useEffect(() => {
    const ids = agendamentosPendentesOnline.map(a => a.pacienteId).filter(Boolean);
    if (ids.length) void hydrateAgendaPatients(ids)
      .catch(error => console.error('Erro ao carregar pacientes pendentes online:', error));
  }, [agendamentosPendentesOnline, hydrateAgendaPatients]);

  const blockedForDate = React.useMemo(() => {
    return bloqueios.filter((b) => selectedDate >= b.dataInicio && selectedDate <= b.dataFim && b.diaInteiro);
  }, [selectedDate, bloqueios]);

  const weekendInfo = React.useMemo(() => {
    const dayOfWeek = isoDayOfWeek(selectedDate);
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    if (!isWeekend) return { isWeekend: false, hasAvailability: true };
    const hasAvailability = disponibilidades.some(
      (d) => d.diasSemana.includes(dayOfWeek) && selectedDate >= d.dataInicio && selectedDate <= d.dataFim,
    );
    return { isWeekend, hasAvailability };
  }, [selectedDate, disponibilidades]);

  const selectedProfUnit = regulatedBooking?.unitId || (manualBookingScope?.professionalId === newAg.profissionalId ? manualBookingScope.unitId : "") || profissionais.find((p) => p.id === newAg.profissionalId)?.unidadeId || "";
  const selectedDiagnosticRoom = salas.find((s) => s.id === newAg.salaId);
  const diagnosticUnitId = selectedDiagnosticRoom?.unidadeId || selectedProfUnit;
  useEffect(() => {
    let cancelled = false;
    setDiagnosticRoomConfig(null);
    setSelectedDiagnosticExamId("");
    setDiagnosticRoomAppointments([]);
    if (!dialogOpen || !newAg.salaId || !diagnosticUnitId) return;
    const loadDiagnosticRoom = async () => {
      setDiagnosticRoomLoading(true);
      try {
        const { data: unitRow, error: unitError } = await (supabase as any).from("unidades").select("custom_data").eq("id", diagnosticUnitId).maybeSingle();
        if (unitError) throw unitError;
        const config = getDiagnosticRoomConfig(unitRow?.custom_data, newAg.salaId);
        if (cancelled) return;
        setDiagnosticRoomConfig(config);
        setSelectedDiagnosticExamId(config?.exames[0]?.id || "");
        setNewAg((prev) => ({ ...prev, tipo: config ? "Exame" : (prev.tipo === "Exame" ? "Consulta" : prev.tipo), hora: "" }));
        if (!config) return;
        const { data: appointments, error: appointmentsError } = await (supabase as any).from("agendamentos")
          .select("id,hora,status,custom_data").eq("unidade_id", diagnosticUnitId)
          .eq("sala_id", newAg.salaId).eq("data", selectedDate);
        if (appointmentsError) throw appointmentsError;
        if (!cancelled) setDiagnosticRoomAppointments(appointments || []);
      } catch (error) {
        if (!cancelled) toast.error("Não foi possível carregar a agenda do aparelho.");
      } finally {
        if (!cancelled) setDiagnosticRoomLoading(false);
      }
    };
    void loadDiagnosticRoom();
    return () => { cancelled = true; };
  }, [dialogOpen, newAg.salaId, diagnosticUnitId, selectedDate]);
  const selectedDiagnosticExam = useMemo<DiagnosticExamConfig | null>(
    () => diagnosticRoomConfig?.exames.find(exam => exam.id === selectedDiagnosticExamId) || null,
    [diagnosticRoomConfig, selectedDiagnosticExamId],
  );
  const diagnosticSlots = useMemo(
    () => diagnosticRoomConfig && selectedDiagnosticExam ? getAvailableDiagnosticSlots({ ...diagnosticRoomConfig, duracaoSlot: selectedDiagnosticExam.duracaoSlot }, diagnosticRoomAppointments) : [],
    [diagnosticRoomConfig, selectedDiagnosticExam, diagnosticRoomAppointments],
  );
  const isDiagnosticBooking = !!diagnosticRoomConfig;


  const newAgTurnoInfo = React.useMemo(() => {
    if (!newAg.profissionalId || !selectedProfUnit) return [];
    return getTurnoInfo(newAg.profissionalId, selectedProfUnit, selectedDate);
  }, [newAg.profissionalId, selectedProfUnit, selectedDate, getTurnoInfo, completeAgendaDates]);

  const isTurnoMode = newAgTurnoInfo.length > 0;

  const newAgSlots = React.useMemo(() => {
    if (!completeAgendaDates.has(selectedDate)) return [];
    if (!newAg.profissionalId) return [];
    if (!selectedProfUnit) return [];
    return getAvailableSlots(newAg.profissionalId, selectedProfUnit, selectedDate, false, null);
  }, [newAg.profissionalId, selectedProfUnit, selectedDate, getAvailableSlots, completeAgendaDates]);

  const newAgAvailableTurnWindows = React.useMemo(
    () => newAgTurnoInfo.filter((turn) => turn.vagasLivresInternas > 0),
    [newAgTurnoInfo],
  );
  const newAgHasFreeTurn = newAgAvailableTurnWindows.length > 0;
  // A Agenda interna segue exclusivamente a disponibilidade cadastrada.
  // Não há antecedência mínima para Novo Agendamento nem para edição.
  // Horário livre: a equipe pode escolher ou digitar qualquer horário válido.
  // Bloqueios institucionais e capacidade são conferidos ao salvar.
  const newAgTimeAllowed = /^([01]\d|2[0-3]):[0-5]\d$/.test((newAg.hora || "").slice(0, 5));

  // Clear selected hora when it's no longer in available slots (skip for master — they can type any time)
  React.useEffect(() => {
    // In shift mode, keep manual input visible even while invalid so the user
    // can correct it and see why it cannot be booked; validation blocks save.
    // Horário livre: não limpar o horário digitado/selecionado.
  }, [newAgSlots, newAg.hora, isMaster, isTurnoMode, newAgHasFreeTurn, newAgAvailableTurnWindows, newAgTurnoInfo]);

  const retornoAvailableDates = React.useMemo(() => {
    if (!user || !retornoDialogOpen) return [];
    return getAvailableDates(user.id, user.unidadeId);
  }, [user, retornoDialogOpen, getAvailableDates, completeAgendaDates]);

  const retornoAvailableSlots = React.useMemo(() => {
    if (!user || !retornoForm.data) return [];
    return getAvailableSlots(user.id, user.unidadeId, retornoForm.data);
  }, [user, retornoForm.data, getAvailableSlots]);


  const [queueMode,setQueueMode]=useState<QueueViewMode>("all");
  const queueToday=selectedDate===todayLocalStr();
  const queueScope=JSON.stringify([user?.id,user?.role,user?.unidadeId,isGlobalAdmin,selectedDate,filterUnit,filterProf]);
  useEffect(()=>setQueueMode("all"),[queueScope]);
  const queueWaiting=useMemo(()=>queueToday&&user?agendamentosDoDia.filter(ag=>WAITING_AGENDA_STATUSES.has(String(ag.status||"").toLowerCase())&&(filterUnit==="all"||ag.unidadeId===filterUnit)&&(filterProf==="all"||ag.profissionalId===filterProf)&&(!isProfissional||ag.profissionalId===user.id)&&(user.usuario==="admin.sms"||!!user.unidadeId&&ag.unidadeId===user.unidadeId)):[],[agendamentosDoDia,queueToday,user,filterUnit,filterProf,isProfissional]);
  const queueMetadata=useQueueViewMetadata(queueWaiting.map(ag=>({id:ag.id,patientId:ag.pacienteId,unitId:ag.unidadeId})),queueScope,queueToday&&!!user&&can("agenda","can_view"),triageMap);
  const queueWaitingIds=useMemo(()=>new Set(queueWaiting.map(a=>a.id)),[queueWaiting]);
  const liveArrival=useMemo(()=>new Map(fila.map(f=>[f.id,f])),[fila]);
  const queueInfoById=useMemo(()=>{
    const map=new Map<string,QueueViewInfo>();
    for(const ag of queueWaiting){const m=queueMetadata.map.get(ag.id),pac=pacienteById.get(ag.pacienteId),f=liveArrival.get(ag.id);
      const chegada=f?.pacienteId===ag.pacienteId&&f.unidadeId===ag.unidadeId?f.horaChegada:undefined;
      map.set(ag.id,{waiting:true,patient:mergeQueuePatient(m?.patient,pac),patientKnown:!!pac||!!m?.patientKnown,
        risk:clinicalRiskWeight(triageMap[ag.id]?.risco)<clinicalRiskWeight(m?.risk)?triageMap[ag.id]?.risco:m?.risk,
        tea:!!m?.tea||!!triageMap[ag.id]?.tea,arrival:chegada||arrivalMap[ag.id],known:queueMetadata.complete&&!!m?.known});}
    return map;
  },[queueWaiting,queueMetadata,pacienteById,triageMap,liveArrival,arrivalMap]);
  const queueInfo=useCallback((ag:(typeof agendamentosDoDia)[number]):QueueViewInfo=>queueInfoById.get(ag.id)||{waiting:false,patientKnown:false,known:false},[queueInfoById]);
  // Precompute once from the same scoped metadata for list, filters and positions.
  const agendaQueueKeys = useMemo(() => new Map(queueWaiting.map(ag =>
    [ag.id, queueViewEntry(queueInfo(ag))] as const)), [queueWaiting, queueInfo]);

  const filtered = useMemo(() => {
    // Status que indicam atendimento finalizado/encerrado (vão para o final do grupo)
    const CONCLUIDO_STATUSES = new Set([
      "concluido", "finalizado", "atendido", "atendimento_encerrado", "prontuario_finalizado",
    ]);

    // Converte "HH:MM" → minutos
    const horaToMin = (h: string): number => {
      if (!h || typeof h !== "string") return 0;
      const [hh, mm] = h.split(":").map((n) => parseInt(n, 10));
      return (hh || 0) * 60 + (mm || 0);
    };

    // Só aplica reordenação dinâmica por horário no DIA DE HOJE.
    const isToday = selectedDate === todayLocalStr();

    // ── TURNOS ──
    // Apenas dois blocos: manhã (< 12:00) e tarde (≥ 12:00). Noite cai junto da tarde.
    const getTurno = (ag: any): 0 | 1 => (horaToMin(ag.hora) < 12 * 60 ? 0 : 1);

    // O bloco da tarde só assume o topo quando entrar de fato o turno da tarde
    // (usa o menor horário ≥ 12:00 configurado no dia, ou 13:30 como fallback).
    const TARDE_INICIO_PADRAO_MIN = 13 * 60 + 30;
    const tardeInicioConfigurado = agendamentosDoDia.reduce((menor, ag) => {
      if (filterUnit !== "all" && ag.unidadeId !== filterUnit) return menor;
      if (filterProf !== "all" && ag.profissionalId !== filterProf) return menor;
      if (isProfissional && user && ag.profissionalId !== user.id) return menor;
      if (user?.unidadeId && user?.usuario !== 'admin.sms' && ag.unidadeId !== user.unidadeId) return menor;
      const min = horaToMin(ag.hora);
      return min >= 12 * 60 ? Math.min(menor, min) : menor;
    }, Number.POSITIVE_INFINITY);
    const TARDE_INICIO_MIN = Number.isFinite(tardeInicioConfigurado) ? tardeInicioConfigurado : TARDE_INICIO_PADRAO_MIN;

    // Quando hoje e já é a tarde, inverte: tarde sobe (0), manhã desce (1).
    const tardeAtiva = isToday && nowMinutes >= TARDE_INICIO_MIN;
    const getTurnoSortGroup = (ag: any): number => {
      const t = getTurno(ag);
      if (!isToday) return t;
      if (tardeAtiva) return t === 1 ? 0 : 1;
      return t;
    };

    const isConcluido = (ag: any): boolean => {
      const status = String(ag.status || "").toLowerCase();
      return CONCLUIDO_STATUSES.has(status);
    };

    // "Apto p/ Atendimento" — sobe ao topo dentro do grupo
    const isApto = (ag: any): boolean => {
      return String(ag.status || "").toLowerCase() === "apto_atendimento";
    };

    const base = agendamentosDoDia
      .filter((a) => {
        if (quickPatientId && a.pacienteId !== quickPatientId) return false;
        if (filterUnit !== "all" && a.unidadeId !== filterUnit) return false;
        if (filterProf !== "all" && a.profissionalId !== filterProf) return false;
        if (isProfissional && user) {
          if (a.profissionalId !== user.id) return false;
        }
        // Universal unit isolation: any user with unidadeId only sees their unit (except admin.sms)
        if (user?.unidadeId && user?.usuario !== 'admin.sms' && a.unidadeId !== user.unidadeId) return false;
        return true;
      });

    // Chaves calculadas uma vez; somente a precedência administrativa muda.
    const sortKeys = new Map<string, {
      turno: number;
      concluido: number;
      chegou: number;
      risco: number;
      prioridade: ReturnType<typeof legalPriorityKey>;
      apto: number;
      chegada: number;
      hora: string;
    }>();
    for (const ag of base) {
      const pac = pacienteById.get(ag.pacienteId);
      const status = String(ag.status || "").toLowerCase();
      const chegou = ["confirmado_chegada", "chegada_confirmada", "aguardando_triagem", "triagem_concluida", "aguardando_enfermagem", "aguardando_atendimento", "apto_atendimento", "chamado", "em_atendimento"].includes(status);
      sortKeys.set(ag.id, {
        turno: getTurnoSortGroup(ag),
        concluido: isConcluido(ag) ? 1 : 0,
        chegou: isToday && !chegou ? 1 : 0,
        risco: agendaQueueKeys.get(ag.id)?.risk ?? clinicalRiskWeight(triageMap[ag.id]?.risco),
        prioridade: agendaQueueKeys.get(ag.id)?.legal ?? legalPriorityKey(pac, !!triageMap[ag.id]?.tea),
        apto: isApto(ag) ? 0 : 1,
        chegada: agendaQueueKeys.get(ag.id)?.arrival ?? arrivalSeconds(arrivalMap[ag.id]) ?? Infinity,
        hora: String(ag.hora || ""),
      });
    }

    base.sort((a, b) => {
        const keyA = sortKeys.get(a.id);
        const keyB = sortKeys.get(b.id);
        if (!keyA || !keyB) return 0;
        // Concluídos vão para o fim; quem ainda não chegou não disputa a fila.
        if (keyA.concluido !== keyB.concluido) return keyA.concluido - keyB.concluido;
        if (keyA.chegou !== keyB.chegou) return keyA.chegou - keyB.chegou;

        // Agendamentos sem chegada mantêm os turnos; pacientes presentes
        // respeitam a prioridade da Agenda mesmo entre turnos diferentes.
        if ((!isToday || keyA.chegou === 1) && keyA.turno !== keyB.turno) return keyA.turno - keyB.turno;

        // Emergências primeiro; demais riscos respeitam o grupo legal.
        const prioridade = compareAgendaClinicalAndLegalPriority(keyA.risco, keyA.prioridade, keyB.risco, keyB.prioridade);
        if (prioridade) return prioridade;

        // Status da fila — apto_atendimento sobe frente aos que aguardam triagem
        if (keyA.apto !== keyB.apto) return keyA.apto - keyB.apto;

        // 7. Desempate final — ordem real de chegada (fallback: hora agendada)
        return keyA.chegada-keyB.chegada || keyA.hora.localeCompare(keyB.hora) || a.id.localeCompare(b.id);
      });

    let result = base;

    if (deferredSearchTerm) {
      result = result.filter((a) => {
        const pac = pacienteById.get(a.pacienteId);
        const nome = resolvePaciente(a.pacienteId, a.pacienteNome).toLowerCase();
        const cpf = pac?.cpf?.toLowerCase() || "";
        const cns = pac?.cns?.toLowerCase() || "";
        return nome.includes(deferredSearchTerm) || cpf.includes(deferredSearchTerm) || cns.includes(deferredSearchTerm);
      });
    }

    if (statusFilter !== "all") {
      const allowed = STATUS_FILTER_GROUPS[statusFilter] || [statusFilter];
      const todayStr = todayLocalStr();
      result = result.filter((a) => allowed.includes(getDisplayStatus(a, todayStr)));
    }

    if (tipoFilter !== "all") {
      result = result.filter((a) => (a.tipo || "") === tipoFilter);
    }

    if (turnoFilter !== "all") {
      result = result.filter((a) => {
        const h = parseInt(String(a.hora || "").slice(0, 2), 10);
        if (isNaN(h)) return false;
        const t = h < 12 ? "manha" : h < 18 ? "tarde" : "noite";
        return t === turnoFilter;
      });
    }

    // Regra centralizada: Se não estiver buscando por nome/CPF/CNS nem filtrando por status específico,
    // a lista principal deve omitir agendamentos que não ocupam vaga (cancelados/faltas)
    // APENAS para datas futuras ou hoje. Para datas passadas, mostramos tudo o que aconteceu.
    if (!quickPatientId && !deferredSearchTerm && statusFilter === "all" && selectedDate >= todayLocalStr()) {
      result = result.filter((a) => statusOcupaVaga(a.status));
    }

    return result;


  }, [agendamentosDoDia, selectedDate, filterUnit, filterProf, isProfissional, user, deferredSearchTerm, statusFilter, tipoFilter, turnoFilter, pacienteById, triageMap, arrivalMap, nowMinutes, resolvePaciente, quickPatientId, agendaQueueKeys, queueInfoById]);

  const queueStatusCompatible=statusFilter==="all"||(STATUS_FILTER_GROUPS[statusFilter]||[statusFilter]).some(s=>WAITING_AGENDA_STATUSES.has(s));
  useEffect(()=>{if(!queueStatusCompatible)setQueueMode("all");},[queueStatusCompatible]);
  const activeQueueMode=queueToday&&queueMetadata.complete&&queueStatusCompatible?queueMode:"all";
  const queueView=useMemo(()=>buildQueueView(filtered,queueInfo,activeQueueMode),[filtered,queueInfo,activeQueueMode]);
  const queueUrgency=useMemo(()=>buildQueueView(queueWaiting,queueInfo,"all").counts,[queueWaiting,queueInfo]);
  // Priority is a subset of the already ordered list, not a second risk-first sort.
  const visibleAgenda=useMemo(()=>{
    if(activeQueueMode==="all")return filtered;
    if(activeQueueMode!=="priority")return queueView.items;
    const ids=new Set(queueView.items.map(ag=>ag.id));
    return filtered.filter(ag=>ids.has(ag.id));
  },[activeQueueMode,filtered,queueView.items]);
  const positionsReady=queueToday&&dayReady&&!retainingDaySnapshot&&queueMetadata.complete&&!!user&&can("agenda","can_view");
  const queuePositions=useMemo(()=>{
    // Keep the shared helper's eligibility, unit/professional scope, totals and
    // incomplete-data flags; only project the Agenda's own ordering onto numbers.
    const positions=buildAgendaQueuePositions(queueWaiting,queueInfo,positionsReady,selectedDate);
    const groups=new Map<string,typeof queueWaiting>();
    const seen=new Set<string>();
    for(const ag of queueWaiting){
      if(!positions.has(ag.id)||seen.has(ag.id))continue;
      seen.add(ag.id);
      const scope=JSON.stringify([ag.unidadeId,ag.profissionalId,ag.data]);
      const group=groups.get(scope)||[];
      group.push(ag);
      groups.set(scope,group);
    }
    for(const group of groups.values()){
      group.sort((a,b)=>{
        const ka=agendaQueueKeys.get(a.id)!,kb=agendaQueueKeys.get(b.id)!;
        return compareAgendaClinicalAndLegalPriority(ka.risk,ka.legal,kb.risk,kb.legal)
          ||Number(String(b.status).toLowerCase()==="apto_atendimento")-Number(String(a.status).toLowerCase()==="apto_atendimento")
          ||(ka.arrival??Infinity)-(kb.arrival??Infinity)
          ||String(a.hora||"").localeCompare(String(b.hora||""))||a.id.localeCompare(b.id);
      });
      let ready=0;
      group.forEach((ag,index)=>{
        const position=positions.get(ag.id)!;
        positions.set(ag.id,{...position,present:index+1,ready:position.ready===null?null:++ready});
      });
    }
    return positions;
  },[queueWaiting,queueInfo,positionsReady,selectedDate,agendaQueueKeys]);

  const filteredPacienteKey = React.useMemo(
    () => [...new Set(filtered.map((f) => f.pacienteId))].sort().join(","),
    [filtered],
  );
  const requestedDayListState = getAgendaDayListState(
    selectedDate, completeAgendaDates, hydratedDayKey, dayPatientKey,
    rangeError, hydrationError, selectionGenerationRef.current, filtered.length,
  );
  const dayListState = retainingDaySnapshot && requestedDayListState === 'loading'
    ? (filtered.length ? 'results' : 'empty') : requestedDayListState;

  const canPrintFilteredList = requestedDayListState !== 'loading' && requestedDayListState !== 'error'
    && deferredSearchTerm === searchTerm.trim().toLowerCase();
  const handleImprimirLista = React.useCallback(() => {
    if (!canPrintFilteredList) return;
    const unitId = isGlobalAdmin ? filterUnit : user?.unidadeId || filterUnit;
    const professionalId = isProfissional ? user?.id : filterProf;
    const unitLabel = unitId === "all" ? "Todas as unidades"
      : unidadesVisiveis.find(unit => unit.id === unitId)?.nome || "Unidade atual";
    const professionalLabel = professionalId === "all" ? "Todos os profissionais"
      : (isProfissional ? user?.nome : profissionais.find(professional => professional.id === professionalId)?.nome)
        || filtered.find(appointment => appointment.profissionalId === professionalId)?.profissionalNome || "Profissional selecionado";

    void openPrintDocument("Lista de Agendamentos", buildAgendaListPrint(filtered, pacienteById, resolvePaciente), escapeAgendaPrintMeta({
      Data: selectedDate.split("-").reverse().join("/"),
      Unidade: unitLabel,
      Profissional: professionalLabel,
      Turno: TURNO_FILTER_OPTIONS.find(option => option.value === turnoFilter)?.label || turnoFilter,
      Tipo: TIPO_FILTER_OPTIONS.find(option => option.value === tipoFilter)?.label || tipoFilter,
      Status: STATUS_FILTER_OPTIONS.find(option => option.value === statusFilter)?.label || statusFilter,
      Busca: [agendaSearchPatient?.nome, deferredSearchTerm ? searchTerm.trim() : ""].filter(Boolean).join(" · ") || "Sem busca",
      Total: String(filtered.length),
    }));
  }, [canPrintFilteredList, isGlobalAdmin, filterUnit, user, isProfissional, filterProf, unidadesVisiveis,
    profissionais, filtered, pacienteById, resolvePaciente, selectedDate, turnoFilter, tipoFilter, statusFilter, deferredSearchTerm, searchTerm, agendaSearchPatient?.nome]);

  // Contadores por grupo de status (respeita data/unidade/profissional/busca, ignora status)
  const statusCounts = React.useMemo(() => {
    const base = agendamentosDoDia.filter((a) => {
      if (quickPatientId && a.pacienteId !== quickPatientId) return false;
      if (filterUnit !== "all" && a.unidadeId !== filterUnit) return false;
      if (filterProf !== "all" && a.profissionalId !== filterProf) return false;
      if (isProfissional && a.profissionalId !== user?.id) return false;
      if (user?.unidadeId && user?.usuario !== 'admin.sms' && a.unidadeId !== user.unidadeId) return false;
      if (deferredSearchTerm) {
        const pac = pacienteById.get(a.pacienteId);
        const nome = resolvePaciente(a.pacienteId, a.pacienteNome).toLowerCase();
        const cpf = pac?.cpf?.toLowerCase() || "";
        const cns = pac?.cns?.toLowerCase() || "";
        if (!nome.includes(deferredSearchTerm) && !cpf.includes(deferredSearchTerm) && !cns.includes(deferredSearchTerm)) return false;
      }
      return true;
    });

    let total = 0;
    const byGroup: Record<string, number> = Object.fromEntries(
      Object.keys(STATUS_FILTER_GROUPS).map((key) => [key, 0]),
    );
    const todayStr = todayLocalStr();
    for (const ag of base) {
      if (quickPatientId || selectedDate < todayStr || statusOcupaVaga(ag.status)) total += 1;
      const displayStatus = getDisplayStatus(ag, todayStr);
      for (const [key, allowed] of Object.entries(STATUS_FILTER_GROUPS)) {
        if (allowed.includes(displayStatus)) byGroup[key] += 1;
      }
    }
    
    // O total exibido nos chips rápidos deve ser o total de ativos que ocupam vaga
    return { total, byGroup };

  }, [agendamentosDoDia, selectedDate, filterUnit, filterProf, isProfissional, user, deferredSearchTerm, pacienteById, resolvePaciente, quickPatientId]);


  const runningForProfessional=useMemo(()=>isProfissional&&queueToday&&user?agendamentosDoDia.filter(a=>a.profissionalId===user.id&&(!user.unidadeId||a.unidadeId===user.unidadeId)&&String(a.status||"").toLowerCase()==="em_atendimento").length:0,[agendamentosDoDia,isProfissional,queueToday,user]);

  // (primeiro item da manhã que ainda não foi concluído).
  const idxPendentesManha = React.useMemo(() => {
    const isToday = selectedDate === todayLocalStr();
    const TARDE_INICIO_PADRAO_MIN = 13 * 60 + 30;
    const tardeInicio = agendamentosDoDia.reduce((menor, ag) => {
      const [hh, mm] = (ag.hora || "").split(":").map((n) => parseInt(n, 10));
      const min = (hh || 0) * 60 + (mm || 0);
      return min >= 12 * 60 ? Math.min(menor, min) : menor;
    }, Number.POSITIVE_INFINITY);
    const tardeInicioMin = Number.isFinite(tardeInicio) ? tardeInicio : TARDE_INICIO_PADRAO_MIN;
    if (!isToday || nowMinutes < tardeInicioMin) return -1;
    const CONCLUIDO = new Set(["concluido", "finalizado", "atendido", "atendimento_encerrado", "prontuario_finalizado"]);
    return filtered.findIndex((ag) => {
      const [hh, mm] = (ag.hora || "").split(":").map((n) => parseInt(n, 10));
      const min = (hh || 0) * 60 + (mm || 0);
      const isManha = min < 12 * 60;
      const concluido = CONCLUIDO.has(String(ag.status || "").toLowerCase());
      return isManha && !concluido;
    });
  }, [filtered, agendamentosDoDia, selectedDate, nowMinutes]);

  React.useEffect(() => {
    const pacienteIds = filteredPacienteKey.split(",").filter(Boolean);
    if (pacienteIds.length === 0) {
      setLastProntuarios({});
      return;
    }
    let cancelled = false;
    const loadLast = async () => {
      const results: typeof lastProntuarios = {};
      let query = (supabase as any)
        .from("prontuarios")
        .select("paciente_id,data_atendimento,profissional_id,profissional_nome,procedimentos_texto,queixa_principal")
        .in("paciente_id", pacienteIds)
        .order("data_atendimento", { ascending: false });
      // For professionals, show only their own last records
      if (isProfissional && user?.id) {
        query = query.eq("profissional_id", user.id);
      }
      query = query.limit(pacienteIds.length * 2);
      const { data } = await query;
      if (!cancelled && data) {
        for (const row of data) {
          if (!results[row.paciente_id]) {
            results[row.paciente_id] = {
              data: row.data_atendimento,
              profissional: row.profissional_nome,
              procedimentos: row.procedimentos_texto || "",
              queixa: row.queixa_principal || "",
              tipo: "",
            };
          }
        }
        setLastProntuarios(results);
      }
    };
    loadLast();
    return () => { cancelled = true; };
  }, [filteredPacienteKey]); // eslint-disable-line

  const changeDate = (days: number) => {
    selectAgendaDate(addDaysToDateStr(selectedDateRef.current, days));
  };

  const syncToGoogleCalendar = async (ag: {
    pacienteNome: string;
    profissionalNome: string;
    data: string;
    hora: string;
    tipo: string;
    unidadeId: string;
    pacienteId?: string;
  }) => {
    if (!configuracoes.googleCalendar.conectado || !configuracoes.googleCalendar.criarEvento) return null;
    try {
      const unidade = unidades.find((u) => u.id === ag.unidadeId);
      const paciente = pacientes.find((p) => p.nome === ag.pacienteNome || p.id === ag.pacienteId);
      const startDateTime = `${ag.data}T${ag.hora}:00`;
      const [h, m] = ag.hora.split(":").map(Number);
      const endH = m + 30 >= 60 ? h + 1 : h;
      const endM = (m + 30) % 60;
      const endDateTime = `${ag.data}T${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}:00`;
      const description = [
        `Paciente: ${ag.pacienteNome}`,
        paciente?.telefone ? `Telefone: ${paciente.telefone}` : "",
        paciente?.email ? `E-mail: ${paciente.email}` : "",
        `Profissional: ${ag.profissionalNome}`,
        `Tipo: ${ag.tipo}`,
        unidade ? `Unidade: ${unidade.nome}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      const attendees = paciente?.email ? [{ email: paciente.email }] : undefined;
      const result = await gcal.createEvent({
        summary: `${ag.tipo} - ${ag.pacienteNome}`,
        description,
        start: { dateTime: startDateTime, timeZone: "America/Belem" },
        end: { dateTime: endDateTime, timeZone: "America/Belem" },
        attendees,
      });
      return result?.eventId || null;
    } catch (err) {
      console.error("Google Calendar sync failed:", err);
      return null;
    }
  };

  // PERF: anti double-click locks for create / retorno / edit buttons
  const createLock = useActionLock();
  const retornoLock = useActionLock();
  const editLock = useActionLock();

  const handleCreate = async () => {
    // Validações rápidas
    if (!newAg.pacienteId || !newAg.profissionalId || !newAg.hora) {
      toast.error("Preencha paciente, profissional e horário.");
      return;
    }
    if (!newAgTimeAllowed) {
      toast.error("Informe um horário válido (HH:MM).");
      return;
    }
    if (isDiagnosticBooking && (!selectedDiagnosticExam || !diagnosticSlots.includes(newAg.hora) || diagnosticRoomLoading)) {
      toast.error("Selecione um horário livre do aparelho diagnóstico.");
      return;
    }
    // Conferência obrigatória do paciente antes do agendamento
    if (!pacientesConferidos.has(newAg.pacienteId)) {
      toast.error("Confira os dados do paciente antes de agendar.");
      const profSel = profissionais.find((p) => p.id === newAg.profissionalId);
      const unidSel = unidades.find((u) => u.id === selectedProfUnit);
      setConferenciaModal({
        open: true,
        pacienteId: newAg.pacienteId,
        modo: "agendamento",
        agendamentoInfo: {
          data: selectedDate,
          hora: newAg.hora,
          tipo: isDiagnosticBooking ? "exame" : newAg.tipo,
          profissionalNome: profSel?.nome || "",
          profissionalEspecialidade: (profSel as any)?.especialidade || (profSel as any)?.profissao || "",
          profissionalCbo: (profSel as any)?.custom_data?.cbo || "",
          unidadeNome: unidSel?.nomeExibicao || unidSel?.nome || "",
        },
        onConfirm: () => {
          setPacientesConferidos((prev) => {
            const next = new Set(prev);
            next.add(newAg.pacienteId);
            return next;
          });
          void executarCreate().catch((e) => toast.error(e?.message || "Erro ao criar agendamento."));
        },
      });
      return;
    }
    try {
      await executarCreate();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao criar agendamento.");
    }
  };

  const executarCreate = async () => {
    if (!isGlobalAdmin && (!user?.unidadeId || selectedProfUnit !== user.unidadeId)) {
      toast.error("Agendamento fora da unidade autorizada.");
      return;
    }
    try {
      await loadAgendaRange(selectedDate, selectedDate);
    } catch {
      toast.error('Não foi possível verificar a ocupação desta data. Tente novamente.');
      return;
    }
    let pac;
    try {
      pac = (await hydrateAgendaPatients([newAg.pacienteId]))[0] || pacientes.find((p) => p.id === newAg.pacienteId);
    } catch {
      toast.error('Não foi possível consultar os dados do paciente. Tente novamente.');
      return;
    }
    const prof = profissionais.find((p) => p.id === newAg.profissionalId);
    if (regulatedBooking) {
      const target = regulatedBooking;
      if (!scopeAllowed(target) || isDiagnosticBooking || target.professionalId !== newAg.profissionalId
        || target.date !== selectedDate || target.time !== newAg.hora || (target.requestId && (!can("fila","can_view") || target.patientId !== newAg.pacienteId))
        || (newAg.salaId && selectedDiagnosticRoom?.unidadeId !== target.unitId)) {
        toast.error("Os dados mudaram. Selecione novamente a vaga no cockpit.");
        return;
      }
      try {
        const fresh = await readRegulationCapacity(target, target.requestId);
        if (!containsEvaluationSlot(fresh.offers,target.date,target.time)
          || (target.requestId && fresh.patientId !== newAg.pacienteId)) throw new Error();
      } catch { toast.error("A vaga ou a demanda mudou. Consulte o cockpit novamente."); return; }
    }
    if (isDiagnosticBooking && selectedDiagnosticRoom?.unidadeId !== prof?.unidadeId) {
      toast.error("O responsável selecionado deve pertencer à mesma unidade do aparelho.");
      return;
    }

    if (!pac && newAg.pacienteId) {
      const { data, error } = await (supabase as any)
        .from("pacientes")
        .select("id, nome, telefone, email")
        .eq("id", newAg.pacienteId)
        .maybeSingle();

      if (error || !data) {
        toast.error("Paciente selecionado não foi encontrado no banco.");
        return;
      }

      pac = {
        id: data.id,
        nome: data.nome,
        telefone: data.telefone || "",
        email: data.email || "",
      } as typeof pac;
    }

    // Bloqueio por excesso de faltas — respeitando exceção administrativa (TFD/Ordem Judicial)
    try {
      const isento = isPacienteIsentoBloqueio(pac);
      if (isento) {
        toast.info("Paciente possui exceção administrativa (TFD/Ordem Judicial). Agendamento permitido.");
      } else {
        const bloqueado = await isPacienteBloqueadoParaProfissional(newAg.pacienteId, newAg.profissionalId);
        if (bloqueado) {
          toast.error("Paciente bloqueado por faltas injustificadas para este profissional. Regularize na página de Pacientes Faltosos com o responsável da unidade.");
          return;
        }
      }
    } catch {
      toast.error("Não foi possível verificar o bloqueio por faltas. Tente novamente antes de agendar.");
      return;
    }

    if (!pac || !prof || !newAg.hora) return;
    let carencyOverrideReason = "";
    try {
      const { data, error } = await (supabase as any).rpc("check_patient_profession_careness", {
        p_patient_id: pac.id, p_professional_id: prof.id, p_unit_id: selectedProfUnit || "",
      });
      if (error) throw error;
      if (data?.blocked) {
        if (user?.role !== "master") {
          toast.error(data.message || `Paciente em carência para ${data.profession} até ${data.release_date}.`);
          return;
        }
        const message = data.message || `Paciente em carência para ${data.profession} até ${data.release_date}.`;
        if (!window.confirm(`${message}\n\nComo Master, você pode autorizar uma exceção. Deseja continuar?`)) return;
        carencyOverrideReason = window.prompt("Registre o motivo clínico/administrativo da exceção:")?.trim() || "";
        if (carencyOverrideReason.length < 3) {
          toast.error("A exceção Master exige um motivo para auditoria.");
          return;
        }
      }
    } catch (error) {
      // The database trigger remains authoritative; this check only provides
      // the early message before the user fills/commits the appointment.
      console.warn("Não foi possível antecipar a consulta de carência:", error);
    }
    if (selectedDate < todayLocalStr()) {
      if (!isMaster) {
        toast.error("Não é possível agendar em data passada.");
        return;
      }
      const confirmouPassado = window.confirm(
        "⚠️ Atenção: Você está agendando em DATA PASSADA como MASTER. Deseja continuar com o registro retroativo?",
      );
      if (!confirmouPassado) return;
    }
    if (weekendInfo.isWeekend && !weekendInfo.hasAvailability) {
      if (user?.role === "recepcao") {
        toast.error("Não é possível agendar em fim de semana sem disponibilidade cadastrada.");
        return;
      }
      if (user && ["master", "coordenador"].includes(user.role)) {
        const confirmou = window.confirm(
          "Este dia é fim de semana sem disponibilidade cadastrada. Deseja criar um encaixe mesmo assim?",
        );
        if (!confirmou) return;
      }
    }

    // Conflito de horário do profissional não substitui a ocupação do aparelho.
    if (!isDiagnosticBooking) {
    const conflitoHorario = agendamentos.find((a) =>
      a.profissionalId === newAg.profissionalId && a.data === selectedDate
      && (a.hora || "").slice(0, 5) === newAg.hora.slice(0, 5)
      && !["cancelado", "falta", "remarcado"].includes(a.status as string));
    if (conflitoHorario) {
      const ok = window.confirm(`⚠️ ${prof.nome} já tem ${conflitoHorario.pacienteNome || "um paciente"} às ${newAg.hora} nesta data.\n\nDeseja agendar mesmo assim (encaixe)?`);
      if (!ok) return;
    }

    }

    // Server-side slot availability check da grade clínica; aparelhos usam slots da sala.
    let masterOverrideReason = "";
    if (!isDiagnosticBooking) {
    // Master pode autorizar encaixe de capacidade ou grade com motivo auditável.
    // Bloqueios oficiais continuam impedindo o agendamento.
    const canOverride = isGlobalAdmin || user?.role === "master";
    
    try {
      const { data: slotCheck, error: slotCheckError } = await supabase.rpc("check_internal_slot_availability" as any, {
        p_profissional_id: newAg.profissionalId,
        p_unidade_id: selectedProfUnit,
        p_data: selectedDate,
        p_hora: newAg.hora,
      } as any);
      if (slotCheckError) {
        console.error("Slot check error:", slotCheckError);
        toast.error("Não foi possível confirmar a disponibilidade. Tente novamente.");
        return;
      }
      if (slotCheck && typeof slotCheck === "object" && "available" in slotCheck && !slotCheck.available) {
        const reason = (slotCheck as any).reason;
        const reasonMsg =
          reason === "date_blocked" ? "Data bloqueada." :
          reason === "day_full" ? "Limite de vagas atingido para este profissional neste dia/turno." :
          reason === "hour_full" ? "Limite de vagas atingido para este horário." :
          reason === "turno_full" ? "Limite de vagas atingido para este profissional neste dia/turno." :
          reason === "external_reservation" ? "As vagas internas terminaram; as vagas restantes estão reservadas para agendamento externo." :
          reason === "no_availability" ? "Sem disponibilidade cadastrada." :
          reason === "outside_grid" ? "Horário fora do turno ou da grade configurada." :
          reason === "availability_conflict" ? "Há conflito entre as grades de disponibilidade." :
          "Sem disponibilidade.";
        if (!canOverride || regulatedBooking) {
          toast.error(reasonMsg);
          return;
        }
        if (!isMasterCapacityOverrideReason(reason)) {
          toast.error(reasonMsg);
          return;
        }
        masterOverrideReason = window.prompt(
          `⚠️ ${reasonMsg}\n\nInforme o motivo do agendamento livre como MASTER:`,
        )?.trim() || "";
        if (masterOverrideReason.length < 3) {
          toast.error("O encaixe Master exige motivo para auditoria.");
          return;
        }
      }
      if (slotCheck && typeof slotCheck === "object" && (slotCheck as any).available && (slotCheck as any).capacity_exceeded) {
        const okEncaixe = window.confirm(
          `⚠️ Capacidade esgotada para este profissional nesta data/horário.\n\nDeseja encaixar mesmo assim?`,
        );
        if (!okEncaixe) return;
      }
    } catch (err) {
      console.error("Slot check error:", err);
      toast.error("Não foi possível confirmar a disponibilidade. Tente novamente.");
      return;
    }

    }

    const unidade = unidades.find((u) => u.id === selectedProfUnit);
    const agId = `ag${Date.now()}`;
    const procedimentos = newAg.tipo === "Sessão de Tratamento" ? [] : exames;
    const agData = {
      id: agId,
      pacienteId: pac.id,
      pacienteNome: pac.nome,
      unidadeId: selectedProfUnit,
      salaId: newAg.salaId,
      setorId: "",
      profissionalId: prof.id,
      profissionalNome: prof.nome,
      data: selectedDate,
      hora: newAg.hora,
      status: "confirmado" as const,
      tipo: newAg.tipo,
      observacoes: isDiagnosticBooking ? (selectedDiagnosticExam?.exigePreparo ? selectedDiagnosticExam.instrucoesPreparo : "") : newAg.obs,
      ...(procedimentos.length ? { procedimentoSigtap: procedimentos[0].codigo, nomeProcedimento: procedimentos[0].nome } : {}),
      ...((regulatedBooking?.requestId || isDiagnosticBooking || procedimentos.length) ? { customData: {
        ...(regulatedBooking?.requestId ? { fila_regulacao_id: regulatedBooking.requestId } : {}),
        ...(procedimentos.length ? { procedimentos_agendados: procedimentos } : {}),
      ...(isDiagnosticBooking ? {
        sala_tipo: "aparelho_diagnostico",
        exame_id: selectedDiagnosticExam?.id || "",
        exame_nome: selectedDiagnosticExam?.tipoExame || "Exame diagnóstico",
        preparo_instrucoes: selectedDiagnosticExam?.exigePreparo ? selectedDiagnosticExam.instrucoesPreparo : "",
        exige_preparo: selectedDiagnosticExam?.exigePreparo || false,
        exige_contraste: selectedDiagnosticExam?.exigeContraste || "nao",
        duracao_slot_minutos: selectedDiagnosticExam?.duracaoSlot || 15,
        prazo_resultado_dias: selectedDiagnosticExam?.prazoResultadoDias || 0,
        status_exame: "agendado",
        historico_status: [{ status: "agendado", em: new Date().toISOString(), por: user?.id || "" }],
      } : {}),
      } } : {}),
      origem: "recepcao" as const,
      criadoEm: new Date().toISOString(),
      criadoPor: "current",
    };
    if ((masterOverrideReason || carencyOverrideReason) && !isDiagnosticBooking) {
      await addAgendamentoTransactionally(agData, async (normalized) => {
        const { error } = await supabase.rpc("create_internal_appointment_with_policy_override" as any, {
          p_payload: {
            id: normalized.id, paciente_id: normalized.pacienteId, paciente_nome: normalized.pacienteNome,
            unidade_id: normalized.unidadeId, sala_id: normalized.salaId, setor_id: normalized.setorId,
            profissional_id: normalized.profissionalId, profissional_nome: normalized.profissionalNome,
            data: normalized.data, hora: normalized.hora, status: normalized.status, tipo: normalized.tipo,
            observacoes: normalized.observacoes, origem: normalized.origem,
            criado_por: normalized.criadoPor || "current",
            procedimento_sigtap: normalized.procedimentoSigtap, nome_procedimento: normalized.nomeProcedimento,
            ...(normalized.customData ? { custom_data: normalized.customData } : {}),
          },
          p_override_reason: [masterOverrideReason, carencyOverrideReason].filter(Boolean).join(" | "),
          p_bypass_careness: Boolean(carencyOverrideReason),
          p_capacity_override: Boolean(masterOverrideReason),
        } as any);
        if (error) throw error;
        return { appointment: normalized, created: true };
      });
    } else {
      await addAgendamento(agData);
    }
    // Fecha o modal assim que o agendamento foi gravado; auditoria segue em segundo plano
    setDialogOpen(false);
    setRegulatedBooking(undefined);
    setManualBookingScope(undefined);
    setNewAg({
      pacienteId: "",
      profissionalId: filterProf !== "all" ? filterProf : "",
      salaId: "",
      hora: "",
      tipo: "Consulta",
      obs: "",
    });
    toast.success("Agendamento criado!");
    Promise.resolve(logAction({
      acao: "novo_agendamento",
      entidade: "agendamento",
      entidadeId: agId,
      modulo: "agenda",
      user,
      pacienteId: pac.id,
      pacienteNome: pac.nome,
      profissionalId: prof.id,
      profissionalNome: prof.nome,
      agendamentoId: agId,
      after: agData,
      detalhes: {
        ...(regulatedBooking ? { origem_regulacao:true, fila_id:regulatedBooking.requestId || null } : {}),
        paciente: pac.nome, data: selectedDate, hora: newAg.hora,
        ...(masterOverrideReason || carencyOverrideReason
          ? { motivo_alteracao: [masterOverrideReason, carencyOverrideReason].filter(Boolean).join(" | ") }
          : {}),
      },
    })).catch((e) => console.error("Falha ao registrar auditoria do agendamento:", e));

    // Background tasks (portal, gcal, notification)
    ensurePortalAccess({
      pacienteId: pac.id,
      contexto: "agendamento",
      data: selectedDate,
      hora: newAg.hora,
      unidade: unidade?.nome || "",
      profissional: prof.nome,
      tipo: newAg.tipo,
    })
      .then((result) => {
        if (result.created)
          toast.info(`Acesso ao portal criado para ${pac.nome}. ${result.emailSent ? "E-mail enviado." : ""}`);
      })
      .catch(() => {});
    syncToGoogleCalendar({ ...agData, pacienteId: pac.id }).then((googleEventId) => {
      if (googleEventId) {
        updateAgendamento(agId, { googleEventId, syncStatus: "ok" });
      }
    });
    notify({
      evento: "novo_agendamento",
      paciente_nome: pac.nome,
      telefone: pac.telefone,
      email: pac.email,
      data_consulta: selectedDate,
      hora_consulta: newAg.hora,
      unidade: unidade?.nome || "",
      profissional: prof.nome,
      tipo_atendimento: newAg.tipo,
      status_agendamento: "confirmado",
      id_agendamento: agId,
      observacoes: newAg.obs,
    });
    // WhatsApp: confirmação de agendamento (triggered via notify webhook hook)

  };

  // NOVO: aprovar agendamento online
  const handleAprovar = async (ag: (typeof agendamentos)[0]) => {
    try {
      await updateAgendamento(ag.id, { status: "confirmado" } as any);
      await (supabase as any)
        .from("agendamentos")
        .update({
          aprovado_por: user?.id || "",
          aprovado_em: new Date().toISOString(),
        })
        .eq("id", ag.id);

      const paciente = pacientes.find((p) => p.id === ag.pacienteId);
      const unidade = unidades.find((u) => u.id === ag.unidadeId);

      await notify({
        evento: "confirmacao",
        paciente_nome: ag.pacienteNome,
        telefone: paciente?.telefone || "",
        email: paciente?.email || "",
        data_consulta: ag.data,
        hora_consulta: ag.hora,
        unidade: unidade?.nome || "",
        profissional: ag.profissionalNome,
        tipo_atendimento: ag.tipo,
        status_agendamento: "confirmado",
        id_agendamento: ag.id,
        observacoes: "Agendamento aprovado pela recepção.",
      });

      await logAction({
        acao: "aprovar_agendamento_online",
        entidade: "agendamento",
        entidadeId: ag.id,
        modulo: "agenda",
        user,
        detalhes: { paciente: ag.pacienteNome, data: ag.data, hora: ag.hora },
      });

      toast.success(`Agendamento de ${ag.pacienteNome} aprovado! E-mail de confirmação enviado.`);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao aprovar agendamento.");
    }
  };

  // NOVO: rejeitar agendamento online
  const handleRejeitar = async () => {
    if (!rejeicaoTarget || !rejeicaoMotivo.trim()) {
      toast.error("Informe o motivo da rejeição.");
      return;
    }
    try {
      const externo = rejeicaoTarget.origem === "externo" || !!rejeicaoTarget.agendadoPorExterno;
      if (externo) {
        const { error } = await supabase.rpc("cancel_external_appointment" as any, {
          p_agendamento_id: rejeicaoTarget.id,
          p_motivo: rejeicaoMotivo.trim(),
        } as any);
        if (error) throw error;
        await refreshAgendamentos();
      } else {
        await updateAgendamento(rejeicaoTarget.id, { status: "cancelado" } as any);
        await (supabase as any)
          .from("agendamentos")
          .update({ rejeitado_motivo: rejeicaoMotivo })
          .eq("id", rejeicaoTarget.id);
      }

      const paciente = pacientes.find((p) => p.id === rejeicaoTarget.pacienteId);
      const unidade = unidades.find((u) => u.id === rejeicaoTarget.unidadeId);

      await notify({
        evento: "cancelamento",
        paciente_nome: rejeicaoTarget.pacienteNome,
        telefone: paciente?.telefone || "",
        email: paciente?.email || "",
        data_consulta: rejeicaoTarget.data,
        hora_consulta: rejeicaoTarget.hora,
        unidade: unidade?.nome || "",
        profissional: rejeicaoTarget.profissionalNome,
        tipo_atendimento: rejeicaoTarget.tipo,
        status_agendamento: "cancelado",
        id_agendamento: rejeicaoTarget.id,
        observacoes: `Motivo da rejeição: ${rejeicaoMotivo}`,
      });

      if (!externo) await logAction({
        acao: "rejeitar_agendamento_online",
        entidade: "agendamento",
        entidadeId: rejeicaoTarget.id,
        modulo: "agenda",
        user,
        detalhes: { paciente: rejeicaoTarget.pacienteNome, motivo: rejeicaoMotivo },
      });

      toast.success("Agendamento rejeitado. Paciente notificado por e-mail.");
      setRejeicaoTarget(null);
      setRejeicaoMotivo("");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao rejeitar agendamento.");
    }
  };

  const handleStatusChange = async (agId: string, newStatus: string) => {
    const ag = agendamentos.find((a) => a.id === agId);
    if (!ag) return;

    // Bloqueia transições para status de atendimento em datas futuras.
    // Evita registros tipo "Apto p/ Atendimento" / "Em Atendimento" / "Concluído"
    // em dias que ainda nem chegaram.
    const todayStr = todayLocalStr();
    const STATUS_BLOQUEADOS_FUTURO = new Set([
      "confirmado_chegada",
      "chegada_confirmada",
      "apto_atendimento",
      "em_atendimento",
      "concluido",
      "finalizado",
      "atendido",
    ]);
    if (ag.data > todayStr && STATUS_BLOQUEADOS_FUTURO.has(newStatus)) {
      toast.error("⚠️ Não é possível alterar este status antes da data do agendamento.");
      return;
    }

    // Regra de permissão profissional para marcar falta (Req 1 & 3)
    if (isProfissional && newStatus === "falta" && ag.profissionalId !== user?.id) {
      toast.error("Você só pode registrar falta em pacientes vinculados à sua agenda.");
      return;
    }

    // Intercept "falta" — open modal with justification
    if (newStatus === "falta") {
      setFaltaTarget(ag);
      return;
    }

    // Intercept "confirmado_chegada" — open conferência de dados modal first
    if (newStatus === "confirmado_chegada") {
      const profSel = profissionais.find((p) => p.id === ag.profissionalId);
      const unidSel = unidades.find((u) => u.id === ag.unidadeId);
      setConferenciaModal({
        open: true,
        pacienteId: ag.pacienteId,
        modo: "chegada",
        agendamentoInfo: {
          data: ag.data,
          hora: ag.hora,
          tipo: ag.tipo,
          profissionalNome: ag.profissionalNome || profSel?.nome || "",
          profissionalEspecialidade: (profSel as any)?.especialidade || (profSel as any)?.profissao || "",
          profissionalCbo: (profSel as any)?.custom_data?.cbo || "",
          unidadeNome: unidSel?.nomeExibicao || unidSel?.nome || "",
        },
        onConfirm: () => executarStatusChange(agId, newStatus),
      });
      return;
    }

    // Confirmação prévia para evitar cliques acidentais
    if (newStatus === "atraso" || newStatus === "remarcado") {
      setConfirmStatusTarget({ ag, status: newStatus });
      return;
    }

    return executarStatusChange(agId, newStatus);
  };

  const executarStatusChange = async (agId: string, newStatus: string) => {
    const ag = agendamentos.find((a) => a.id === agId);
    if (!ag) {
      if (newStatus === "confirmado_chegada") throw new Error("Agendamento não encontrado. Atualize a Agenda e tente novamente.");
      return;
    }

    if (newStatus === "concluido") {
      // Block concluding appointments for future dates
      const today = todayLocalStr();
      if (ag.data > today) {
        toast.error("⚠️ Não é possível concluir um agendamento antes da data marcada.");
        return;
      }
      try {
        const { count } = await supabase
          .from("prontuarios")
          .select("*", { count: "exact", head: true })
          .eq("agendamento_id", agId)
          .not("tipo_registro", "in", '("triagem","avaliacao_enfermagem","avaliacao_multiprofissional")');
        if (!count || count === 0) {
          toast.error("⚠️ Não é possível concluir sem registro no prontuário. Preencha o prontuário primeiro.");
          return;
        }
      } catch (err) {
        console.error("Error checking prontuário:", err);
      }
    }

    let committedStatus = newStatus;
    try {
      if (newStatus === "confirmado_chegada") {
        const result = await confirmCareArrival({ id: agId, userId: user?.id || '', userName: user?.nome || '', unitId: ag.unidadeId, expectedPatientId: ag.pacienteId, arrivalTime: nowTimeBrazilStr().slice(0, 5) });
        committedStatus = result.status;
        applyCareFlowAgendamentoUpdate(result.agendamento);
        const horaChegada = String(result.fila?.hora_chegada || '');
        if (horaChegada) setArrivalMap(prev => ({ ...prev, [agId]: horaChegada }));
        void refreshFila().catch(error => console.error('Erro ao atualizar a fila após chegada:', error));
        if (result.already_processed) {
          toast.info('A chegada deste paciente já foi confirmada por outro terminal.');
          return;
        }
        toast.success(result.status === 'apto_atendimento'
          ? `Triagem desabilitada para este profissional. ${ag.pacienteNome} liberado para atendimento direto.`
          : `Chegada de ${ag.pacienteNome} confirmada! Encaminhado para triagem.`);
      } else {
        await updateAgendamento(agId, { status: newStatus as any });
        await Promise.all([refreshAgendamentos(), refreshFila()]);
      }
    } catch (err) {
      console.error("Error updating appointment status:", err);
      if (newStatus === "confirmado_chegada") throw err;
      toast.error("Erro ao atualizar status do agendamento.");
      return;
    }

    const afterStatusChange = async () => {
      const paciente = pacientes.find((p) => p.id === ag.pacienteId || p.nome === ag.pacienteNome);
      const unidade = unidades.find((u) => u.id === ag.unidadeId);
      const statusToEvento: Record<string, string> = {
        cancelado: "cancelamento",
        remarcado: "reagendamento",
        falta: "nao_compareceu",
        confirmado: "confirmacao",
        confirmado_chegada: "confirmacao",
        concluido: "atendimento_finalizado",
      };
      const evento = statusToEvento[newStatus];
      if (evento) {
        await notify({
          evento: evento as any,
          paciente_nome: ag.pacienteNome,
          telefone: paciente?.telefone || "",
          email: paciente?.email || "",
          data_consulta: ag.data,
          hora_consulta: ag.hora,
          unidade: unidade?.nome || "",
          profissional: ag.profissionalNome,
          tipo_atendimento: ag.tipo,
          status_agendamento: committedStatus,
          id_agendamento: agId,
        });
      }
      // WhatsApp: handled via notify webhook hook


      // Arrival is already audited inside the same database transaction.
      if (newStatus !== "confirmado_chegada") await logAction({
        acao: "status_change",
        entidade: "agendamento",
        entidadeId: agId,
        modulo: "agenda",
        user,
        pacienteId: ag.pacienteId,
        pacienteNome: ag.pacienteNome,
        profissionalId: ag.profissionalId,
        profissionalNome: ag.profissionalNome,
        agendamentoId: agId,
        before: { status: ag.status },
        after: { status: newStatus },
        detalhes: { novo_status: newStatus, status_anterior: ag.status },
      });

      if (newStatus === "cancelado" || newStatus === "falta") {
        await handleVagaLiberada(
          {
            id: agId,
            data: ag.data,
            hora: ag.hora,
            profissionalId: ag.profissionalId,
            profissionalNome: ag.profissionalNome,
            unidadeId: ag.unidadeId,
            salaId: ag.salaId,
            tipo: ag.tipo,
          },
          newStatus === "cancelado" ? "cancelamento" : "falta",
          user,
        );
      }
      if (ag.googleEventId) {
        try {
          if (newStatus === "cancelado" && configuracoes.googleCalendar.removerCancelar) {
            await gcal.deleteEvent(ag.googleEventId);
            await updateAgendamento(agId, { syncStatus: "ok" });
            await refreshAgendamentos();
            toast.success("Evento removido do Google Agenda.");
          } else if (newStatus === "remarcado" && configuracoes.googleCalendar.atualizarRemarcar) {
            toast.info("Remarcação registrada.");
          }
        } catch (err) {
          console.error("Google Calendar sync error:", err);
          await updateAgendamento(agId, { syncStatus: "erro" });
          await refreshAgendamentos();
        }
      }
    };
    if (newStatus === "confirmado_chegada") {
      void afterStatusChange().catch((error) => console.error("Erro nas ações posteriores à chegada:", error));
      return;
    }
    await afterStatusChange();
  };

  const handleCancelarAgendamento = async () => {
    if (!cancelTarget || !cancelMotivo) return;
    setCancelLoading(true);
    try {
      const ag = cancelTarget;
      const motivo = cancelMotivo.trim();
      const externo = ag.origem === "externo" || !!ag.agendadoPorExterno;
      const paciente = pacientes.find(p => p.id === ag.pacienteId || p.nome === ag.pacienteNome);

      // Check cancellation limit for this patient this month
      const now = new Date();
      const mesAtual = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const { count: cancelCount } = await supabase
        .from('agendamentos')
        .select('*', { count: 'exact', head: true })
        .eq('paciente_id', ag.pacienteId)
        .eq('status', 'cancelado')
        .gte('atualizado_em', `${mesAtual}-01T00:00:00`)
        .lt('atualizado_em', `${mesAtual === `${now.getFullYear()}-12` ? `${now.getFullYear() + 1}-01` : `${now.getFullYear()}-${String(now.getMonth() + 2).padStart(2, '0')}`}-01T00:00:00`);

      if ((cancelCount || 0) >= cancelConfig.limite_cancelamentos_mes) {
        toast.error(`Limite de ${cancelConfig.limite_cancelamentos_mes} cancelamentos/mês atingido para este paciente. Paciente ficará bloqueado por ${cancelConfig.dias_bloqueio_apos_limite} dias.`);
      }

      // Append motivo to observacoes
      const obsAnterior = ag.observacoes || '';
      const novaObs = `${obsAnterior}\n[CANCELAMENTO] Motivo: ${motivo} | Por: ${user?.nome || 'Sistema'} | Em: ${new Date().toLocaleString('pt-BR')}`.trim();

      if (externo) {
        const { error } = await supabase.rpc("cancel_external_appointment" as any, {
          p_agendamento_id: ag.id,
          p_motivo: motivo,
        } as any);
        if (error) throw error;
        await refreshAgendamentos();
      } else {
        await updateAgendamento(ag.id, { status: 'cancelado' as any });
      }

      // Close dialog immediately for instant feedback
      toast.success('Agendamento cancelado com sucesso.');
      setCancelTarget(null);
      setCancelMotivo('');

      // Side-effects fire-and-forget in background
      void (async () => {
        await Promise.allSettled([
          externo ? Promise.resolve() : (supabase as any).from('agendamentos').update({ observacoes: novaObs }).eq('id', ag.id),
          externo ? Promise.resolve() : logAction({
            acao: 'cancelar_agendamento',
            entidade: 'agendamento',
            entidadeId: ag.id,
            modulo: 'agenda',
            user,
            pacienteId: ag.pacienteId,
            pacienteNome: ag.pacienteNome,
            profissionalId: ag.profissionalId,
            profissionalNome: ag.profissionalNome,
            agendamentoId: ag.id,
            detalhes: { motivo },
            status: 'sucesso'
          }),
          cancelConfig.notificar_profissional
            ? (async () => {
                const unidade = unidades.find(u => u.id === ag.unidadeId);
                await notify({
                  evento: 'cancelamento' as any,
                  paciente_nome: ag.pacienteNome,
                  telefone: paciente?.telefone || '',
                  email: paciente?.email || '',
                  data_consulta: ag.data,
                  hora_consulta: ag.hora,
                  unidade: unidade?.nome || '',
                  profissional: ag.profissionalNome,
                  tipo_atendimento: ag.tipo,
                  status_agendamento: 'cancelado',
                  id_agendamento: ag.id,
                  observacoes: `Motivo: ${motivo}`,
                });
              })()
            : Promise.resolve(),
          // WhatsApp: handled via notify webhook hook
          cancelConfig.liberar_vaga_automaticamente
            ? handleVagaLiberada(
                { id: ag.id, data: ag.data, hora: ag.hora, profissionalId: ag.profissionalId, profissionalNome: ag.profissionalNome, unidadeId: ag.unidadeId, salaId: ag.salaId, tipo: ag.tipo },
                'cancelamento',
                user,
              )
            : Promise.resolve(),
          ag.googleEventId && configuracoes.googleCalendar.removerCancelar
            ? (async () => {
                try {
                  await gcal.deleteEvent(ag.googleEventId);
                  await updateAgendamento(ag.id, { syncStatus: 'ok' });
                } catch {}
              })()
            : Promise.resolve(),
        ]);
        await Promise.allSettled([refreshAgendamentos(), refreshFila()]);
      })();
    } catch (err: any) {
      console.error(err);
      toast.error(`Erro ao cancelar: ${err.message}`);
    } finally {
      setCancelLoading(false);
    }
  };

  // ── Registrar falta com justificativa ──
  const handleRegistrarFalta = async (dados: {
    tipoFalta: "justificada" | "injustificada";
    documento?: string;
    descricao?: string;
    anexoUrl?: string;
  }) => {
    if (!faltaTarget) return;
    const ag = faltaTarget;

    try {
      if (ag.status === "falta" || ag.status === "concluido") {
        toast.error("Esta sessão já possui registro.");
        setFaltaTarget(null);
        return;
      }

      const obsAnterior = ag.observacoes || "";
      const detalheFalta = [
        `[FALTA ${dados.tipoFalta.toUpperCase()}]`,
        dados.documento ? `Documento: ${dados.documento}` : "",
        dados.descricao ? `Motivo: ${dados.descricao}` : "",
        `Por: ${user?.nome || "Sistema"} | Em: ${new Date().toLocaleString("pt-BR")}`,
      ].filter(Boolean).join(" | ");
      const novaObs = `${obsAnterior}\n${detalheFalta}`.trim();

      const { error: updateError } = await (supabase as any).from("agendamentos").update({
        status: "falta",
        observacoes: novaObs,
        tipo_falta: dados.tipoFalta,
        falta_justificativa: dados.descricao || dados.documento || null,
      }).eq("id", ag.id);

      if (updateError) throw updateError;

      // Fecha o modal imediatamente e mostra sucesso — restante roda em background
      toast.success(`Falta registrada para ${ag.pacienteNome}.`);
      setFaltaTarget(null);
      if (ag.data === todayLocalStr() && !isProfissional && can("agenda", "can_create")) setEncaixeVaga(ag);

      // Atualiza estado local sem refetch pesado
      updateAgendamento(ag.id, { status: "falta" as any }).catch((e) =>
        console.error("[Agenda][Falta] updateAgendamento local:", e)
      );

      // Side-effects não bloqueantes
      (async () => {
        try {
          const { data: linkedSession } = await (supabase as any)
            .from("treatment_sessions")
            .select("id, cycle_id, status")
            .eq("appointment_id", ag.id)
            .in("status", ["pendente", "agendada"])
            .maybeSingle();

          if (linkedSession) {
            await (supabase as any)
              .from("treatment_sessions")
              .update({
                status: "falta",
                absence_type: dados.tipoFalta,
                tipo_falta: dados.tipoFalta,
                falta_justificativa: dados.descricao || dados.documento || null,
                clinical_notes: JSON.stringify({
                  tipo: "falta",
                  tipo_falta: dados.tipoFalta,
                  documento: dados.documento || null,
                  descricao: dados.descricao || null,
                  anexo_url: dados.anexoUrl || null,
                  registrado_em: new Date().toISOString(),
                  registrado_por: user?.nome || "Sistema",
                }),
              })
              .eq("id", linkedSession.id);
          }
        } catch (err) {
          console.error("Erro ao atualizar sessão de tratamento:", err);
        }

        try {
          logAction({
            acao: "registrar_falta",
            entidade: "agendamento",
            entidadeId: ag.id,
            modulo: "agenda",
            user,
            pacienteId: ag.pacienteId,
            pacienteNome: ag.pacienteNome,
            profissionalId: ag.profissionalId,
            profissionalNome: ag.profissionalNome,
            agendamentoId: ag.id,
            detalhes: {
              tipo_falta: dados.tipoFalta,
              documento: dados.documento || "",
              descricao: dados.descricao || "",
              anexo_url: dados.anexoUrl || "",
              origem: "agenda_profissional_acao_falta"
            },
          });
        } catch (e) { console.error("[Agenda][Falta] logAction:", e); }

        const paciente = pacientes.find((p) => p.id === ag.pacienteId);
        const unidade = unidades.find((u) => u.id === ag.unidadeId);
        notify({
          evento: "nao_compareceu" as any,
          paciente_nome: ag.pacienteNome,
          telefone: paciente?.telefone || "",
          email: paciente?.email || "",
          data_consulta: ag.data,
          hora_consulta: ag.hora,
          unidade: unidade?.nome || "",
          profissional: ag.profissionalNome,
          tipo_atendimento: ag.tipo,
          status_agendamento: "falta",
          id_agendamento: ag.id,
          observacoes: dados.descricao || "",
        }).catch((e) => console.error("[Agenda][Falta] notify:", e));

        handleVagaLiberada(
          {
            id: ag.id,
            data: ag.data,
            hora: ag.hora,
            profissionalId: ag.profissionalId,
            profissionalNome: ag.profissionalNome,
            unidadeId: ag.unidadeId,
            salaId: ag.salaId,
            tipo: ag.tipo,
          },
          "falta",
          user,
        ).catch((e) => console.error("[Agenda][Falta] handleVagaLiberada:", e));

        try {
          await (supabase as any).rpc('atualizar_status_falta', {
            p_paciente_id: ag.pacienteId,
            p_profissional_id: ag.profissionalId
          });
        } catch (err) {
          console.error('[Agenda][Falta] Erro ao atualizar status falta no RPC:', err);
        }

        Promise.all([refreshAgendamentos(), refreshFila()]).catch((e) =>
          console.error("[Agenda][Falta] refresh:", e)
        );
      })();
    } catch (err: any) {
      console.error("[Agenda][Falta] Erro ao registrar falta", {
        pacienteId: ag.pacienteId,
        profissionalId: ag.profissionalId,
        agendamentoId: ag.id,
        tipoFalta: dados.tipoFalta,
        errorMessage: err?.message,
        errorDetails: err?.details,
        errorCode: err?.code,
        rawError: err
      });
      toast.error("Não foi possível registrar a falta deste paciente.");
    } finally {
      setFaltaTarget(null);
    }
  };

  const handleDeleteAgendamento = async (agId: string) => {
    if (!can("agenda", "can_delete")) {
      toast.error("Sem permissão para excluir.");
      return;
    }
    try {
      const ag = agendamentos.find(a => a.id === agId);
      if (ag?.origem === "externo" || ag?.agendadoPorExterno) {
        setCancelTarget(ag);
        return;
      }
      const { data: deleted, error: deleteError } = await (supabase as any).from("agendamentos").delete().eq("id", agId).select("id").maybeSingle();
      if (deleteError) throw new Error(deleteError.message);
      if (!deleted) throw new Error("O agendamento não foi excluído. Atualize a Agenda e tente novamente.");
      await logAction({
        acao: "excluir_agendamento",
        entidade: "agendamento",
        entidadeId: agId,
        pacienteId: ag?.pacienteId,
        pacienteNome: ag?.pacienteNome,
        profissionalId: ag?.profissionalId,
        profissionalNome: ag?.profissionalNome,
        agendamentoId: agId,
        before: ag,
        detalhes: { acao: "exclusão de agendamento" },
        user,
      });

      toast.success("Agendamento excluído!");
      await Promise.all([refreshAgendamentos(), refreshFila()]);
    } catch (err) {
      console.error("Error deleting:", err);
      toast.error(err instanceof Error ? err.message : "Erro ao excluir agendamento.");
    }
  };

  const handleIniciarAtendimento = async (ag: (typeof agendamentos)[0], roomId?: string) => {
    if (startLock.current) return;
    if (ag.data > todayLocalStr()) {
      toast.error("Não é possível iniciar atendimento antes da data agendada."); return;
    }
    if (["confirmado_chegada", "chegada_confirmada", "aguardando_triagem"].includes(String(ag.status))) {
      toast.info("Aguardando liberação pela Triagem de Enfermagem."); return;
    }
    if (!["aguardando_atendimento", "apto_atendimento"].includes(ag.status)) {
      toast.error("Este agendamento ainda não está liberado para iniciar atendimento."); return;
    }
    if (roomId === undefined) { setStartTarget(ag); return; }
    startLock.current = true;
    setStartBusy(true);
    try {
      const result = await startClinicalAttendance(ag.id, ag.pacienteId, roomId);
      applyCareFlowAgendamentoUpdate(result.agendamento);
      const horaInicio = result.hora_inicio;
      try {
        localStorage.setItem(`timer_${ag.id}`, JSON.stringify({
          agendamentoId: ag.id, horaInicio, tempoLimite: user?.tempoAtendimento || 30,
          startTimestamp: result.iniciado_em ? Date.parse(result.iniciado_em) : Date.now(),
        }));
      } catch { /* The persisted start remains available if local storage is unavailable. */ }
      setStartTarget(null);
      toast.success(result.already_processed ? "Este atendimento já foi iniciado. Abrindo o prontuário." : "Atendimento iniciado!");
      const params = new URLSearchParams({ pacienteId: ag.pacienteId, pacienteNome: ag.pacienteNome,
        agendamentoId: ag.id, horaInicio, data: ag.data, tipo: ag.tipo || '' });
      navigate(`/painel/prontuario?${params.toString()}`);
      void Promise.allSettled([refreshAgendamentos(), refreshFila()]);
    } catch (error) {
      toast.error(error && typeof error === 'object' && 'message' in error
        ? String(error.message) : "Não foi possível confirmar o início do atendimento. Tente novamente.");
    } finally {
      startLock.current = false;
      setStartBusy(false);
    }
  };

  const handleAgendarRetorno = async () => {
    if (!retornoAg || !retornoForm.data || !retornoForm.hora || !user) return;
    try {
      if (await isPacienteBloqueadoParaProfissional(retornoAg.pacienteId, user.id)) {
        toast.error("Paciente bloqueado por faltas injustificadas. Regularize na página de Pacientes Faltosos antes de agendar.");
        return;
      }
    } catch {
      toast.error("Não foi possível verificar o bloqueio por faltas. Tente novamente antes de agendar.");
      return;
    }
    const agId = `ag${Date.now()}`;
    const pac = pacientes.find((p) => p.id === retornoAg.pacienteId);
    const unidade = unidades.find((u) => u.id === user.unidadeId);
    const agData = {
      id: agId,
      pacienteId: retornoAg.pacienteId,
      pacienteNome: retornoAg.pacienteNome,
      unidadeId: user.unidadeId,
      salaId: user.salaId || "",
      setorId: "",
      profissionalId: user.id,
      profissionalNome: user.nome,
      data: retornoForm.data,
      hora: retornoForm.hora,
      status: "confirmado" as const,
      tipo: "Retorno",
      observacoes: "Retorno agendado pelo profissional",
      origem: "profissional" as const,
      criadoEm: new Date().toISOString(),
      criadoPor: user.id,
    };
    await addAgendamento(agData);
    await logAction({
      acao: "agendar_retorno",
      entidade: "agendamento",
      entidadeId: agId,
      modulo: "agenda",
      user,
      pacienteId: retornoAg.pacienteId,
      pacienteNome: retornoAg.pacienteNome,
      profissionalId: user.id,
      profissionalNome: user.nome,
      agendamentoId: agId,
      after: agData,
      detalhes: { data: retornoForm.data, hora: retornoForm.hora },
    });

    if (pac) {
      await notify({
        evento: "novo_agendamento",
        paciente_nome: pac.nome,
        telefone: pac.telefone,
        email: pac.email,
        data_consulta: retornoForm.data,
        hora_consulta: retornoForm.hora,
        unidade: unidade?.nome || "",
        profissional: user.nome,
        tipo_atendimento: "Retorno",
        status_agendamento: "confirmado",
        id_agendamento: agId,
        observacoes: "Retorno agendado pelo profissional",
      });
      ensurePortalAccess({
        pacienteId: pac.id,
        contexto: "agendamento",
        data: retornoForm.data,
        hora: retornoForm.hora,
        unidade: unidade?.nome || "",
        profissional: user.nome,
        tipo: "Retorno",
      }).catch(() => {});
    }
    toast.success("Retorno agendado com sucesso!");
    setRetornoDialogOpen(false);
    setRetornoAg(null);
    setRetornoForm({ data: "", hora: "" });
  };

  // EDITAR agendamento
  useEffect(() => {
    if (editDialogOpen && editAg?.data) {
      void loadAgendaRange(editAg.data, editAg.data)
        .catch(error => console.error('Erro ao consultar ocupação para edição:', error));
    }
  }, [editDialogOpen, editAg?.data, loadAgendaRange]);
  const editTurnoInfo = useMemo(() => {
    if (!editAg?.profissionalId) return [];
    const prof = profissionais.find((p) => p.id === editAg.profissionalId);
    if (!prof?.unidadeId) return [];
    return getTurnoInfo(editAg.profissionalId, prof.unidadeId, editAg.data);
  }, [editAg?.profissionalId, editAg?.data, profissionais, getTurnoInfo, completeAgendaDates]);
  const editAvailableSlots = useMemo(() => {
    if (!editAg?.profissionalId) return [];
    const prof = profissionais.find((p) => p.id === editAg.profissionalId);
    if (!prof?.unidadeId) return [];
    return getAvailableSlots(editAg.profissionalId, prof.unidadeId, editAg.data, false, null);
  }, [editAg?.profissionalId, editAg?.data, profissionais, getAvailableSlots, completeAgendaDates]);

  const originalEditAppointment = editAg ? agendamentos.find((a) => a.id === editAg.id) : undefined;
  const originalTimeRemainsInTurn = !!originalEditAppointment
    && originalEditAppointment.data === editAg?.data
    && originalEditAppointment.profissionalId === editAg?.profissionalId
    && isTimeWithinTurnWindow(originalEditAppointment.hora, editTurnoInfo);
  const editTurnWindowsWithCapacity = editTurnoInfo.filter(
    (turn) => turn.vagasLivresInternas > 0
      || (originalTimeRemainsInTurn && isTimeWithinTurnWindow(originalEditAppointment?.hora || "", [turn])),
  );
  // Horário livre no lápis: qualquer horário válido; bloqueios e capacidade conferidos ao salvar.
  const editTimeAllowed = !!editAg && /^([01]\d|2[0-3]):[0-5]\d$/.test((editAg.hora || "").slice(0, 5));
  const editScheduleChanged = !!originalEditAppointment && !!editAg && (
    originalEditAppointment.data !== editAg.data
    || originalEditAppointment.hora !== editAg.hora
    || originalEditAppointment.profissionalId !== editAg.profissionalId
  );

  const handleOpenEdit = useCallback((ag: (typeof agendamentos)[0]) => {
    setEditAg({
      id: ag.id,
      tipo: ag.tipo,
      data: ag.data,
      hora: ag.hora,
      profissionalId: ag.profissionalId,
      unidadeId: ag.unidadeId,
      observacoes: ag.observacoes || "",
    });
    setEditDialogOpen(true);
  }, []);

  const handleSaveEdit = useCallback(async () => {
    if (!editAg||editProceduresPending) return;
    try {
      await loadAgendaRange(editAg.data, editAg.data);
      const prof = profissionais.find((p) => p.id === editAg.profissionalId);
      const originalAg = agendamentos.find((a) => a.id === editAg.id);
      const targetUnitId = editAg.unidadeId || originalAg?.unidadeId;
      if (!targetUnitId || (!isGlobalAdmin && (!user?.unidadeId || targetUnitId !== user.unidadeId))) {
        toast.error("Agendamento fora da unidade autorizada.");
        return;
      }
      let masterOverrideReason = "";
      const dateOrHourChanged =
        originalAg && (originalAg.data !== editAg.data || originalAg.hora !== editAg.hora || originalAg.profissionalId !== editAg.profissionalId);

      if (dateOrHourChanged && !editTimeAllowed) {
        toast.error("Informe um horário válido (HH:MM).");
        return;
      }
      if (dateOrHourChanged) {
        const conflito = agendamentos.find((a) => a.id !== editAg.id
          && a.profissionalId === editAg.profissionalId && a.data === editAg.data
          && (a.hora || "").slice(0, 5) === editAg.hora.slice(0, 5)
          && !["cancelado", "falta", "remarcado"].includes(a.status as string));
        if (conflito && !window.confirm(`⚠️ Já existe ${conflito.pacienteNome || "um paciente"} às ${editAg.hora} com este profissional nesta data.\n\nDeseja salvar mesmo assim (encaixe)?`)) return;
      }

      if (dateOrHourChanged) {
        const canOverride = isGlobalAdmin || user?.role === "master";
        const { data: slotCheck, error: slotCheckError } = await (supabase as any).rpc("check_internal_slot_availability", {
          p_profissional_id: editAg.profissionalId,
          p_unidade_id: targetUnitId,
          p_data: editAg.data,
          p_hora: editAg.hora,
          p_exclude_agendamento_id: editAg.id,
        });
        if (slotCheckError) throw slotCheckError;
        if (slotCheck && typeof slotCheck === "object" && "available" in slotCheck && !slotCheck.available) {
          const reason = (slotCheck as any).reason;
          const reasonMsg =
            reason === "date_blocked" ? "Data bloqueada." :
            reason === "day_full" ? "Vagas do dia esgotadas." :
            reason === "hour_full" ? "Vagas deste horário esgotadas." :
            reason === "outside_grid" ? "Horário fora do turno ou da grade configurada." :
            reason === "no_availability" ? "Sem disponibilidade cadastrada." :
            reason === "availability_conflict" ? "Há conflito entre as grades de disponibilidade." :
            reason === "external_reservation" ? "Horário reservado para vagas externas." :
            "Sem disponibilidade.";
          if (!canOverride || !isMasterCapacityOverrideReason(reason)) {
            toast.error(`Não é possível reagendar: ${reasonMsg}`);
            return;
          }
          masterOverrideReason = window.prompt(
            `⚠️ ${reasonMsg}\n\nInforme o motivo do agendamento livre como MASTER:`,
          )?.trim() || "";
          if (masterOverrideReason.length < 3) {
            toast.error("O encaixe Master exige motivo para auditoria.");
            return;
          }
        }
        if (slotCheck && typeof slotCheck === "object" && (slotCheck as any).available && (slotCheck as any).capacity_exceeded) {
          const okEncaixe = window.confirm(
            `⚠️ Capacidade esgotada para este profissional nesta data/horário.\n\nDeseja encaixar mesmo assim?`,
          );
          if (!okEncaixe) return;
        }
      }

      await updateAgendamento(editAg.id, {
        tipo: editAg.tipo,
        data: editAg.data,
        hora: editAg.hora,
        profissionalId: editAg.profissionalId,
        profissionalNome: prof?.nome || "",
        observacoes: editAg.observacoes,
      } as any);
      await logAction({
        acao: "editar_agendamento",
        entidade: "agendamento",
        entidadeId: editAg.id,
        modulo: "agenda",
        user,
        unidadeId: targetUnitId,
        agendamentoId: editAg.id,
        before: originalAg,
        after: editAg,
        detalhes: {
          tipo: editAg.tipo, data: editAg.data, hora: editAg.hora, profissional: prof?.nome,
          ...(masterOverrideReason ? { motivo_alteracao: masterOverrideReason } : {}),
        },
      });
      toast.success("Agendamento atualizado!");
      setEditDialogOpen(false);
      setEditAg(null);
      await refreshAgendamentos();
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "Erro ao editar agendamento.");
    }
  }, [editAg, editProceduresPending, editTimeAllowed, profissionais, agendamentos, updateAgendamento, logAction, user, isGlobalAdmin, refreshAgendamentos, loadAgendaRange]);

  // Refs para handlers estáveis passados ao AgendaItemCard memoizado.
  const handleOpenEditRef = React.useRef(handleOpenEdit);
  const handleAprovarRef = React.useRef(handleAprovar);
  const handleIniciarAtendimentoRef = React.useRef(handleIniciarAtendimento);
  const handleStatusChangeRef = React.useRef(handleStatusChange);
  const handleDeleteAgendamentoRef = React.useRef(handleDeleteAgendamento);
  handleOpenEditRef.current = handleOpenEdit;
  handleAprovarRef.current = handleAprovar;
  handleIniciarAtendimentoRef.current = handleIniciarAtendimento;
  handleStatusChangeRef.current = handleStatusChange;
  handleDeleteAgendamentoRef.current = handleDeleteAgendamento;

  const stableOpenDetalhe = React.useCallback((ag: any) => {
    setDetalheAg(ag);
    setDetalheOpen(true);
  }, []);
  const stableOpenEdit = React.useCallback((ag: any) => handleOpenEditRef.current(ag), []);
  const stableAprovar = React.useCallback((ag: any) => handleAprovarRef.current(ag), []);
  const stableRejeitarInit = React.useCallback((ag: any) => {
    setRejeicaoTarget(ag);
    setRejeicaoMotivo("");
  }, []);
  const stableIniciarAtendimento = React.useCallback(
    (ag: any) => handleIniciarAtendimentoRef.current(ag),
    [],
  );
  const stableContinuar = React.useCallback((ag: any) => {
    const params = new URLSearchParams({
      pacienteId: ag.pacienteId,
      pacienteNome: ag.pacienteNome,
      agendamentoId: ag.id,
      data: ag.data,
      tipo: ag.tipo || '',
    });
    try {
      const stored = localStorage.getItem(`timer_${ag.id}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.horaInicio) params.set('horaInicio', parsed.horaInicio);
      }
    } catch {}
    navigate(`/painel/prontuario?${params.toString()}`);
  }, [navigate]);
  const stableVerProntuario = React.useCallback((ag: any) => {
    const params = new URLSearchParams({
      pacienteId: ag.pacienteId,
      pacienteNome: ag.pacienteNome,
      agendamentoId: ag.id,
      data: ag.data,
      tipo: ag.tipo || '',
    });
    navigate(`/painel/prontuario?${params.toString()}`);
  }, [navigate]);
  const stableAbrirRetorno = React.useCallback(async (ag: any) => {
    const today = todayLocalStr();
    const last = disponibilidades
      .filter(d => d.profissionalId === user?.id && d.unidadeId === user?.unidadeId)
      .reduce((date, d) => d.dataFim > date ? d.dataFim : date, today);
    try {
      await loadAgendaRange(today, last);
    } catch {
      toast.error('Não foi possível verificar a disponibilidade para retorno. Tente novamente.');
      return;
    }
    setRetornoAg({ pacienteId: ag.pacienteId, pacienteNome: ag.pacienteNome });
    setRetornoForm({ data: "", hora: "" });
    setRetornoDialogOpen(true);
  }, [disponibilidades, user?.id, user?.unidadeId, loadAgendaRange]);
  const stableStatusChange = React.useCallback(
    (id: string, key: string) => handleStatusChangeRef.current(id, key),
    [],
  );
  const stableCancelInit = React.useCallback((ag: any) => {
    setCancelTarget(ag);
    setCancelMotivo('');
  }, []);
  const stableConcluir = React.useCallback((payload: any) => {
    setConcluirTarget(payload);
  }, []);
  const [agendamentoParaExcluir, setAgendamentoParaExcluir] = useState<(typeof agendamentos)[number] | null>(null);
  const stableDeleteInit = useCallback((ag: (typeof agendamentos)[number]) => setAgendamentoParaExcluir(ag), []);

  // ---- Ficha de Atendimento Clínico (impressão a partir da Agenda) ----
  const [fichaOpen, setFichaOpen] = useState(false);
  const [fichaLoading, setFichaLoading] = useState(false);
  const [fichaData, setFichaData] = useState<FichaDados | null>(null);
  const [fichaPrintMode, setFichaPrintMode] = useState<FichaPrintMode>("completa");

  const handleImprimirFicha = useCallback(
    async (ag: any) => {
      const pacienteId = ag?.pacienteId || ag?.paciente_id;
      if (!pacienteId) {
        toast.error("Agendamento sem paciente vinculado.");
        return;
      }
      setFichaPrintMode("completa");
      setFichaLoading(true);
      setFichaOpen(true);
      try {
        const data = await buildFichaAtendimentoData({ pacienteId, unidades, user });
        setFichaData(data);
      } catch (err) {
        console.error("[Agenda] erro ao carregar ficha:", err);
        toast.error("Erro ao carregar dados para impressão.");
        setFichaOpen(false);
      } finally {
        setFichaLoading(false);
      }
    },
    [unidades, user],
  );
  const handleImprimirFichaRef = React.useRef(handleImprimirFicha);
  handleImprimirFichaRef.current = handleImprimirFicha;
  const stableImprimirFicha = React.useCallback(
    (ag: any) => handleImprimirFichaRef.current(ag),
    [],
  );
  const handleComprovanteRef = React.useRef<(ag: any) => void>(() => {});
  handleComprovanteRef.current = async (ag: any) => {
    const p: any = (pacienteById as any)?.get ? (pacienteById as any).get(ag.pacienteId) : (pacienteById as any)?.[ag.pacienteId];
    const u: any = unidades.find((x: any) => x.id === ag.unidadeId);
    const saved = ag.customData && typeof ag.customData === "object" ? ag.customData : {};
    const diagnostic = saved.sala_tipo === "aparelho_diagnostico";
    const room = salas.find((x: any) => x.id === ag.salaId);
    const resultDays = Number(saved.prazo_resultado_dias) || 0;
    const resultDate = resultDays > 0 ? new Date(new Date(`${ag.data}T12:00:00`).getTime() + resultDays * 86400000).toLocaleDateString("pt-BR") : "";
    await printComprovanteAgendamento({
      id: ag.id, data: ag.data, hora: ag.hora, tipo: diagnostic ? (saved.exame_nome || "Exame diagnóstico") : ag.tipo, status: ag.status,
      profissionalNome: ag.profissionalNome,
      pacienteNome: p?.nome || ag.pacienteNome, pacienteCpf: p?.cpf, pacienteCns: p?.cns,
      unidadeNome: u?.nome, unidadeEndereco: u?.endereco, unidadeTelefone: u?.telefone,
      diagnostico: diagnostic, salaNome: room?.nome,
      preparoInstrucoes: diagnostic && saved.exige_preparo ? saved.preparo_instrucoes : "",
      previsaoResultado: resultDate,
    });
  };
  const stableComprovante = React.useCallback((ag: any) => handleComprovanteRef.current(ag), []);

  const canAgendaEdit = can("agenda", "can_edit");
  const canAgendaDelete = can("agenda", "can_delete");


  // Check-in expresso: busca somente os agendamentos de hoje e respeita o escopo da unidade.
  const queryClient = useQueryClient();
  const [quickCheckinOpen, setQuickCheckinOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState("");
  const [quickSelectedId, setQuickSelectedId] = useState("");
  const [quickActiveIndex, setQuickActiveIndex] = useState(-1);
  const [quickConfirming, setQuickConfirming] = useState(false);
  const [quickRegistrationOpen, setQuickRegistrationOpen] = useState(false);
  const [quickRegistrationTerm, setQuickRegistrationTerm] = useState("");
  const [quickPriorityDraft, setQuickPriorityDraft] = useState({ is_pne: false, is_gestante: false, is_autista: false });
  const quickConfirmingRef = React.useRef(false);
  const quickSearchRef = React.useRef<HTMLInputElement>(null);
  const quickToday = todayLocalStr();
  React.useEffect(() => { if (quickCheckinOpen) void loadAgendaRange(quickToday, quickToday).catch((error) => { console.error("[Agenda] Erro ao carregar agenda de hoje:", error); toast.error("Não foi possível carregar a agenda de hoje. Tente novamente."); }); }, [quickCheckinOpen, quickToday, loadAgendaRange]);
  const normalizeQuick = (value: unknown) => String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const quickAppointments = React.useMemo(() => agendamentos.filter((ag) => ag.data === quickToday && ["agendado", "confirmado"].includes(String(ag.status || "").toLowerCase()) && isQuickAppointmentInScope(ag, user, unidadesVisiveis.map((u) => u.id), isProfissional)), [agendamentos, quickToday, user, isProfissional, unidadesVisiveis]);
  const quickMatches = React.useMemo(() => { const term = normalizeQuick(quickSearch.trim()); if (term.length < 2) return []; const digits = term.replace(/\D/g, ""); return quickAppointments.filter((ag) => { const p = pacienteById.get(ag.pacienteId); const nameMatch = normalizeQuick(p?.nome || ag.pacienteNome).includes(term); const cpf = String(p?.cpf || "").replace(/\D/g, ""); const cns = String(p?.cns || "").replace(/\D/g, ""); return nameMatch || (digits.length >= 3 && (cpf.includes(digits) || cns.includes(digits))); }).sort((a,b)=>(a.hora||"").localeCompare(b.hora||"")); }, [quickSearch, quickAppointments, pacienteById]);
  const quickPatientIdsKey = React.useMemo(() => [...new Set(quickAppointments.map((ag) => ag.pacienteId).filter(Boolean))].sort().join(","), [quickAppointments]);
  React.useEffect(() => { if (quickCheckinOpen && quickPatientIdsKey) void hydrateAgendaPatients(quickPatientIdsKey.split(",")).catch((error) => console.error("[Agenda] Erro ao hidratar pacientes:", error)); }, [quickCheckinOpen, quickPatientIdsKey, hydrateAgendaPatients]);
  const quickSelected = quickMatches.find((ag) => ag.id === quickSelectedId) || (!quickSelectedId && quickMatches.length === 1 ? quickMatches[0] : null);
  const quickPatient = quickSelected ? pacienteById.get(quickSelected.pacienteId) : null;
  const quickProfessional = quickSelected ? funcionarios.find((f) => f.id === quickSelected.profissionalId) : null;
  const quickBirth = quickPatient?.dataNascimento || "";
  const quickAgePriority = getQuickAgePriority(quickPatient);
  const quickPendingFields = getQuickCadastroPendencies(quickPatient);
  const quickExistingPriority = getQuickPriorityFlags(quickPatient);
  const quickCustomData = quickPatient?.custom_data || {};
  const quickStreet = quickCustomData.logradouro || (quickPatient as any)?.logradouro || quickPatient?.endereco || "Não informado";
  const quickNeighborhood = quickCustomData.bairro || (quickPatient as any)?.bairro || "Não informado";
  const quickPhone = quickPatient?.telefone || quickCustomData.telefone_principal || "Não informado";
  const quickCpf = String(quickPatient?.cpf || "").replace(/\D/g, "");
  const quickCns = String(quickPatient?.cns || "").replace(/\D/g, "");
  const quickRegistrationUnitId = user?.unidadeId || unidadesVisiveis[0]?.id || "";
  React.useEffect(() => { if (quickSelected) setQuickPriorityDraft(quickExistingPriority); }, [quickSelected?.id, quickSelected?.pacienteId, quickPatient]);
  React.useEffect(() => { if (!quickCheckinOpen) return; const id = globalThis.setTimeout(() => quickSearchRef.current?.focus(), 0); return () => globalThis.clearTimeout(id); }, [quickCheckinOpen]);
  React.useEffect(() => { const f2 = (event: KeyboardEvent) => { if (event.key === "F2") { event.preventDefault(); setQuickCheckinOpen(true); globalThis.setTimeout(() => quickSearchRef.current?.focus(), 0); } }; globalThis.addEventListener("keydown", f2); return () => globalThis.removeEventListener("keydown", f2); }, []);
  const clearQuickSearch = () => { if(quickProceduresPending){toast.warning("Salve ou descarte os procedimentos antes de trocar o paciente.");return;} setQuickSearch(""); setQuickSelectedId(""); setQuickActiveIndex(-1); globalThis.setTimeout(() => quickSearchRef.current?.focus(), 0); };
  const handleQuickArrival = async () => {
    if (!quickSelected || quickConfirmingRef.current) return;
    if(quickProceduresPending){toast.warning("Salve ou descarte os procedimentos antes de confirmar a chegada.");return;}
    if (quickSelected.data !== todayLocalStr() || !["agendado", "confirmado"].includes(String(quickSelected.status || "").toLowerCase())) { toast.error("Este agendamento não está mais pendente de chegada. Atualize a busca."); return; }
    if (user?.usuario !== "admin.sms" && user?.unidadeId && quickSelected.unidadeId !== user.unidadeId) { toast.error("Agendamento fora da unidade autorizada."); return; }
    quickConfirmingRef.current = true; setQuickConfirming(true);
    const patientName = quickPatient?.nome || quickSelected.pacienteNome || "Paciente";
    const priorityLabels = [quickAgePriority.age !== null && quickAgePriority.age >= 60 ? (quickAgePriority.age >= 80 ? "Idoso 80+" : "Idoso 60+") : "", quickPriorityDraft.is_pne ? "Cadeirante/PNE" : "", quickPriorityDraft.is_gestante ? "Gestante" : "", quickPriorityDraft.is_autista ? "TEA/Autista" : ""].filter(Boolean);
    try {
      const current = quickExistingPriority;
      const requested = { is_pne: current.is_pne || quickPriorityDraft.is_pne, is_gestante: current.is_gestante || quickPriorityDraft.is_gestante, is_autista: current.is_autista || quickPriorityDraft.is_autista };
      // Canonicalize flags already present only in custom_data into the native columns
      // consumed by the triage context, without ever clearing a previously true flag.
      const persisted = {
        is_pne: !!((quickPatient as any)?.is_pne || quickPatient?.isPne),
        is_gestante: !!((quickPatient as any)?.is_gestante || quickPatient?.isGestante),
        is_autista: !!((quickPatient as any)?.is_autista || quickPatient?.isAutista),
      };
      const changed = Object.keys(requested).some((key) => requested[key as keyof typeof requested] && !persisted[key as keyof typeof persisted]);
      const savePriority = changed && quickPatient
        ? patientService.savePacienteCadastro(quickSelected.pacienteId, requested, "Check-in Expresso")
            .then((row) => { applySavedPaciente(row); return true; })
            .catch((error) => {
              console.error("[Agenda] Não foi possível salvar a prioridade cadastral:", error);
              return false;
            })
        : null;
      const result = await confirmCareArrival({
        id: quickSelected.id, userId: user?.id || "", userName: user?.nome || "", unitId: quickSelected.unidadeId,
        expectedPatientId: quickSelected.pacienteId, arrivalTime: nowTimeBrazilStr().slice(0, 5),
      });
      // A gravação das prioridades é concorrente, com rejeição tratada desde o início,
      // e nunca bloqueia a resposta da confirmação atômica de chegada.
      if (savePriority) void savePriority.then((saved) => {
        if (!saved) toast.warning("Chegada confirmada. Não foi possível salvar a prioridade; confira o cadastro do paciente.");
      });
      applyCareFlowAgendamentoUpdate(result.agendamento);
      const arrivalTime = String(result.fila?.hora_chegada || ""); if (arrivalTime) setArrivalMap((prev) => ({ ...prev, [quickSelected.id]: arrivalTime }));
      if (result.already_processed) toast.info("A chegada deste paciente já foi confirmada por outro terminal."); else toast.success("Chegada confirmada: " + patientName + " encaminhado para Triagem!" + (priorityLabels.length ? " Prioridade: " + priorityLabels.join(", ") + "." : ""));
      setQuickSearch(""); setQuickSelectedId(""); setQuickActiveIndex(-1); setQuickPriorityDraft({ is_pne: false, is_gestante: false, is_autista: false }); globalThis.setTimeout(() => quickSearchRef.current?.focus(), 0);
      void Promise.allSettled([queryClient.invalidateQueries({ queryKey: queryKeys.agendamentos.all }), queryClient.invalidateQueries({ queryKey: queryKeys.fila.all }), queryClient.invalidateQueries({ queryKey: queryKeys.atendimentos.all }), refreshAgendamentos(), refreshFila()]);
    } catch (error: unknown) { console.error("[Agenda] Falha no check-in expresso:", error); toast.error(error instanceof Error ? error.message : "Não foi possível confirmar a chegada. Tente novamente."); }
    finally { quickConfirmingRef.current = false; setQuickConfirming(false); }
  };
  const handleQuickSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") { event.preventDefault(); clearQuickSearch(); return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") { if (!quickSelected && quickMatches.length > 1) { event.preventDefault(); setQuickActiveIndex((current) => getQuickSelectionIndex(current, event.key === "ArrowDown" ? 1 : -1, Math.min(10, quickMatches.length))); } return; }
    if (event.key === "Enter" && !quickConfirming) { event.preventDefault(); if (quickSelected) void handleQuickArrival(); else { const candidate = quickMatches[quickActiveIndex] || (quickMatches.length === 1 ? quickMatches[0] : null); if (candidate) { setQuickSelectedId(candidate.id); setQuickActiveIndex(-1); } } }
  };
  const openQuickPatientConference = () => {
    if (!quickSelected||quickProceduresPending||quickConfirming) return;
    const prof = quickProfessional;
    const unit = unidades.find((u) => u.id === quickSelected.unidadeId);
    setConferenciaModal({
      open: true,
      pacienteId: quickSelected.pacienteId,
      modo: "chegada",
      agendamentoInfo: {
        data: quickSelected.data,
        hora: quickSelected.hora,
        tipo: quickSelected.tipo,
        profissionalNome: quickSelected.profissionalNome || prof?.nome || "",
        profissionalEspecialidade: (prof as any)?.especialidade || prof?.profissao || "",
        profissionalCbo: (prof as any)?.custom_data?.cbo || "",
        unidadeNome: unit?.nomeExibicao || unit?.nome || "",
      },
      onConfirm: () => {
        setPacientesConferidos((prev) => new Set(prev).add(quickSelected.pacienteId));
      },
    });
  };


  return (
    <div className="clinical-performance space-y-4 animate-fade-in">
      <TriageReconciliationPanel />
      {!isProfissional && selectedDate === todayLocalStr() && (
        <RadarBalcaoBar agendamentos={filtered as any} agora={relogioBalcao}
          onChegou={(id) => handleStatusChangeRef.current(id, "confirmado_chegada")}
          onFalta={(id, tipo) => { setFaltaTipoInicial(tipo); handleStatusChangeRef.current(id, "falta"); }} />
      )}
      <EncaixeBalcaoDialog vaga={encaixeVaga} onClose={() => setEncaixeVaga(null)} onEncaixar={() => {
        const v = encaixeVaga; setEncaixeVaga(null); if (!v) return;
        setSelectedDate(v.data);
        setNewAg((prev) => ({ ...prev, pacienteId: "", profissionalId: v.profissionalId, salaId: v.salaId || prev.salaId, hora: v.hora, tipo: v.tipo || prev.tipo, obs: "Encaixe de balcão na vaga liberada por falta" }));
        setDialogOpen(true);
      }} />

      <section className="rounded-2xl border border-primary/20 bg-card p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary"><Zap className="h-5 w-5" /></span>
            <div>
              <p className="font-semibold text-foreground">Check-in Expresso na Recepção</p>
              <p className="text-xs text-muted-foreground">Localize o paciente de hoje por nome, CPF ou CNS e confirme a chegada.</p>
            </div>
          </div>
          <Button type="button" variant={quickCheckinOpen ? "secondary" : "outline"} className="border-primary/30" onClick={() => {if(quickProceduresPending){toast.warning("Salve ou descarte os procedimentos antes de fechar.");return;}setQuickCheckinOpen((open) => !open);}}>
            <UserCheck className="mr-2 h-4 w-4" /> {quickCheckinOpen ? "Fechar Check-in" : "⚡ Check-in Expresso"}
          </Button>
        </div>
        {quickCheckinOpen && (
          <div className="mt-3 space-y-3">
            <Input
              ref={quickSearchRef}
              autoFocus
              value={quickSearch}
              disabled={quickProceduresPending||quickConfirming}
              onChange={(event) => { setQuickSearch(event.target.value); setQuickSelectedId(""); setQuickActiveIndex(-1); }}
              onKeyDown={handleQuickSearchKeyDown}
              placeholder="Digite CPF, CNS ou Nome do Paciente agendado para hoje... (F2 para abrir)"
              className="h-12 text-base"
              aria-label="Buscar paciente agendado para hoje"
            />
            {quickSearch.trim().length >= 2 && !quickSelected && !quickRegistrationOpen && (
              <div className="max-h-56 overflow-y-auto rounded-xl border bg-background">
                {quickMatches.length ? quickMatches.slice(0, 10).map((ag, index) => (
                  <button key={ag.id} type="button" onClick={() => { setQuickSelectedId(ag.id); setQuickActiveIndex(-1); }} className={"flex w-full items-center justify-between gap-3 border-b px-3 py-2.5 text-left last:border-0 hover:bg-muted/60 " + (quickActiveIndex === index ? "bg-accent ring-2 ring-inset ring-primary" : "")} aria-selected={quickActiveIndex === index}>
                    <span className="min-w-0"><span className="block truncate text-sm font-medium">{resolvePaciente(ag.pacienteId, ag.pacienteNome)}</span><span className="block text-xs text-muted-foreground">{ag.hora} · {ag.profissionalNome}</span></span>
                    <span className="shrink-0 text-xs text-primary">Selecionar</span>
                  </button>
                )) : <div className="space-y-2 p-3">

                  <p className="text-sm text-muted-foreground">Nenhum agendamento pendente encontrado para hoje nesta unidade.</p>

                  {can("pacientes", "can_create") && <Button type="button" size="sm" variant="outline" disabled={!quickRegistrationUnitId} onClick={() => { setQuickRegistrationTerm(quickSearch.trim()); setQuickRegistrationOpen(true); }}><Plus className="mr-2 h-4 w-4" /> Cadastrar paciente (se ainda não estiver cadastrado)</Button>}

                </div>}
                {quickMatches.length > 10 && <p className="px-3 py-2 text-xs text-muted-foreground">Exibindo os 10 primeiros resultados. Refine a busca.</p>}
              </div>
            )}
            {quickRegistrationOpen && (

              <div className="rounded-xl border bg-background p-3">

                <PatientRegistrationBoundary onBack={() => setQuickRegistrationOpen(false)}>

                  <React.Suspense fallback={<p role="status" className="p-3 text-sm">Carregando cadastro completo…</p>}>

                    <CadastroPacienteNaAgenda termo={quickRegistrationTerm} unidadeId={quickRegistrationUnitId} onBusyChange={() => {}} onCancel={() => setQuickRegistrationOpen(false)} onSaved={(row) => { applyCreatedPaciente(row); setQuickRegistrationOpen(false); setQuickSearch(""); setQuickSelectedId(""); setQuickActiveIndex(-1); toast.success("Paciente cadastrado. Para confirmar a chegada, faça primeiro um agendamento."); }} />

                  </React.Suspense>

                </PatientRegistrationBoundary>

              </div>

            )}

            {quickSelected && (
              <div className="rounded-xl border bg-background p-3 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-base font-bold text-foreground">{resolvePaciente(quickSelected.pacienteId, quickSelected.pacienteNome)}</p>
                    <p className="text-sm text-muted-foreground">Mãe: {quickPatient?.nomeMae || "Não informado"}</p>
                     {quickCpf && <p className="text-sm text-muted-foreground">CPF: {quickCpf.length === 11 ? quickCpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : quickPatient?.cpf}</p>}
                     {quickCns && <p className="text-sm text-muted-foreground">CNS: {formatCNS(quickCns)}</p>}
                    <p className="text-sm text-muted-foreground">Nascimento: {quickBirth ? `${String(quickBirth).split("-").reverse().join("/")} · ${calcularIdade(quickBirth)} anos` : "Não informado"}</p>
                    <p className="text-sm text-muted-foreground">Endereço: {quickStreet} · {quickNeighborhood}</p>
                    <p className="text-sm text-muted-foreground">Telefone: {quickPhone}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className={quickPendingFields.length ? "border-amber-500/50 bg-amber-500/10 text-amber-700" : "border-emerald-500/50 bg-emerald-500/10 text-emerald-700"}>
                      {quickPendingFields.length ? `⚠ Pendências Cadastrais Básicas: ${quickPendingFields.join(", ")}` : "✓ Cadastro CadSUS Completo"}
                    </Badge>
                    {quickAgePriority.age !== null && quickAgePriority.age >= 60 && <Badge className="bg-amber-600 text-white">{quickAgePriority.age >= 80 ? "👴 Prioridade 80+" : "👴 Idoso (60+)"}</Badge>}
                  </div>
                </div>
                <div className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
                  <p><span className="text-muted-foreground">Horário:</span> <strong>{quickSelected.hora}</strong></p>
                  <p><span className="text-muted-foreground">Profissional:</span> <strong>{quickSelected.profissionalNome || quickProfessional?.nome || "Não informado"}</strong></p>
                  <p><span className="text-muted-foreground">Especialidade:</span> {quickProfessional ? professionalDescription(quickProfessional) || "Não informada" : "Não informada"}</p>
                  <p><span className="text-muted-foreground">Atendimento:</span> {quickSelected.tipo || "Consulta"}</p>
                </div>
                <div className="mt-3"><AppointmentProcedureEditor key={JSON.stringify([user?.id,quickSelected.id,quickSelected.pacienteId,quickSelected.unidadeId])} appointment={quickSelected} allowed={canAgendaEdit&&!isProfissional&&!!user&&(isGlobalAdmin||user.unidadeId===quickSelected.unidadeId)} disabled={quickConfirming} onSaved={applyPlannedProceduresUpdate} onPending={setQuickProceduresPending}/></div>
                <div className="mt-3 flex flex-wrap gap-2" aria-label="Prioridades e mobilidade">
                  <Button type="button" size="sm" variant={quickPriorityDraft.is_pne ? "default" : "outline"} aria-pressed={quickPriorityDraft.is_pne} disabled={!quickPatient || quickExistingPriority.is_pne} onClick={() => setQuickPriorityDraft((p) => ({ ...p, is_pne: !p.is_pne }))}>♿ Cadeirante / PNE</Button>
                  <Button type="button" size="sm" variant={quickPriorityDraft.is_gestante ? "default" : "outline"} aria-pressed={quickPriorityDraft.is_gestante} disabled={!quickPatient || quickExistingPriority.is_gestante} onClick={() => setQuickPriorityDraft((p) => ({ ...p, is_gestante: !p.is_gestante }))}>🤰 Gestante</Button>
                  <Button type="button" size="sm" variant={quickPriorityDraft.is_autista ? "default" : "outline"} aria-pressed={quickPriorityDraft.is_autista} disabled={!quickPatient || quickExistingPriority.is_autista} onClick={() => setQuickPriorityDraft((p) => ({ ...p, is_autista: !p.is_autista }))}>🧩 TEA / Autista</Button>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" onClick={() => void handleQuickArrival()} disabled={quickConfirming||quickProceduresPending} className="bg-emerald-600 text-white hover:bg-emerald-700">
                    <Zap className="mr-2 h-4 w-4" /> {quickConfirming ? "Confirmando..." : "Confirmar Chegada Agora (Enter)"}
                  </Button>
                  <Button type="button" variant="outline" disabled={quickProceduresPending||quickConfirming} onClick={openQuickPatientConference}>
                    <FileText className="mr-2 h-4 w-4" /> Conferência Completa / Atualizar Dados
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-display text-foreground">Agenda</h1>
          <EscalaProfissionais />
          {(isMaster || can("cockpit_unidade", "can_view")) && <Button variant="link" onClick={() => navigate("/painel/cockpit-ao-vivo")}>Cockpit ao Vivo</Button>}
          <p className="text-muted-foreground text-sm">
            {isProfissional ? "Pacientes confirmados para atendimento" : "Gerenciar agendamentos"}
          </p>
        </div>
        
        <div className="flex flex-col gap-2">
          <div className="flex gap-2 flex-wrap justify-end">
            {!isProfissional && (
              <>
                {/* Botão de disparo em massa — apenas MASTER e RECEPCAO */}
                {(user?.role === "master" || user?.role === "recepcao") && (
                  <AgendaNotificacoesMassa
                    agendamentos={agendamentos}
                    pacientes={pacientes}
                    unidades={unidades}
                    selectedDate={selectedDate}
                    userUnidadeId={user?.unidadeId || ""}
                    userUsuario={user?.usuario || ""}
                  />
                )}
                {/* NOVO: botão Pendentes Online com badge */}
                {canAprovar && agendamentosPendentesOnline.length > 0 && (
                  <Button
                    variant={abaAtiva === "pendentes" ? "default" : "outline"}
                    onClick={() => setAbaAtiva(abaAtiva === "pendentes" ? "agenda" : "pendentes")}
                  >
                    <Bell className="w-4 h-4 mr-2" />
                    Pendentes Online
                    <span className="ml-2 inline-flex items-center justify-center w-5 h-5 text-xs font-bold rounded-full bg-destructive text-destructive-foreground">
                      {agendamentosPendentesOnline.length}
                    </span>
                  </Button>
                )}
                
                {(user?.role === "master" || user?.role === "recepcao") && canEdit && (
                  <>
                    <Button variant="outline" size="sm" onClick={() => setRemanejarOpen(true)}>
                      <RotateCcw className="w-4 h-4 mr-1" />Mover agendamentos
                    </Button>
                    <RemanejarLoteDialog open={remanejarOpen} onOpenChange={setRemanejarOpen} dataOrigem={selectedDate}
                      agendamentos={agendamentos as any} profissionais={profissionais as any}
                      updateAgendamento={updateAgendamento} logAction={logAction} user={user}
                      onDone={async (dest) => { await loadAgendaRange(dest, dest); await refreshAgendamentos(); }} />
                  </>
                )}
                {((user?.role === "master" || user?.role === "recepcao") && can("agenda", "can_create") || searchScope) && (
                  <LocalizarVagasPanel
                    key={searchScope ? location.key : "agenda"} regulation={regulation} manualScope={manualScope} onDismissRegulation={dismissRegulation} onDismissManualScope={dismissRegulation}
                    onUseManualSearch={regulation ? () => {
                      const candidate: ManualAvailabilityScope = { professionalId: regulation.professionalId, unitId: regulation.unitId,
                        specialty: regulation.specialty, days: regulation.days as 7 | 15 | 30, candidates: [] };
                      if (!scopeAllowedManual(candidate)) return;
                      navigate(location.pathname + location.search, { replace: true, state: { manualAvailability: candidate } });
                    } : undefined}
                    profissionais={searchScope ? profissionais.filter(p=>p.id===searchScope.professionalId).map(p=>({...p, unidadeId:searchScope.unitId})) : profissionais}
                    unidades={unidadesVisiveis}
                    getAvailableSlots={getAvailableSlots}
                    loadAgendaRange={(a, b) => loadAgendaRange(a, b)}
                    onPick={(profId, date, hora, target) => {
                      if (target) {
                        dismissRegulation();
                        if (!scopeAllowed(target) || !getAvailableSlots(profId,target.unitId,date,false,0).includes(hora)) {
                          toast.warning("Vaga não confirmada. Atualize o cockpit."); return;
                        }
                        setRegulatedBooking(target);
                        setSelectedDate(date);
                        setPacientesConferidos(new Set());
                        setNovoAgStep("agendamento");
                        setNewAg({profissionalId:profId, pacienteId:target.patientId || "", hora, salaId:"",tipo:"Consulta",obs:""});
                        setDialogOpen(true);
                        return;
                      }
                      const prof = profissionais.find((p) => p.id === profId);
                      if (manualScope && (!scopeAllowedManual(manualScope) || manualScope.professionalId !== profId)) {
                        toast.warning("O escopo da busca mudou. Consulte novamente as vagas."); return;
                      }
                      // Revalida o horário com a regra oficial da Agenda antes de abrir o modal.
                      const ainda = prof ? getAvailableSlots(profId, manualScope?.unitId || prof.unidadeId, date, false, null).includes(hora) : false;
                      if (manualScope) dismissRegulation();
                      setManualBookingScope(manualScope);
                      setSelectedDate(date);
                      if (manualScope) {
                        setPacientesConferidos(new Set());
                        setNovoAgStep("agendamento");
                      }
                      setNewAg((prev) => ({ ...prev, pacienteId: manualScope ? "" : prev.pacienteId, profissionalId: profId, hora: ainda ? hora : "" }));
                      if (!ainda) toast.warning("Esse horário não está mais livre. Escolha outro no formulário.");
                      setDialogOpen(true);
                    }}
                  />
                )}
                <Dialog
                  open={dialogOpen}
                  onOpenChange={(open) => {
                    if (savingPacienteNovo) return;
                    setDialogOpen(open);
                    if (!open && regulatedBooking) {
                      setRegulatedBooking(undefined);
                    }
                    if (!open && manualBookingScope) {
                      setManualBookingScope(undefined);
                      setNewAg({ pacienteId:"", profissionalId:"", hora:"", salaId:"", tipo:"Consulta", obs:"" });
                    }
                    if (!open) { setPacientesConferidos(new Set()); setNovoAgStep('agendamento'); setTermoInicialCadastro(''); }
                  }}
                >
                  <DialogTrigger asChild>
                    <Button className="gradient-primary text-primary-foreground">
                      <Plus className="w-4 h-4 mr-2" /> Novo Agendamento
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="font-display">{novoAgStep === 'agendamento' ? 'Novo Agendamento' : 'Cadastro Completo de Paciente'}</DialogTitle>
                </DialogHeader>
                {novoAgStep === 'cadastro_paciente' ? <PatientRegistrationBoundary onBack={() => { setNovoAgStep('agendamento'); setTermoInicialCadastro(''); }}><React.Suspense fallback={<p role="status" className="p-4 text-sm">Carregando cadastro completo…</p>}>
                  <CadastroPacienteNaAgenda termo={termoInicialCadastro}
                    unidadeId={user?.unidadeId || profissionais.find(p => p.id === newAg.profissionalId)?.unidadeId || ''}
                    onBusyChange={setSavingPacienteNovo}
                    onCancel={() => { setNovoAgStep('agendamento'); setTermoInicialCadastro(''); }}
                    onSaved={(row) => {
                      applyCreatedPaciente(row);
                      setPacientesConferidos(prev => new Set(prev).add(String(row.id)));
                      setNewAg(prev => ({ ...prev, pacienteId: String(row.id) }));
                      setNovoAgStep('agendamento'); setTermoInicialCadastro('');
                    }} />
                </React.Suspense></PatientRegistrationBoundary> : <div className="space-y-6">
                  <div className="space-y-2">
                    <Label>Paciente</Label>
                    <BuscaPaciente
                      pacientes={pacientes}
                      value={newAg.pacienteId}
                      onChange={(id) => handlePacienteSelecionadoNovoAg(id)}
                      unidadeId={user?.unidadeId}
                      onCadastrarNovo={can('pacientes', 'can_create') ? (termo) => {
                        setTermoInicialCadastro(termo); setNovoAgStep('cadastro_paciente');
                      } : undefined}
                    />

                    <p className="text-xs text-muted-foreground">
                      Digite ao menos 2 letras do nome, CPF, CNS ou telefone para localizar o paciente.
                    </p>

                    {newAg.pacienteId && !pacientesConferidos.has(newAg.pacienteId) && (
                      <p className="text-xs text-warning">
                        ⚠ Conferência de dados pendente — selecione novamente o paciente para abrir o modal.
                      </p>
                    )}
                    {newAg.pacienteId && pacientesConferidos.has(newAg.pacienteId) && (
                      <p className="text-xs text-success">✓ Dados conferidos</p>
                    )}
                    {newAg.pacienteId && (
                      <SmartSchedulingAssist
                        paciente={pacienteById.get(newAg.pacienteId)}
                        profissionalId={newAg.profissionalId}
                        profissionalNome={profissionais.find(p => p.id === newAg.profissionalId)?.nome}
                        unidadeId={selectedProfUnit}
                        date={selectedDate}
                        hora={newAg.hora}
                        onSetTipo={(tipo) => setNewAg((p) => ({ ...p, tipo }))}
                        onGoToDate={(d, h) => { selectAgendaDate(d); setNewAg((p) => ({ ...p, hora: h || '' })); }}
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label>{isDiagnosticBooking ? "Responsável pelo exame" : "Profissional"}</Label>
                      <Popover open={novoAgProfOpen} onOpenChange={setNovoAgProfOpen}>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            role="combobox"
                            className="w-full justify-between gap-2 h-auto min-h-10 py-2 px-3 text-sm font-normal bg-background border-input"
                          >
                            <span className="min-w-0 flex-1 whitespace-normal text-left">{newAg.profissionalId ? <ProfessionalOptionLabel professional={profissionais.find(p => p.id === newAg.profissionalId)} /> : "Selecionar"}
                            </span>
                            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="p-0 w-[var(--radix-popover-trigger-width)] min-w-[min(30rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)]" align="start" collisionPadding={8}>
                          <Command filter={professionalCommandFilter}>
                            <CommandInput placeholder="Buscar profissional..." className="h-9" />
                            <CommandList className="max-h-[300px]">
                              <CommandEmpty>Nenhum profissional encontrado.</CommandEmpty>
                              {profissionaisAgrupadosNovoAg.map(([categoria, lista]) => (
                                <CommandGroup key={categoria} heading={categoria}>
                                  {lista.map((p) => (
                                    <CommandItem
                                      key={p.id}
                                      value={`${p.id} ${p.nome} ${p.profissao || ''}`}
                                      keywords={[professionalSearchText(p)]}
                                      onSelect={() => {
                                        setNovoAgProfOpen(false);
                                        React.startTransition(() => setNewAg((prev) => ({ ...prev, profissionalId: p.id })));
                                      }}
                                      className="flex items-center justify-between cursor-pointer py-2"
                                    >
                                      <ProfessionalOptionLabel professional={p} />
                                      {newAg.profissionalId === p.id && <Check className="h-4 w-4 text-primary" />}
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              ))}
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                    </div>
                    <div>
                      <Label>Sala</Label>
                      <Select value={newAg.salaId} onValueChange={(v) => setNewAg((p) => ({ ...p, salaId: v, hora: "" }))}>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione" />
                        </SelectTrigger>
                        <SelectContent>
                          {salasVisiveis.filter(s=>!regulatedBooking || s.unidadeId===regulatedBooking.unitId).map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.nome}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {!isDiagnosticBooking && <div>
                    <Label>Tipo</Label>
                    <Select value={newAg.tipo} onValueChange={(v) => setNewAg((p) => ({ ...p, tipo: v }))}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Consulta">Primeira Consulta</SelectItem>
                        <SelectItem value="Retorno">Retorno</SelectItem>
                        <SelectItem value="Exame">Exame</SelectItem>
                        <SelectItem value="Procedimento">Procedimento</SelectItem>
                        <SelectItem value="Sessão de Tratamento">Sessão de Tratamento</SelectItem>
                        <SelectItem value="Urgência">Urgência</SelectItem>
                        <SelectItem value="Visita Domiciliar">Visita Domiciliar</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>}
                  {newAg.tipo !== "Sessão de Tratamento" && <PlannedProcedureField key={dialogOpen?"new-open":"new-closed"} items={exames} onChange={setExames} forceOpen={isDiagnosticBooking||["Exame","Procedimento"].includes(newAg.tipo)} disabled={createLock.isLocked}/>}
                  {isDiagnosticBooking && <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-950"><Label>Exame a agendar *</Label><Select value={selectedDiagnosticExamId} onValueChange={value => { setSelectedDiagnosticExamId(value); setNewAg(prev => ({ ...prev, hora: "" })); }}><SelectTrigger><SelectValue placeholder="Selecione o exame" /></SelectTrigger><SelectContent>{diagnosticRoomConfig?.exames.map(exam => <SelectItem key={exam.id} value={exam.id}>{exam.tipoExame}</SelectItem>)}</SelectContent></Select><strong>{selectedDiagnosticExam?.tipoExame || "Selecione um exame"}</strong><p className="text-xs">Agendamento por aparelho • slot de {selectedDiagnosticExam?.duracaoSlot || "—"} minutos. O responsável selecionado será registrado no agendamento.</p>{selectedDiagnosticExam?.exigePreparo && <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2"><strong>Preparo cadastrado pela unidade</strong><p className="mt-1 whitespace-pre-wrap">{selectedDiagnosticExam.instrucoesPreparo || "A unidade exige preparo, mas ainda não cadastrou as instruções. Confirme antes de agendar."}</p></div>}<p className="text-xs">Contraste: {selectedDiagnosticExam?.exigeContraste || "—"} • Prazo de resultado: {selectedDiagnosticExam?.prazoResultadoDias || 0} dia(s)</p></div>}
                  <div>
                    <Label>{isDiagnosticBooking ? "Horários disponíveis do aparelho" : isTurnoMode ? 'Turno de Atendimento' : 'Horário Disponível'}</Label>
                    {!isDiagnosticBooking && newAg.profissionalId && (
                      <div className="space-y-2">
                        <SlotInfoBadge
                          profissionalId={newAg.profissionalId}
                          unidadeId={selectedProfUnit}
                          date={selectedDate}
                          hora={newAg.hora}
                          className="mt-1 mb-2"
                        />
                      </div>
                    )}
                    {isDiagnosticBooking ? (
                      <div className="mt-2 space-y-2">
                        {diagnosticRoomLoading ? <p className="text-xs text-muted-foreground">Carregando horários do aparelho...</p> : diagnosticSlots.length ? <div className="grid grid-cols-4 gap-2">{diagnosticSlots.map(slot => <Button key={slot} size="sm" variant={newAg.hora === slot ? "default" : "outline"} onClick={() => setNewAg(p => ({ ...p, hora: slot }))}>{slot}</Button>)}</div> : <p className="text-xs text-warning">Não há horários livres para este aparelho nesta data.</p>}
                        <p className="text-xs text-muted-foreground">A duração do exame e a disponibilidade da sala controlam os horários. Não é aplicada a grade comum do profissional.</p>
                      </div>
                    ) : isTurnoMode ? (
                      /* === TURNO MODE: show turno cards === */
                      <div className="space-y-2 mt-2">
                        {newAgTurnoInfo.map((t) => {
                          const isSelected = newAg.hora >= t.horaInicio && newAg.hora < t.horaFim;
                          const pct = t.vagasTotal > 0 ? (t.vagasOcupadas / t.vagasTotal) * 100 : 0;
                          
                          // A recepção fica bloqueada se não houver vagas LIVRES INTERNAS
                          const lotadoBlocked = t.vagasLivresInternas <= 0 && !isMaster;
                          const lotadoOverride = t.vagasLivresInternas <= 0 && isMaster;
                          
                          return (
                            <div key={t.turnoId} className="space-y-1">
                              <button
                                type="button"
                                disabled={lotadoBlocked}
                                onClick={() => setNewAg((p) => ({ ...p, hora: t.horaInicio }))}
                                className={cn(
                                  'w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 text-left transition-all',
                                  isSelected && !lotadoOverride && 'border-primary bg-primary/5 shadow-sm',
                                  isSelected && lotadoOverride && 'border-warning bg-warning/10 shadow-sm',
                                  !isSelected && !lotadoBlocked && 'border-border hover:border-primary/40 hover:bg-muted/30',
                                  !isSelected && lotadoOverride && 'border-warning/40 bg-warning/5 hover:border-warning hover:bg-warning/10 cursor-pointer',
                                  lotadoBlocked && 'border-destructive/20 bg-destructive/5 cursor-not-allowed opacity-60',
                                )}
                              >
                              <span className="text-xl">{(t.periodo || t.nome) === 'Manhã' ? '🌅' : (t.periodo || t.nome) === 'Tarde' ? '🌆' : '🌙'}</span>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-sm text-foreground">{t.descricao || t.nome}</span>
                                  <span className="text-xs text-muted-foreground">
                                    {t.descricao ? `${t.periodo || t.nome} • ` : ''}{t.horaInicio} – {t.horaFim}
                                  </span>
                                </div>
                                <div className="mt-1.5 w-full bg-muted rounded-full h-1.5">
                                  <div
                                    className={cn(
                                      'h-1.5 rounded-full transition-all',
                                      pct >= 90 ? 'bg-destructive' : pct >= 60 ? 'bg-warning' : 'bg-success',
                                    )}
                                    style={{ width: `${Math.min(100, pct)}%` }}
                                  />
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                {t.excedido ? (
                                  <span className={cn(
                                    "text-xs font-bold px-2 py-1 rounded-full",
                                    isMaster ? "bg-warning/20 text-warning" : "bg-destructive/10 text-destructive"
                                  )}>
                                    {t.vagasOcupadas} de {t.vagasTotal} {isMaster ? '(forçar)' : '(excedido)'}
                                  </span>
                                  ) : t.vagasLivresInternas <= 0 ? (
                                    <span className={cn(
                                      "text-xs font-bold px-2 py-1 rounded-full",
                                      isMaster ? "bg-warning/20 text-warning" : "bg-destructive/10 text-destructive"
                                    )}>
                                      {isMaster ? 'Internas Esgotadas (forçar)' : 'Internas Esgotadas'}
                                    </span>
                                  ) : (
                                    <div className="flex flex-col items-end">
                                      <span className={cn(
                                        'text-sm font-bold',
                                        pct >= 90 ? 'text-destructive' : pct >= 60 ? 'text-warning' : 'text-success',
                                      )}>
                                        {t.vagasLivresInternas} de {t.vagasTotal}
                                      </span>
                                      <span className="text-[10px] text-muted-foreground">livres internas</span>
                                    </div>
                                  )}
                                </div>
                              </button>
                              {t.vagasReservadasExterno > 0 && (
                                <div className="px-2 flex items-center justify-between text-[10px] text-muted-foreground">
                                  <span>Reserva externa: <strong>{t.vagasReservadasExterno} vagas</strong></span>
                                  <span>Ocupadas: <strong>{t.vagasOcupadasExterno}/{t.vagasReservadasExterno}</strong></span>
                                </div>
                              )}
                              {t.conflitoReservaExterna && isMaster && (
                                <div className="px-2 text-[10px] font-semibold text-destructive">
                                  Conflito: reservas externas configuradas acima da capacidade do turno.
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {newAg.hora && newAgTurnoInfo.some(t => newAg.hora >= t.horaInicio && newAg.hora < t.horaFim && t.vagasLivresInternas <= 0) && isMaster && (
                          <div className="mt-2 px-3 py-2 rounded-lg border border-warning/40 bg-warning/10 text-xs text-warning">
                            ⚠️ Atenção: Turno lotado. Você está agendando como MASTER (encaixe forçado).
                          </div>
                        )}
                        {newAgTurnoInfo.every(t => t.lotado) && !isMaster && (
                          <p className="text-sm text-destructive mt-1">
                            Todos os turnos estão lotados para esta data. Selecione outro dia.
                          </p>
                        )}
                        {(
                          <div className="mt-2 space-y-1">
                            <Label htmlFor="novo-agendamento-horario-turno">Digite o horário desejado</Label>
                            <Input
                              id="novo-agendamento-horario-turno"
                              type="time"
                              step={60}
                              value={newAg.hora}
                              onChange={(e) => setNewAg((p) => ({ ...p, hora: e.target.value }))}
                              className="w-36"
                            />
                            <p className="text-xs text-muted-foreground">
                              {(isMaster ? newAgTurnoInfo : newAgAvailableTurnWindows).map((turn) => `${turn.horaInicio}–${turn.horaFim}`).join(" • ")}
                            </p>

                          </div>
                        )}
                      </div>
                    ) : newAgSlots.length === 0 ? (
                      newAg.profissionalId ? (
                        <div className="mt-2 space-y-1">
                          <p className="text-xs text-muted-foreground">Sem horários pré-configurados. Digite o horário desejado:</p>
                          <Input
                            type="time"
                            value={newAg.hora}
                            onChange={(e) => setNewAg((p) => ({ ...p, hora: e.target.value }))}
                            className="w-32"
                          />
                        </div>
                      ) : (
                        <p className="text-sm text-warning mt-1">
                          {!newAg.profissionalId
                            ? "Selecione um profissional."
                            : selectedDate === todayLocalStr()
                              ? "Não há horários livres restantes para hoje. Selecione outro dia."
                              : "Não há horários livres nesta data. Selecione outro dia."}
                        </p>
                      )
                    ) : (
                      <div className="grid grid-cols-4 gap-2 mt-2">
                        {newAgSlots.map((slot) => (
                          <Button
                            key={slot}
                            variant={newAg.hora === slot ? "default" : "outline"}
                            className={newAg.hora === slot ? "gradient-primary text-primary-foreground" : ""}
                            size="sm"
                            onClick={() => setNewAg((p) => ({ ...p, hora: slot }))}
                          >
                            {slot}
                          </Button>
                        ))}
                        <div className="col-span-4 mt-2 flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">Ou digite:</span>
                          <Input
                            type="time"
                            step={60}
                            value={newAgSlots.includes(newAg.hora) ? "" : newAg.hora}
                            onChange={(e) => setNewAg((p) => ({ ...p, hora: e.target.value }))}
                            className="w-32"
                            placeholder="HH:MM"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  <Button
                    onClick={() => createLock.run(handleCreate)}
                    className="w-full gradient-primary text-primary-foreground"
                    disabled={createLock.isLocked || diagnosticRoomLoading || !newAg.hora || !newAgTimeAllowed || !newAg.pacienteId || !newAg.profissionalId}
                  >
                    {createLock.isLocked ? "Agendando..." : "Agendar"}
                  </Button>
                </div>}
              </DialogContent>
            </Dialog>
          </>
        )}
      </div>
    </div>
      </div>

      {/* NOVO: Painel de aprovação */}
      {abaAtiva === "pendentes" && canAprovar && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-foreground">Agendamentos Online Pendentes</h2>
            <span className="text-xs bg-warning/10 text-warning px-2 py-0.5 rounded-full font-medium">
              {agendamentosPendentesOnline.length} aguardando
            </span>
          </div>
          {agendamentosPendentesOnline.length === 0 ? (
            <Card className="shadow-card border-0">
              <CardContent className="p-8 text-center text-muted-foreground">
                <CheckCircle2 className="w-10 h-10 mx-auto mb-3 text-success/40" />
                <p>Nenhum agendamento online pendente.</p>
              </CardContent>
            </Card>
          ) : (
            agendamentosPendentesOnline.map((ag) => {
              const pac = pacientes.find((p) => p.id === ag.pacienteId);
              const unidade = unidades.find((u) => u.id === ag.unidadeId);
              const prof = funcionarios.find((f) => f.id === ag.profissionalId);
              const tipoAnexoLabel: Record<string, string> = {
                laudo: "Laudo Médico",
                encaminhamento: "Encaminhamento",
                audio: "Áudio",
                outro: "Documento",
              };
              const anexoUrl = (ag as any).attachment_url || ag.attachmentUrl;
              const anexoNome = (ag as any).attachment_name || ag.attachmentName;
              const anexoTipo = (ag as any).attachment_type || ag.attachmentType;

              return (
                <Card key={ag.id} className="shadow-card border-0 border-l-4 border-l-warning">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-foreground">{ag.pacienteNome}</p>
                        <p className="text-sm text-muted-foreground">
                          {prof?.nome || ag.profissionalNome} • {unidade?.nome} • {ag.tipo}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          📅 {new Date(ag.data + "T12:00:00").toLocaleDateString("pt-BR")} às {ag.hora}
                        </p>
                        {pac?.telefone && <p className="text-xs text-muted-foreground">📞 {pac.telefone}</p>}
                        {pac?.email && <p className="text-xs text-muted-foreground">✉️ {pac.email}</p>}
                        {ag.observacoes && <p className="text-xs text-muted-foreground mt-1">💬 {ag.observacoes}</p>}
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0">
                        Solicitado {new Date(ag.criadoEm).toLocaleDateString("pt-BR")}
                      </span>
                    </div>

                    {/* Documento */}
                    {anexoUrl ? (
                      <div className="flex items-center gap-2 p-2 bg-info/10 border border-info/20 rounded-lg">
                        <Paperclip className="w-4 h-4 text-info shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium">
                            {tipoAnexoLabel[anexoTipo || "outro"] || "Documento"} anexado
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{anexoNome || "Arquivo"}</p>
                        </div>
                        <a href={anexoUrl} target="_blank" rel="noopener noreferrer">
                          <Button size="sm" variant="outline" className="h-7 text-xs">
                            <Eye className="w-3.5 h-3.5 mr-1" /> Ver
                          </Button>
                        </a>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 p-2 bg-muted/30 rounded-lg">
                        <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                        <p className="text-xs text-muted-foreground">Nenhum documento anexado</p>
                      </div>
                    )}

                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        className="flex-1 bg-success text-success-foreground hover:bg-success/90"
                        onClick={() => handleAprovar(ag)}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Aprovar e Confirmar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 border-destructive text-destructive hover:bg-destructive/10"
                        onClick={() => {
                          setRejeicaoTarget(ag);
                          setRejeicaoMotivo("");
                        }}
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1" /> Rejeitar
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* Agenda normal */}
      {abaAtiva === "agenda" && (
        <>
          <div className="space-y-6 max-w-[1100px] mx-auto">
            <Card className="shadow-md border-0 bg-card overflow-hidden">
              <div className="p-4 border-b bg-muted/5">
                <CalendarioAgenda
                  selectedDate={selectedDate}
                  onDateChange={selectAgendaDate}
                  onVisibleRangeChange={handleAgendaVisibleRangeChange}
                  completeDates={completeAgendaDates}
                  agendamentos={agendamentos}
                  bloqueios={bloqueios}
                  disponibilidades={disponibilidades}
                  filterProf={isProfissional ? (user?.id || "all") : filterProf}
                  filterUnit={filterUnit}
                  profissionais={profissionais}
                  getAvailableSlots={getAvailableSlots}
                  getAvailableDates={getAvailableDates}
                  unidades={unidades}
                />
              </div>

              <div className="p-4 bg-card">
                <div className="flex flex-col gap-4">
                  {quickPatientId && (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 break-words">Agendamentos de <strong>{agendaSearchPatient.nome}</strong> na data selecionada</span>
                      <Button type="button" variant="ghost" size="sm" onClick={() =>
                        navigate(location.pathname + location.search, { replace: true, state: { ...location.state, quickPatient: undefined } })
                      }>Limpar paciente</Button>
                    </div>
                  )}
                  <div className="flex flex-col md:flex-row md:flex-wrap md:items-end gap-3">
                    {!isProfissional && showUnitSelector && (
                      <div className="w-full md:w-48 space-y-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground ml-1">Unidade</Label>
                        <Select
                          value={filterUnit}
                          onValueChange={(v) => {
                            setFilterUnit(v);
                            setFilterProf("all");
                          }}
                        >
                          <SelectTrigger className="h-11 text-sm font-medium">
                            <SelectValue placeholder="Unidade" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">Todas Unidades</SelectItem>
                            {unidadesVisiveis.map((u) => (
                              <SelectItem key={u.id} value={u.id}>
                                {u.nome}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    
                    {!isProfissional && <AgendaProfessionalFilter
                      professionals={profissionaisVisiveis} unitId={filterUnit} value={filterProf} onChange={setFilterProf}
                    />}

                    <div className="w-full md:flex-1 md:min-w-[320px] space-y-1.5">
                      <Label className="text-xs font-semibold text-muted-foreground ml-1">Paciente</Label>
                      <div className="relative">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                        <DebouncedInput
                          placeholder="Buscar paciente, CPF, CNS..."
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          debounceMs={300}
                          className="pl-10 h-11 text-sm font-medium bg-muted/20 border-muted focus:bg-background transition-all"
                        />
                      </div>
                    </div>

                    <div className="w-full md:w-44 space-y-1.5">
                      <Label className="text-xs font-semibold text-muted-foreground ml-1">Status</Label>
                      <Select value={statusFilter} onValueChange={setStatusFilter}>
                        <SelectTrigger className="h-11 text-sm font-medium [&>span]:truncate">
                          <SelectValue placeholder="Status" />
                        </SelectTrigger>
                        <SelectContent className="max-w-[calc(100vw_-_2rem)]">
                          {STATUS_FILTER_OPTIONS.map((o) => (
                            <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="w-full md:w-36 space-y-1.5">
                      <Label className="text-xs font-semibold text-muted-foreground ml-1">Turno</Label>
                      <Select value={turnoFilter} onValueChange={setTurnoFilter}>
                        <SelectTrigger className="h-11 text-sm font-medium [&>span]:truncate">
                          <SelectValue placeholder="Turno" />
                        </SelectTrigger>
                        <SelectContent className="max-w-[calc(100vw_-_2rem)]">
                          {TURNO_FILTER_OPTIONS.map(option => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="w-full md:w-48 space-y-1.5">
                      <Label className="text-xs font-semibold text-muted-foreground ml-1">Tipo</Label>
                      <Select value={tipoFilter} onValueChange={setTipoFilter}>
                        <SelectTrigger className="h-11 text-sm font-medium [&>span]:truncate">
                          <SelectValue placeholder="Tipo" />
                        </SelectTrigger>
                        <SelectContent className="max-w-[calc(100vw_-_2rem)]">
                          {TIPO_FILTER_OPTIONS.map(option => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {(statusFilter !== "all" || tipoFilter !== "all" || turnoFilter !== "all" || searchTerm || (filterProf !== "all" && !isProfissional)) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => { 
                          setStatusFilter("all"); 
                          setTipoFilter("all"); 
                          setTurnoFilter("all");
                          setSearchTerm("");
                          if (!isProfissional) setFilterProf("all");
                        }}
                        className="h-11 px-3 text-muted-foreground hover:text-destructive flex items-center gap-1.5"
                      >
                        <X className="w-4 h-4" />
                        <span className="text-xs font-bold uppercase tracking-tight">Limpar</span>
                      </Button>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleImprimirLista}
                      disabled={!canPrintFilteredList}
                      className="h-11 px-3 flex items-center gap-1.5 print:hidden"
                      title="Imprimir lista de agendamentos filtrados"
                    >
                      <Printer className="w-4 h-4" />
                      <span className="text-xs font-bold uppercase tracking-tight">Imprimir Lista</span>
                    </Button>

                  </div>
                </div>
              </div>
            </Card>

          </div>

          {/* Chips rápidos de status */}
          {(dayListState === 'empty' || dayListState === 'results') && <div className="flex flex-wrap gap-2">
            {STATUS_QUICK_CHIPS.map((chip) => {
              const count = chip.value === "all"
                ? statusCounts.total
                : (statusCounts.byGroup[chip.value] || 0);

              const active = statusFilter === chip.value;
              return (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(chip.value)}
                  className={cn(
                    "px-3 py-1 rounded-full text-xs font-medium border transition-colors",
                    active
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background hover:bg-muted text-foreground border-border"
                  )}
                >
                  {chip.label} <span className="opacity-70">({count})</span>
                </button>
              );
            })}
          </div>}

          {isProfissional&&queueToday&&statusFilter!=="em_atendimento"&&runningForProfessional>0&&<div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 p-2 text-xs"><span><strong>{runningForProfessional}</strong> atendimento(s) em andamento — retome quando necessário.</span><Button type="button" size="sm" variant="outline" onClick={()=>{setQueueMode("all");setStatusFilter("em_atendimento");}}>Ver em andamento</Button></div>}
          {/* Slot availability summary for selected professional */}
          {(isProfissional || filterProf !== "all") && (
            <div className="max-w-[1100px] mx-auto w-full">
              <SlotInfoBadge
                profissionalId={isProfissional ? (user?.id || "all") : filterProf}
                unidadeId={
                  filterUnit !== "all" ? filterUnit : profissionais.find((p) => p.id === (isProfissional ? (user?.id || "all") : filterProf))?.unidadeId || ""
                }
                date={selectedDate}
              />
            </div>
          )}


          {blockedForDate.length > 0 && (
            <Card className="shadow-card border-0 bg-destructive/5 ring-1 ring-destructive/20">
              <CardContent className="p-4 flex items-center gap-3">
                <CalendarOff className="w-5 h-5 text-destructive shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-destructive">🚫 Data bloqueada para agendamentos</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {blockedForDate.map((b) => b.titulo).join(" • ")}
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          {weekendInfo.isWeekend && !weekendInfo.hasAvailability && (
            <Card className="shadow-card border-0 bg-destructive/5 ring-1 ring-destructive/20">
              <CardContent className="p-4 flex items-center gap-3">
                <CalendarOff className="w-5 h-5 text-destructive shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-destructive">🔴 Fim de semana — sem atendimento</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Nenhum profissional possui disponibilidade cadastrada para este dia.
                    {user && ["master", "coordenador"].includes(user.role) && (
                      <span className="block mt-1 text-warning">
                        Master/Coordenador pode forçar encaixe ao criar agendamento.
                      </span>
                    )}
                  </p>
                </div>
              </CardContent>
            </Card>
          )}
          {weekendInfo.isWeekend && weekendInfo.hasAvailability && (
            <Card className="shadow-card border-0 bg-orange-50 ring-1 ring-orange-300 dark:bg-orange-500/10 dark:ring-orange-500/30">
              <CardContent className="p-4 flex items-center gap-3">
                <CalendarIcon className="w-5 h-5 text-orange-500 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-orange-600 dark:text-orange-400">
                    🟠 Fim de semana — com atendimento disponível
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Há profissionais com disponibilidade cadastrada para este dia.
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          {queueToday&&(dayListState==="results"||dayListState==="empty")&&<FilaPrioridadeToggle agenda mode={activeQueueMode} onChange={setQueueMode} counts={queueView.counts} ready={queueMetadata.complete&&queueStatusCompatible} urgent={queueUrgency.urgent} emergency={queueUrgency.emergency} yellow={queueUrgency.yellow}/>}
          {queueToday&&queueWaiting.length>0&&<p className="text-[11px] text-muted-foreground">{queuePositions.size?"Posição estimada na fila do profissional e unidade, calculada antes dos filtros de busca, status e prioridade. Pode mudar por risco, prioridade ou novas chegadas; não é promessa de chamada.":"Posições em conferência — aguardando dados completos da fila."}</p>}
          {queueToday&&activeQueueMode!=="all"&&<p className="text-xs text-muted-foreground">Exibindo somente a fila selecionada. A impressão, o radar e a grade completa mantêm os filtros originais da Agenda.</p>}
          <div className={`space-y-2 ${visibleAgenda.length > 50 ? 'perf-dense' : ''}`}>

            {dayListState === 'loading' || dayListState === 'error' ? (
              <Card className="shadow-card border-0">
                <CardContent className="p-8 text-center text-sm text-muted-foreground" role="status">
                  {dayListState === 'error'
                    ? 'Não foi possível carregar os agendamentos desta data. Tente novamente.'
                    : 'Carregando agendamentos desta data...'}
                </CardContent>
              </Card>
            ) : dayListState === 'empty' ? (
              <Card className="shadow-card border-0">
                <CardContent className="p-8 text-center">
                  <p className="text-muted-foreground mb-3">
                    {statusFilter==="apto_atendimento"&&isProfissional&&queueToday
                      ? "Nenhum paciente apto para atendimento neste recorte. Você pode consultar a Agenda completa."
                      : quickPatientId
                      ? "Nenhum agendamento deste paciente na data selecionada com os filtros atuais."
                      : isProfissional
                      ? "Nenhum paciente confirmado pela recepção para esta data."
                      : "Nenhum agendamento para esta data."}
                  </p>
                  {isProfissional&&statusFilter!=="all"&&<Button variant="outline" onClick={()=>{setQueueMode("all");setStatusFilter("all");}}>Ver todos os agendamentos</Button>}
                  {!isProfissional && (
                    <Button variant="outline" onClick={() => setDialogOpen(true)}>
                      <Plus className="w-4 h-4 mr-2" /> Novo Agendamento
                    </Button>
                  )}
                </CardContent>
              </Card>
            ) : visibleAgenda.length===0 ? (
              <Card className="shadow-card border-0"><CardContent className="p-5 text-center text-sm text-muted-foreground">Nenhum paciente nesta visualização. Selecione Todos para ver a Agenda completa.</CardContent></Card>
            ) : (
              <OperationalVirtualList items={visibleAgenda} threshold={12} estimateSize={140} label="Agendamentos do dia"
                renderItem={(ag, idx, onOverlayChange) => {
                const tipoInfo = tipoBadge[ag.tipo];
                const displayStatus = getDisplayStatus(ag, todayLocalStr());
                return (
                  <AgendaItemCard
                    currentDate={todayLocalStr()}
                    clockMinute={isMaster && ag.status === "em_atendimento" ? nowMinutes : undefined}
                    onOverlayChange={onOverlayChange}
                    ag={ag}
                    showMorningDivider={activeQueueMode==="all"&&idx === idxPendentesManha}
                    paciente={pacienteById.get(ag.pacienteId)}
                    unidade={unidadeById.get(ag.unidadeId)}
                    pacienteNomeResolved={resolvePaciente(ag.pacienteId, ag.pacienteNome)}
                    salaChamadaPadrao={salaChamadaByProfissional.get(`${ag.profissionalId}|${ag.unidadeId}`)}
                    lastAppt={lastProntuarios[ag.pacienteId]}
                    triageRisco={triageMap[ag.id]?.risco}
                    queueViewInfo={queueMetadata.complete&&queueWaitingIds.has(ag.id)?queueInfo(ag):undefined}
                    queueViewPosition={activeQueueMode==="all"?undefined:idx+1}
                    queuePosition={queuePositions.get(ag.id)}
                    iniciadoEm={agendamentosRaw[ag.id]?.iniciado_em ?? null}
                    displayStatus={displayStatus}
                    displayStatusLabel={statusLabels[displayStatus] || ag.status}
                    displayStatusClass={statusBadgeClass[displayStatus] || ""}
                    tipoInfo={tipoInfo}
                    user={user}
                    isProfissional={isProfissional}
                    canViewClinical={isProfissional && can("prontuario", "can_view")}
                    isMaster={!!isMaster}
                    coordenadorPodeConcluir={coordenadorPodeConcluir}
                    canEdit={canEdit}
                    canAprovar={canAprovar}
                    canRetorno={canRetorno}
                    canDelete={canAgendaDelete}
                    canAgendaEdit={canAgendaEdit}
                    alertaMinutosEmAtendimento={alertaMinutosEmAtendimento}
                    statusActions={statusActions}
                    onOpenDetalhe={stableOpenDetalhe}
                    onOpenEdit={stableOpenEdit}
                    onAprovar={stableAprovar}
                    onRejeitarInit={stableRejeitarInit}
                    onIniciarAtendimento={stableIniciarAtendimento}
                    onContinuar={stableContinuar}
                    onVerProntuario={stableVerProntuario}
                    onAbrirRetorno={stableAbrirRetorno}
                    onStatusChange={stableStatusChange}
                    onCancelInit={stableCancelInit}
                    onConcluir={stableConcluir}
                    onDeleteInit={stableDeleteInit}
                    onImprimirFicha={stableImprimirFicha}
                    onImprimirComprovante={stableComprovante}
                  />
                );
              }} />
            )}
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-2 py-3 px-4 bg-muted/30 rounded-xl border border-dashed text-[10px] text-muted-foreground mt-4">
            <span className="font-semibold uppercase tracking-wider opacity-70">Legenda:</span>
            <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-success" /> Confirmado</div>
            <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-emerald-500" /> Chegou</div>
            <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-green-500" /> Apto p/ Atendimento</div>
            <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-primary" /> Em Atendimento</div>
            <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-info" /> Concluído</div>
            <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-destructive" /> Falta / Cancelado</div>
            <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-warning" /> Pendente de Revisão</div>
          </div>
        </>
      )}

      {/* NOVO: Dialog de rejeição com motivo */}
      <Dialog
        open={!!rejeicaoTarget}
        onOpenChange={(open) => {
          if (!open) {
            setRejeicaoTarget(null);
            setRejeicaoMotivo("");
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Rejeitar Agendamento</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Agendamento de <strong className="text-foreground">{rejeicaoTarget?.pacienteNome}</strong>. O paciente
              será notificado por e-mail com o motivo.
            </p>
            <div>
              <Label>Motivo da rejeição *</Label>
              <Textarea
                value={rejeicaoMotivo}
                onChange={(e) => setRejeicaoMotivo(e.target.value)}
                placeholder="Ex: Encaminhamento inválido, data indisponível, documento ilegível..."
                rows={3}
              />
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => {
                  setRejeicaoTarget(null);
                  setRejeicaoMotivo("");
                }}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                className="flex-1"
                onClick={handleRejeitar}
                disabled={!rejeicaoMotivo.trim()}
              >
                Confirmar Rejeição
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Retorno Dialog */}
      <Dialog open={retornoDialogOpen} onOpenChange={setRetornoDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display">Agendar Retorno</DialogTitle>
          </DialogHeader>
          {retornoAg && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Paciente: <strong className="text-foreground">{retornoAg.pacienteNome}</strong>
              </p>
              <div>
                <Label>Data</Label>
                {retornoAvailableDates.length === 0 ? (
                  <p className="text-sm text-warning mt-1">Não há datas disponíveis na sua agenda.</p>
                ) : (
                  <Select
                    value={retornoForm.data}
                    onValueChange={(v) => setRetornoForm((p) => ({ ...p, data: v, hora: "" }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a data" />
                    </SelectTrigger>
                    <SelectContent>
                      {retornoAvailableDates.slice(0, 30).map((d) => {
                        const dateObj = new Date(d + "T12:00:00");
                        const label = dateObj.toLocaleDateString("pt-BR", {
                          weekday: "short",
                          day: "2-digit",
                          month: "2-digit",
                        });
                        return (
                          <SelectItem key={d} value={d}>
                            {label}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                )}
              </div>
              {retornoForm.data && (
                <div>
                  <Label>Horário</Label>
                  {retornoAvailableSlots.length === 0 ? (
                    isMaster ? (
                      <div className="mt-2 space-y-1">
                        <p className="text-xs text-muted-foreground">Master: digite o horário manualmente.</p>
                        <Input
                          type="time"
                          value={retornoForm.hora}
                          onChange={(e) => setRetornoForm((p) => ({ ...p, hora: e.target.value }))}
                          className="w-32"
                        />
                      </div>
                    ) : (
                      <p className="text-sm text-warning mt-1">Não há horários disponíveis para esta data.</p>
                    )
                  ) : (
                    <div className="grid grid-cols-4 gap-2 mt-2">
                      {retornoAvailableSlots.map((slot) => (
                        <Button
                          key={slot}
                          variant={retornoForm.hora === slot ? "default" : "outline"}
                          className={retornoForm.hora === slot ? "gradient-primary text-primary-foreground" : ""}
                          size="sm"
                          onClick={() => setRetornoForm((p) => ({ ...p, hora: slot }))}
                        >
                          {slot}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <Button
                onClick={() => retornoLock.run(handleAgendarRetorno)}
                disabled={retornoLock.isLocked || !retornoForm.data || !retornoForm.hora}
                className="w-full gradient-primary text-primary-foreground"
              >
                {retornoLock.isLocked ? "Confirmando..." : "Confirmar Retorno"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* EDITAR agendamento dialog */}
      <Dialog open={editDialogOpen} onOpenChange={(open) => { if (!open) { if(editProceduresPending){toast.warning("Salve ou descarte os procedimentos antes de fechar.");return;} setEditDialogOpen(false); setEditAg(null); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Editar Agendamento</DialogTitle>
          </DialogHeader>
          {editAg && (
            <div className="space-y-4">
              <div>
                <Label>Tipo de Atendimento</Label>
                <Select value={editAg.tipo} onValueChange={(v) => setEditAg((p) => p ? { ...p, tipo: v } : p)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Consulta">Primeira Consulta</SelectItem>
                    <SelectItem value="Retorno">Retorno</SelectItem>
                    <SelectItem value="Exame">Exame</SelectItem>
                    <SelectItem value="Procedimento">Procedimento</SelectItem>
                    <SelectItem value="Sessão de Tratamento">Sessão de Tratamento</SelectItem>
                    <SelectItem value="Urgência">Urgência</SelectItem>
                    <SelectItem value="Visita Domiciliar">Visita Domiciliar</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Data</Label>
                <Input
                  type="date"
                  value={editAg.data}
                  min={isMaster ? undefined : todayLocalStr()}
                  onChange={(e) => setEditAg((p) => p ? { ...p, data: e.target.value, hora: "" } : p)}
                />
              </div>
              <div>
                <Label>Profissional</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      className="w-full justify-between gap-2 h-auto min-h-10 py-2 px-3 text-sm font-normal bg-background border-input"
                    >
                      <span className="min-w-0 flex-1 whitespace-normal text-left">{editAg.profissionalId ? <ProfessionalOptionLabel professional={profissionais.find(p => p.id === editAg.profissionalId)} /> : "Selecionar"}
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="p-0 w-[var(--radix-popover-trigger-width)] min-w-[min(30rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)]" align="start" collisionPadding={8}>
                    <Command filter={professionalCommandFilter}>
                      <CommandInput placeholder="Buscar profissional..." className="h-9" />
                      <CommandList className="max-h-[300px]">
                        <CommandEmpty>Nenhum profissional encontrado.</CommandEmpty>
                        {Object.entries(
                          profissionais
                            .sort((a, b) => a.nome.localeCompare(b.nome))
                            .reduce((acc, p) => {
                              const cat = p.profissao || p.cargo || "Outros";
                              if (!acc[cat]) acc[cat] = [];
                              acc[cat].push(p);
                              return acc;
                            }, {} as Record<string, typeof profissionais>)
                        ).map(([categoria, lista]) => (
                          <CommandGroup key={categoria} heading={categoria}>
                            {lista.map((p) => (
                              <CommandItem
                                key={p.id}
                                value={`${p.nome} ${p.profissao || ''}`}
                                      keywords={[professionalSearchText(p)]}
                                onSelect={() => {
                                  setEditAg((prev) => prev ? ({ ...prev, profissionalId: p.id, hora: "" }) : null);
                                }}
                                className="flex items-center justify-between cursor-pointer py-2"
                              >
                                <ProfessionalOptionLabel professional={p} />
                                {editAg.profissionalId === p.id && <Check className="h-4 w-4 text-primary" />}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        ))}
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>
              <div>
                <Label>Horário</Label>
                {editAvailableSlots.length === 0 ? (
                  editTurnWindowsWithCapacity.length > 0 ? (
                    <div className="mt-2 space-y-1">
                      <p className="text-xs text-muted-foreground">
                        Digite o horário desejado (turnos: {editTurnWindowsWithCapacity.map((turn) => `${turn.horaInicio}–${turn.horaFim}`).join(" / ")}).
                      </p>
                      <Input
                        type="time"
                        step={60}
                        value={editAg.hora}
                        onChange={(e) => setEditAg((p) => p ? { ...p, hora: e.target.value } : p)}
                        className="w-36"
                      />
                    </div>
                  ) : true ? (
                    <div className="mt-2 space-y-1">
                      <p className="text-xs text-muted-foreground">Digite o horário desejado.</p>
                      <Input
                        type="time"
                        value={editAg.hora}
                        onChange={(e) => setEditAg((p) => p ? { ...p, hora: e.target.value } : p)}
                        className="w-32"
                      />
                    </div>
                  ) : (
                    <p className="text-sm text-warning mt-1">Sem horários disponíveis para esta data/profissional.</p>
                  )
                ) : (
                  <div className="grid grid-cols-4 gap-2 mt-2">
                    {editAvailableSlots.map((slot) => (
                      <Button
                        key={slot}
                        variant={editAg.hora === slot ? "default" : "outline"}
                        className={editAg.hora === slot ? "gradient-primary text-primary-foreground" : ""}
                        size="sm"
                        onClick={() => setEditAg((p) => p ? { ...p, hora: slot } : p)}
                      >
                        {slot}
                      </Button>
                    ))}
                    <div className="col-span-4 mt-2 flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        Ou digite:
                      </span>
                      <Input
                        type="time"
                        step={60}
                        value={editAvailableSlots.includes(editAg.hora) ? "" : editAg.hora}
                        onChange={(e) => setEditAg((p) => p ? { ...p, hora: e.target.value } : p)}
                        className="w-32"
                      />
                    </div>
                  </div>
                )}

              </div>
              <div>
                {originalEditAppointment&&<AppointmentProcedureEditor key={JSON.stringify([user?.id,editAg.id,originalEditAppointment.pacienteId,originalEditAppointment.unidadeId])} appointment={originalEditAppointment} allowed={canAgendaEdit&&!!user&&(isGlobalAdmin||user.unidadeId===originalEditAppointment.unidadeId)&&(!isProfissional||user.id===originalEditAppointment.profissionalId)&&editAg.tipo!=="Sessão de Tratamento"} disabled={editLock.isLocked} onSaved={applyPlannedProceduresUpdate} onPending={setEditProceduresPending}/>}
                <Label>Observações</Label>
                <Textarea
                  value={editAg.observacoes}
                  onChange={(e) => setEditAg((p) => p ? { ...p, observacoes: e.target.value } : p)}
                  rows={2}
                />
              </div>
              <Button
                onClick={() => editLock.run(handleSaveEdit)}
                className="w-full gradient-primary text-primary-foreground"
                disabled={editLock.isLocked || editProceduresPending || !editAg.hora || !editAg.profissionalId || (editScheduleChanged && !editTimeAllowed)}
              >
                {editLock.isLocked ? "Salvando..." : "Salvar Alterações"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>


      <DetalheDrawer open={detalheOpen} onOpenChange={setDetalheOpen} titulo="Detalhes do Agendamento">
        {detalheAg &&
          (() => {
            const pac = pacientes.find((p) => p.id === detalheAg.pacienteId);
            const prof = funcionarios.find((f) => f.id === detalheAg.profissionalId);
            const unidade = unidades.find((u) => u.id === detalheAg.unidadeId);
            const sala = salas.find((s) => s.id === detalheAg.salaId);
            const tipoInfo = tipoBadge[detalheAg.tipo] || {
              label: detalheAg.tipo,
              class: "bg-muted text-muted-foreground",
            };
            const tipoAnexoLabel: Record<string, string> = {
              laudo: "Laudo Médico",
              encaminhamento: "Encaminhamento",
              audio: "Áudio",
              outro: "Documento",
            };
            const anexoUrl = (detalheAg as any).attachment_url || detalheAg.attachmentUrl;
            const hojeStr = todayLocalStr();
            const isFutureAg = detalheAg.data > hojeStr;
            const podeIniciar =
              isProfissional &&
              ["aguardando_atendimento", "apto_atendimento"].includes(detalheAg.status) &&
              !isFutureAg;
            const dispStatus = getDisplayStatus(detalheAg, hojeStr);
            const fechar = (fn: () => void) => {
              setDetalheOpen(false);
              setTimeout(fn, 150);
            };
            return (
              <>
                <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground break-words">
                        {resolvePaciente(detalheAg.pacienteId, pac?.nome || detalheAg.pacienteNome)}
                      </p>
                      {user?.role === "profissional" && can("prontuario", "can_view") && detalheAg.pacienteId &&
                        <PassaporteClinico patientId={detalheAg.pacienteId} professionalId={user.id} profession={user.profissao || ""} enabled={detalheOpen} />}
                      <p className="text-xs text-muted-foreground">
                        {formatarData(detalheAg.data)} às {detalheAg.hora}
                        {prof?.nome || detalheAg.profissionalNome ? ` · ${prof?.nome || detalheAg.profissionalNome}` : ""}
                      </p>
                    </div>
                    <ContactActionButton
                      phone={pac?.telefone}
                      patientName={detalheAg.pacienteNome}
                      unitName={unidade?.nome}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <StatusBadge
                      label={statusLabels[dispStatus] || statusLabels[detalheAg.status] || detalheAg.status}
                      className={statusBadgeClass[dispStatus] || statusBadgeClass[detalheAg.status]}
                    />
                    <StatusBadge label={tipoInfo.label} className={tipoInfo.class} />
                    {triageMap[detalheAg.id]?.risco && (
                      <StatusBadge label={`Risco ${triageMap[detalheAg.id]?.risco}`} />
                    )}
                  </div>
                </div>

                <Secao titulo="Ações rápidas">
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => fechar(() => stableImprimirFicha(detalheAg))}>
                      <Printer className="w-3.5 h-3.5 mr-1" /> Imprimir ficha
                    </Button>
                    {canEdit && !["cancelado", "concluido"].includes(detalheAg.status) && (
                      <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => fechar(() => stableOpenEdit(detalheAg))}>
                        <Pencil className="w-3.5 h-3.5 mr-1" /> Editar / Remarcar
                      </Button>
                    )}
                    {podeIniciar && (
                      <Button size="sm" className="h-8 text-xs bg-success text-success-foreground hover:bg-success/90" onClick={() => fechar(() => stableIniciarAtendimento(detalheAg))}>
                        <Play className="w-3.5 h-3.5 mr-1" /> Iniciar atendimento
                      </Button>
                    )}
                    {isProfissional && detalheAg.status === "em_atendimento" && (
                      <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => fechar(() => stableContinuar(detalheAg))}>
                        <Clock className="w-3.5 h-3.5 mr-1" /> Continuar
                      </Button>
                    )}
                    {isProfissional && detalheAg.status === "concluido" && (
                      <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => fechar(() => stableVerProntuario(detalheAg))}>
                        <Eye className="w-3.5 h-3.5 mr-1" /> Ver prontuário
                      </Button>
                    )}
                  </div>
                </Secao>

                <Secao titulo="Paciente">
                  <Campo label="Nome" valor={pac?.nome || detalheAg.pacienteNome} />
                  <Campo label="CPF" valor={pac?.cpf} />
                  <Campo label="Telefone" valor={pac?.telefone} />
                  <Campo
                    label="Data de Nascimento"
                    valor={pac?.dataNascimento ? formatarData(pac.dataNascimento) : undefined}
                    hide
                  />
                  <Campo
                    label="Idade"
                    valor={pac?.dataNascimento ? calcularIdade(pac.dataNascimento) : undefined}
                    hide
                  />
                </Secao>
                <Secao titulo="Agendamento">
                  <Campo label="Data" valor={formatarData(detalheAg.data)} />
                  <Campo label="Horário" valor={detalheAg.hora} />
                  <div className="flex justify-between items-center py-1">
                    <span className="text-xs text-muted-foreground">Status</span>
                    <StatusBadge
                      label={statusLabels[detalheAg.status] || detalheAg.status}
                      className={statusBadgeClass[detalheAg.status]}
                    />
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-xs text-muted-foreground">Tipo</span>
                    <StatusBadge label={tipoInfo.label} className={tipoInfo.class} />
                  </div>
                  <Campo label="Origem" valor={detalheAg.origem} />
                </Secao>
                <Secao titulo="Atendimento">
                  <Campo label="Unidade" valor={unidade?.nome} />
                  <Campo label="Sala" valor={sala?.nome} hide />
                  <Campo
                    label="Profissional"
                    valor={
                      prof ? professionalLabel(prof) : detalheAg.profissionalNome
                    }
                  />
                </Secao>
                {/* NOVO: documento */}
                {anexoUrl && (
                  <Secao titulo="Documento Anexado">
                    <div className="flex items-center gap-2 p-2 bg-info/10 rounded-lg">
                      <Paperclip className="w-4 h-4 text-info shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium">
                          {tipoAnexoLabel[(detalheAg as any).attachment_type || detalheAg.attachmentType || "outro"]}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {(detalheAg as any).attachment_name || detalheAg.attachmentName}
                        </p>
                      </div>
                      <a href={anexoUrl} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" variant="outline" className="h-7 text-xs">
                          <Eye className="w-3.5 h-3.5 mr-1" /> Ver
                        </Button>
                      </a>
                    </div>
                  </Secao>
                )}
                {detalheAg.observacoes && (
                  <Secao titulo="Observações">
                    <p className="text-sm text-foreground">{detalheAg.observacoes}</p>
                  </Secao>
                )}
              </>
            );
          })()}
      </DetalheDrawer>

      {/* Dialog de Cancelamento com Motivo */}
      {startTarget && <AttendanceRoomDialog key={startTarget.id}
        rooms={salas.filter(room => room.ativo && room.unidadeId === startTarget.unidadeId)}
        suggestedRoomId={startTarget.salaId || user?.salaId}
        busy={startBusy} onCancel={() => setStartTarget(null)}
        onConfirm={roomId => { void handleIniciarAtendimento(startTarget, roomId); }} />}

      <Dialog open={!!cancelTarget} onOpenChange={(o) => { if (!o) { setCancelTarget(null); setCancelMotivo(''); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar Agendamento</DialogTitle>
          </DialogHeader>
          {cancelTarget && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-lg p-3 text-sm">
                <p><strong>{cancelTarget.pacienteNome}</strong></p>
                <p className="text-muted-foreground">{cancelTarget.data} às {cancelTarget.hora} — {cancelTarget.profissionalNome}</p>
              </div>
              <div className="space-y-2">
                <Label className="font-semibold">Motivo do cancelamento *</Label>
                <Select value={cancelMotivo} onValueChange={setCancelMotivo}>
                  <SelectTrigger><SelectValue placeholder="Selecione o motivo" /></SelectTrigger>
                  <SelectContent>
                    {cancelConfig.motivos.map(m => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => { setCancelTarget(null); setCancelMotivo(''); }}>Voltar</Button>
                <ActionButton
                  className="flex-1 bg-destructive text-destructive-foreground"
                  disabled={!cancelMotivo}
                  onClick={handleCancelarAgendamento}
                  loadingText="Cancelando..."
                >
                  Confirmar Cancelamento
                </ActionButton>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal de Falta com Justificativa */}
      {/* Dialog de impressão da Ficha de Atendimento Clínico */}
      <Dialog open={fichaOpen} onOpenChange={(open) => { if (!open) { setFichaOpen(false); setFichaData(null); } }}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-0">
          <DialogHeader className="px-6 pt-6 pb-4 border-b flex flex-row items-center justify-between">
            <DialogTitle className="font-display flex items-center gap-2">
              <Printer className="w-5 h-5" />
              {fichaPrintMode === "dados_pessoais" ? "Ficha Cadastral" : "Ficha de Atendimento Clínico"}
            </DialogTitle>
            <div className="flex gap-2">
              <Button size="sm" variant={fichaPrintMode === "completa" ? "default" : "outline"} onClick={() => setFichaPrintMode("completa")}>Completa</Button>
              <Button size="sm" variant={fichaPrintMode === "dados_pessoais" ? "default" : "outline"} onClick={() => setFichaPrintMode("dados_pessoais")}>Só Dados Pessoais</Button>
            </div>
          </DialogHeader>
          <div className="px-6 pb-6">
            {fichaLoading ? (
              <div className="py-10 text-center text-sm text-muted-foreground">Carregando dados da ficha...</div>
            ) : fichaData ? (
              <FichaImpressao
                data={fichaData}
                mode={fichaPrintMode}
                onPrintComplete={() => { setFichaOpen(false); setFichaData(null); }}
              />
            ) : (
              <div className="py-10 text-center text-sm text-muted-foreground">Não foi possível carregar os dados da ficha.</div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <AlertDialog open={agendamentoParaExcluir !== null} onOpenChange={(open) => { if (!open) setAgendamentoParaExcluir(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir agendamento?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir o agendamento de {agendamentoParaExcluir?.pacienteNome} às {agendamentoParaExcluir?.hora}? Esta
              ação será registrada no log de auditoria.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => {
              const target = agendamentoParaExcluir;
              setAgendamentoParaExcluir(null);
              if (target) void handleDeleteAgendamentoRef.current(target.id);
            }}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmStatusTarget} onOpenChange={(o) => { if (!o) setConfirmStatusTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmStatusTarget?.status === "atraso" ? "Confirmar atraso do paciente?" : "Confirmar remarcação?"}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1 text-sm">
                <p><span className="font-medium text-foreground">Paciente:</span> {confirmStatusTarget?.ag.pacienteNome}</p>
                <p><span className="font-medium text-foreground">Horário previsto:</span> {confirmStatusTarget?.ag.hora} — {confirmStatusTarget?.ag.data?.split("-").reverse().join("/")}</p>
                {confirmStatusTarget?.ag.profissionalNome && (
                  <p><span className="font-medium text-foreground">Profissional:</span> {confirmStatusTarget.ag.profissionalNome}</p>
                )}
                <p className="pt-2">
                  {confirmStatusTarget?.status === "atraso"
                    ? "Deseja registrar que o paciente está atrasado?"
                    : "Deseja marcar este agendamento como remarcado?"}
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const t = confirmStatusTarget;
                setConfirmStatusTarget(null);
                if (t) executarStatusChange(t.ag.id, t.status);
              }}
            >
              {confirmStatusTarget?.status === "atraso" ? "Confirmar Atraso" : "Confirmar Remarcação"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <RegistrarFaltaModal
        open={!!faltaTarget}
        tipoInicial={faltaTipoInicial}
        onOpenChange={(o) => { if (!o) { setFaltaTarget(null); setFaltaTipoInicial("injustificada"); } }}
        agendamento={faltaTarget ? {
          id: faltaTarget.id,
          pacienteId: faltaTarget.pacienteId,
          pacienteNome: faltaTarget.pacienteNome,
          profissionalId: faltaTarget.profissionalId,
          profissionalNome: faltaTarget.profissionalNome,
          data: faltaTarget.data,
          hora: faltaTarget.hora,
          unidadeId: faltaTarget.unidadeId,
          tipo: faltaTarget.tipo,
        } : null}
        onConfirm={handleRegistrarFalta}
      />
      <ConferirDadosPacienteModal
        open={conferenciaModal.open}
        onOpenChange={(o) => setConferenciaModal((p) => ({ ...p, open: o }))}
        pacienteId={conferenciaModal.pacienteId}
        modo={conferenciaModal.modo}
        agendamento={conferenciaModal.agendamentoInfo}
        onConfirm={conferenciaModal.onConfirm}
      />
      <ConcluirAtendimentoModal
        ag={concluirTarget}
        open={!!concluirTarget}
        isMaster={!!isMaster || (coordenadorPodeConcluir && user?.role === "coordenador")}
        onClose={() => setConcluirTarget(null)}
        onConcluded={async () => { await refreshAgendamentos(); }}
      />
      <RegistrarFaltaModal
        open={faltaTarget !== null}
        onOpenChange={(v) => { if (!v) setFaltaTarget(null); }}
        agendamento={faltaTarget}
        onConfirm={(dados) => handleRegistrarFalta(dados)}
      />
    </div>
  );


};

export default Agenda;
