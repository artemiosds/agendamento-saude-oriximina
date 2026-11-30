import { startClinicalAttendance } from '@/services/clinicalAttendance';
import { examesAgendados } from '@/lib/agendamentoSigtap';
import { useProgressiveResults } from "@/hooks/useProgressiveResults";
import ProcedureCidPicker from "@/components/prontuario/ProcedureCidPicker";
import { loadProcedureCidOptions, partitionProcedureCids, normalizeProcedureCid, resolveManualProcedureCid } from "@/lib/procedureCidSelection";
import AutosaveBadge, { createAutosaveIndicator } from '@/components/prontuario/AutosaveBadge';
import { useBufferedClinicalText } from '@/hooks/useBufferedClinicalText';
import { canCloseClinicalDraft, clinicalDraftKey, clinicalDraftContextId, attachClinicalDraftRecord, matchesClinicalDraftContext, findClinicalDraft, listClinicalDraftKeys, storeClinicalDraft, readClinicalDraft, clearClinicalDraft } from '@/lib/clinicalDraftRecovery';
import { withPersistentClinicalDraft, withoutPersistentClinicalDraft, readPersistentClinicalDraft, loadClinicalAppointmentRecord, shouldRecoverLocalClinicalDraft } from '@/lib/clinicalPersistentDraft';
import { instrumentoBadge } from '@/lib/sigtapInstruments';
import { usePreviousProcedures } from "@/hooks/usePreviousProcedures";
import { createTreatmentSessionOperations, type TreatmentOperationRpcClient } from "@/services/treatmentSessionOperations";
import { assertTreatmentSessionChange } from "@/lib/treatmentCycleIntegrity";
import { treatmentCycleWriter, loadTreatmentCycleSnapshot } from "@/services/treatmentCycleService";
import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { cn, todayLocalStr, nowTimeBrazilStr } from "@/lib/utils";
import { ModalAgendarSessao } from "@/components/ModalAgendarSessao";
import ChamarPacienteButton from "@/components/ChamarPacienteButton";
// Failed secondary chunks must never unmount the editor with unsaved text.
class SecondaryPanelBoundary extends React.Component<{ children: React.ReactNode; onClose?: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <div role="alert" className="p-3 text-sm text-muted-foreground">
      Não foi possível carregar este painel. O prontuário permanece aberto.
      {this.props.onClose && <Button type="button" variant="outline" size="sm" onClick={this.props.onClose}>Fechar painel</Button>}
    </div> : this.props.children;
  }
}
const AltaTratamentoDialog = React.lazy(() => import("@/components/tratamentos/AltaTratamentoDialog").then(module => ({ default: module.AltaTratamentoDialog })));
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Skeleton } from "@/components/ui/skeleton";
import FichaPacienteCabecalho from "@/components/FichaPacienteCabecalho";
import CockpitTurno from "@/components/prontuario/CockpitTurno";
import BpaCadastroAviso from "@/components/prontuario/BpaCadastroAviso";
import EvolucaoClinica from "@/components/prontuario/EvolucaoClinica";
import { CLINICAL_SCALES, validClinicalMetric, type ClinicalScale } from "@/lib/clinicalEvolution";
import { useProntuarioStructure } from "@/hooks/useProntuarioStructure";
import { useProntuarioConfig } from "@/hooks/useProntuarioConfig";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/contexts/PermissionsContext";
import { usePacientes } from "@/contexts/PacientesContext";
import { useAgendamentos } from "@/contexts/AgendamentosContext";
import { useOperacional } from "@/contexts/OperacionalContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DebouncedInput } from "@/components/ui/debounced-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DebouncedTextarea } from "@/components/ui/debounced-textarea";
import { usePtsDebouncedForm } from "@/hooks/usePtsDebouncedForm";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, FileText, Printer, Pencil, Search, CheckCircle, History, Trash2, Activity, ClipboardList, Heart, AlertTriangle, Clock, ChevronDown, Settings, X, Tag, Pencil as PencilIcon, Eye, MoreVertical, Download, Link2, Send, FlaskConical, ChevronRight, Calendar, User, MapPin, Target, CalendarClock, Eraser, ListFilter, Megaphone, UserCheck, PhoneCall, UserX } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
const HistoricoPacientePanel = React.lazy(() => import("@/components/prontuario/HistoricoPacientePanel"));
import VisitaDomiciliarProntuario from "@/components/visita-domiciliar/VisitaDomiciliarProntuario";
import { imprimirVisitaDomiciliar } from "@/lib/visitaDomiciliarPdf";
import HistoricoCentralList from "@/components/prontuario/HistoricoCentralList";
import { NovoProcedimentoModal } from "@/components/NovoProcedimentoModal";
import { procedureService } from "@/services/procedureService";
import { sigtapCodeKey, sigtapCodeLabel, uniqueSigtapCodes } from "@/lib/sigtapCode";
import {
  competenciaFromDate,
  resolveProfessionalCboReliable,
  validarCompatibilidadeClinicaSigtap,
  type SigtapClinicalValidationResult,
} from "@/lib/sigtapClinicalValidation";
import { resolveProntuarioProfessional } from "@/lib/prontuarioProfessional";
import { syncProntuarioProcedimentos, type ProntuarioProcedureLink } from "@/lib/prontuarioProcedurePersistence";
import { deleteProntuario } from "@/lib/prontuarioDeletion";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Progress } from "@/components/ui/progress";
import { useSearchParams, useNavigate, useLocation } from "react-router-dom";
import AtendimentoTimer from "@/components/AtendimentoTimer";
import { openPrintDocument } from "@/lib/printLayout";
import { downloadProntuarioPdf } from "@/lib/prontuarioPdf";
import ClinicalPatientHubHeader, { type ClinicalHubSection } from "@/components/prontuario/ClinicalPatientHubHeader";
import {collectClinicalHistory,clinicalHistorySections,escapeClinicalHtml,periodBounds,HISTORY_PAGE_SIZE,type HistoryRow} from "@/lib/clinicalRecordList";
import { Lock, FileDown } from "lucide-react";
import type { TreatmentDischargeResult } from "@/services/treatmentDischargeService";
const HistoricoClinico = React.lazy(() => import("@/components/HistoricoClinico").then(module => ({ default: module.HistoricoClinico })));
import { BuscaPaciente } from "@/components/BuscaPaciente";
import GerarDocumentoModal from "@/components/GerarDocumentoModal";
import DeclaracaoRapidaModal from "@/components/documentos/DeclaracaoRapidaModal";
import LocalErrorBoundary from "@/components/LocalErrorBoundary";
const TeamEvaluationPanel = React.lazy(() => import("@/components/prontuario/TeamEvaluationPanel"));
const DocumentosHistorico = React.lazy(() => import("@/components/DocumentosHistorico"));

import SolicitacaoExames from "@/components/SolicitacaoExames";
import LaudosDiagnosticosPaciente from "@/components/prontuario/LaudosDiagnosticosPaciente";
import PrescricaoMedicamentos from "@/components/PrescricaoMedicamentos";
import CamposEspecialidade from "@/components/CamposEspecialidade";
const HistoricoCompletoModal = React.lazy(() => import("@/components/HistoricoCompletoModal"));
import EncaminhamentoInternoModal from "@/components/EncaminhamentoInternoModal";
import SoapFieldsAdaptive from "@/components/SoapFieldsAdaptive";
import DynamicProntuarioFields from "@/components/prontuario/DynamicProntuarioFields";
import { isMedico, hasDropdownSoap } from "@/data/soapOptionsByProfession";
import { useSoapCustomOptions } from "@/hooks/useSoapCustomOptions";
import { Stamp } from "lucide-react";
import { getSoapValidationError, normalizeSoapPayload, treatmentService } from "@/services/treatmentService";
import { useRealtimeSubscription } from "@/hooks/useRealtimeSubscription";
import { solicitarChamada, getLocalSalvo, setLocalSalvo } from "@/lib/painelChamadas";

const PTS_SPECIALTIES = [
  'Fisioterapia', 'Fonoaudiologia', 'Psicologia', 'Terapia Ocupacional',
  'Neuropsicologia', 'Psicopedagogia', 'Nutrição', 'Serviço Social', 'Enfermagem',
];

import { FREQUENCY_OPTIONS_NEW, WEEKDAY_LABELS, getMaxWeekdays, isWeekdayFrequency, calculateTotalSessions, generateSessionDates, generateSessionDatesWithInfo, calcEndDateFromSessions, buildBlockedRanges } from '@/lib/treatmentSessionGenerator';

interface ProntuarioDB {
  id: string;
  paciente_id: string;
  paciente_nome: string;
  profissional_id: string;
  profissional_nome: string;
  unidade_id: string;
  sala_id: string;
  setor: string;
  agendamento_id: string;
  data_atendimento: string;
  hora_atendimento: string;
  queixa_principal: string;
  anamnese: string;
  sinais_sintomas: string;
  exame_fisico: string;
  hipotese: string;
  conduta: string;
  prescricao: string;
  solicitacao_exames: string;
  evolucao: string;
  observacoes: string;
  indicacao_retorno: string;
  motivo_alteracao: string;
  procedimentos_texto: string;
  outro_procedimento: string;
  episodio_id: string | null;
  pts_meta_id?: string | null;
  custom_data?: any;
  status?: string | null;
  criado_em: string;
  atualizado_em: string;
}

interface ProcedimentoDB {
  uuid: string;
  id: string;
  nome: string;
  profissao: string;
  especialidade: string;
  profissionais_ids: string[] | null;
  ativo: boolean;
  origem?: 'SIGTAP' | 'PERSONALIZADO';
}

interface ProntuarioListCursor {
  dataAtendimento: string;
  criadoEm: string;
  id: string;
}

interface ProntuarioListPage {
  key: string;
  rows: ProntuarioDB[];
}

interface ProntuarioListFilters {
  dataInicial: string;
  dataFinal: string;
  profissionalId: string;
  tipoRegistro: string;
}

const PRONTUARIO_LIST_PAGE_SIZE = 50;
const EMPTY_PRONTUARIO_LIST_FILTERS: ProntuarioListFilters = {
  dataInicial: "",
  dataFinal: "",
  profissionalId: "",
  tipoRegistro: "",
};

const sanitizePostgrestSearch = (value: string) =>
  value.trim().replace(/[(),]/g, " ").replace(/\s+/g, " ").replace(/[%_]/g, "\\$&");

const localDateFromYmd = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
};

const localYmdFromDate = (value?: Date) => {
  if (!value) return "";
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatFilterDate = (value: string) => {
  const date = localDateFromYmd(value);
  return date ? date.toLocaleDateString("pt-BR") : "Selecionar data";
};

const TIPOS_REGISTRO = [
  { value: 'avaliacao_inicial', label: '🟢 Avaliação Inicial' },
  { value: 'retorno', label: '🔵 Retorno' },
  { value: 'sessao', label: '🟡 Sessão' },
  { value: 'urgencia', label: '🔴 Urgência' },
  { value: 'procedimento', label: '🟣 Procedimento' },
  { value: 'visita_domiciliar', label: '🏠 Visita Domiciliar' },
  { value: 'consulta', label: 'Consulta (legado)' },
  { value: 'reavaliacao', label: 'Reavaliação (legado)' },
  { value: 'avaliacao_enfermagem', label: 'Avaliação de Enfermagem (legado)' },
  { value: 'pts', label: 'PTS (legado)' },
  { value: 'triagem_inicial', label: 'Triagem Inicial (legado)' },
];

const emptyForm = {
  paciente_id: "",
  paciente_nome: "",
  profissional_id: "",
  profissional_nome: "",
  agendamento_id: "",
  data_atendimento: todayLocalStr(),
  hora_atendimento: "",
  tipo_registro: "consulta",
  queixa_principal: "",
  anamnese: "",
  sinais_sintomas: "",
  exame_fisico: "",
  hipotese: "",
  conduta: "",
  prescricao: "",
  solicitacao_exames: "",
  evolucao: "",
  observacoes: "",
  resultado_exame: "",
  indicacao_retorno: "",
  motivo_alteracao: "",
  procedimentos_texto: "",
  outro_procedimento: "",
  episodio_id: "",
  pts_meta_id: "",
  soap_subjetivo: "",
  soap_objetivo: "",
  soap_avaliacao: "",
  soap_plano: "",
  custom_data: {} as any,
};

const DRAFT_TEXT_FIELDS = [
  "queixa_principal", "anamnese", "sinais_sintomas", "exame_fisico", "hipotese",
  "conduta", "evolucao", "observacoes", "resultado_exame", "motivo_alteracao",
  "soap_subjetivo", "soap_objetivo", "soap_avaliacao", "soap_plano",
] as const;

const classificarIMC = (imc: number): string => {
  if (imc < 18.5) return "Abaixo do peso";
  if (imc < 25) return "Normal";
  if (imc < 30) return "Sobrepeso";
  if (imc < 35) return "Obesidade grau I";
  if (imc < 40) return "Obesidade grau II";
  return "Obesidade grau III";
};

interface TriagemData {
  peso?: number;
  altura?: number;
  imc?: number;
  pressao_arterial?: string;
  temperatura?: number;
  frequencia_cardiaca?: number;
  saturacao_oxigenio?: number;
  glicemia?: number;
  alergias?: string[];
  medicamentos?: string[];
  queixa?: string;
  confirmado_em?: string;
  tecnico_nome?: string;
  tecnico_coren?: string;
  custom_data?: any;
}

const retornoOptions = [
  { value: "no_indication", label: "Sem indicação" },
  { value: "sem_retorno", label: "Sem retorno" },
  { value: "7_dias", label: "Retorno em 7 dias" },
  { value: "15_dias", label: "Retorno em 15 dias" },
  { value: "30_dias", label: "Retorno em 30 dias" },
  { value: "60_dias", label: "Retorno em 60 dias" },
  { value: "90_dias", label: "Retorno em 90 dias" },
  { value: "outro", label: "Outro prazo" },
];

const getObservacoesTexto = (value?: any): string => {
  if (!value) return "";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object") {
          if ("texto" in parsed) return parsed.texto || "";
          if ("medicamentos" in parsed && Array.isArray(parsed.medicamentos)) {
            return parsed.medicamentos.map((m: any) => `• ${m.nome || ""} ${m.dosagem || ""}`).join("\n");
          }
          if ("exames" in parsed && Array.isArray(parsed.exames)) {
            return parsed.exames.map((e: any) => `• ${e.nome || ""}`).join("\n");
          }
        }
      } catch {}
    }
    return trimmed;
  }
  if (typeof value === "object") {
    if ("texto" in value) return value.texto || "";
    return JSON.stringify(value);
  }
  return String(value);
};

const getDynamicFieldsPayload = (data: Record<string, any>) => Object.keys(data).reduce((acc: Record<string, any>, key) => {
  if (!(key in emptyForm) && data[key] !== undefined && data[key] !== null) acc[key] = data[key];
  return acc;
}, {});

const buildCustomDataPayload = (dynamicFields: Record<string, any>, specialtyFields: Record<string, string>) => ({
  ...dynamicFields,
  ...Object.fromEntries(Object.entries(specialtyFields || {}).map(([key, value]) => [`esp_${key}`, value])),
});

/**
 * Merge único e canônico de custom_data para handleSave, autosave e save de sessão.
 * Garante que NADA seja perdido: preserva form.custom_data (incl. visita_domiciliar),
 * campos dinâmicos planos do form, e campos de especialidade (com e sem prefixo esp_).
 */
const mergeFullCustomData = (
  formData: Record<string, any>,
  especialidadeFields: Record<string, any>,
  dynamicFields: Record<string, any>,
) => {
  const baseCustom =
    withoutPersistentClinicalDraft(formData?.custom_data);
  const ef = especialidadeFields || {};
  const espPrefixed = Object.fromEntries(
    Object.entries(ef).map(([key, value]) => [key.startsWith("esp_") ? key : `esp_${key}`, value]),
  );
  const merged: Record<string, any> = {
    ...baseCustom,
    ...(dynamicFields || {}),
    ...ef,
    ...espPrefixed,
  };
  // Re-afirma blocos críticos para garantir que sobrevivam ao merge
  if (baseCustom.visita_domiciliar) merged.visita_domiciliar = baseCustom.visita_domiciliar;
  return merged;
};

const sessionStatusLabels: Record<string, string> = {
  pendente_agendamento: "Ag. Agendamento",
  agendada: "Agendada",
  realizada: "Realizada",
  paciente_faltou: "Faltou",
  cancelada: "Cancelada",
  remarcada: "Remarcada",
};

type TreatmentContext = {
  patientId: string;
  prontuarioId?: string | null;
  professionalId?: string | null;
  professionalName?: string | null;
  specialty?: string | null;
  date?: string | null;
  explicitCycleId?: string | null;
  explicitPtsId?: string | null;
  explicitPtsMetaId?: string | null;
};

const normalizeContextText = (value?: string | null) =>
  (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

const getCustomDataObject = (source: any) =>
  source?.custom_data && typeof source.custom_data === "object" ? source.custom_data : {};

const getTreatmentSpecialtyFromSource = (source: any, professional?: any, userProfissao?: string) => {
  const cd = getCustomDataObject(source);
  return (
    cd.especialidade || cd.specialty || cd.profissao ||
    source?.especialidade || source?.specialty || source?.profissao ||
    professional?.profissao || professional?.cargo || userProfissao || ""
  );
};

const isDateInsideCycle = (cycle: any, date?: string | null) => {
  if (!date) return true;
  if (cycle?.start_date && date < cycle.start_date) return false;
  const end = cycle?.end_date_predicted || cycle?.end_date || cycle?.data_fim;
  if (end && date > end) return false;
  return true;
};

const isSpecialtyCompatible = (left?: string | null, right?: string | null) => {
  const a = normalizeContextText(left);
  const b = normalizeContextText(right);
  if (!a || !b) return true;
  return a === b || a.includes(b) || b.includes(a);
};

const isPtsSpecialtyCompatible = (pts: any, specialty?: string | null) => {
  const normalizedSpecialty = normalizeContextText(specialty);
  const involved = Array.isArray(pts?.especialidades_envolvidas) ? pts.especialidades_envolvidas : [];
  if (!normalizedSpecialty || involved.length === 0) return true;
  return involved.some((item: string) => isSpecialtyCompatible(item, specialty));
};

const ProntuarioPage: React.FC = () => {
  const { user, isGlobalAdmin } = useAuth();
  const { can } = usePermissions();
  const { pacientes } = usePacientes();
  const { agendamentos, updateAgendamento, refreshAgendamentos, addAgendamentoTransactionally, deleteAgendamentoTransactionally, applyTreatmentAgendamentoUpdate, applyCareFlowAgendamentoUpdate } = useAgendamentos();
  const { unidades, funcionarios, salas, bloqueios, logAction, getAvailableSlots, getAvailableDates, getTurnoInfo } = useOperacional();
  const sessionOperations = useMemo(() => createTreatmentSessionOperations({
    client: supabase as unknown as TreatmentOperationRpcClient,
    agenda: { addAgendamentoTransactionally, deleteAgendamentoTransactionally, applyTreatmentAgendamentoUpdate },
    validateCycle: async (cycleId, change) => {
      const { cycle, sessions } = await loadTreatmentCycleSnapshot(cycleId);
      if (change) assertTreatmentSessionChange(cycle, sessions, change.sessionId, change.date);
    },
    findDuplicate: async ({ patientId, professionalId, date, time, exceptAppointmentId }) => {
      let query = supabase.from('agendamentos').select('id, profissional_nome').eq('paciente_id', patientId).eq('data', date).eq('hora', time).not('status','in','("cancelado","falta","remarcado")');
      if (professionalId) query = query.eq('profissional_id', professionalId);
      if (exceptAppointmentId) query = query.neq('id', exceptAppointmentId);
      const { data, error } = await query.limit(1).maybeSingle();
      if (error) throw error;
      return data ? { professionalName: data.profissional_nome || undefined } : null;
    },
    ensurePatientCanBeScheduled: async (patientId, professionalId) => {
      const { isPacienteIsentoBloqueio, isPacienteBloqueadoParaProfissional } = await import('@/lib/faltasUtils');
      const { data: patient, error } = await supabase.from('pacientes').select('is_tfd, possui_ordem_judicial').eq('id',patientId).single();
      if (error) throw error;
      if (!isPacienteIsentoBloqueio(patient) && await isPacienteBloqueadoParaProfissional(patientId, professionalId)) throw new Error('Paciente bloqueado por faltas injustificadas. Regularize com o responsável da unidade.');
    },
    isDateBlocked: async (date, professionalId, unitId) => {
      const { data, error } = await supabase.rpc('is_date_blocked', { p_date: date, p_profissional_id: professionalId, p_unidade_id: unitId });
      if (error) throw error;
      return !!data;
    },
  }), [addAgendamentoTransactionally, deleteAgendamentoTransactionally, applyTreatmentAgendamentoUpdate]);
  const [searchParams] = useSearchParams();
  const quickPatient = useLocation().state?.quickPatient as import("@/lib/quickSearch").QuickSearchPatientLink | undefined;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const dialogOpenRef = useRef(false);
  dialogOpenRef.current = dialogOpen;
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [previousForm, setPreviousForm] = useState<typeof emptyForm | null>(null);
  // Autosave state
  const autosaveIndicator = useMemo(createAutosaveIndicator, []);
  const setAutosaveStatus = autosaveIndicator.setStatus;
  const setAutosaveAt = autosaveIndicator.setAt;
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAutosaveHashRef = useRef<string>('');
  const editIdRef = useRef<string | null>(null);
  const formRef = useRef(emptyForm);
  const autosaveInFlightRef = useRef(false);
  const performAutosaveRef = useRef<() => Promise<boolean>>(async () => false);
  const pendingAutosaveRef = useRef(false);
  const { readLatestForm, readBufferedValue, bufferText, flushText, replaceText, resetTextForm,
    textTimer, textRevision, savedTextRevision, textEpoch, textResetKey, acknowledgeTextSave,
  } = useBufferedClinicalText(formRef, setForm, () => { void performAutosaveRef.current(); }, () => setAutosaveStatus('idle'));
  const closingDraft = useRef(false);

  const savingRef = useRef(false);
  const finalizingRef = useRef(false);
  const registeringSessionRef = useRef(false);
  useEffect(() => { editIdRef.current = editId; }, [editId]);
  useEffect(() => { formRef.current = form; }, [form]);

  const syncCreatedProfessional = useCallback((saved: Pick<ProntuarioDB, "profissional_id" | "profissional_nome">, patientId: string) => {
    if (formRef.current.paciente_id !== patientId) return;
    const persistedProfessional = {
      profissional_id: saved.profissional_id || "",
      profissional_nome: saved.profissional_nome || "",
    };
    formRef.current = { ...formRef.current, ...persistedProfessional };
    setForm(current => current.paciente_id === patientId
      ? { ...current, ...persistedProfessional }
      : current);
  }, []);


  const [search, setSearch] = useState("");
  const [debouncedListSearch, setDebouncedListSearch] = useState("");
  const [listFiltersOpen, setListFiltersOpen] = useState(false);
  const [draftListFilters, setDraftListFilters] = useState<ProntuarioListFilters>(EMPTY_PRONTUARIO_LIST_FILTERS);
  const [appliedListFilters, setAppliedListFilters] = useState<ProntuarioListFilters>(EMPTY_PRONTUARIO_LIST_FILTERS);
  const [listFiltersError, setListFiltersError] = useState("");
  const [listCursor, setListCursor] = useState<{ scope: string; value: ProntuarioListCursor } | null>(null);
  const [loadedListPages, setLoadedListPages] = useState<{ scope: string; pages: ProntuarioListPage[] }>({
    scope: "",
    pages: [],
  });
  const queryPacienteId = searchParams.get("pacienteId") || "";
  const queryAgendamentoId = searchParams.get("agendamentoId") || "";
  const [activeAtendimento, setActiveAtendimento] = useState<{ agendamentoId: string; horaInicio: string } | null>(
    null,
  );
  const [finalizing, setFinalizing] = useState(false);
  const [proximoPacienteFila, setProximoPacienteFila] = useState<any | null>(null);
  const [transicaoFaltaConfirmada, setTransicaoFaltaConfirmada] = useState(false);
  const [transicaoBusy, setTransicaoBusy] = useState(false);
  const [transicaoChamadaBusy, setTransicaoChamadaBusy] = useState(false);
  const [transicaoSala, setTransicaoSala] = useState("");
  const [transicaoSalaId, setTransicaoSalaId] = useState("");
  const transicaoLockRef = useRef(false);

  // Computed: can we finalize this appointment? Based on agendamento status, not just activeAtendimento
  const canFinalize = useMemo(() => {
    if (activeAtendimento) return true;
    if (!form.agendamento_id) return false;
    const ag = agendamentos.find((a: any) => a.id === form.agendamento_id);
    return ag && ag.status === 'em_atendimento';
  }, [activeAtendimento, form.agendamento_id, agendamentos]);

  // Dados do agendamento atual para oferecer chamada independente no prontuário.
  const currentAppointmentForCall = useMemo(() => {
    const appointmentId = activeAtendimento?.agendamentoId || form.agendamento_id;
    return appointmentId
      ? (agendamentos.find((appointment: any) => appointment.id === appointmentId) as any) || null
      : null;
  }, [activeAtendimento?.agendamentoId, form.agendamento_id, agendamentos]);
  const callUnitId = String(
    currentAppointmentForCall?.unidadeId ||
    currentAppointmentForCall?.unidade_id ||
    user?.unidadeId ||
    "",
  );
  const callRoomId = currentAppointmentForCall?.salaId ||
    currentAppointmentForCall?.sala_id ||
    user?.salaId ||
    "";
  const callRoomName = String(
    currentAppointmentForCall?.salaNome ||
    currentAppointmentForCall?.sala_nome ||
    salas.find((room: any) => room.id === callRoomId && room.unidadeId === callUnitId && room.ativo)?.nome ||
    "",
  );
  const callProfessionalName = String(
    form.profissional_nome ||
    currentAppointmentForCall?.profissionalNome ||
    currentAppointmentForCall?.profissional_nome ||
    user?.nome ||
    "",
  );
  const [triagem, setTriagem] = useState<TriagemData | null>(null);
  const triagemRequestRef = useRef(0);
  const [hubView,setHubView]=useState<{patientId:string;section:ClinicalHubSection}>({patientId:"",section:"records"});
  const hubSection:ClinicalHubSection=hubView.patientId===queryPacienteId?hubView.section:"records";
  const [hubSearch,setHubSearch]=useState({patientId:"",value:""});
  const [hubDebouncedSearch,setHubDebouncedSearch]=useState({patientId:"",value:""});
  const patientListSearch=hubSearch.patientId===queryPacienteId?hubSearch.value:"";
  useEffect(()=>{if(!queryPacienteId)return;const t=window.setTimeout(()=>setHubDebouncedSearch({patientId:queryPacienteId,value:patientListSearch.trim()}),350);return()=>window.clearTimeout(t);},[queryPacienteId,patientListSearch]);
  const printRef = useRef<HTMLDivElement>(null);

  // PTS inline creation
  const [ptsOpen, setPtsOpen] = useState(false);
  const [ptsSaving, setPtsSaving] = useState(false);
  const { value: ptsForm, setValue: setPtsForm, setText: setPtsFormText, read: readPtsForm, flush: flushPtsForm, resetKey: ptsFormResetKey } = usePtsDebouncedForm({
    diagnostico_funcional: '', objetivos_terapeuticos: '',
    metas_curto_prazo: '', metas_medio_prazo: '', metas_longo_prazo: '',
    especialidades: [] as string[],
  });

  // Treatment cycle inline creation
  const [cycleOpen, setCycleOpen] = useState(false);
  const [cycleSaving, setCycleSaving] = useState(false);
  const [cycleForm, setCycleForm] = useState({
    treatment_type: '', total_sessions: 0, frequency: '1x_semana',
    start_date: todayLocalStr(), clinical_notes: '',
    weekdays: [] as number[], duration_months: 3,
  });

  const [procedimentos, setProcedimentos] = useState<ProcedimentoDB[]>([]);
  const [sigtapDisponibilizarTodos, setSigtapDisponibilizarTodos] = useState<boolean>(false);
  const [selectedProcIds, setSelectedProcIds] = useState<string[]>([]);
  const [procDetails, setProcDetails] = useState<Record<string, { quantidade: number; observacao: string }>>({});
  const [sigtapValidationByProc, setSigtapValidationByProc] = useState<Record<string, SigtapClinicalValidationResult>>({});
  const [sigtapJustificationByProc, setSigtapJustificationByProc] = useState<Record<string, string>>({});
  const [episodios, setEpisodios] = useState<{ id: string; titulo: string; status: string }[]>([]);
  const [cidsByProc, setCidsByProc] = useState<Record<string, { codigo: string; descricao: string }[]>>({});
  const [selectedCidsByProc, setSelectedCidsByProc] = useState<Record<string, string[]>>({});
  const [pacienteProcHistory, setPacienteProcHistory] = useState<{ id: string; nome: string; ultima: string; isGlobal?: boolean }[]>([]);
  const [novoProcOpen, setNovoProcOpen] = useState(false);
  const [expandedProcId, setExpandedProcId] = useState<string | null>(null);
  const [cidErrorsByProc, setCidErrorsByProc] = useState<Record<string, string>>({});
  const cidRequestsRef = useRef(new Set<string>());
  const cidCompetencia = competenciaFromDate(form.data_atendimento);
  const cidSelectionScope = `${dialogOpen}|${editId || ''}|${form.paciente_id}|${form.data_atendimento}`;
  const cidSelectionScopeRef = useRef(cidSelectionScope);
  const cidTargetRef = useRef<string | null>(null);
  cidTargetRef.current = expandedProcId && selectedProcIds.includes(expandedProcId)
    ? expandedProcId : selectedProcIds.length === 1 ? selectedProcIds[0] : null;
  const cidSelectionEpochRef = useRef(0);
  if (cidSelectionScopeRef.current !== cidSelectionScope) {
    cidSelectionScopeRef.current = cidSelectionScope;
    cidSelectionEpochRef.current += 1;
  }
  const loadCidsForProc = useCallback((procId: string) => {
    const key = `${cidCompetencia}:${procId}`;
    if (cidRequestsRef.current.has(key)) return;
    cidRequestsRef.current.add(key);
    setCidErrorsByProc(m => { const next = { ...m }; delete next[key]; return next; });
    void loadProcedureCidOptions(procId, cidCompetencia).then(list => {
      setCidsByProc(m => ({ ...m, [key]: list }));
    }).catch(error => {
      cidRequestsRef.current.delete(key);
      setCidErrorsByProc(m => ({ ...m, [key]: error instanceof Error ? error.message : 'Falha na consulta.' }));
    });
  }, [cidCompetencia]);

  useEffect(() => {
    if (dialogOpen) selectedProcIds.forEach(loadCidsForProc);
  }, [dialogOpen, selectedProcIds, loadCidsForProc]);

  const toggleExpandProc = useCallback((procId: string) => {
    setExpandedProcId((prev) => {
      const next = prev === procId ? null : procId;
      if (next) loadCidsForProc(next);
      return next;
    });
  }, [loadCidsForProc]);

  // ===== Unified Search (SIGTAP + CID-10) =====
  const [unifiedQuery, setUnifiedQuery] = useState("");
  const [unifiedResults, setUnifiedResults] = useState<{
    procedimentos: {
      codigo: string;
      nome: string;
      especialidade: string | null;
      matched_by?: 'codigo' | 'nome' | 'cid';
      cid_codigo?: string | null;
      cid_descricao?: string | null;
    }[];
    cids: { codigo: string; descricao: string }[];
  }>({ procedimentos: [], cids: [] });
  const [unifiedLoading, setUnifiedLoading] = useState(false);
  const [unifiedOpen, setUnifiedOpen] = useState(false);
  const unifiedPage = useProgressiveResults(unifiedResults, unifiedQuery);
  const visibleUnifiedProcedures = unifiedResults.procedimentos.slice(0, unifiedPage.limit);
  const visibleUnifiedCids = unifiedResults.cids.slice(0, Math.max(0, unifiedPage.limit - visibleUnifiedProcedures.length));
  const unifiedResultCount = unifiedResults.procedimentos.length + unifiedResults.cids.length;
  const unifiedDebounceRef = useRef<number | null>(null);
  const unifiedRequestRef = useRef(0);
  const selectedProcIdsRef = useRef(selectedProcIds);
  const procDetailsRef = useRef(procDetails);
  const selectedCidsByProcRef = useRef(selectedCidsByProc);

  const mergeProcedimentos = useCallback((items: ProcedimentoDB[], replaceSearchResults = false) => {
    setProcedimentos((current) => {
      const selected = replaceSearchResults
        ? current.filter((item) => selectedProcIdsRef.current.includes(item.id))
        : current;
      const merged = new Map(selected.map((item) => [item.uuid, item]));
      items.forEach((item) => merged.set(item.uuid, item));
      return Array.from(merged.values());
    });
  }, []);

  useEffect(() => {
    if (unifiedDebounceRef.current) window.clearTimeout(unifiedDebounceRef.current);
    const q = unifiedQuery.trim();
    const isCodeSearch = /^[0-9][0-9.-]*$/.test(q) && q.replace(/\D/g, '').length >= 2;
    if (!q || (!isCodeSearch && q.length < 3)) {
      unifiedRequestRef.current += 1;
      setUnifiedResults({ procedimentos: [], cids: [] });
      setUnifiedLoading(false);
      return;
    }
    const requestId = ++unifiedRequestRef.current;
    setUnifiedLoading(true);
    unifiedDebounceRef.current = window.setTimeout(async () => {
      const res = await procedureService.searchUnified(q, 30);
      if (requestId !== unifiedRequestRef.current) return;
      const limited = {
        procedimentos: uniqueSigtapCodes(res.procedimentos).slice(0, 30),
        cids: res.cids.slice(0, 30),
      };
      const hydrated = await procedureService.getSpecific({ codes: limited.procedimentos.map((item) => item.codigo) });
      if (requestId !== unifiedRequestRef.current) return;
      const allowedHydrated = hydrated.filter((item) => {
        if (item.profissionais_ids && item.profissionais_ids.length > 0 && !item.profissionais_ids.includes(user?.id || "")) return false;
        if (!sigtapDisponibilizarTodos && user?.profissao && item.profissao) {
          return item.profissao.toLowerCase() === user.profissao.toLowerCase();
        }
        return true;
      });
      const allowedCodes = new Set(allowedHydrated.map((item) => item.id));
      mergeProcedimentos(allowedHydrated, true);
      setUnifiedResults({
        procedimentos: limited.procedimentos.filter((item) => allowedCodes.has(item.codigo)),
        cids: limited.cids,
      });
      setUnifiedLoading(false);
    }, 400);
    return () => { if (unifiedDebounceRef.current) window.clearTimeout(unifiedDebounceRef.current); };
  }, [unifiedQuery, mergeProcedimentos, sigtapDisponibilizarTodos, user?.id, user?.profissao]);

  const handlePickProcedimento = useCallback(async (codigo: string, nome: string) => {
    const epoch = textEpoch.current;
    const previouslySelected = selectedProcIds.find((id) => sigtapCodeKey(id) === sigtapCodeKey(codigo));
    if (previouslySelected) {
      setExpandedProcId(previouslySelected);
      setUnifiedQuery("");
      setUnifiedOpen(false);
      return;
    }
    if (!procedimentos.some((item) => item.id === codigo)) {
      const hydrated = await procedureService.getSpecific({ codes: [codigo] });
      if (hydrated.length === 0) {
        toast.error("Não foi possível carregar os dados deste procedimento.");
        return;
      }
      if (epoch !== textEpoch.current) return;
      mergeProcedimentos(hydrated);
    }
    setSelectedProcIds((prev) => prev.includes(codigo) ? prev : [...prev, codigo]);
    setProcDetails((prev) => ({ ...prev, [codigo]: prev[codigo] || { quantidade: 1, observacao: "" } }));
    loadCidsForProc(codigo);
    setExpandedProcId(codigo);
    setUnifiedQuery("");
    setUnifiedOpen(false);
    toast.success(`Procedimento adicionado: ${codigo} — ${nome}`);
  }, [loadCidsForProc, mergeProcedimentos, procedimentos, selectedProcIds]);

  const handlePickCid = useCallback(async (cid: { codigo: string; descricao: string }) => {
    const targetProc = cidTargetRef.current;
    if (!targetProc) {
      toast.info("Selecione o procedimento realizado antes de vincular um CID.");
      return;
    }
    const scope = cidSelectionEpochRef.current;
    try {
      const options = await loadProcedureCidOptions(targetProc, cidCompetencia);
      if (scope !== cidSelectionEpochRef.current || cidTargetRef.current !== targetProc || !selectedProcIdsRef.current.includes(targetProc)) return;
      const code = normalizeProcedureCid(cid.codigo);
      if (!options.length) {
        await resolveManualProcedureCid(targetProc, cidCompetencia, code);
        if (scope !== cidSelectionEpochRef.current || cidTargetRef.current !== targetProc || !selectedProcIdsRef.current.includes(targetProc)) return;
      } else if (!options.some(item => item.codigo === code)) {
        toast.warning(`CID ${code} não relacionado ao procedimento ${targetProc} na competência ${cidCompetencia}. Registre o diagnóstico clínico no campo próprio.`);
        return;
      }
      setCidsByProc(m => ({ ...m, [`${cidCompetencia}:${targetProc}`]: options }));
      setSelectedCidsByProc(m => ({ ...m, [targetProc]: Array.from(new Set([...(m[targetProc] || []), code])) }));
      setUnifiedQuery("");
      setUnifiedOpen(false);
      toast.success(`CID ${code} vinculado ao procedimento selecionado.`);
    } catch {
      toast.error("Não foi possível conferir o vínculo CID × procedimento. Nenhum CID foi acrescentado. Tente novamente.");
    }
  }, [expandedProcId, selectedProcIds, cidCompetencia]);



  const isProfissional = user?.role === "profissional";
  const canEdit = can('prontuario', 'can_edit');
  const canDelete = can('prontuario', 'can_delete');
  const tempoLimite = user?.tempoAtendimento || 30;
  const { enabledFields: structureFields, loading: structureLoading } = useProntuarioStructure(form.tipo_registro);
  // Custom fields storage (for fields not in DB columns)
  const [customFields, setCustomFields] = useState<Record<string, string>>({});




  const soapCustom = useSoapCustomOptions(user?.id);

  const [teamDialogOpen, setTeamDialogOpen] = useState(false);
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [blankLibraryOpen, setBlankLibraryOpen] = useState(false);

  const [declRapidaOpen, setDeclRapidaOpen] = useState(false);
  const [painelDocOpen, setPainelDocOpen] = useState(false);
  const [painelDocRefresh, setPainelDocRefresh] = useState(0);
  const [encInternoOpen, setEncInternoOpen] = useState(false);
  const [historicoCompletoOpen, setHistoricoCompletoOpen] = useState(false);
  const [viewerProntuario, setViewerProntuario] = useState<any | null>(null);
  const viewerRequest = useRef(0);
  const [viewerLoading,setViewerLoading]=useState(false);
  const [historyPrinting,setHistoryPrinting]=useState(false);
  const outputBusy=useRef(false);
  const [outputId,setOutputId]=useState("");
  const [expandedRecord,setExpandedRecord]=useState("");
  const [deleteRecord,setDeleteRecord]=useState<ProntuarioDB|null>(null);
  const [historicoPacienteId, setHistoricoPacienteId] = useState<{ id: string; nome: string } | null>(null);
  const [listaExames, setListaExames] = useState<{ id: string; nome: string; codigo_sus: string; indicacao: string }[]>([]);
  const [listaPrescricao, setListaPrescricao] = useState<{ id: string; nome: string; dosagem: string; via: string; posologia: string; duracao: string }[]>([]);
  const [especialidadeFields, setEspecialidadeFields] = useState<Record<string, string>>({});

  const especialidadeFieldsRef = useRef(especialidadeFields);
  const listaExamesRef = useRef(listaExames);
  const listaPrescricaoRef = useRef(listaPrescricao);
  useEffect(() => { especialidadeFieldsRef.current = especialidadeFields; }, [especialidadeFields]);
  useEffect(() => { listaExamesRef.current = listaExames; }, [listaExames]);
  useEffect(() => { listaPrescricaoRef.current = listaPrescricao; }, [listaPrescricao]);
  useEffect(() => { selectedProcIdsRef.current = selectedProcIds; }, [selectedProcIds]);
  useEffect(() => { procDetailsRef.current = procDetails; }, [procDetails]);
  useEffect(() => { selectedCidsByProcRef.current = selectedCidsByProc; }, [selectedCidsByProc]);


  // Validação clínica SIGTAP em tempo real. Usa o profissional executor real do
  // atendimento e o paciente/data do prontuário; indisponibilidade do catálogo
  // gera estado "indeterminado", nunca incompatibilidade presumida.
  useEffect(() => {
    if (!dialogOpen || selectedProcIds.length === 0) {
      setSigtapValidationByProc({});
      return;
    }
    let cancelled = false;
    const paciente = pacientes.find((p: any) => p.id === form.paciente_id) as any;
    // Na criação, o salvamento atribui o prontuário ao usuário logado.
    // A validação deve usar esse mesmo responsável, mesmo que o formulário
    // contenha um profissional herdado do agendamento.
    const profissionalId = resolveProntuarioProfessional(Boolean(editId), form, user).id;
    const profissional =
      funcionarios.find((f: any) => f.id === profissionalId) ||
      (user?.id === profissionalId ? user : null);
    const competencia = competenciaFromDate(form.data_atendimento);
    const nascimento =
      paciente?.data_nascimento ||
      paciente?.dataNascimento ||
      paciente?.custom_data?.data_nascimento ||
      paciente?.custom_data?.dataNascimento ||
      "";
    const sexo = paciente?.sexo || paciente?.custom_data?.sexo || "";

    void resolveProfessionalCboReliable(profissional, profissionalId).then((cbo) => Promise.all(
      selectedProcIds.map(async (codigo) => {
        if (!/^\d{10}$/.test(String(codigo))) {
          return [
            codigo,
            {
              status: "indeterminado",
              procedimento: String(codigo),
              competencia,
              cbo,
              motivos: [],
              avisos: ["Procedimento sem código SIGTAP de 10 dígitos."],
              idadeMeses: null,
              instrumentos: [],
              bpaICompativel: null,
              instrumentoRotulo: "Instrumento não confirmado",
            } satisfies SigtapClinicalValidationResult,
          ] as const;
        }
        const result = await validarCompatibilidadeClinicaSigtap({
          procedimento: codigo,
          competencia,
          usarReferenciaAnterior: true,
          cbo,
          dataNascimento: nascimento,
          dataAtendimento: form.data_atendimento,
          sexo,
        });
        return [codigo, result] as const;
      }),
    )).then((entries) => {
      if (!cancelled) setSigtapValidationByProc(Object.fromEntries(entries));
    });

    return () => {
      cancelled = true;
    };
  }, [
    dialogOpen,
    selectedProcIds,
    form.paciente_id,
    form.profissional_id,
    form.data_atendimento,
    editId,
    pacientes,
    funcionarios,
    user,
  ]);


  // Sessão: cycle + PTS state
  interface CycleSession { id: string; cycle_id: string; patient_id: string; professional_id: string; session_number: number; total_sessions: number; scheduled_date: string | null; status: string; clinical_notes: string; procedure_done?: string; absence_type?: string | null; appointment_id: string | null; }
  interface ActiveCycle { id: string; patient_id: string; treatment_type: string; professional_id: string; start_date: string; end_date_predicted: string | null; frequency: string; status: string; total_sessions: number; sessions_done: number; created_at: string; unit_id: string; specialty?: string; pts_id?: string | null; }
  interface ActivePTS { id: string; patient_id: string; unit_id: string; diagnostico_funcional: string; objetivos_terapeuticos: string; metas_curto_prazo: string; metas_medio_prazo: string; metas_longo_prazo: string; especialidades_envolvidas: string[]; created_at: string; professional_id: string; status: string; updated_at?: string; }
  const [sessaoCycle, setSessaoCycle] = useState<ActiveCycle | null>(null);
  const [dischargeCycleOpen, setDischargeCycleOpen] = useState(false);
  const canDischargeCycle = Boolean(sessaoCycle && (
    can("tratamento", "can_delete") ||
    (isProfissional && sessaoCycle.professional_id === user?.id)
  ));

  const handleDischargeCycleSuccess = async (
    result: TreatmentDischargeResult,
    details: { type: string; reason: string },
  ) => {
    if (!sessaoCycle) return;
    logAction({
      acao: "alta_paciente",
      entidade: "treatment_cycle",
      entidadeId: sessaoCycle.id,
      modulo: "tratamentos",
      user,
      detalhes: {
        paciente: sessaoCycle.patient_id,
        tipo_alta: details.type,
        motivo: details.reason,
        sessoes_futuras_removidas: result.removed_sessions,
        agendamentos_futuros_removidos: result.removed_appointments,
        origem: "prontuario",
      },
    });
    setSessaoCycle({ ...sessaoCycle, status: "finalizado_alta" });
    setSessaoCycleSessions((current) => current.filter((session) =>
      session.scheduled_date < todayLocalStr() || !["pendente_agendamento", "agendada"].includes(session.status)
    ));
    void refreshAgendamentos();
    toast.success("Alta registrada com sucesso.");
  };

  const formProfessional = useMemo(
    () => funcionarios.find((f) => f.id === form.profissional_id),
    [funcionarios, form.profissional_id],
  );

  const effectiveProfissao = useMemo(() => {
    if (form.tipo_registro === 'sessao' && sessaoCycle?.specialty) {
      return sessaoCycle.specialty;
    }
    return getTreatmentSpecialtyFromSource(form, formProfessional, !editId ? user?.profissao : '') || user?.profissao;
  }, [editId, form, formProfessional, form.tipo_registro, sessaoCycle?.specialty, user?.profissao]);

  const { isBlocoVisible: isProfBlocoVisible, isBlocoRequired, config: profConfig, visibleBlocks, loading: professionalConfigLoading } = useProntuarioConfig(form.profissional_id || user?.id, form.tipo_registro, effectiveProfissao);

  const showSoapDropdown = hasDropdownSoap(effectiveProfissao);
  const [sessaoCycleSessions, setSessaoCycleSessions] = useState<CycleSession[]>([]);
  const [sessaoPts, setSessaoPts] = useState<ActivePTS | null>(null);
  const [sessaoPtsSigtap, setSessaoPtsSigtap] = useState<{ procedimento_codigo: string; procedimento_nome: string; especialidade: string }[]>([]);
  const [sessaoPtsCids, setSessaoPtsCids] = useState<{ cid_codigo: string; cid_descricao: string }[]>([]);
  const [sessaoDataLoading, setSessaoDataLoading] = useState(false);
  const [sessaoHighlightSOAP, setSessaoHighlightSOAP] = useState(false);
  const [soapErrors, setSoapErrors] = useState(false);
  const [soapEnabled, setSoapEnabled] = useState(true);
  const [soapHistoryLoading, setSoapHistoryLoading] = useState(false);
  const [soapHistoryConfirmOpen, setSoapHistoryConfirmOpen] = useState(false);
  const [soapHistoryCandidate, setSoapHistoryCandidate] = useState<{
    values: { soap_subjetivo: string; soap_objetivo: string; soap_avaliacao: string; soap_plano: string };
    sourceLabel: string;
    date: string;
  } | null>(null);
  const [sessionRegistrationRequested, setSessionRegistrationRequested] = useState(false);
  const [confirmingSessionId, setConfirmingSessionId] = useState<string | null>(null);
  const [clearingCompletedSession, setClearingCompletedSession] = useState(false);
  const soapRef = useRef<HTMLDivElement>(null);

  // Modal Agendar/Remarcar states
  const [agendarSessaoTarget, setAgendarSessaoTarget] = useState<CycleSession | null>(null);
  const [remarcarTarget, setRemarcarTarget] = useState<CycleSession | null>(null);
  const [agendarSessaoData, setAgendarSessaoData] = useState("");
  const [agendarSessaoHora, setAgendarSessaoHora] = useState("");
  const [agendarSessaoSalaId, setAgendarSessaoSalaId] = useState("");
  const [agendandoSessao, setAgendandoSessao] = useState(false);
  const [remarcarSaving, setRemarcarSaving] = useState(false);
  const [selectSessionOpen, setSelectSessionOpen] = useState(false);

  const buildTreatmentContext = useCallback((source: any = form): TreatmentContext => {
    const cd = getCustomDataObject(source);
    const professionalId = source?.profissional_id || (!editId ? user?.id : "") || "";
    const professional = funcionarios.find((f) => f.id === professionalId);
    return {
      patientId: source?.paciente_id || "",
      prontuarioId: editId,
      professionalId,
      professionalName: source?.profissional_nome || professional?.nome || "",
      specialty: getTreatmentSpecialtyFromSource(source, professional, !editId ? user?.profissao : ""),
      date: source?.data_atendimento || todayLocalStr(),
      explicitCycleId: cd.treatment_cycle_id || cd.cycle_id || cd.treatmentCycleId || null,
      explicitPtsId: cd.pts_id || cd.ptsId || null,
      explicitPtsMetaId: source?.pts_meta_id || cd.pts_meta_id || null,
    };
  }, [editId, form, funcionarios, user?.id, user?.profissao]);

  type RecoveryDraft = {
    form: typeof emptyForm; editId: string | null;
    selectedProcIds: typeof selectedProcIds; procedimentos: typeof procedimentos;
    procDetails: typeof procDetails; selectedCidsByProc: typeof selectedCidsByProc;
    listaExames: typeof listaExames; listaPrescricao: typeof listaPrescricao;
    especialidadeFields: typeof especialidadeFields; customFields: typeof customFields;
    sigtapJustificationByProc: typeof sigtapJustificationByProc; soapEnabled: boolean;
    activeAtendimento: typeof activeAtendimento;
  };
  const recoveryExtrasRef = useRef({ procedimentos, customFields, sigtapJustificationByProc, soapEnabled, activeAtendimento });
  recoveryExtrasRef.current = { procedimentos, customFields, sigtapJustificationByProc, soapEnabled, activeAtendimento };
  const recordStatusRef = useRef<string | null>(null);
  const recordUpdatedAtRef = useRef<string | null>(null);
  const captureRecoveryDraft = (): RecoveryDraft => ({
    form: readLatestForm(), editId: editIdRef.current,
    selectedProcIds: selectedProcIdsRef.current,
    procedimentos: recoveryExtrasRef.current.procedimentos.filter(proc => selectedProcIdsRef.current.includes(proc.id)),
    procDetails: procDetailsRef.current, selectedCidsByProc: selectedCidsByProcRef.current,
    listaExames: listaExamesRef.current, listaPrescricao: listaPrescricaoRef.current,
    especialidadeFields: especialidadeFieldsRef.current, customFields: recoveryExtrasRef.current.customFields,
    sigtapJustificationByProc: recoveryExtrasRef.current.sigtapJustificationByProc,
    soapEnabled: recoveryExtrasRef.current.soapEnabled, activeAtendimento: recoveryExtrasRef.current.activeAtendimento,
  });
  const editorDraftKeyRef = useRef<string | null>(null);
  const editorOpeningRef = useRef(0);
  const procedureLoadRequestRef = useRef(0);
  const episodeLoadRequestRef = useRef(0);
  const treatmentLoadRequestRef = useRef(0);
  const [pendingDrafts, setPendingDrafts] = useState<{ key: string; name: string }[]>([]);
  const refreshRecoveryDrafts = useCallback(() => {
    try {
      const drafts = user?.id && canEdit ? listClinicalDraftKeys(sessionStorage, user.id, user.unidadeId || "").flatMap(key => {
        const draft = readClinicalDraft<RecoveryDraft>(sessionStorage, key);
        if (!draft?.form || (isProfissional && draft.form.profissional_id && draft.form.profissional_id !== user.id)) return [];
        return [{ key, name: draft.form.paciente_nome || "Paciente ainda não vinculado" }];
      }) : [];
      setPendingDrafts(drafts);
    } catch { setPendingDrafts([]); }
  }, [user?.id, user?.unidadeId, canEdit, isProfissional]);
  useEffect(() => {
    refreshRecoveryDrafts();
    window.addEventListener('focus', refreshRecoveryDrafts);
    return () => window.removeEventListener('focus', refreshRecoveryDrafts);
  }, [refreshRecoveryDrafts]);

  const findRecoveryDraft = (source: typeof emptyForm, recordId?: string | null) => {
    if (!user?.id || !canEdit) return null;
    try {
      return findClinicalDraft<RecoveryDraft>(sessionStorage, user.id, user.unidadeId || "", {
        patientId: source.paciente_id, appointmentId: source.agendamento_id, recordId,
      });
    } catch { return null; }
  };
  const clearDraftForContext = useCallback((source: typeof emptyForm, recordId?: string | null) => {
    if (!user?.id) return;
    try {
      // Match the complete clinical identity, never just the patient or current UI key.
      for (const key of listClinicalDraftKeys(sessionStorage, user.id, user.unidadeId || "")) {
        if (matchesClinicalDraftContext(readClinicalDraft(sessionStorage, key), {
          patientId: source.paciente_id, appointmentId: source.agendamento_id, recordId,
        })) clearClinicalDraft(sessionStorage, key);
      }
    } catch { /* local storage must not affect confirmed saves */ }
    refreshRecoveryDrafts();
  }, [user?.id, user?.unidadeId, refreshRecoveryDrafts]);
  const beginEditorContext = () => {
    editorOpeningRef.current += 1;
    triagemRequestRef.current += 1;
    procedureLoadRequestRef.current += 1;
    episodeLoadRequestRef.current += 1;
    treatmentLoadRequestRef.current += 1;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = null;
    lastAutosaveHashRef.current = '';
    editorDraftKeyRef.current = null;
    recordStatusRef.current = null;
    recordUpdatedAtRef.current = null;
    setPreviousForm(null);
    setTriagem(null);
    setSessaoCycle(null); setSessaoCycleSessions([]);
    setSessaoPts(null); setSessaoPtsSigtap([]); setSessaoPtsCids([]);
    setSessaoDataLoading(false);
    setEpisodios([]);
    setSigtapValidationByProc({});
    setUnifiedQuery(""); setUnifiedResults({ procedimentos: [], cids: [] });
  };

  const loadSessaoData = async (contextInput: string | TreatmentContext, _professionalId?: string) => {
    const requestId = ++treatmentLoadRequestRef.current;
    const isCurrent = () => requestId === treatmentLoadRequestRef.current;
    setSessaoDataLoading(true);
    try {
      const context = typeof contextInput === 'string'
        ? buildTreatmentContext({ ...formRef.current, paciente_id: contextInput, profissional_id: _professionalId || formRef.current.profissional_id })
        : contextInput;
      const patientId = context.patientId;
      const professionalId = context.professionalId || "";
      const specialty = context.specialty || "";

      let cycle: ActiveCycle | null = null;
      if (context.explicitCycleId) {
        const { data } = await (supabase as any).from('treatment_cycles').select('*')
          .eq('id', context.explicitCycleId)
          .eq('patient_id', patientId)
          .maybeSingle();
        cycle = data as ActiveCycle | null;
      } else if (patientId && professionalId) {
        const { data } = await (supabase as any).from('treatment_cycles').select('*')
          .eq('patient_id', patientId)
          .eq('professional_id', professionalId)
          .in('status', ['em_andamento', 'ativo'])
          .order('created_at', { ascending: false });
        const list = (data || []) as ActiveCycle[];
        // Professional + active status já é autoritativo. Especialidade/data são apenas desempate
        // quando houver mais de um ciclo ativo do mesmo profissional para o mesmo paciente.
        if (list.length === 1) {
          cycle = list[0];
        } else if (list.length > 1) {
          cycle = list.find((candidate) =>
            isSpecialtyCompatible(candidate.specialty || candidate.treatment_type, specialty) &&
            isDateInsideCycle(candidate, context.date)
          ) || list.find((candidate) =>
            isSpecialtyCompatible(candidate.specialty || candidate.treatment_type, specialty)
          ) || list[0];
        }
      }
      if (!isCurrent()) return;
      setSessaoCycle(cycle || null);

      let pts: ActivePTS | null = null;
      if (context.explicitPtsId || context.explicitPtsMetaId || cycle?.pts_id) {
        let ptsId = context.explicitPtsId || cycle?.pts_id || null;
        if (!ptsId && context.explicitPtsMetaId) {
          const { data: meta } = await (supabase as any).from('pts_metas').select('pts_id').eq('id', context.explicitPtsMetaId).maybeSingle();
          ptsId = meta?.pts_id || null;
        }
        if (ptsId) {
          const { data } = await supabase.from('pts').select('*')
            .eq('id', ptsId)
            .eq('patient_id', patientId)
            .maybeSingle();
          pts = data as ActivePTS | null;
        }
      } else if (patientId && professionalId) {
        const { data } = await supabase.from('pts').select('*')
          .eq('patient_id', patientId)
          .eq('professional_id', professionalId)
          .eq('status', 'ativo')
          .order('created_at', { ascending: false });
        const list = (data || []) as ActivePTS[];
        // Mesmo princípio: profissional + status ativo é autoritativo.
        if (list.length === 1) {
          pts = list[0];
        } else if (list.length > 1) {
          pts = list.find((candidate) => isPtsSpecialtyCompatible(candidate, specialty)) || list[0];
        }
      }
      if (!isCurrent()) return;
      setSessaoPts(pts);

      if (pts) {
        const [sigtapRes, cidRes] = await Promise.all([
          (supabase as any).from('pts_sigtap').select('procedimento_codigo, procedimento_nome, especialidade').eq('pts_id', pts.id),
          (supabase as any).from('pts_cid').select('cid_codigo, cid_descricao').eq('pts_id', pts.id),
        ]);
        if (!isCurrent()) return;
        setSessaoPtsSigtap(sigtapRes.data || []);
        setSessaoPtsCids(cidRes.data || []);
      } else {
        setSessaoPtsSigtap([]);
        setSessaoPtsCids([]);
      }

      if (cycle) {
        const { data: sessions } = await (supabase as any).from('treatment_sessions').select('*')
          .eq('cycle_id', cycle.id)
          .order('session_number', { ascending: true });
        if (!isCurrent()) return;
        setSessaoCycleSessions(sessions || []);
      } else {
        setSessaoCycleSessions([]);
      }
    } catch (err) {
      console.error('[loadSessaoData]', err);
    }
    if (isCurrent()) setSessaoDataLoading(false);
  };

  const registrationReferenceDate =
    form.data_atendimento || searchParams.get('data') || todayLocalStr();
  const registrationReferenceDateLabel = registrationReferenceDate
    ? new Date(`${registrationReferenceDate}T12:00:00`).toLocaleDateString('pt-BR')
    : 'a data do prontuário';

  const availableSessionsForRegistration = useMemo(() => {
    if (!sessaoCycle || sessaoCycleSessions.length === 0) return [];

    return sessaoCycleSessions.filter(
      (session) => !['realizada', 'paciente_faltou', 'cancelada', 'remarcada'].includes(session.status),
    );
  }, [sessaoCycle, sessaoCycleSessions]);

  // Session matching the current prontuário date (for inline registration)
  const currentSessionForRegistration = useMemo(() => {
    if (!sessaoCycle || availableSessionsForRegistration.length === 0 || !registrationReferenceDate) return null;

    if (form.agendamento_id) {
      const exactAppointmentMatch = availableSessionsForRegistration.find(
        (session) =>
          session.appointment_id === form.agendamento_id &&
          session.scheduled_date === registrationReferenceDate,
      );

      if (exactAppointmentMatch) {
        return exactAppointmentMatch;
      }
    }

    return (
      availableSessionsForRegistration.find(
        (session) => session.scheduled_date === registrationReferenceDate,
      ) || null
    );
  }, [availableSessionsForRegistration, form.agendamento_id, registrationReferenceDate, sessaoCycle]);

  const isSessionRegistrationFlow = useMemo(() => {
    if (!sessaoCycle || !currentSessionForRegistration) return false;
    return sessionRegistrationRequested || form.tipo_registro === 'sessao';
  }, [currentSessionForRegistration, form.tipo_registro, sessaoCycle, sessionRegistrationRequested]);

  const sessionRegistrationError = useMemo(() => {
    if (!(sessionRegistrationRequested || form.tipo_registro === 'sessao')) return null;
    if (!sessaoCycle) return null; // No cycle is OK — user can create one
    if (!registrationReferenceDate) return 'Defina a data do prontuário para registrar a sessão.';
    // Don't block if no current session — user can still confirm past sessions from the table
    return null;
  }, [
    form.tipo_registro,
    registrationReferenceDate,
    sessaoCycle,
    sessionRegistrationRequested,
  ]);

  const handleRegistrarSessaoClick = () => {
    setSelectSessionOpen(true);
  };

  const handleSelectSessionToRegister = (session: CycleSession) => {
    if (sessionRegistrationError) {
      toast.error(sessionRegistrationError);
      return;
    }

    if (!session) {
      toast.error(`Sessão não selecionada.`);
      return;
    }

    setSelectSessionOpen(false);

    const shouldSubmitSession = sessionRegistrationRequested || form.tipo_registro === 'sessao';

    setSessionRegistrationRequested(true);
    setSoapErrors(false);
    
    const nextForm = {
      ...flushText(),
      tipo_registro: 'sessao' as const,
      data_atendimento: session.scheduled_date || form.data_atendimento || registrationReferenceDate,
      agendamento_id: form.agendamento_id || session.appointment_id || '',
    };
    
    setForm(nextForm);

    if (shouldSubmitSession) {
      const effectiveError = null;
      if (effectiveError) {
        setSoapErrors(true);
        setSessaoHighlightSOAP(true);
        setTimeout(() => {
          soapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);
        setTimeout(() => setSessaoHighlightSOAP(false), 4000);
        toast.error(effectiveError);
        return;
      }

      void handleSave(nextForm);
      return;
    }


    setSessaoHighlightSOAP(true);
    setTimeout(() => {
      soapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
    setTimeout(() => setSessaoHighlightSOAP(false), 4000);
  };

  const sessionSoapPayload = useMemo(
    () =>
      normalizeSoapPayload({
        subjetivo: form.soap_subjetivo,
        objetivo: form.soap_objetivo,
        avaliacao: form.soap_avaliacao,
        plano: form.soap_plano,
      }),
    [form.soap_avaliacao, form.soap_objetivo, form.soap_plano, form.soap_subjetivo],
  );

  const sessionSoapValidationError = useMemo(
    () => getSoapValidationError(sessionSoapPayload, { required: false }),
    [sessionSoapPayload, soapEnabled, effectiveProfissao],
  );

  const canConfirmSessionRegistration = useMemo(
    () => Boolean(currentSessionForRegistration && sessaoCycle && !sessionRegistrationError && (form.tipo_registro === 'visita_domiciliar' || !soapEnabled || !sessionSoapValidationError)),
    [currentSessionForRegistration, sessaoCycle, sessionRegistrationError, sessionSoapValidationError, soapEnabled, form.tipo_registro],
  );


  // Medications & exam types state
  interface MedicationDB {
    id: string; nome: string; principio_ativo: string; classe_terapeutica: string;
    apresentacao: string; dosagem_padrao: string; via_padrao: string; is_global: boolean;
    profissional_id: string | null; ativo: boolean;
  }
  const [medications, setMedications] = useState<MedicationDB[]>([]);
  const [profPreferences, setProfPreferences] = useState<{ tipo: string; item_id: string; desabilitado: boolean }[]>([]);

  // Derived: active medications (filtered by preferences)
  const activeMedications = useMemo(() => {
    const disabledMedIds = new Set(
      profPreferences.filter(p => p.tipo === 'medication' && p.desabilitado).map(p => p.item_id)
    );
    return medications.filter(m => m.ativo && !disabledMedIds.has(m.id));
  }, [medications, profPreferences]);

  useEffect(() => {
    if (!user?.id) return;
    const profId = user.id;
    const loadAll = async () => {
      const { procedureService } = await import("@/services/procedureService");
      const [medsRes, prefsRes, sigCfg] = await Promise.all([
        (supabase as any).from("medications").select("*").or(`is_global.eq.true,profissional_id.eq.${profId}`),
        supabase.from("professional_preferences").select("tipo,item_id,desabilitado").eq("profissional_id", profId),
        procedureService.getSigtapConfig(user?.unidadeId || null),
      ]);
      if (medsRes.data) setMedications(medsRes.data as MedicationDB[]);
      if (prefsRes.data) setProfPreferences(prefsRes.data as any[]);
      setSigtapDisponibilizarTodos(!!sigCfg?.disponibilizarTodos);
    };
    loadAll();
  }, [user?.id, user?.unidadeId]);

  // Realtime: react to changes in system_config so the SIGTAP config flips immediately
  useEffect(() => {
    const channel = supabase
      .channel('prontuario-sigtap-config')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'system_config' }, async () => {
        const { procedureService } = await import('@/services/procedureService');
        const cfg = await procedureService.getSigtapConfig(user?.unidadeId || null);
        setSigtapDisponibilizarTodos(!!cfg?.disponibilizarTodos);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.unidadeId]);

  const selectedProcIdSet = useMemo(() => new Set(selectedProcIds), [selectedProcIds]);
  const listedProcedimentos = useMemo(() => {
    const resultCodes = new Set(unifiedResults.procedimentos.map((item) => sigtapCodeKey(item.codigo)));
    const selectedCodes = new Set(selectedProcIds.map(sigtapCodeKey));
    const selected = selectedProcIds
      .map((id) => procedimentos.find((item) => item.id === id))
      .filter((item): item is ProcedimentoDB => Boolean(item));
    const results = new Map<string, ProcedimentoDB>();
    for (const item of procedimentos) {
      const key = sigtapCodeKey(item.id);
      if (!resultCodes.has(key) || selectedCodes.has(key)) continue;
      const current = results.get(key);
      if (!current || (item.id === key && current.id !== key)) results.set(key, item);
    }
    return [...selected, ...results.values()];
  }, [procedimentos, selectedProcIds, unifiedResults.procedimentos]);
  const unifiedSearchReady = useMemo(() => {
    const query = unifiedQuery.trim();
    return query.length >= 3 || (/^[0-9][0-9.-]*$/.test(query) && query.replace(/\D/g, '').length >= 2);
  }, [unifiedQuery]);

  // Lighter projection for listing (avoid heavy text columns until detail)
  const LIST_COLS = "id,status,paciente_id,paciente_nome,profissional_id,profissional_nome,unidade_id,sala_id,setor,agendamento_id,data_atendimento,hora_atendimento,queixa_principal,indicacao_retorno,procedimentos_texto,tipo_registro,criado_em,atualizado_em";

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedListSearch(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const effectiveListSearch = queryPacienteId ? (hubDebouncedSearch.patientId===queryPacienteId?hubDebouncedSearch.value:"") : debouncedListSearch;
  const listScope = useMemo(
    () => JSON.stringify({
      unidade: user?.usuario === "admin.sms" ? "all" : (user?.unidadeId || "none"),
      pacienteId: queryPacienteId,
      agendamentoId: queryAgendamentoId,
      search: effectiveListSearch,
      dataInicial: appliedListFilters.dataInicial,
      dataFinal: appliedListFilters.dataFinal,
      profissionalId: appliedListFilters.profissionalId,
      tipoRegistro: appliedListFilters.tipoRegistro,
      userId: user?.id,
    }),
    [appliedListFilters, effectiveListSearch, queryAgendamentoId, queryPacienteId, user?.unidadeId, user?.usuario,user?.id],
  );
  const activeListCursor = listCursor?.scope === listScope ? listCursor.value : null;
  const cursorKey = activeListCursor
    ? `${activeListCursor.dataAtendimento}|${activeListCursor.criadoEm}|${activeListCursor.id}`
    : "first";
  const prontuariosQueryKey = useMemo(
    () => [
      'prontuarios',
      'lista',
      user?.usuario === 'admin.sms' ? 'all' : (user?.unidadeId || 'none'),
      queryPacienteId || 'todos',
      queryAgendamentoId || 'sem-agendamento',
      effectiveListSearch || 'sem-busca',
      appliedListFilters.dataInicial || 'sem-data-inicial',
      appliedListFilters.dataFinal || 'sem-data-final',
      appliedListFilters.profissionalId || 'todos-profissionais',
      cursorKey,
      appliedListFilters.tipoRegistro || 'todos-tipos',
      user?.id || 'sem-usuario',
    ] as const,
    [appliedListFilters, cursorKey, effectiveListSearch, queryAgendamentoId, queryPacienteId, user?.usuario, user?.unidadeId,user?.id],
  );

  const fetchProntuariosLeve = useCallback(async (signal?: AbortSignal): Promise<ProntuarioDB[]> => {
    const restrictUnit = user?.unidadeId && user?.usuario !== 'admin.sms';
    if (user?.usuario !== 'admin.sms' && !user?.unidadeId) return [];

    const searchTerm = sanitizePostgrestSearch(effectiveListSearch);
    let matchingPatientIds: string[] = [];
    if (searchTerm && !queryPacienteId) {
      const digits = searchTerm.replace(/\D/g, "");
      const patientFilters = [`nome.ilike.%${searchTerm}%`];
      if (digits) patientFilters.push(`cpf.ilike.%${digits}%`, `cns.ilike.%${digits}%`);
      let patientQuery = (supabase as any)
        .from("pacientes")
        .select("id")
        .or(patientFilters.join(","))
        .limit(100);
      if (restrictUnit) patientQuery = patientQuery.eq("unidade_id", user?.unidadeId);
      if (signal) patientQuery = patientQuery.abortSignal(signal);
      const { data: patientMatches, error: patientError } = await patientQuery;
      if (patientError && patientError.name !== "AbortError") {
        console.error("Error searching patients for prontuarios:", patientError);
      }
      matchingPatientIds = (patientMatches || []).map((item: any) => item.id).filter(Boolean);
    }

    let query = (supabase as any)
      .from("prontuarios")
      .select(LIST_COLS)
      .order("data_atendimento", { ascending: false })
      .order("criado_em", { ascending: false })
      .order("id", { ascending: false })
      .limit(PRONTUARIO_LIST_PAGE_SIZE + 1);

    if (restrictUnit) query = query.eq("unidade_id", user?.unidadeId);
    if (queryPacienteId) query = query.eq("paciente_id", queryPacienteId);
    if (queryAgendamentoId) query = query.eq("agendamento_id", queryAgendamentoId);
    if (appliedListFilters.dataInicial) query = query.gte("data_atendimento", appliedListFilters.dataInicial);
    if (appliedListFilters.dataFinal) query = query.lte("data_atendimento", appliedListFilters.dataFinal);
    if (appliedListFilters.profissionalId) query = query.eq("profissional_id", appliedListFilters.profissionalId);
    if (appliedListFilters.tipoRegistro) query = query.eq("tipo_registro", appliedListFilters.tipoRegistro);
    if (searchTerm) {
      const filters = [
        `paciente_nome.ilike.%${searchTerm}%`,
        `profissional_nome.ilike.%${searchTerm}%`,
      ];
      if(queryPacienteId)filters.push(`procedimentos_texto.ilike.%${searchTerm}%`,`setor.ilike.%${searchTerm}%`);
      if (matchingPatientIds.length > 0) filters.push(`paciente_id.in.(${matchingPatientIds.join(",")})`);
      query = query.or(filters.join(","));
    }
    if (activeListCursor) {
      query = query.or([
        `data_atendimento.lt.${activeListCursor.dataAtendimento}`,
        `and(data_atendimento.eq.${activeListCursor.dataAtendimento},criado_em.lt.${activeListCursor.criadoEm})`,
        `and(data_atendimento.eq.${activeListCursor.dataAtendimento},criado_em.eq.${activeListCursor.criadoEm},id.lt.${activeListCursor.id})`,
      ].join(","));
    }
    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query;
    if (error) {
      if (error.name !== "AbortError") console.error("Error loading prontuarios:", error);
      throw error;
    }
    return (data || []) as ProntuarioDB[];
  }, [activeListCursor, appliedListFilters, effectiveListSearch, queryAgendamentoId, queryPacienteId, user?.unidadeId, user?.usuario]);

  const {
    data: currentProntuariosPage = [],
    isLoading: prontuariosLoading,
    isFetching: prontuariosFetching,
    isError: prontuariosError,
    refetch: refetchProntuarios,
  } = useQuery<ProntuarioDB[]>({
    queryKey: prontuariosQueryKey,
    queryFn: ({ signal }) => fetchProntuariosLeve(signal),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  useEffect(() => {
    const pageRows = currentProntuariosPage.slice(0, PRONTUARIO_LIST_PAGE_SIZE);
    setLoadedListPages((current) => {
      const pages = current.scope === listScope ? current.pages : [];
      const pageIndex = pages.findIndex((page) => page.key === cursorKey);
      if (pageIndex >= 0) {
        const nextPages = [...pages];
        nextPages[pageIndex] = { key: cursorKey, rows: pageRows };
        return { scope: listScope, pages: nextPages };
      }
      return { scope: listScope, pages: [...pages, { key: cursorKey, rows: pageRows }] };
    });
  }, [currentProntuariosPage, cursorKey, listScope]);

  const prontuarios = useMemo(() => {
    if (loadedListPages.scope !== listScope) return [];
    const seen = new Set<string>();
    return loadedListPages.pages.flatMap((page) => page.rows).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [listScope, loadedListPages]);
  const hasMoreProntuarios = currentProntuariosPage.length > PRONTUARIO_LIST_PAGE_SIZE;

  const loadMoreProntuarios = useCallback(() => {
    const last = currentProntuariosPage[PRONTUARIO_LIST_PAGE_SIZE - 1];
    if (!last || !hasMoreProntuarios || prontuariosFetching) return;
    setListCursor({
      scope: listScope,
      value: {
        dataAtendimento: last.data_atendimento,
        criadoEm: last.criado_em,
        id: last.id,
      },
    });
  }, [currentProntuariosPage, hasMoreProntuarios, listScope, prontuariosFetching]);

  const resetListPagination = useCallback(() => {
    setListCursor(null);
    listParentRef.current?.scrollTo({ top: 0 });
  }, []);

  const applyListFilters = useCallback(() => {
    if (draftListFilters.dataInicial && draftListFilters.dataFinal && draftListFilters.dataFinal < draftListFilters.dataInicial) {
      setListFiltersError("A data final não pode ser anterior à data inicial.");
      return;
    }
    setListFiltersError("");
    resetListPagination();
    setAppliedListFilters({ ...draftListFilters });
  }, [draftListFilters, resetListPagination]);

  const clearListFilters = useCallback(() => {
    setListFiltersError("");
    setDraftListFilters(EMPTY_PRONTUARIO_LIST_FILTERS);
    resetListPagination();
    setAppliedListFilters(EMPTY_PRONTUARIO_LIST_FILTERS);
  }, [resetListPagination]);

  const quickListPeriod=(period:"all"|"today"|"week"|"month")=>{
    const next={...appliedListFilters,...periodBounds(period,todayLocalStr())};setDraftListFilters(next);setAppliedListFilters(next);resetListPagination();setListFiltersError("");
  };
  const toggleMine=()=>{if(!user?.id)return;const next={...appliedListFilters,profissionalId:appliedListFilters.profissionalId===user.id?"":user.id};setDraftListFilters(next);setAppliedListFilters(next);resetListPagination();setListFiltersError("");};
  useEffect(()=>{clearListFilters();setListFiltersOpen(false);},[queryPacienteId,clearListFilters]);
  const clearDraftProfessionalFilter = useCallback(() => {
    setDraftListFilters((current) => ({ ...current, profissionalId: "" }));
  }, []);

  // Backwards-compat alias for legacy call sites that triggered a reload.
  const loadProntuarios = useCallback(() => {
    refetchProntuarios();
  }, [refetchProntuarios]);

  // Reflect query loading state into the existing `loading` flag (used by skeletons).
  useEffect(() => {
    setLoading(prontuariosLoading && prontuarios.length === 0);
  }, [prontuariosLoading, prontuarios.length]);

  useEffect(() => { dialogOpenRef.current = dialogOpen; }, [dialogOpen]);

  const silentRefreshProntuarios = useCallback(() => {
    // Don't refresh while user is editing — it resets form state (SOAP fields)
    if (dialogOpenRef.current) return;
    queryClient.invalidateQueries({ queryKey: prontuariosQueryKey });
  }, [queryClient, prontuariosQueryKey]);

  // Sincronização pós-save: atualiza imediatamente cache de detalhe e lista
  // com o registro retornado do banco, sem esperar refetch/realtime.
  const applySavedProntuarioToCache = useCallback((saved: any) => {
    if (!saved?.id) return;
    queryClient.setQueryData(['prontuario', saved.id], saved);
    queryClient.setQueryData<ProntuarioDB[]>(prontuariosQueryKey, (prev) => {
      const list = Array.isArray(prev) ? [...prev] : [];
      const idx = list.findIndex((p: any) => p.id === saved.id);
      const lite: any = {};
      LIST_COLS.split(',').forEach((c) => { lite[c] = (saved as any)[c]; });
      if (idx >= 0) list[idx] = { ...list[idx], ...lite };
      else list.unshift(lite);
      return list;
    });
    queryClient.invalidateQueries({ queryKey: prontuariosQueryKey, refetchType: 'none' });
    if (saved.paciente_id) void queryClient.invalidateQueries({ queryKey: ['evolucao-clinica', saved.paciente_id] });
  }, [queryClient, prontuariosQueryKey]);

  useRealtimeSubscription({
    tables: ['prontuarios', 'treatment_cycles', 'treatment_sessions'],
    onchange: silentRefreshProntuarios,
  });

  // Prefetch detail on hover — opening becomes instant when user clicks.
  const handleProntuarioHover = useCallback((id: string) => {
    queryClient.prefetchQuery({
      queryKey: ['prontuario', id],
      queryFn: async () => {
        const { data, error } = await (supabase as any)
          .from("prontuarios")
          .select("*")
          .eq("id", id)
          .maybeSingle();
        if (error) throw error;
        return data;
      },
      staleTime: 2 * 60 * 1000,
    });
  }, [queryClient]);

  const loadFullProntuario = useCallback(async (id: string, fresh = false): Promise<ProntuarioDB> => {
    const cached = queryClient.getQueryData<ProntuarioDB>(['prontuario', id]);
    if (!fresh && cached && (cached as any).soap_subjetivo !== undefined) return cached;

    const { data, error } = await (supabase as any)
      .from("prontuarios")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error("Prontuário não encontrado no banco.");
    queryClient.setQueryData(['prontuario', id], data);
    return data as ProntuarioDB;
  }, [queryClient]);

  const loadTriagem = async (agendamentoId: string, pacienteId?: string) => {
    const requestId = ++triagemRequestRef.current;
    setTriagem(null);
    try {
      // Try to find triage by agendamento_id first
      let { data } = await (supabase as any)
        .from("triage_records")
        .select("*")
        .eq("agendamento_id", agendamentoId)
        .not("confirmado_em", "is", null)
        .maybeSingle();

      // If not found, also try searching by patient + recent date (for demanda reprimida)
      if (!data) {
        if (pacienteId) {
          const { data: fallback } = await (supabase as any)
            .from("triage_records")
            .select("*")
            .not("confirmado_em", "is", null)
            .order("confirmado_em", { ascending: false })
            .limit(10);
          // Match by checking if any record's agendamento_id corresponds to a fila entry for this patient
          if (fallback && fallback.length > 0) {
            const { data: filaIds } = await supabase
              .from("fila_espera")
              .select("id")
              .eq("paciente_id", pacienteId);
            const filaIdSet = new Set((filaIds || []).map((f: any) => f.id));
            data = fallback.find((t: any) => filaIdSet.has(t.agendamento_id)) || null;
          }
        }
      }

      if (data) {
        const { data: tecnico } = await supabase
          .from("funcionarios")
          .select("nome, coren")
          .eq("id", data.tecnico_id)
          .maybeSingle();
        if (requestId === triagemRequestRef.current) {
          setTriagem({
            ...data,
            tecnico_nome: (tecnico as any)?.nome || "",
            tecnico_coren: (tecnico as any)?.coren || "",
          });
        }
      }
    } catch {
      if (requestId === triagemRequestRef.current) setTriagem(null);
    }
  };

  const loadProntuarioProcedimentos = async (prontuarioId: string, patientId?: string, date?: string) => {
    const requestId = ++procedureLoadRequestRef.current;
    // 1. Load procedures specific to THIS prontuario (current visit)
    let prontuarioProcs: any[] = [];
    if (prontuarioId) {
      const { data } = await (supabase as any)
        .from("prontuario_procedimentos")
        .select("procedimento_id, cids_selecionados, quantidade, observacao")
        .eq("prontuario_id", prontuarioId);
      prontuarioProcs = data || [];
    }
    // Somente os procedimentos deste próprio prontuário são carregados como selecionados.
    // Procedimentos de outros atendimentos do paciente aparecem apenas como sugestão
    // no bloco "Histórico do paciente" e nunca são marcados automaticamente.
    void patientId; void date;
    if (requestId !== procedureLoadRequestRef.current) return;
    const combinedData = [...prontuarioProcs];
    
    if (combinedData.length > 0) {
      const hydrated = await procedureService.getSpecific({
        uuids: combinedData.map((item: any) => item.procedimento_id).filter(Boolean),
      });
      if (requestId !== procedureLoadRequestRef.current) return;
      mergeProcedimentos(hydrated);
      const hydratedByUuid = new Map(hydrated.map((item) => [item.uuid, item]));
      const ids: string[] = [];
      const cidsMap: Record<string, string[]> = {};
      const detailsMap: Record<string, { quantidade: number; observacao: string }> = {};
      
      combinedData.forEach((d: any) => {
        const proc = hydratedByUuid.get(d.procedimento_id) || procedimentos.find(p => p.uuid === d.procedimento_id);
        const displayId = proc ? proc.id : d.procedimento_id;
        
        ids.push(displayId);
        cidsMap[displayId] = Array.isArray(d.cids_selecionados) ? d.cids_selecionados : [];
        detailsMap[displayId] = {
          quantidade: d.quantidade || 1,
          observacao: d.observacao || ""
        };
        
        if (proc) {
          loadCidsForProc(proc.id);
        }
      });
      
      setSelectedProcIds(ids);
      setSelectedCidsByProc(cidsMap);
      setProcDetails(detailsMap);
    } else {
      setSelectedProcIds([]);
      setSelectedCidsByProc({});
      setProcDetails({});
    }
  };

  const loadEpisodios = async (pacienteId: string) => {
    const requestId = ++episodeLoadRequestRef.current;
    const { data } = await (supabase as any)
      .from("episodios_clinicos")
      .select("id,titulo,status")
      .eq("paciente_id", pacienteId)
      .eq("status", "ativo");
    if (requestId !== episodeLoadRequestRef.current) return;
    if (data) setEpisodios(data);
    else setEpisodios([]);
  };

  // Map agenda tipo to prontuário tipo_registro
  const mapAgendaTipoToRegistro = (agendaTipo: string | null): string => {
    if (!agendaTipo) return 'avaliacao_inicial';
    const map: Record<string, string> = {
      'Consulta': 'avaliacao_inicial',
      'Primeira Consulta': 'avaliacao_inicial',
      'Retorno': 'retorno',
      'Sessão de Tratamento': 'sessao',
      'Sessão': 'sessao',
      'Urgência': 'urgencia',
      'Procedimento': 'procedimento',
      'Exame': 'procedimento',
      'Visita Domiciliar': 'visita_domiciliar',
    };
    return map[agendaTipo] || 'avaliacao_inicial';
  };

  const [loadedExamScope, setLoadedExamScope] = useState('');
  const examScope = dialogOpen && !editId && form.agendamento_id && form.paciente_id
    ? JSON.stringify([form.agendamento_id, form.paciente_id]) : '';
  const loadingScheduledExams = Boolean(examScope && loadedExamScope !== examScope);
  const loadingScheduledExamsRef = useRef(false);
  loadingScheduledExamsRef.current = loadingScheduledExams;
  useEffect(() => {
    if (!examScope) { setLoadedExamScope(''); return; }
    let active = true;
    const preload = async () => {
      const {data,error} = await supabase.from("agendamentos").select("custom_data,procedimento_sigtap,nome_procedimento")
        .eq("id",form.agendamento_id).eq("paciente_id",form.paciente_id).maybeSingle();
      if (error) throw error;
      if (!active || !data) return;
      const planned = examesAgendados(data.custom_data,data.procedimento_sigtap,data.nome_procedimento);
      if (!planned.length) return;
      const items = await procedureService.getSpecific({ codes: planned.map(p=>p.codigo) });
      if (!active) return;
      const matched = planned.flatMap(p=>items.find(item=>item.id===p.codigo && item.ativo) || []);
      mergeProcedimentos(matched);
      setSelectedProcIds(current=>Array.from(new Set([...current,...matched.map(p=>p.id)])));
      if (matched.length !== planned.length) toast.warning("Confira os exames agendados: alguns códigos não foram localizados no catálogo ativo.");
    };
    void preload().catch(()=>{if(active) toast.warning("Não foi possível carregar os exames agendados. Confira os procedimentos antes de salvar.");}).finally(()=>{ if(active) setLoadedExamScope(examScope); });
    return ()=>{active=false;};
  }, [dialogOpen, editId, form.agendamento_id, form.paciente_id, mergeProcedimentos, examScope]);

  const initializedRef = useRef(false);
  const initializedContextRef = useRef("");

  useEffect(() => {
    const pacienteId = searchParams.get("pacienteId");
    const pacienteNome = searchParams.get("pacienteNome");
    const agendamentoId = searchParams.get("agendamentoId");
    const horaInicio = searchParams.get("horaInicio");
    const data = searchParams.get("data");
    const agendaTipo = searchParams.get("tipo");

    if (pacienteId && pacienteNome && agendamentoId) {
      if (!user?.id || !canEdit) return;
      const context = JSON.stringify([user.id, user.unidadeId || "", pacienteId, agendamentoId]);
      if (initializedContextRef.current !== context) {
        initializedContextRef.current = context;
        initializedRef.current = false;
      }
      // Only initialize once per searchParams to avoid re-opening/resetting the form
      // when prontuarios refresh in background
      if (initializedRef.current) {
        // Background refresh must never reopen an editor explicitly closed with X.
        return;
      }
      initializedRef.current = true;

      const openFromAgenda = async () => {
        if (dialogOpenRef.current && !(await closeEditor())) { initializedRef.current = false; return; }
        if (initializedContextRef.current !== context) return;
        const opening = ++editorOpeningRef.current;
        const existingForAgendamento = await loadClinicalAppointmentRecord(supabase, {
          appointmentId: agendamentoId, patientId: pacienteId,
          professionalId: isProfissional ? user.id : undefined,
          unitId: user.usuario === 'admin.sms' ? undefined : user.unidadeId || 'none',
        });
        if (opening !== editorOpeningRef.current || initializedContextRef.current !== context) return;
        if (existingForAgendamento) {
          await openEdit(existingForAgendamento);
          return;
        }
        const nextForm = { ...emptyForm, paciente_id: pacienteId, paciente_nome: pacienteNome,
          agendamento_id: agendamentoId, data_atendimento: data || todayLocalStr(),
          hora_atendimento: horaInicio || "", tipo_registro: mapAgendaTipoToRegistro(agendaTipo) };
        const recovery = findRecoveryDraft(nextForm);
        if (recovery && restoreClosedDraft(recovery.key)) return;
        beginEditorContext();
        setSessionRegistrationRequested(false);
        setEditId(null); editIdRef.current = null;
        setSelectedProcIds([]); setProcedimentos([]); setSelectedCidsByProc({}); setProcDetails({});
        setListaExames([]); setListaPrescricao([]); setEspecialidadeFields({}); setCustomFields({});
        setSigtapJustificationByProc({}); setSoapEnabled(true); setSoapErrors(false);
        resetTextForm(nextForm);
        void loadTriagem(agendamentoId, pacienteId);
        void loadEpisodios(pacienteId);
        void loadProntuarioProcedimentos("", pacienteId, nextForm.data_atendimento);
        dialogOpenRef.current = true;
        setDialogOpen(true);
      };
      void openFromAgenda().then(() => {
        if (initializedContextRef.current !== context || !dialogOpenRef.current || formRef.current.agendamento_id !== agendamentoId) return;
        if (horaInicio) setActiveAtendimento({ agendamentoId, horaInicio });
        else {
          try {
            const stored = localStorage.getItem(`timer_${agendamentoId}`);
            const parsed = stored ? JSON.parse(stored) : null;
            if (parsed?.horaInicio) setActiveAtendimento({ agendamentoId, horaInicio: parsed.horaInicio });
          } catch { /* timer recovery is optional */ }
        }
      }).catch(() => {
        // Never create another record when the existing visit could not be verified.
        initializedRef.current = false;
        toast.error("Não foi possível recuperar o atendimento salvo. Tente Continuar novamente.");
      });
    } else if (pacienteId && pacienteNome) {
      setSearch(pacienteNome);
    }
  }, [searchParams, prontuarios.length, user?.id, user?.unidadeId, canEdit]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load cycle + PTS data when sessao type is selected or patient changes
  useEffect(() => {
    // Sempre que houver paciente selecionado dentro do prontuário, carregar ciclo/PTS
    // vinculados ao profissional atual (logado em "Novo Prontuário" ou autor em edição).
    if (form.paciente_id && dialogOpen) {
      loadSessaoData(buildTreatmentContext(form));
    }
  }, [dialogOpen, form.tipo_registro, form.paciente_id, form.agendamento_id, form.profissional_id, form.data_atendimento, editId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const matchesCurrentSessionByAppointment = currentSessionForRegistration?.appointment_id === form.agendamento_id;
    const matchesCurrentSessionByDate = currentSessionForRegistration?.scheduled_date === form.data_atendimento;

    if (
      editId ||
      !form.agendamento_id ||
      form.tipo_registro !== 'consulta' ||
      !currentSessionForRegistration ||
      (!matchesCurrentSessionByAppointment && !matchesCurrentSessionByDate)
    ) {
      return;
    }

    setSessionRegistrationRequested(true);
    setForm((prev) => {
      if (prev.tipo_registro !== 'consulta') return prev;
      return { ...prev, tipo_registro: 'sessao' };
    });
  }, [currentSessionForRegistration, editId, form.agendamento_id, form.tipo_registro]);

  // Mantido somente para o resumo existente do formulário de retorno.
  // O painel lateral consulta sua própria fonte e não depende desta lista paginada.
  const listDerivedPatientHistory = useMemo(() => {
    if (!form.paciente_id) return [];
    return prontuarios
      .filter((p) => p.paciente_id === form.paciente_id && p.id !== editId)
      .sort((a, b) => b.data_atendimento.localeCompare(a.data_atendimento));
  }, [form.paciente_id, prontuarios, editId]);

  const [procedureHistoryExpandedScope, setProcedureHistoryExpandedScope] = useState("");
  const [procedureHistoryResultScope, setProcedureHistoryResultScope] = useState("");
  const [procedureHistoryLoading, setProcedureHistoryLoading] = useState(false);
  const [procedureHistoryError, setProcedureHistoryError] = useState(false);
  const [procedureHistoryRetry, setProcedureHistoryRetry] = useState(0);
  const procedureHistoryScope = dialogOpen && form.paciente_id
    ? JSON.stringify([form.paciente_id, form.agendamento_id, editId, form.tipo_registro]) : "";
  const procedureHistoryOpen = Boolean(procedureHistoryScope && procedureHistoryExpandedScope === procedureHistoryScope);
  useEffect(() => {
    if (!dialogOpen) setProcedureHistoryExpandedScope("");
  }, [dialogOpen]);

  // Load optional procedure suggestions only when requested; never publish stale patient results.
  useEffect(() => {
    if (!procedureHistoryOpen || !form.paciente_id) return;
    let active = true;
    setProcedureHistoryLoading(true);
    setProcedureHistoryError(false);
    setProcedureHistoryResultScope("");
    (async () => {
      try {
        const [historical, global] = await Promise.all([
          (supabase as any).from("prontuario_procedimentos")
            .select("procedimento_id, prontuarios!inner(paciente_id, data_atendimento)")
            .eq("prontuarios.paciente_id", form.paciente_id)
            .order("criado_em", { ascending: false }).limit(25),
          (supabase as any).from("procedimentos_realizados")
            .select("procedimento_id, data_atendimento")
            .eq("paciente_id", form.paciente_id)
            .order("data_atendimento", { ascending: false }).limit(25),
        ]);
        if (!active) return;
        if (historical.error || global.error) throw historical.error || global.error;
        const prontuarioData = historical.data || [];
        const globalData = global.data || [];
        const historyRows = [...globalData, ...prontuarioData];
        const hydrated = await procedureService.getSpecific({
          uuids: historyRows.map((row: any) => row.procedimento_id).filter(Boolean),
        });
        if (!active) return;
        mergeProcedimentos(hydrated);
        const hydratedByUuid = new Map(hydrated.map((item) => [item.uuid, item]));
        const seen = new Map<string, { id: string; nome: string; ultima: string; isGlobal?: boolean }>();
        const processItem = (r: any, isGlobal = false) => {
          const proc = hydratedByUuid.get(r.procedimento_id);
          if (proc && !seen.has(proc.id)) {
            const dt = r.prontuarios?.data_atendimento || r.data_atendimento || '';
            const ultima = dt ? new Date(dt + 'T12:00:00').toLocaleDateString('pt-BR') : '';
            seen.set(proc.id, { id: proc.id, nome: proc.nome, ultima, isGlobal });
          }
        };
        globalData.forEach((r: any) => processItem(r, true));
        prontuarioData.forEach((r: any) => processItem(r));
        setPacienteProcHistory(Array.from(seen.values()));
        setProcedureHistoryResultScope(procedureHistoryScope);
      } catch {
        if (active) setProcedureHistoryError(true);
      } finally {
        if (active) setProcedureHistoryLoading(false);
      }
    })();
    return () => { active = false; };
  }, [procedureHistoryOpen, procedureHistoryScope, procedureHistoryRetry, form.paciente_id, mergeProcedimentos, examScope]);

  // Último atendimento do mesmo profissional com este paciente (para "Repetir procedimentos")
  const { ultimoAtendProcs, repeatHistoryError } = usePreviousProcedures({
    patientId: form.paciente_id, date: form.data_atendimento, editId, open: dialogOpen && procedureHistoryOpen,
    form, user, mergeProcedimentos,
  });

  const repetirProcedimentosAnteriores = async () => {
    if (!ultimoAtendProcs) return;
    const novos = ultimoAtendProcs.itens.filter((i) => !selectedProcIds.includes(i.id));
    if (novos.length === 0) { toast.info("Os procedimentos do último atendimento já estão marcados."); return; }
    const scope = cidSelectionEpochRef.current;
    let verified: Array<{ id: string; accepted: string[]; rejected: string[] }>;
    try {
      verified = await Promise.all(novos.map(async item => ({
        id: item.id,
        ...(/^\d{10}$/.test(item.id)
          ? partitionProcedureCids(item.cids, await loadProcedureCidOptions(item.id, cidCompetencia))
          : { accepted: [...item.cids], rejected: [] }),
      })));
    } catch {
      toast.error("Não foi possível conferir os CIDs anteriores. Nenhum procedimento foi repetido. Tente novamente.");
      return;
    }
    if (scope !== cidSelectionEpochRef.current) return;
    const currentIds = new Set(selectedProcIdsRef.current);
    const additions = novos.filter(item => !currentIds.has(item.id));
    const acceptedById = new Map(verified.map(item => [item.id, item.accepted]));
    const rejected = verified.filter(item => item.rejected.length);
    if (rejected.length) toast.warning(`CIDs não copiados por falta de vínculo nesta competência: ${rejected.map(item => `${item.id}: ${item.rejected.join(', ')}`).join('; ')}. Os prontuários de origem foram preservados.`);
    setSelectedProcIds((prev) => Array.from(new Set([...prev, ...additions.map((i) => i.id)])));
    setSelectedCidsByProc((m) => {
      const n = { ...m };
      additions.forEach((i) => { n[i.id] = acceptedById.get(i.id) || []; });
      return n;
    });
    setProcDetails((prev) => {
      const n = { ...prev };
      additions.forEach((i) => { n[i.id] = prev[i.id] || { quantidade: i.quantidade, observacao: "" }; });
      return n;
    });
    additions.forEach((i) => loadCidsForProc(i.id));
    toast.success(`${additions.length} procedimento(s) do atendimento de ${ultimoAtendProcs.data} adicionados. Revise antes de salvar.`);
  };


  const openNew = async (pacienteId?: string, pacienteNome?: string) => {
    if (!canEdit) return;
    if (dialogOpenRef.current && !(await closeEditor())) return;
    const nextForm = { ...emptyForm, paciente_id: pacienteId || "", paciente_nome: pacienteNome || "",
      data_atendimento: todayLocalStr(), tipo_registro: "avaliacao_inicial" };
    const recovery = findRecoveryDraft(nextForm);
    if (recovery && restoreClosedDraft(recovery.key)) return;
    beginEditorContext();
    setCustomFields({});
    editIdRef.current = null;
    triagemRequestRef.current += 1;
    setTriagem(null);
    setEditId(null);
    setActiveAtendimento(null);
    setSessionRegistrationRequested(false);
    setSelectedProcIds([]);
    setProcedimentos([]);
    setUnifiedQuery("");
    setUnifiedResults({ procedimentos: [], cids: [] });
    setSelectedCidsByProc({});
    setProcDetails({});
    setSigtapValidationByProc({});
    setSigtapJustificationByProc({});
    setEpisodios([]);
    setListaExames([]);
    setListaPrescricao([]);
    setEspecialidadeFields({});
    setSoapErrors(false);
    setSoapEnabled(true);
    
    if (pacienteId) {
      loadProntuarioProcedimentos("", pacienteId, todayLocalStr());
    }
    
    resetTextForm(nextForm);
    dialogOpenRef.current = true;
    setDialogOpen(true);
  };

  const openEdit = async (item: ProntuarioDB) => {
    if(!canEdit||(isProfissional&&item.profissional_id!==user?.id)){toast.error("Você não possui permissão para editar este prontuário.");return;}
    if (dialogOpenRef.current && !(await closeEditor())) return;
    beginEditorContext();
    const opening = editorOpeningRef.current;
    let p:ProntuarioDB;
    try{p=await loadFullProntuario(item.id, true);}catch{toast.error("Não foi possível carregar o prontuário para edição.");return;}
    if (opening !== editorOpeningRef.current) return;
    if(isProfissional&&p.profissional_id!==user?.id){toast.error("Prontuário de outro profissional: somente leitura.");return;}

    const pac = pacientes.find((px) => px.id === p.paciente_id);
    // Registra visualização no máximo 1x a cada 5 min por usuário+prontuário
    let shouldLogView = true;
    try {
      const viewKey = `audit_view_${user?.id || "anon"}_${p.id}`;
      const last = Number(sessionStorage.getItem(viewKey) || 0);
      if (Date.now() - last < 5 * 60 * 1000) shouldLogView = false;
      else sessionStorage.setItem(viewKey, String(Date.now()));
    } catch { /* sem sessionStorage: registra sempre */ }
    if (shouldLogView) logAction({
      acao: "prontuario_visualizado",
      entidade: "prontuario",
      entidadeId: p.id,
      modulo: "prontuario",
      user,
      detalhes: {
        paciente_id: p.paciente_id,
        paciente_nome: p.paciente_nome,
        paciente_cpf: pac?.cpf || "",
        data_atendimento: (p as any).data_atendimento || "",
      },
    });

    const recovery = findRecoveryDraft({ ...emptyForm, paciente_id: p.paciente_id, agendamento_id: p.agendamento_id || "" }, p.id);
    if (recovery && shouldRecoverLocalClinicalDraft(recovery.draft, p) && restoreClosedDraft(recovery.key, p)) return;
    const persistentDraft = readPersistentClinicalDraft<RecoveryDraft>(p);
    if (persistentDraft && restoreClosedDraft(null, p, persistentDraft)) return;
    recordStatusRef.current = p.status || null;
    recordUpdatedAtRef.current = p.atualizado_em || null;
    editIdRef.current = p.id;
    setCustomFields({});

    if (p.agendamento_id) {
      // Um prontuário existente só pode mostrar sinais vitais do seu próprio atendimento.
      void loadTriagem(p.agendamento_id);
    } else {
      triagemRequestRef.current += 1;
      setTriagem(null);
    }

    setEditId(p.id);
    setActiveAtendimento(null);
    setSessionRegistrationRequested(false);
    
    // Clear state before loading
    setSelectedProcIds([]);
    setSelectedCidsByProc({});
    setProcDetails({});
    setSigtapValidationByProc({});
    const justificativasPersistidas = getCustomDataObject(p)?.sigtap_justificativas || {};
    setSigtapJustificationByProc(
      Object.fromEntries(
        Object.entries(justificativasPersistidas).map(([codigo, value]: [string, any]) => [
          codigo,
          typeof value === "string" ? value : String(value?.justificativa || ""),
        ]),
      ),
    );
    setSessaoCycle(null);
    setSessaoCycleSessions([]);
    setSessaoPts(null);
    setSessaoPtsSigtap([]);
    setSessaoPtsCids([]);

    loadProntuarioProcedimentos(p.id, p.paciente_id, p.data_atendimento);
    loadEpisodios(p.paciente_id);
    const formData = {
      paciente_id: p.paciente_id,
      // Prioriza nome ATUAL do cadastro do paciente; mantém o do prontuário só como fallback
      paciente_nome: (pacientes.find((x: any) => x.id === p.paciente_id)?.nome) || p.paciente_nome,
      profissional_id: p.profissional_id || "",
      profissional_nome: p.profissional_nome || "",
      agendamento_id: p.agendamento_id || "",
      data_atendimento: p.data_atendimento,
      hora_atendimento: p.hora_atendimento || "",
      tipo_registro: (p as any).tipo_registro || "consulta",
      queixa_principal: p.queixa_principal || "",
      anamnese: p.anamnese || "",
      sinais_sintomas: p.sinais_sintomas || "",
      exame_fisico: p.exame_fisico || "",
      hipotese: p.hipotese || "",
      conduta: p.conduta || "",
      prescricao: p.prescricao || "",
      solicitacao_exames: p.solicitacao_exames || "",
      evolucao: p.evolucao || "",
      observacoes: getObservacoesTexto(p.observacoes),
      resultado_exame: (p as any).resultado_exame || "",
      indicacao_retorno: p.indicacao_retorno || "",
      motivo_alteracao: "",
      procedimentos_texto: p.procedimentos_texto || "",
      outro_procedimento: p.outro_procedimento || "",
      episodio_id: p.episodio_id || "",
      pts_meta_id: (p as any).pts_meta_id || "",
      soap_subjetivo: (p as any).soap_subjetivo || "",
      soap_objetivo: (p as any).soap_objetivo || "",
      soap_avaliacao: (p as any).soap_avaliacao || "",
      soap_plano: (p as any).soap_plano || "",
      custom_data: withoutPersistentClinicalDraft(getCustomDataObject(p)),
    };
    resetTextForm(formData);
    setPreviousForm(formData);
    if (formData.paciente_id && (formData.tipo_registro === 'sessao' || !!formData.agendamento_id)) {
      loadSessaoData({
        patientId: formData.paciente_id,
        prontuarioId: p.id,
        professionalId: formData.profissional_id,
        professionalName: formData.profissional_nome,
        specialty: getTreatmentSpecialtyFromSource(formData, funcionarios.find((f) => f.id === formData.profissional_id), user?.profissao),
        date: formData.data_atendimento,
        explicitCycleId: formData.custom_data?.treatment_cycle_id || formData.custom_data?.cycle_id || formData.custom_data?.treatmentCycleId || null,
        explicitPtsId: formData.custom_data?.pts_id || formData.custom_data?.ptsId || null,
        explicitPtsMetaId: formData.pts_meta_id || formData.custom_data?.pts_meta_id || null,
      });
    }
    // Load exames from solicitacao_exames JSON
    try {
      const parsed = p.solicitacao_exames ? JSON.parse(p.solicitacao_exames) : null;
      if (parsed?.exames && Array.isArray(parsed.exames)) setListaExames(parsed.exames);
      else setListaExames([]);
    } catch { setListaExames([]); }
    // Load prescriptions from prescricao JSON
    try {
      const parsed = p.prescricao ? JSON.parse(p.prescricao) : null;
      if (parsed?.medicamentos && Array.isArray(parsed.medicamentos)) setListaPrescricao(parsed.medicamentos);
      else setListaPrescricao([]);
    } catch { setListaPrescricao([]); }
    // Load specialty fields and dynamic fields from observacoes JSON
    try {
      const parsed = p.observacoes ? JSON.parse(p.observacoes) : null;
      if (parsed && typeof parsed === 'object') {
        if (parsed.especialidade_fields) {
          setEspecialidadeFields(parsed.especialidade_fields);
        } else {
          setEspecialidadeFields({});
        }

        // Carrega campos dinâmicos de volta para o form
        const dynamicFromCustomData = p.custom_data && typeof p.custom_data === 'object'
          ? Object.fromEntries(Object.entries(p.custom_data).filter(([key]) => !key.startsWith('esp_') && key !== 'visita_domiciliar'))
          : {};
        if (Object.keys(dynamicFromCustomData).length > 0 || (parsed.dynamic_fields && typeof parsed.dynamic_fields === 'object')) {
          setForm(prev => ({
            ...prev,
            ...dynamicFromCustomData,
            ...(parsed.dynamic_fields || {})
          }));
        }
      } else {
        setEspecialidadeFields({});
      }
    } catch { setEspecialidadeFields({}); }
    dialogOpenRef.current = true;
    setDialogOpen(true);

  };

  const buildProcedureLinks = async (
    prontuarioId: string,
    ids: string[],
    cidsByProc: Record<string, string[]>,
    detailsByProc: Record<string, { quantidade: number; observacao: string }>,
  ): Promise<ProntuarioProcedureLink[]> => {
    const missingCodes = ids.filter((id) =>
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) &&
      !procedimentos.some((proc) => proc.id === id),
    );
    const hydrated = missingCodes.length > 0
      ? await procedureService.getSpecific({ codes: missingCodes })
      : [];
    const catalog = [...procedimentos, ...hydrated];
    return ids.map((id) => ({
      prontuario_id: prontuarioId,
      procedimento_id: catalog.find((proc) => proc.id === id)?.uuid || id,
      cids_selecionados: Array.from(new Set(cidsByProc[id] || [])),
      quantidade: detailsByProc[id]?.quantidade || 1,
      observacao: detailsByProc[id]?.observacao || "",
    }));
  };

  const handleSave = async (formOverride?: any, keepOpenForFinalization = false): Promise<boolean> => {
    if (loadingScheduledExamsRef.current) return false;
    // Anti-duplo-clique: bloqueia chamadas concorrentes antes mesmo de setSaving refletir.
    if (closingDraft.current || registeringSessionRef.current || savingRef.current) {
      console.warn("[handleSave] Salvamento já em curso — clique duplo ignorado.");
      return false;
    }
    savingRef.current = true;
    console.log("[handleSave] Iniciando salvamento...", { hasEditId: !!editId, editId });
    const latest = flushText();
    const f = formOverride ? { ...formOverride } : latest;
    if (formOverride) {
      for (const field of DRAFT_TEXT_FIELDS) f[field] = latest[field];
    }
    const revision = textRevision.current;
    const draftRecordId = editIdRef.current;
    const ef = especialidadeFieldsRef.current;
    const le = listaExamesRef.current;
    const lp = listaPrescricaoRef.current;
    const spi = selectedProcIdsRef.current;
    const pd = procDetailsRef.current;
    const scbp = selectedCidsByProcRef.current;

    if (!f.paciente_nome || !f.data_atendimento) {
      toast.error("Paciente e data são obrigatórios.");
      savingRef.current = false;
      return false;
    }
    // Prevent creating/editing prontuários for future dates
    const today = todayLocalStr();
    if (f.data_atendimento > today && !editId) {
      toast.error("Não é possível registrar prontuário para data futura. O atendimento precisa ocorrer primeiro.");
      savingRef.current = false;
      return false;
    }
    // Motivo da alteração agora é opcional ao editar.
    if (sessionRegistrationError) {
      toast.error(sessionRegistrationError);
      savingRef.current = false;
      return false;
    }

    // Revalida na hora do salvamento para evitar confiar apenas no estado visual.
    // Procedimento incompatível pode permanecer clinicamente, mas exige justificativa
    // e continuará sendo filtrado do BPA-I pela validação de exportação.
    const pacValidacao = pacientes.find((p: any) => p.id === f.paciente_id) as any;
    const profIdValidacao = resolveProntuarioProfessional(Boolean(editId || editIdRef.current), f, user).id;
    const profValidacao =
      funcionarios.find((fx: any) => fx.id === profIdValidacao) ||
      (user?.id === profIdValidacao ? user : null);
    const cboValidacao = await resolveProfessionalCboReliable(profValidacao, profIdValidacao);
    const competenciaValidacao = competenciaFromDate(f.data_atendimento);
    const nascimentoValidacao =
      pacValidacao?.data_nascimento ||
      pacValidacao?.dataNascimento ||
      pacValidacao?.custom_data?.data_nascimento ||
      pacValidacao?.custom_data?.dataNascimento ||
      "";
    const sexoValidacao = pacValidacao?.sexo || pacValidacao?.custom_data?.sexo || "";

    const validacoesSalvar = await Promise.all(
      spi.map(async (codigo) => [
        codigo,
        /^\d{10}$/.test(String(codigo))
          ? await validarCompatibilidadeClinicaSigtap({
              procedimento: codigo,
              competencia: competenciaValidacao,
              usarReferenciaAnterior: true,
              cbo: cboValidacao,
              dataNascimento: nascimentoValidacao,
              dataAtendimento: f.data_atendimento,
              sexo: sexoValidacao,
            })
          : ({
              status: "indeterminado",
              procedimento: String(codigo),
              competencia: competenciaValidacao,
              cbo: cboValidacao,
              motivos: [],
              avisos: ["Procedimento sem código SIGTAP de 10 dígitos."],
              idadeMeses: null,
              instrumentos: [],
              bpaICompativel: null,
              instrumentoRotulo: "Instrumento não confirmado",
            } satisfies SigtapClinicalValidationResult),
      ] as const),
    );
    const validacaoSalvarMap = Object.fromEntries(validacoesSalvar) as Record<string, SigtapClinicalValidationResult>;
    setSigtapValidationByProc(validacaoSalvarMap);

    const incompatSemJustificativa = validacoesSalvar.filter(
      ([codigo, resultado]) =>
        resultado.status === "incompatível" &&
        !String(sigtapJustificationByProc[codigo] || "").trim(),
    );
    if (incompatSemJustificativa.length > 0) {
      const [codigo, resultado] = incompatSemJustificativa[0];
      setExpandedProcId(codigo);
      toast.error(
        `O procedimento ${codigo} está incompatível com o SIGTAP e precisa de justificativa clínica antes de salvar: ${resultado.motivos.join(" ")}`,
      );
      savingRef.current = false;
      return false;
    }

    // Normalize SOAP values
    const soapPayload = normalizeSoapPayload({
      subjetivo: f.soap_subjetivo,
      objetivo: f.soap_objetivo,
      avaliacao: f.soap_avaliacao,
      plano: f.soap_plano,
    });
    
    const soapValidationError = null;
    setSoapErrors(false);
    setSaving(true);
    // CRÍTICO: cancela autosave pendente e aguarda autosave em andamento para
    // evitar duplicação de prontuário (autosave INSERT + handleSave INSERT).
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    // Aguarda autosave em voo terminar (até 5s) antes de prosseguir
    const autosaveStart = Date.now();
    while (autosaveInFlightRef.current && Date.now() - autosaveStart < 5000) {
      await new Promise(r => setTimeout(r, 100));
    }
    if (autosaveInFlightRef.current) {
      toast.error("O salvamento automático ainda está em andamento. Aguarde e tente novamente.");
      setSaving(false);
      savingRef.current = false;
      return false;
    }
    // Usa editIdRef.current como fonte de verdade (autosave pode ter criado o registro)
    const effectiveEditId = editId || editIdRef.current;
    let insertedNewProntuario = false;
    let createdProfessional: Pick<ProntuarioDB, "profissional_id" | "profissional_nome"> | null = null;
    let prontuarioId: string | null = effectiveEditId;
    try {
      const procTexto = spi
        .map((id) => {
          const p = procedimentos.find((pr) => pr.id === id);
          const detail = pd[id];
          const qtdStr = detail && detail.quantidade > 1 ? ` (${detail.quantidade}x)` : '';
          return p ? `${p.nome}${qtdStr}` : '';
        })
        .filter(Boolean)
        .join(", ");

      // Profissional responsável: ao editar, PRESERVA estritamente o original do prontuário
      // (carregado em openEdit a partir de prontuarios.profissional_id/nome). Master pode
      // trocar explicitamente via UI, alterando form.profissional_id/nome. NUNCA cair para
      // user.id/user.nome em edição, para não trocar o responsável pelo usuário logado.
      // Ao criar novo prontuário, usa o usuário logado.
      const responsible = resolveProntuarioProfessional(
        Boolean(effectiveEditId), f, user,
        funcionarios.find(fx => fx.id === f.profissional_id)?.nome || "",
      );
      const profIdToSave = responsible.id;
      const profNomeToSave = responsible.nome;
      const dynamicFields = getDynamicFieldsPayload(f);

      const record: any = {
        status: "finalizado",
        paciente_id: f.paciente_id || `manual_${Date.now()}`,
        paciente_nome: f.paciente_nome,
        profissional_id: profIdToSave,
        profissional_nome: profNomeToSave,
        ...(effectiveEditId ? {} : { unidade_id: user?.unidadeId || "", setor: user?.setor || "" }),
        agendamento_id: f.agendamento_id,
        data_atendimento: f.data_atendimento,
        hora_atendimento: f.hora_atendimento,
        queixa_principal: f.queixa_principal,
        anamnese: f.anamnese,
        sinais_sintomas: f.sinais_sintomas,
        exame_fisico: f.exame_fisico,
        hipotese: f.hipotese,
        conduta: f.conduta,
        prescricao: lp.length > 0 ? JSON.stringify({ medicamentos: lp }) : (f.prescricao?.includes('"medicamentos":') ? JSON.stringify({ medicamentos: [] }) : f.prescricao),
        solicitacao_exames: le.length > 0 ? JSON.stringify({ exames: le }) : (f.solicitacao_exames?.includes('"exames":') ? JSON.stringify({ exames: [] }) : f.solicitacao_exames),

        evolucao: f.evolucao,
        observacoes: JSON.stringify({
          especialidade_fields: ef,
          texto: f.observacoes,
          dynamic_fields: dynamicFields
        }),
        custom_data: {
          ...mergeFullCustomData(f, ef, dynamicFields),
          sigtap_justificativas: Object.fromEntries(
            validacoesSalvar
              .filter(([, resultado]) => resultado.status === "incompatível")
              .map(([codigo, resultado]) => [
                codigo,
                {
                  justificativa: String(sigtapJustificationByProc[codigo] || "").trim(),
                  competencia: resultado.competencia,
                  cbo: resultado.cbo,
                  profissional_responsavel_id: profIdToSave,
                  profissional_responsavel_nome: profNomeToSave,
                  idade_meses: resultado.idadeMeses,
                  sexo: sexoValidacao,
                  motivos: resultado.motivos,
                  usuario_id: user?.id || "",
                  usuario_nome: user?.nome || "",
                  registrado_em: new Date().toISOString(),
                },
              ]),
          ),
        },

        resultado_exame: f.resultado_exame || "",
        // CORRIGIDO: converte 'no_indication' para '' antes de salvar no banco
        indicacao_retorno: f.indicacao_retorno === "no_indication" ? "" : f.indicacao_retorno || "",
        motivo_alteracao: effectiveEditId ? f.motivo_alteracao : "",
        procedimentos_texto: procTexto || f.procedimentos_texto || "",
        outro_procedimento: f.outro_procedimento || "",
        tipo_registro: f.tipo_registro || "consulta",
        soap_subjetivo: soapPayload.subjetivo,
        soap_objetivo: soapPayload.objetivo,
        soap_avaliacao: soapPayload.avaliacao,
        soap_plano: soapPayload.plano,
      };

      console.log("[handleSave] Payload final a ser enviado ao banco:", {
        id: effectiveEditId,
        paciente: record.paciente_nome,
        queixa: record.queixa_principal,
        hasCustomData: Object.keys(record.custom_data || {}).length > 0,
        hasVisitaDomiciliarMedidas: Boolean(record.custom_data?.visita_domiciliar?.medidas_cadeira_rodas),
        customDataKeys: Object.keys(record.custom_data || {}),
        customData: record.custom_data
      });


      // CORRIGIDO: não salva 'no_episode' no banco
      if (form.episodio_id && form.episodio_id !== "no_episode") {
        record.episodio_id = form.episodio_id;
      }

      const pac = pacientes.find((px) => px.id === (form.paciente_id || record.paciente_id));
      if (effectiveEditId) {
        // Segurança: se por algum motivo o profissional não estiver no form em edição,
        // remove os campos do update para preservar o original do banco.
        if (!record.profissional_id) { delete record.profissional_id; delete record.profissional_nome; }
        const { data: updated, error } = await (supabase as any).from("prontuarios").update(record).eq("id", effectiveEditId).select("*").maybeSingle();
        if (error) throw error;
        if (!updated?.id) throw new Error("Nenhum prontuário foi atualizado. Verifique o ID do registro e as permissões.");
        applySavedProntuarioToCache(updated);
        console.log("[handleSave] Prontuário atualizado com sucesso:", updated.id);
        const camposAlterados: Record<string, { anterior: string; novo: string }> = {};
        if (previousForm) {
          const fieldLabels: Record<string, string> = {
            queixa_principal: "Queixa Principal",
            anamnese: "Anamnese",
            sinais_sintomas: "Sinais/Sintomas",
            exame_fisico: "Exame Físico",
            hipotese: "Hipótese",
            conduta: "Conduta",
            prescricao: "Prescrição",
            solicitacao_exames: "Solicitação Exames",
            evolucao: "Evolução",
            observacoes: "Observações",
            resultado_exame: "Resultado de Exame",
            indicacao_retorno: "Indicação Retorno",
            procedimentos_texto: "Procedimentos",
            outro_procedimento: "Outro Procedimento",
          };
          for (const [key, label] of Object.entries(fieldLabels)) {
            const prev = (previousForm as any)[key] || "";
            const curr = key === "procedimentos_texto" ? procTexto : (form as any)[key] || "";
            if (prev !== curr) {
              camposAlterados[label] = { anterior: prev.substring(0, 200), novo: curr.substring(0, 200) };
            }
          }
        }
        // Detecta troca de profissional responsável (registro explícito de auditoria)
        const prevProfId = previousForm ? (previousForm as any).profissional_id || "" : "";
        const prevProfNome = previousForm ? (previousForm as any).profissional_nome || "" : "";
        if (prevProfId && prevProfId !== profIdToSave) {
          camposAlterados["Profissional Responsável"] = {
            anterior: prevProfNome.substring(0, 200),
            novo: profNomeToSave.substring(0, 200),
          };
        }
        await logAction({
          acao: "prontuario_editado",
          entidade: "prontuario",
          entidadeId: effectiveEditId,
          modulo: "prontuario",
          user,
          pacienteId: form.paciente_id || record.paciente_id,
          pacienteNome: form.paciente_nome,
          profissionalId: profIdToSave,
          profissionalNome: profNomeToSave,
          prontuarioId: effectiveEditId,
          before: previousForm,
          after: record,
          detalhes: {
            motivo_alteracao: f.motivo_alteracao,
            campos_alterados: camposAlterados,
            editado_por_id: user?.id || "",
            editado_por_nome: user?.nome || "",
            sigtap_excecoes: validacoesSalvar
              .filter(([, resultado]) => resultado.status === "incompatível")
              .map(([codigo, resultado]) => ({
                procedimento: codigo,
                cbo: resultado.cbo,
                competencia: resultado.competencia,
                profissional_responsavel_id: profIdToSave,
                profissional_responsavel_nome: profNomeToSave,
                idade_meses: resultado.idadeMeses,
                sexo: sexoValidacao,
                motivos: resultado.motivos,
                justificativa: String(sigtapJustificationByProc[codigo] || "").trim(),
                usuario_confirmou_id: user?.id || "",
                usuario_confirmou_nome: user?.nome || "",
              })),
          },
        });

      } else {
        const { data: inserted, error } = await (supabase as any)
          .from("prontuarios")
          .insert(record)
          .select("*")
          .single();
        if (error) throw error;
        console.log("[handleSave] Prontuário inserido com sucesso:", inserted?.id);
        prontuarioId = inserted?.id;
        insertedNewProntuario = true;
        createdProfessional = inserted;
        if (inserted) applySavedProntuarioToCache(inserted);
        // Sincroniza imediatamente o ref para que próximos saves não dupliquem
        if (prontuarioId) {
          editIdRef.current = prontuarioId;
          setEditId(prontuarioId);
          console.log("[handleSave] Novo ID setado no estado:", prontuarioId);
        }
      }

      if (prontuarioId) {
        const linksToSave = await buildProcedureLinks(prontuarioId, spi, scbp, pd);
        await syncProntuarioProcedimentos(prontuarioId, linksToSave);
      }

      const shouldRegisterSession = Boolean(!keepOpenForFinalization && isSessionRegistrationFlow && currentSessionForRegistration && sessaoCycle);

      if (shouldRegisterSession) {
        const procedureDone =
          procTexto ||
          form.procedimentos_texto?.trim() ||
          form.outro_procedimento?.trim() ||
          f.queixa_principal?.trim() ||
          'Sessão registrada';

        const result = await treatmentService.registerCompletedSession({
          cycle: sessaoCycle,
          session: currentSessionForRegistration,
          soap: soapPayload,
          procedureDone,
          userId: user?.id,
          appointmentId: form.agendamento_id || currentSessionForRegistration.appointment_id || null,
        });

        if (result.cycleStatus === 'concluido') {
          toast.info('🎉 Ciclo de tratamento concluído!');
        }

        await logAction({
          acao: 'sessao_registrada',
          entidade: 'treatment_session',
          entidadeId: currentSessionForRegistration.id,
          modulo: 'prontuario',
          user,
          detalhes: { paciente: form.paciente_nome, sessao_numero: currentSessionForRegistration.session_number, ciclo_id: sessaoCycle.id },
        });
        toast.success(`✅ Sessão ${currentSessionForRegistration.session_number} registrada com sucesso!`);
      } else if (!keepOpenForFinalization) {
        toast.success(effectiveEditId ? "Prontuário atualizado!" : "Prontuário criado!");
      }

      if (!effectiveEditId) {
        await logAction({
          acao: "prontuario_criado",
          entidade: "prontuario",
          entidadeId: prontuarioId || "",
          modulo: "prontuario",
          user,
          pacienteId: form.paciente_id || record.paciente_id,
          pacienteNome: form.paciente_nome,
          profissionalId: profIdToSave,
          profissionalNome: profNomeToSave,
          prontuarioId: prontuarioId || "",
          after: record,
          detalhes: {
            paciente_nome: form.paciente_nome,
            paciente_cpf: pac?.cpf || "",
            sigtap_excecoes: validacoesSalvar
              .filter(([, resultado]) => resultado.status === "incompatível")
              .map(([codigo, resultado]) => ({
                procedimento: codigo,
                cbo: resultado.cbo,
                competencia: resultado.competencia,
                profissional_responsavel_id: profIdToSave,
                profissional_responsavel_nome: profNomeToSave,
                idade_meses: resultado.idadeMeses,
                sexo: sexoValidacao,
                motivos: resultado.motivos,
                justificativa: String(sigtapJustificationByProc[codigo] || "").trim(),
                usuario_confirmou_id: user?.id || "",
                usuario_confirmou_nome: user?.nome || "",
              })),
          },
        });

      }

      // Reload data in BACKGROUND — não bloquear UI (close dialog imediatamente)
      void Promise.all([
        loadProntuarios(),
        refreshAgendamentos(),
        form.tipo_registro === 'sessao' && form.paciente_id
          ? loadSessaoData(buildTreatmentContext())
          : Promise.resolve(),
      ]).catch(err => console.error('[Prontuario] background reload failed:', err));

      setSessionRegistrationRequested(false);
      recordUpdatedAtRef.current = null;
      savedTextRevision.current = revision;
      if (textRevision.current !== revision) {
        toast.info("Há texto digitado após o início do salvamento. Revise e salve novamente.");
        return false;
      }
      recordStatusRef.current = "finalizado";
      clearDraftForContext(f, draftRecordId);
      // Mantenha o formulário aberto até que a Agenda confirme a finalização.
      if (!shouldRegisterSession && !keepOpenForFinalization) {
        dialogOpenRef.current = false;
        setDialogOpen(false);
      } else {
        // O registro já foi salvo; mantém seu ID para uma eventual tentativa de conclusão.
        if (prontuarioId) {
          setEditId(prontuarioId);
          if (createdProfessional) syncCreatedProfessional(createdProfessional, form.paciente_id);
          // Refresh procedures for the newly saved record
          loadProntuarioProcedimentos(prontuarioId, form.paciente_id, form.data_atendimento);
        }
        // Keep SOAP fields intact so user can still view/edit the prontuário
      }
      setPreviousForm(null);
      return true;
    } catch (err: any) {
      console.error("Erro ao salvar prontuário/sessão:", {
        error: err,
        message: err?.message,
        tipo_registro: form.tipo_registro,
        paciente_id: form.paciente_id,
        agendamento_id: form.agendamento_id || null,
        cycle_id: sessaoCycle?.id || null,
        session_id: currentSessionForRegistration?.id || null,
      });
      if (insertedNewProntuario) {
        toast.error("O prontuário principal foi gravado, mas a conclusão falhou. Confira os procedimentos e tente novamente.");
      } else if (form.tipo_registro === 'sessao' && !editId) {
        toast.error(err?.message?.startsWith('Preencha') ? err.message : '❌ Erro ao registrar sessão. Tente novamente.');
      } else {
        toast.error("Erro ao salvar: " + (err?.message || "erro desconhecido"));
      }
      return false;
    } finally {
      setSaving(false);
      savingRef.current = false;
    }
  };

  // ============== AUTOSAVE ==============
  // Silent autosave: persists draft without validations/toasts/logs/navigation.
  // Does NOT change agendamento status. Finalize button continues to set "concluido".
  const performAutosave = useCallback(async () => {
    if (loadingScheduledExamsRef.current || savingRef.current || finalizingRef.current || registeringSessionRef.current || textTimer.current) return false;
    if (autosaveInFlightRef.current) {
      pendingAutosaveRef.current = true;
      return false;
    }
    const recoverySnapshot = captureRecoveryDraft();
    const f = recoverySnapshot.form;
    const pendingRecord = !editIdRef.current || recordStatusRef.current === 'rascunho';
    const expectedUpdatedAt = recordUpdatedAtRef.current;
    const epoch = textEpoch.current;
    const revision = textRevision.current;
    const draftRecordId = editIdRef.current;
    const ef = especialidadeFieldsRef.current;
    const lp = listaPrescricaoRef.current;
    const le = listaExamesRef.current;
    const spi = selectedProcIdsRef.current;
    const pd = procDetailsRef.current;
    const scbp = selectedCidsByProcRef.current;

    // Skip when no patient selected, no date, or in session-registration flow
    if (!f.paciente_nome || !f.paciente_id || !f.data_atendimento) return false;
    
    // Check if there is actual content to save (at least one field should be non-empty)
    const hasContent = 
      f.queixa_principal?.trim() || f.anamnese?.trim() || f.sinais_sintomas?.trim() || 
      f.exame_fisico?.trim() || f.hipotese?.trim() || f.conduta?.trim() || 
      f.evolucao?.trim() || f.observacoes?.trim() || 
      f.soap_subjetivo?.trim() || f.soap_objetivo?.trim() || f.soap_avaliacao?.trim() || f.soap_plano?.trim() ||
      spi.length > 0 || Object.keys(ef).length > 0 || lp.length > 0 || le.length > 0
      || Object.keys(f.custom_data || {}).length > 0 || Object.values(recoverySnapshot.customFields).some(Boolean);

    if (!hasContent && savedTextRevision.current === revision) return false;

    const today = todayLocalStr();
    if (!editIdRef.current && f.data_atendimento > today) return false;

    autosaveInFlightRef.current = true;
    setAutosaveStatus('saving');
    try {
      const procTexto = spi
        .map((id) => {
          const p = procedimentos.find((pr) => pr.id === id);
          const detail = pd[id];
          const qtdStr = detail && detail.quantidade > 1 ? ` (${detail.quantidade}x)` : '';
          return p ? `${p.nome}${qtdStr}` : '';
        })
        .filter(Boolean)
        .join(', ');
      // Preserva profissional ao editar (nunca cair para user.id/nome em edição);
      // usa logado apenas ao criar novo prontuário.
      const isEditing = Boolean(editIdRef.current);
      const responsible = resolveProntuarioProfessional(isEditing, f, user);
      const profIdAuto = responsible.id;
      const profNomeAuto = responsible.nome;
      const dynamicFields = getDynamicFieldsPayload(f);
      const record: any = {
        ...(pendingRecord ? { status: 'rascunho' } : {}),
        paciente_id: f.paciente_id,
        paciente_nome: (pacientes.find((x: any) => x.id === f.paciente_id)?.nome) || f.paciente_nome,
        profissional_id: profIdAuto,
        profissional_nome: profNomeAuto,
        ...(isEditing ? {} : { unidade_id: user?.unidadeId || '', setor: user?.setor || '' }),
        agendamento_id: f.agendamento_id,
        data_atendimento: f.data_atendimento,
        hora_atendimento: f.hora_atendimento,
        queixa_principal: f.queixa_principal,
        anamnese: f.anamnese,
        sinais_sintomas: f.sinais_sintomas,
        exame_fisico: f.exame_fisico,
        hipotese: f.hipotese,
        conduta: f.conduta,
        prescricao: lp.length > 0 ? JSON.stringify({ medicamentos: lp }) : (f.prescricao?.includes('"medicamentos":') ? JSON.stringify({ medicamentos: [] }) : f.prescricao),
        solicitacao_exames: le.length > 0 ? JSON.stringify({ exames: le }) : (f.solicitacao_exames?.includes('"exames":') ? JSON.stringify({ exames: [] }) : f.solicitacao_exames),

        evolucao: f.evolucao,
        observacoes: JSON.stringify({ 
          especialidade_fields: ef, 
          texto: f.observacoes,
          dynamic_fields: dynamicFields
        }),
        custom_data: pendingRecord
          ? withPersistentClinicalDraft(mergeFullCustomData(f, ef, dynamicFields), recoverySnapshot)
          : mergeFullCustomData(f, ef, dynamicFields),
        indicacao_retorno: f.indicacao_retorno === 'no_indication' ? '' : (f.indicacao_retorno || ''),
        motivo_alteracao: editIdRef.current ? (f.motivo_alteracao || 'Edição automática (autosave)') : '',
        procedimentos_texto: procTexto || f.procedimentos_texto || '',
        outro_procedimento: f.outro_procedimento || '',
        tipo_registro: f.tipo_registro || 'consulta',
        soap_subjetivo: f.soap_subjetivo,
        soap_objetivo: f.soap_objetivo,
        soap_avaliacao: f.soap_avaliacao,
        soap_plano: f.soap_plano,
        resultado_exame: f.resultado_exame || "",
      };
      if (f.episodio_id && f.episodio_id !== 'no_episode') record.episodio_id = f.episodio_id;



      let prontId = editIdRef.current;
      if (prontId) {
        // Preserva profissional original se o form não tiver no autosave
        if (!record.profissional_id) { delete record.profissional_id; delete record.profissional_nome; }
        let updateQuery = (supabase as any).from('prontuarios').update(record).eq('id', prontId);
        if (pendingRecord) {
          updateQuery = updateQuery.eq('status', 'rascunho');
          if (expectedUpdatedAt) updateQuery = updateQuery.eq('atualizado_em', expectedUpdatedAt);
        }
        const { data: updated, error } = await updateQuery.select('*').maybeSingle();
        if (error) throw error;
        if (!updated?.id) throw new Error('Nenhum prontuário foi atualizado no salvamento automático.');
        if (epoch === textEpoch.current) recordUpdatedAtRef.current = updated.atualizado_em || null;
        if (updated) applySavedProntuarioToCache(updated);
        console.log("[performAutosave] Draft atualizado:", prontId);
      } else {
        const { data: inserted, error } = await (supabase as any)
          .from('prontuarios')
          .insert(record)
          .select('*')
          .single();
        if (error) throw error;
        if (!inserted?.id) throw new Error('O banco não confirmou a criação do prontuário.');
        if (inserted?.id) {
          prontId = inserted.id;
          console.log("[performAutosave] Novo draft criado:", prontId);
          try {
            if (user?.id) attachClinicalDraftRecord(sessionStorage, user.id, user.unidadeId || "", {
              patientId: f.paciente_id, appointmentId: f.agendamento_id, recordId: draftRecordId,
            }, prontId);
          } catch { /* browser storage cannot invalidate a confirmed remote insert */ }
          const sameEditor = dialogOpenRef.current && matchesClinicalDraftContext({ form: formRef.current, editId: editIdRef.current }, {
            patientId: f.paciente_id, appointmentId: f.agendamento_id, recordId: draftRecordId,
          });
          if (epoch === textEpoch.current || sameEditor) {
            setEditId(prontId);
            editIdRef.current = prontId;
            recordStatusRef.current = inserted.status || (pendingRecord ? 'rascunho' : null);
            recordUpdatedAtRef.current = inserted.atualizado_em || null;
            // Switching to edit mode must also update the form used by SIGTAP.
            syncCreatedProfessional(inserted, f.paciente_id);
          }
          applySavedProntuarioToCache(inserted);
          // Reset status de faltas ao registrar novo atendimento
          if (!pendingRecord) { try { await (supabase as any).rpc('resetar_faltas_paciente', { p_paciente_id: record.paciente_id }); } catch {} }
        }
      }

      // Confirma também os vínculos clínicos antes de indicar que o rascunho foi salvo.
      // Draft procedure selections stay in custom_data. Link inserts fire a trigger
      // that records performed procedures, so only explicit Save/Register may publish them.
      if (prontId && !pendingRecord) {
        const links = await buildProcedureLinks(prontId, spi, scbp, pd);
        await syncProntuarioProcedimentos(prontId, links);
      }
      const selectorsUnchanged = JSON.stringify([
        selectedProcIdsRef.current, procDetailsRef.current, selectedCidsByProcRef.current,
        listaPrescricaoRef.current, listaExamesRef.current, especialidadeFieldsRef.current,
        recoveryExtrasRef.current.customFields, recoveryExtrasRef.current.sigtapJustificationByProc,
      ]) === JSON.stringify([spi, pd, scbp, lp, le, ef, recoverySnapshot.customFields, recoverySnapshot.sigtapJustificationByProc]);
      const currentTextSaved = acknowledgeTextSave(epoch, revision) && selectorsUnchanged;
      if (epoch !== textEpoch.current) return false;
      if (currentTextSaved) {
        clearDraftForContext(f, draftRecordId);
        if (prontId !== draftRecordId) clearDraftForContext(f, prontId);
      }
      setAutosaveStatus(currentTextSaved ? 'saved' : 'idle');
      if (currentTextSaved) setAutosaveAt(new Date());
      return currentTextSaved;
    } catch (err) {
      console.error('[autosave] erro:', err);
      if (epoch === textEpoch.current) setAutosaveStatus('error');
      lastAutosaveHashRef.current = '';
      return false;
    } finally {
      autosaveInFlightRef.current = false;
      if (pendingAutosaveRef.current) {
        pendingAutosaveRef.current = false;
        void performAutosaveRef.current();
      }
    }
  }, [user, selectedProcIds, procDetails, selectedCidsByProc, procedimentos, syncCreatedProfessional, readLatestForm, textEpoch, acknowledgeTextSave, textTimer, textRevision, savedTextRevision, clearDraftForContext]);

  // Keep latest performAutosave in a ref so the debounce effect doesn't re-run
  // every time selectedProcIds/procDetails/selectedCidsByProc/procedimentos change.
  useEffect(() => { performAutosaveRef.current = performAutosave; }, [performAutosave]);

  // Debounced trigger watching form changes while dialog is open
  useEffect(() => {
    if (!dialogOpen) return;
    if (!form.paciente_id || !form.paciente_nome) return;
    if (loadingScheduledExams) return;
    // Build a hash of editable text fields to detect real changes
    const hash = JSON.stringify({
      pr: form.prescricao, se: form.solicitacao_exames,
      ir: form.indicacao_retorno, op: form.outro_procedimento,
      pt: form.procedimentos_texto, ep: form.episodio_id, tr: form.tipo_registro,
      da: form.data_atendimento, ho: form.hora_atendimento,
      // Include selected procedures in hash to trigger autosave
      sp: selectedProcIds,
      pd: procDetails,
      sc: selectedCidsByProc,
      cm: form.custom_data?.clinical_metrics,
      cc: form.custom_data?.clinical_metrics_context,
    });
    if (hash === lastAutosaveHashRef.current) return;
    lastAutosaveHashRef.current = hash;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => { void performAutosaveRef.current(); }, 2500);
    return () => { if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current); };
  }, [
    dialogOpen,
    loadingScheduledExams,
    form.paciente_id,
    form.paciente_nome,
    form.prescricao,
    form.solicitacao_exames,
    form.indicacao_retorno,
    form.outro_procedimento,
    form.procedimentos_texto,
    form.episodio_id,
    form.tipo_registro,
    form.data_atendimento,
    form.hora_atendimento,
    selectedProcIds,
    procDetails,
    selectedCidsByProc,
    form.custom_data?.clinical_metrics,
    form.custom_data?.clinical_metrics_context,
  ]);

  // Flush on tab hide / before unload
  useEffect(() => {
    if (!dialogOpen) return;
    const flush = () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      flushText();
      void performAutosave();
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (savedTextRevision.current !== textRevision.current || autosaveTimerRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
    };
  }, [dialogOpen, performAutosave, flushText, savedTextRevision, textRevision]);

  // Desmontagem da página com digitação pendente: grava antes de descartar o
  // timer do autosave (evita perder os últimos segundos digitados).
  const flushTextRef = useRef(flushText);
  useEffect(() => { flushTextRef.current = flushText; }, [flushText]);
  useEffect(() => () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
      try { flushTextRef.current(); } catch { /* noop */ }
      void performAutosaveRef.current();
    }
  }, []);

  // Reset autosave indicator when dialog closes/opens
  useEffect(() => {
    if (!dialogOpen) {
      setAutosaveStatus('idle');
      setAutosaveAt(null);
      lastAutosaveHashRef.current = '';
      if (autosaveTimerRef.current) { clearTimeout(autosaveTimerRef.current); autosaveTimerRef.current = null; }
    }
  }, [dialogOpen]);
  // ============ END AUTOSAVE ============

  const enviarChamadaDaEsteira = async (agendamento: any, sala: string, reenvio = false) => {
    const unidadeId = user?.unidadeId || agendamento?.unidade_id || "";
    const local = String(sala || "").trim();
    if (!unidadeId || !local) {
      toast.warning("Informe uma sala ou consultório válido para chamar o paciente.");
      return false;
    }

    setTransicaoChamadaBusy(true);
    try {
      const salaPadrao = salas.find((item: any) => item.id === user?.salaId && item.unidadeId === unidadeId)?.nome || user?.salaId || "";
      setLocalSalvo(local, unidadeId, salaPadrao || local);
      const resultado = await solicitarChamada(unidadeId, {
        pacienteNome: agendamento.paciente_nome || agendamento.pacienteNome || "",
        local,
        profissionalNome: user?.nome || form.profissional_nome || agendamento.profissional_nome || "",
      });

      if (resultado === "recebida") {
        toast.success(reenvio ? "Chamada reenviada para o Painel da TV." : "TV confirmou o recebimento da chamada.");
        return true;
      }
      if (resultado === "recebida_sem_audio") {
        toast.warning("TV recebeu a chamada, mas o som está inativo. Confira o painel.");
        return true;
      }
      if (resultado === "ocupado") {
        toast.warning("Painel com fila cheia. A chamada não foi incluída. Tente novamente.");
        return false;
      }
      if (resultado === "nao_confirmada") {
        toast.warning("A TV não confirmou o recebimento. Confira a conexão antes de tentar novamente.");
        return false;
      }
      toast.error("Não foi possível enviar a chamada. O atendimento anterior continua finalizado.");
      return false;
    } catch (error) {
      console.error("[Prontuario] Falha ao chamar paciente na TV:", error);
      toast.error("Falha ao enviar a chamada. O atendimento anterior continua finalizado.");
      return false;
    } finally {
      setTransicaoChamadaBusy(false);
    }
  };

  const localizarProximoPaciente = async () => {
    const unidadeId = user?.unidadeId || "";
    const profissionalId = user?.id || form.profissional_id || "";
    const hoje = todayLocalStr();

    if (!unidadeId || !profissionalId) {
      toast.error("Não foi possível identificar o profissional ou a unidade para consultar a fila.");
      navigate("/painel/agenda", { replace: true });
      return;
    }

    try {
      const { data, error } = await supabase
        .from("agendamentos" as any)
        .select("id,paciente_id,paciente_nome,unidade_id,sala_id,profissional_id,profissional_nome,data,hora,status,tipo")
        .eq("data", hoje)
        .eq("unidade_id", unidadeId)
        .eq("profissional_id", profissionalId)
        .eq("status", "apto_atendimento")
        .order("hora", { ascending: true });

      if (error) throw error;
      const candidatos = (data || []) as any[];
      if (candidatos.length === 0) {
        toast.info("Atendimento finalizado! Não há pacientes aguardando com status Apto Atendimento no momento.");
        navigate("/painel/agenda", { replace: true });
        return;
      }

      const ids = candidatos.map((item) => item.id);
      const [triagemResult, chegadaResult] = await Promise.all([
        supabase.from("triage_records").select("agendamento_id,classificacao_risco").in("agendamento_id", ids),
        supabase.from("fila_espera" as any).select("id,hora_chegada").in("id", ids),
      ]);

      const riscoPorAgendamento = new Map<string, string>();
      (triagemResult.data || []).forEach((item: any) => {
        riscoPorAgendamento.set(item.agendamento_id, String(item.classificacao_risco || ""));
      });
      const chegadaPorAgendamento = new Map<string, string>();
      (chegadaResult.data || []).forEach((item: any) => {
        if (item.hora_chegada) chegadaPorAgendamento.set(item.id, String(item.hora_chegada));
      });

      const pesoManchester = (value: string) => {
        const risco = String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        if (risco.includes("vermelho")) return 0;
        if (risco.includes("laranja")) return 1;
        if (risco.includes("amarelo")) return 2;
        if (risco.includes("verde")) return 3;
        if (risco.includes("azul")) return 4;
        return 5;
      };
      candidatos.sort((a, b) => {
        const risco = pesoManchester(riscoPorAgendamento.get(a.id) || "") - pesoManchester(riscoPorAgendamento.get(b.id) || "");
        if (risco !== 0) return risco;
        const chegadaA = chegadaPorAgendamento.get(a.id) || a.hora || "99:99";
        const chegadaB = chegadaPorAgendamento.get(b.id) || b.hora || "99:99";
        return chegadaA.localeCompare(chegadaB) || String(a.hora || "").localeCompare(String(b.hora || ""));
      });

      const proximo = candidatos[0];
      const salaCadastro = salas.find((item: any) =>
        item.id === user?.salaId && item.unidadeId === unidadeId && item.ativo
      );
      const salaSalva = getLocalSalvo(unidadeId, salaCadastro?.nome || user?.salaId || "") ||
        getLocalSalvo(unidadeId, user?.salaId || "") ||
        getLocalSalvo(unidadeId, "");
      const salaInicial = String(salaCadastro?.nome || salaSalva || "").trim();

      setProximoPacienteFila(proximo);
      setTransicaoFaltaConfirmada(false);
      setTransicaoSala(salaInicial);
      const matchingRooms = salas.filter(item => item.ativo && item.unidadeId === unidadeId && item.nome.trim() === salaInicial);
      setTransicaoSalaId(matchingRooms.length === 1 ? matchingRooms[0].id : '');
      if (salaInicial) {
        await enviarChamadaDaEsteira(proximo, salaInicial, false);
      } else {
        toast.warning("Paciente localizado. Informe a sala ou consultório para enviar a chamada à TV.");
      }
    } catch (error) {
      console.error("[Prontuario] Não foi possível localizar o próximo paciente:", error);
      toast.error("Atendimento finalizado, mas não foi possível consultar a fila. Você pode continuar pela Agenda.");
      navigate("/painel/agenda", { replace: true });
    }
  };

  const handleFinalizarAtendimento = async (chamarProximo = false) => {
    if (finalizingRef.current) {
      console.warn("[handleFinalizarAtendimento] Finalização já em curso — clique duplo ignorado.");
      return;
    }
    finalizingRef.current = true;
    setFinalizing(true);
    try {
      const saved = await handleSave(undefined, true);
      if (!saved) return;

      const agendamentoId = activeAtendimento?.agendamentoId || form.agendamento_id;
      if (!agendamentoId) {
        toast.error("Nenhum agendamento vinculado para finalizar.");
        return;
      }

      const agendamento = agendamentos.find((item) => item.id === agendamentoId);
      let unidadeId = agendamento?.unidadeId || "";
      let profissionalId = agendamento?.profissionalId || "";
      if (!unidadeId || !profissionalId) {
        const { data, error } = await supabase
          .from("agendamentos")
          .select("unidade_id, profissional_id")
          .eq("id", agendamentoId)
          .maybeSingle();
        if (error) throw error;
        unidadeId = data?.unidade_id || "";
        profissionalId = data?.profissional_id || "";
      }

      const horaFim = nowTimeBrazilStr();
      let duracaoMinutos = 0;
      if (activeAtendimento?.horaInicio) {
        const [hi, mi] = activeAtendimento.horaInicio.split(":").map(Number);
        const [hf, mf] = horaFim.split(":").map(Number);
        const elapsed = hf * 60 + mf - (hi * 60 + mi);
        duracaoMinutos = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
      }

      const { data, error } = await supabase.rpc("complete_clinical_attendance", {
        p_agendamento_id: agendamentoId,
        p_hora_fim: horaFim,
        p_duracao_minutos: duracaoMinutos,
        p_unidade_id: unidadeId,
        p_profissional_id: profissionalId,
      });
      if (error) throw error;
      if (!data || typeof data !== "object" || Array.isArray(data) || data.status !== "concluido") {
        throw new Error("O banco não confirmou a finalização.");
      }

      if (agendamento) applyTreatmentAgendamentoUpdate({ ...agendamento, status: "concluido" });
      void refreshAgendamentos().catch((refreshError) =>
        console.error("[Prontuario] Falha ao atualizar a lista da Agenda:", refreshError),
      );

      logAction({
        acao: "editar",
        entidade: "agendamento",
        entidadeId: agendamentoId,
        detalhes: { status: "concluido" },
      });
      const pac = pacientes.find((item) => item.id === form.paciente_id);
      logAction({
        acao: "atendimento_finalizado",
        entidade: "atendimento",
        entidadeId: agendamentoId,
        modulo: "atendimento",
        user,
        detalhes: {
          paciente_nome: form.paciente_nome,
          paciente_cpf: pac?.cpf || "",
          hora_inicio: activeAtendimento?.horaInicio || "",
          hora_fim: typeof data.hora_fim === "string" ? data.hora_fim : horaFim,
          duracao_minutos: typeof data.duracao_minutos === "number" ? data.duracao_minutos : duracaoMinutos,
          unidade: user?.unidadeId || "",
          sala: user?.salaId || "",
        },
      });

      localStorage.removeItem(`timer_${agendamentoId}`);
      setActiveAtendimento(null);
      toast.success("Atendimento finalizado com sucesso!");
      if (chamarProximo) {
        await localizarProximoPaciente();
      } else {
        navigate("/painel/agenda", { replace: true });
      }
    } catch (error) {
      console.error("[Prontuario] Falha inesperada ao finalizar atendimento:", error);
      toast.error("Não foi possível concluir o atendimento na Agenda. O prontuário permanece salvo para nova tentativa.");
    } finally {
      finalizingRef.current = false;
      setFinalizing(false);
    }
  };

  const handlePacienteEntrouNaEsteira = async () => {
    const ag = proximoPacienteFila;
    if (!ag || transicaoLockRef.current || !transicaoSalaId) return;
    transicaoLockRef.current = true;
    setTransicaoBusy(true);
    try {
      const result = await startClinicalAttendance(ag.id, ag.paciente_id, transicaoSalaId === '__none__' ? '' : transicaoSalaId);
      applyCareFlowAgendamentoUpdate(result.agendamento);
      const horaInicio = result.hora_inicio;
      try {
        localStorage.setItem("timer_" + ag.id, JSON.stringify({
          agendamentoId: ag.id, horaInicio, tempoLimite: user?.tempoAtendimento || 30,
          startTimestamp: result.iniciado_em ? Date.parse(result.iniciado_em) : Date.now(),
        }));
      } catch { /* Starting in the database does not depend on local storage. */ }

      const params = new URLSearchParams({
        pacienteId: ag.paciente_id,
        pacienteNome: ag.paciente_nome,
        agendamentoId: ag.id,
        horaInicio,
        data: ag.data,
        tipo: ag.tipo || "",
      });
      setProximoPacienteFila(null);
      setTransicaoFaltaConfirmada(false);
      dialogOpenRef.current = false;
      setDialogOpen(false);
      initializedRef.current = false;
      navigate("/painel/prontuario?" + params.toString(), { replace: true });
      toast.success("Atendimento iniciado! Prontuário do próximo paciente aberto.");
      void refreshAgendamentos().catch((error) => console.error("[Prontuario] Falha ao atualizar Agenda:", error));
    } catch (error) {
      console.error("[Prontuario] Não foi possível iniciar o próximo atendimento:", error);
      toast.error("Não foi possível confirmar o início deste atendimento. Atualize a Agenda antes de tentar novamente.");
    } finally {
      transicaoLockRef.current = false;
      setTransicaoBusy(false);
    }
  };

  const handleMarcarFaltaNaEsteira = async () => {
    const ag = proximoPacienteFila;
    if (!ag || transicaoLockRef.current) return;
    transicaoLockRef.current = true;
    setTransicaoBusy(true);
    try {
      await updateAgendamento(ag.id, { status: "falta" as any });
      await logAction({
        acao: "paciente_faltou",
        entidade: "agendamento",
        entidadeId: ag.id,
        modulo: "atendimento",
        user,
        detalhes: {
          paciente_nome: ag.paciente_nome,
          profissional_id: ag.profissional_id || user?.id || "",
          unidade_id: ag.unidade_id || user?.unidadeId || "",
          motivo: "Paciente ausente na chamada do consultório",
          origem: "esteira_finalizar_e_chamar_proximo",
        },
      });
      await refreshAgendamentos();
      setTransicaoFaltaConfirmada(true);
      toast.success("Falta registrada no agendamento e na auditoria.");
    } catch (error) {
      console.error("[Prontuario] Falha ao registrar falta na esteira:", error);
      toast.error("Não foi possível registrar a falta. O agendamento não foi avançado.");
    } finally {
      transicaoLockRef.current = false;
      setTransicaoBusy(false);
    }
  };

  const handleChamarProximoAposFalta = async () => {
    setProximoPacienteFila(null);
    setTransicaoFaltaConfirmada(false);
    await localizarProximoPaciente();
  };

  const handleVoltarDaEsteira = () => {
    setProximoPacienteFila(null);
    setTransicaoFaltaConfirmada(false);
    navigate("/painel/agenda", { replace: true });
  };

  // Dedicated handler: register session only (no close)
  const handleRegistrarSessaoOnly = async () => {
    if (loadingScheduledExamsRef.current) return;
    if (closingDraft.current || savingRef.current || registeringSessionRef.current) {
      console.warn("[handleRegistrarSessaoOnly] Registro já em curso — clique duplo ignorado.");
      return;
    }
    if (!currentSessionForRegistration || !sessaoCycle) {
      toast.error("Nenhuma sessão disponível para registro.");
      return;
    }
    if (sessionRegistrationError) {
      toast.error(sessionRegistrationError);
      return;
    }
    registeringSessionRef.current = true;
    const autosaveStart = Date.now();
    while (autosaveInFlightRef.current && Date.now() - autosaveStart < 5000) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (autosaveInFlightRef.current) {
      registeringSessionRef.current = false;
      toast.error("O rascunho ainda está sendo salvo. Aguarde e tente novamente.");
      return;
    }
    const editId = editIdRef.current;
    const form = flushText();
    const revision = textRevision.current;
    const soapPayload = normalizeSoapPayload({
      subjetivo: form.soap_subjetivo, objetivo: form.soap_objetivo,
      avaliacao: form.soap_avaliacao, plano: form.soap_plano,
    });
    const soapError = null;
    setSoapErrors(false);

    const pacValidacaoSessao = pacientes.find((p: any) => p.id === form.paciente_id) as any;
    const profIdValidacaoSessao = resolveProntuarioProfessional(Boolean(editId), form, user).id;
    const profValidacaoSessao =
      funcionarios.find((f: any) => f.id === profIdValidacaoSessao) ||
      (!editId && user?.id === profIdValidacaoSessao ? user : null);
    const cboValidacaoSessao = await resolveProfessionalCboReliable(profValidacaoSessao, profIdValidacaoSessao);
    const competenciaValidacaoSessao = competenciaFromDate(form.data_atendimento);
    const nascimentoValidacaoSessao =
      pacValidacaoSessao?.data_nascimento ||
      pacValidacaoSessao?.dataNascimento ||
      pacValidacaoSessao?.custom_data?.data_nascimento ||
      pacValidacaoSessao?.custom_data?.dataNascimento ||
      "";
    const sexoValidacaoSessao = pacValidacaoSessao?.sexo || pacValidacaoSessao?.custom_data?.sexo || "";

    const validacoesSessao = await Promise.all(
      selectedProcIds.map(async (codigo) => [
        codigo,
        /^\d{10}$/.test(String(codigo))
          ? await validarCompatibilidadeClinicaSigtap({
              procedimento: codigo,
              competencia: competenciaValidacaoSessao,
              usarReferenciaAnterior: true,
              cbo: cboValidacaoSessao,
              dataNascimento: nascimentoValidacaoSessao,
              dataAtendimento: form.data_atendimento,
              sexo: sexoValidacaoSessao,
            })
          : ({
              status: "indeterminado",
              procedimento: String(codigo),
              competencia: competenciaValidacaoSessao,
              cbo: cboValidacaoSessao,
              motivos: [],
              avisos: ["Procedimento sem código SIGTAP de 10 dígitos."],
              idadeMeses: null,
              instrumentos: [],
              bpaICompativel: null,
              instrumentoRotulo: "Instrumento não confirmado",
            } satisfies SigtapClinicalValidationResult),
      ] as const),
    );
    setSigtapValidationByProc(Object.fromEntries(validacoesSessao));
    const sessaoSemJustificativa = validacoesSessao.filter(
      ([codigo, resultado]) =>
        resultado.status === "incompatível" &&
        !String(sigtapJustificationByProc[codigo] || "").trim(),
    );
    if (sessaoSemJustificativa.length > 0) {
      const [codigo, resultado] = sessaoSemJustificativa[0];
      setExpandedProcId(codigo);
      toast.error(
        `O procedimento ${codigo} está incompatível com o SIGTAP e precisa de justificativa clínica antes de registrar a sessão: ${resultado.motivos.join(" ")}`,
      );
      registeringSessionRef.current = false;
      return;
    }

    setSaving(true);
    let insertedNewProntuario = false;
    let createdProfessional: Pick<ProntuarioDB, "profissional_id" | "profissional_nome"> | null = null;
    let prontuarioId: string | null = editId;
    try {
      const procTexto = selectedProcIds.map(id => procedimentos.find(pr => pr.id === id)?.nome || "").filter(Boolean).join(", ");
      // Em edição, preserva o profissional original do prontuário (nunca usa user.id/nome).
      const responsible = resolveProntuarioProfessional(
        Boolean(editId), form, user,
        funcionarios.find(f => f.id === form.profissional_id)?.nome || "",
      );
      const profIdSess = responsible.id;
      const profNomeSess = responsible.nome;
      const dynamicFields = getDynamicFieldsPayload(form);
      const record: any = {
        paciente_id: form.paciente_id || `manual_${Date.now()}`,
        paciente_nome: (pacientes.find((x: any) => x.id === form.paciente_id)?.nome) || form.paciente_nome,
        profissional_id: profIdSess,
        profissional_nome: profNomeSess,
        ...(editId ? {} : { unidade_id: user?.unidadeId || "", setor: user?.setor || "" }),
        agendamento_id: form.agendamento_id,
        data_atendimento: form.data_atendimento,
        hora_atendimento: form.hora_atendimento,
        queixa_principal: form.queixa_principal,
        anamnese: form.anamnese,
        sinais_sintomas: form.sinais_sintomas,
        exame_fisico: form.exame_fisico,
        hipotese: form.hipotese,
        conduta: form.conduta,
        prescricao: listaPrescricao.length > 0 ? JSON.stringify({ medicamentos: listaPrescricao }) : form.prescricao,
        solicitacao_exames: listaExames.length > 0 ? JSON.stringify({ exames: listaExames }) : form.solicitacao_exames,
        evolucao: form.evolucao,
        observacoes: JSON.stringify({ especialidade_fields: especialidadeFields, texto: form.observacoes, dynamic_fields: dynamicFields }),
        custom_data: {
          ...mergeFullCustomData(form, especialidadeFields, dynamicFields),
          sigtap_justificativas: Object.fromEntries(
            validacoesSessao
              .filter(([, resultado]) => resultado.status === "incompatível")
              .map(([codigo, resultado]) => [
                codigo,
                {
                  justificativa: String(sigtapJustificationByProc[codigo] || "").trim(),
                  competencia: resultado.competencia,
                  cbo: resultado.cbo,
                  profissional_responsavel_id: profIdValidacaoSessao,
                  profissional_responsavel_nome: profValidacaoSessao?.nome || form.profissional_nome || user?.nome || "",
                  idade_meses: resultado.idadeMeses,
                  sexo: sexoValidacaoSessao,
                  motivos: resultado.motivos,
                  usuario_id: user?.id || "",
                  usuario_nome: user?.nome || "",
                  registrado_em: new Date().toISOString(),
                },
              ]),
          ),
        },

        indicacao_retorno: form.indicacao_retorno === "no_indication" ? "" : form.indicacao_retorno || "",
        motivo_alteracao: editId ? form.motivo_alteracao : "",
        procedimentos_texto: procTexto || form.procedimentos_texto || "",
        outro_procedimento: form.outro_procedimento || "",
        tipo_registro: 'sessao',
        status: "finalizado",
        soap_subjetivo: soapPayload.subjetivo,
        soap_objetivo: soapPayload.objetivo,
        soap_avaliacao: soapPayload.avaliacao,
        soap_plano: soapPayload.plano,
      };
      if (form.episodio_id && form.episodio_id !== "no_episode") record.episodio_id = form.episodio_id;

      if (editId) {
        if (!record.profissional_id) { delete record.profissional_id; delete record.profissional_nome; }
        const { data: updated, error } = await (supabase as any).from("prontuarios").update(record).eq("id", editId).select("*").maybeSingle();
        if (error) throw error;
        if (!updated?.id) throw new Error("Nenhum prontuário foi atualizado. Verifique o ID do registro e as permissões.");
        applySavedProntuarioToCache(updated);
      } else {
        const { data: inserted, error } = await (supabase as any).from("prontuarios").insert(record).select("*").single();
        if (error) throw error;
        prontuarioId = inserted?.id;
        insertedNewProntuario = true;
        createdProfessional = inserted;
        if (inserted) applySavedProntuarioToCache(inserted);
      }

      if (prontuarioId) {
        const validLinks = selectedProcIds.map(pid => {
          const proc = procedimentos.find(p => p.id === pid);
          return {
            prontuario_id: prontuarioId,
            procedimento_id: proc?.uuid || pid,
            cids_selecionados: Array.from(new Set(selectedCidsByProc[pid] || [])),
            quantidade: procDetails[pid]?.quantidade || 1,
            observacao: procDetails[pid]?.observacao || "",
          };
        }).filter(l => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(l.procedimento_id));

        const { error: deleteError } = await (supabase as any).from("prontuario_procedimentos").delete().eq("prontuario_id", prontuarioId);
        if (!deleteError && validLinks.length > 0) {
          const { error: insertError } = await (supabase as any).from("prontuario_procedimentos").insert(validLinks);
          if (insertError) {
            console.error("[RegistrarSessao] Erro ao inserir procedimentos:", insertError);
          }
        } else if (deleteError) {
          console.error("[RegistrarSessao] Erro ao remover procedimentos:", deleteError);
        }
      }

      const procedureDone = procTexto || form.procedimentos_texto?.trim() || form.outro_procedimento?.trim() || form.queixa_principal?.trim() || 'Sessão registrada';
      const result = await treatmentService.registerCompletedSession({
        cycle: sessaoCycle,
        session: currentSessionForRegistration,
        soap: soapPayload,
        procedureDone,
        userId: user?.id,
        appointmentId: form.agendamento_id || currentSessionForRegistration.appointment_id || null,
      });

      if (result.cycleStatus === 'concluido') {
        toast.info('🎉 Ciclo de tratamento concluído!');
      }

      await logAction({
        acao: 'sessao_registrada',
        entidade: 'treatment_session',
        entidadeId: currentSessionForRegistration.id,
        modulo: 'prontuario',
        user,
        detalhes: {
          paciente: form.paciente_nome,
          sessao_numero: currentSessionForRegistration.session_number,
          ciclo_id: sessaoCycle.id,
          sigtap_excecoes: validacoesSessao
            .filter(([, resultado]) => resultado.status === "incompatível")
            .map(([codigo, resultado]) => ({
              procedimento: codigo,
              cbo: resultado.cbo,
              competencia: resultado.competencia,
              profissional_responsavel_id: profIdValidacaoSessao,
              profissional_responsavel_nome: profValidacaoSessao?.nome || form.profissional_nome || user?.nome || "",
              idade_meses: resultado.idadeMeses,
              sexo: sexoValidacaoSessao,
              motivos: resultado.motivos,
              justificativa: String(sigtapJustificationByProc[codigo] || "").trim(),
              usuario_confirmou_id: user?.id || "",
              usuario_confirmou_nome: user?.nome || "",
            })),
        },
      });
      toast.success(`✅ Sessão ${currentSessionForRegistration.session_number} registrada com sucesso!`);

      if (prontuarioId) {
        setEditId(prontuarioId);
        if (createdProfessional) {
          editIdRef.current = prontuarioId;
          syncCreatedProfessional(createdProfessional, form.paciente_id);
        }
      }

      await Promise.all([
        loadProntuarios(),
        refreshAgendamentos(),
        loadSessaoData(buildTreatmentContext()),
      ]);
      savedTextRevision.current = revision;
      recordStatusRef.current = "finalizado";
      clearDraftForContext(form, editId);
      setSessionRegistrationRequested(false);
    } catch (err: any) {
      if (insertedNewProntuario && prontuarioId) {
        try {
          await (supabase as any).from("prontuario_procedimentos").delete().eq("prontuario_id", prontuarioId);
          await (supabase as any).from("prontuarios").delete().eq("id", prontuarioId);
        } catch {}
      }
      console.error("Erro ao registrar sessão:", err);
      toast.error(err?.message?.startsWith('Preencha') ? err.message : '❌ Erro ao registrar sessão. Tente novamente.');
    } finally {
      setSaving(false);
      registeringSessionRef.current = false;
    }
  };

  // Confirm any individual session (including past dates) — no SOAP required, no prontuário close
  const handleConfirmSession = async (session: CycleSession) => {
    if (!sessaoCycle) return;
    setConfirmingSessionId(session.id);
    try {
      // Minimal registration: mark as realizada, update cycle counter
      const result = await treatmentService.registerCompletedSession({
        cycle: sessaoCycle,
        session,
        soap: null, // SOAP not required for simple confirmation
        procedureDone: 'Comparecimento confirmado',
        userId: user?.id,
        appointmentId: session.appointment_id || null,
      });

      if (result.cycleStatus === 'concluido') {
        toast.info('🎉 Ciclo de tratamento concluído!');
      }

      await logAction({
        acao: 'sessao_confirmada',
        entidade: 'treatment_session',
        entidadeId: session.id,
        modulo: 'prontuario',
        user,
        detalhes: { paciente: form.paciente_nome, sessao_numero: session.session_number, ciclo_id: sessaoCycle.id },
      });
      toast.success(`✅ Sessão ${session.session_number} confirmada!`);

      // Refresh data
      await Promise.all([
        loadSessaoData(buildTreatmentContext()),
        refreshAgendamentos(),
      ]);
    } catch (err: any) {
      console.error("Erro ao confirmar sessão:", err);
      toast.error(err?.message?.startsWith('Preencha') ? err.message : '❌ Erro ao confirmar sessão.');
    } finally {
      setConfirmingSessionId(null);
    }
  };

  const handleDesmarcarSessao = async (session: CycleSession) => {
    if (session.status === "realizada") {
      toast.error("Sessão já realizada não pode ser desmarcada.");
      return;
    }

    const confirmed = window.confirm(
      `Desmarcar a sessão ${session.session_number}/${session.total_sessions}?\n\nO agendamento será EXCLUÍDO da agenda (horário liberado) e a sessão voltará para "Aguardando agendamento".`
    );
    if (!confirmed) return;

    try {
      if (session.appointment_id) {
        const { error: delErr } = await supabase.from("agendamentos").delete().eq("id", session.appointment_id);
        if (delErr) throw delErr;
      }

      const { error } = await supabase
        .from("treatment_sessions")
        .update({
          status: "pendente_agendamento",
          appointment_id: null,
        })
        .eq("id", session.id);
      if (error) throw error;

      await logAction({
        acao: "desmarcar_sessao",
        entidade: "treatment_session",
        entidadeId: session.id,
        modulo: "prontuario",
        user,
        detalhes: {
          ciclo: sessaoCycle?.id,
          sessao: session.session_number,
          agendamento_excluido: session.appointment_id,
        },
      });

      toast.success(`Sessão ${session.session_number} desmarcada e horário liberado na agenda.`);
      await Promise.all([
        loadSessaoData(buildTreatmentContext()),
        refreshAgendamentos(),
      ]);
    } catch (err: any) {
      console.error(err);
      toast.error("Erro ao desmarcar sessão: " + (err?.message || ""));
    }
  };

  const handleClearRealizada = async (session: CycleSession) => {
    if (!sessaoCycle || clearingCompletedSession) return;
    const confirmed = window.confirm(
      `Tem certeza que deseja limpar a sessão ${session.session_number}/${session.total_sessions}?\n\nIsto reverterá o status para "Agendada" e apagará os dados clínicos.`
    );
    if (!confirmed) return;
    const reason = window.prompt("Justificativa obrigatória da revisão clínica:")?.trim();
    if (!reason) return;
    setClearingCompletedSession(true);
    try {
      await treatmentService.revertCompletedSession(session.id, reason);
      toast.success(`Sessão ${session.session_number} retornada ao status Agendada.`);
      await loadSessaoData(buildTreatmentContext());
    } catch (err) {
      console.error("Erro ao limpar sessão:", err);
      toast.error(err instanceof Error ? err.message : "Não foi possível confirmar a reversão da sessão.");
    } finally {
      setClearingCompletedSession(false);
    }
  };

  const handleDelete = async (p: ProntuarioDB) => {
    if(!(canDelete||(isProfissional&&p.profissional_id===user?.id))){toast.error("Sem permissão para excluir este prontuário.");return;}
    try {
      await deleteProntuario(p.id);
      await logAction({
        acao: "excluir",
        entidade: "prontuario",
        entidadeId: p.id,
        detalhes: { paciente: p.paciente_nome, profissional: p.profissional_nome, data: p.data_atendimento },
        user,
      });
      // A exclusão já foi confirmada pelo banco.
      queryClient.setQueryData<ProntuarioDB[]>(prontuariosQueryKey, (prev) =>
        (prev || []).filter((pr) => pr.id !== p.id),
      );
      setLoadedListPages(current=>({...current,pages:current.pages.map(page=>({...page,rows:page.rows.filter(row=>row.id!==p.id)}))}));
      queryClient.removeQueries({ queryKey: ["prontuario", p.id], exact: true });
      queryClient.invalidateQueries({ queryKey: prontuariosQueryKey });
      void queryClient.invalidateQueries({ queryKey: ["evolucao-clinica", p.paciente_id] });
      toast.success("Prontuário excluído!");
    } catch (err) {
      console.error("Error deleting:", err);
      toast.error("Não foi possível confirmar a exclusão do prontuário.");
    }
  };

  // Roteia visita_domiciliar para o helper isolado, sempre recarregando o
  // prontuário salvo para evitar snapshot antigo no PDF.
  const handleVisitaDomiciliarOutput = async (p: any) => {
    const { data: latest, error } = await (supabase as any)
      .from("prontuarios")
      .select("*")
      .eq("id", p.id)
      .maybeSingle();

    if (error) {
      console.error("Erro ao buscar prontuário atualizado para impressão:", error);
      toast.error("Não foi possível carregar o prontuário atualizado para impressão.");
      return false;
    }

    const record = latest || p;
    const pac = pacientes.find((x) => x.id === record.paciente_id) || { nome: record.paciente_nome };
    const uni = unidades.find((u) => u.id === (record.unidade_id || user?.unidadeId));
    const vd = getCustomDataObject(record).visita_domiciliar || {};
    await imprimirVisitaDomiciliar({
      paciente: pac,
      profissional: {
        id: record.profissional_id,
        nome: record.profissional_nome,
        profissao: record.profissional_profissao,
        conselho: (record as any).profissional_conselho,
      },
      unidade: uni,
      dataAtendimento: record.data_atendimento,
      data: vd,
      impressoPor: { nome: user?.nome },
    });
    return true;
  };

  const handlePrint = async (p: ProntuarioDB,savePdf=false) => {
    if(outputBusy.current)return;
    outputBusy.current=true;setOutputId(p.id);
    try{
      const ok=(p as any).tipo_registro==="visita_domiciliar"?await handleVisitaDomiciliarOutput(p):await downloadProntuarioPdf(p.id);
      if(ok===false){toast.error("Não foi possível preparar o prontuário.");return;}
      if(savePdf)toast.info('No diálogo de impressão, selecione "Salvar como PDF".');
    }catch{toast.error("Não foi possível preparar a impressão. Tente novamente.");}
    finally{outputBusy.current=false;setOutputId("");}
  };
  const handleDownloadPdf=(p:ProntuarioDB)=>handlePrint(p,true);

  const handlePrintFullHistory = async (pacienteId: string, pacienteNome: string) => {
    if(outputBusy.current)return;
    if(user?.usuario!=='admin.sms'&&!user?.unidadeId){toast.error("Unidade não identificada.");return;}
    outputBusy.current=true;setHistoryPrinting(true);
    try{
      const rows=await collectClinicalHistory<HistoryRow>(async cursor=>{
        let q=(supabase as any).from("prontuarios").select("*").eq("paciente_id",pacienteId).order("id",{ascending:true}).limit(HISTORY_PAGE_SIZE);
        if(user?.usuario!=='admin.sms')q=q.eq("unidade_id",user?.unidadeId);
        if(cursor)q=q.gt("id",cursor);
        const {data,error}=await q;
        if(error)throw error;
        return data||[];
      });
      if(!rows.length){toast.info("Nenhum prontuário encontrado para este paciente.");return;}
      const esc=escapeClinicalHtml;
      const pac=pacientes.find(px=>px.id===pacienteId);
      const allSections=rows.map(row=>{
        const unit=unidades.find(u=>u.id===row.unidade_id)?.nome||row.unidade_id;
        const date=formatFilterDate(String(row.data_atendimento||""));
        return '<div style="margin-bottom:12px;border-bottom:1px solid #eee;padding-bottom:8px;"><div style="font-weight:700;color:#0369a1;page-break-after:avoid;">'+esc(date)+' '+esc(row.hora_atendimento)+' · '+esc(row.profissional_nome)+' · '+esc(unit)+'</div>'+clinicalHistorySections(row)+'</div>';
      }).join("");
      const body='<div class="info-grid"><div class="info-item">Paciente: '+esc(pac?.nome||pacienteNome)+'</div><div class="info-item">CPF: '+esc(pac?.cpf||"—")+'</div><div class="info-item">CNS: '+esc(pac?.cns||"—")+'</div></div><h3>Histórico de prontuários — '+rows.length+' registros autorizados</h3><p>Campos clínicos padronizados. Documentos, anexos e demais eventos assistenciais podem ser consultados no Histórico Completo.</p>'+allSections;
      if(body.length>7*1024*1024)throw new Error("Histórico excede o limite seguro de impressão. Consulte os registros individualmente.");
      await openPrintDocument("Histórico de prontuários",body,{Paciente:pac?.nome||pacienteNome});
      void logAction({acao:"historico_completo_exportado_pdf",entidade:"prontuario",entidadeId:pacienteId,modulo:"prontuario",user,detalhes:{paciente_nome:pac?.nome||pacienteNome,total_registros:rows.length}});
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível carregar todo o histórico. Nenhuma impressão parcial foi iniciada.");}
    finally{outputBusy.current=false;setHistoryPrinting(false);}
  };

  // ---- PTS inline creation ----
  const handleCreatePTS = async () => {
    const ptsForm = flushPtsForm();
    if (!form.paciente_id || !ptsForm.diagnostico_funcional || !ptsForm.objetivos_terapeuticos) {
      toast.error("Preencha diagnóstico funcional e objetivos terapêuticos.");
      return;
    }
    setPtsSaving(true);
    try {
      const { data: inserted, error } = await supabase.from("pts").insert({
        patient_id: form.paciente_id,
        professional_id: user?.id || "",
        unit_id: user?.unidadeId || "",
        diagnostico_funcional: ptsForm.diagnostico_funcional,
        objetivos_terapeuticos: ptsForm.objetivos_terapeuticos,
        metas_curto_prazo: ptsForm.metas_curto_prazo,
        metas_medio_prazo: ptsForm.metas_medio_prazo,
        metas_longo_prazo: ptsForm.metas_longo_prazo,
        especialidades_envolvidas: ptsForm.especialidades,
        status: "ativo",
      }).select("id").single();
      if (error) throw error;
      await logAction({
        acao: "criar_pts",
        entidade: "pts",
        entidadeId: inserted?.id || "",
        modulo: "prontuario",
        user,
        detalhes: { paciente: form.paciente_nome },
      });
      toast.success("PTS criado com sucesso!");
      setPtsOpen(false);
      setPtsForm({ diagnostico_funcional: '', objetivos_terapeuticos: '', metas_curto_prazo: '', metas_medio_prazo: '', metas_longo_prazo: '', especialidades: [] });
    } catch (err: any) {
      toast.error("Erro ao criar PTS: " + (err?.message || ""));
    }
    setPtsSaving(false);
  };

  const handleCreateCycle = async () => {
    if (!form.paciente_id || !cycleForm.treatment_type) {
      toast.error("Preencha tipo de tratamento.");
      return;
    }
    if (isWeekdayFrequency(cycleForm.frequency) && cycleForm.weekdays.length !== getMaxWeekdays(cycleForm.frequency)) {
      toast.error(`Selecione exatamente ${getMaxWeekdays(cycleForm.frequency)} dia(s) da semana.`);
      return;
    }
    setCycleSaving(true);
    try {
      const totalSessions = cycleForm.frequency === 'manual'
        ? cycleForm.total_sessions
        : calculateTotalSessions(cycleForm.frequency, cycleForm.duration_months, cycleForm.weekdays);

      const blockedRanges = buildBlockedRanges(bloqueios, user?.id || '', user?.unidadeId || '');
      const { dates: sessionDates, skippedCount } = generateSessionDatesWithInfo(cycleForm.start_date, cycleForm.frequency, cycleForm.weekdays, totalSessions, blockedRanges);
      const endDate = calcEndDateFromSessions(sessionDates);

      if (skippedCount > 0) {
        toast.info(`${skippedCount} sessão(ões) foram realocadas devido a feriados ou bloqueios no calendário.`);
      }

      const cycleData = await treatmentCycleWriter.create({
        id: crypto.randomUUID(),
        patient_id: form.paciente_id,
        professional_id: user?.id || "",
        unit_id: user?.unidadeId || "",
        specialty: user?.profissao || "",
        treatment_type: cycleForm.treatment_type,
        start_date: cycleForm.start_date,
        end_date_predicted: endDate,
        total_sessions: totalSessions,
        sessions_done: 0,
        frequency: cycleForm.frequency,
        status: "em_andamento",
        clinical_notes: cycleForm.clinical_notes,
        created_by: user?.id || "",
      }, sessionDates);

      await logAction({
        acao: "criar_ciclo_tratamento",
        entidade: "treatment_cycle",
        entidadeId: cycleData.id,
        modulo: "prontuario",
        user,
        detalhes: { paciente: form.paciente_nome, tipo: cycleForm.treatment_type, sessoes: totalSessions },
      });
      toast.success(`Ciclo criado com ${totalSessions} sessões! Aguardam agendamento pela recepção.`);
      setCycleOpen(false);
      setCycleForm({ treatment_type: '', total_sessions: 0, frequency: '1x_semana', start_date: todayLocalStr(), clinical_notes: '', weekdays: [], duration_months: 3 });
    } catch (err: any) {
      toast.error("Erro ao criar ciclo: " + (err?.message || ""));
    }
    setCycleSaving(false);
  };

  const pacienteByIdMap = useMemo(() => {
    const m = new Map<string, any>();
    pacientes.forEach((p: any) => m.set(p.id, p));
    return m;
  }, [pacientes]);
  // Sempre prioriza o cadastro atual (pacientes) sobre o snapshot stale em prontuarios.paciente_nome
  const currentPacienteNome = useCallback((pacienteId?: string, fallback?: string) => {
    if (pacienteId) {
      const p = pacienteByIdMap.get(pacienteId);
      if (p?.nome) return p.nome as string;
    }
    return fallback || '';
  }, [pacienteByIdMap]);
  const filtered = useMemo(() => {
    return prontuarios;
  }, [prontuarios]);

  // Virtualized list — render only visible rows for instant scroll on huge lists
  const listParentRef = useRef<HTMLDivElement | null>(null);
  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: () => 164,
    getItemKey: index=>filtered[index]?.id||index,
    overscan: 8,
    measureElement: (el) => el?.getBoundingClientRect().height ?? 132,
  });
  useEffect(()=>{if(hubSection==="records")rowVirtualizer.measure();},[hubSection,rowVirtualizer]);
  const queryPacienteNome = searchParams.get("pacienteNome") ||
    (quickPatient && quickPatient.id === queryPacienteId && quickPatient.userId === user?.id &&
      quickPatient.unitId === (user?.unidadeId || "") ? quickPatient.nome : null);

  // Stable derived data for the side history panel — prevents re-renders on every keystroke
  const pacienteForPanel = useMemo(() => {
    if (form.paciente_id) {
      return pacienteByIdMap.get(form.paciente_id) || (form.paciente_nome ? { nome: form.paciente_nome } : null);
    }
    return form.paciente_nome ? { nome: form.paciente_nome } : null;
  }, [form.paciente_id, form.paciente_nome, pacienteByIdMap]);

  const funcionariosLight = useMemo(
    () => funcionarios.map(f => ({ id: f.id, nome: f.nome, profissao: f.profissao || "", ativo: f.ativo ?? true })),
    [funcionarios],
  );
  const listFilterProfessionals = useMemo(
    () => funcionarios
      .filter((funcionario) => funcionario.ativo !== false)
      .filter((funcionario) => user?.usuario === "admin.sms" || funcionario.unidadeId === user?.unidadeId)
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [funcionarios, user?.unidadeId, user?.usuario],
  );
  const appliedListFilterCount = useMemo(
    () => [appliedListFilters.dataInicial, appliedListFilters.dataFinal, appliedListFilters.profissionalId,appliedListFilters.tipoRegistro].filter(Boolean).length,
    [appliedListFilters],
  );

  const handleViewProntuarioFromHistory = useCallback((p: any) => {
    const request=++viewerRequest.current;
    setViewerProntuario(null);setViewerLoading(true);
    loadFullProntuario(p.id).then(record=>{if(request===viewerRequest.current)setViewerProntuario(record);})
      .catch(()=>{if(request===viewerRequest.current)toast.error("Não foi possível carregar o prontuário completo.");})
      .finally(()=>{if(request===viewerRequest.current)setViewerLoading(false);});
  }, [loadFullProntuario]);
  useEffect(()=>{viewerRequest.current++;setViewerLoading(false);setViewerProntuario(null);},[user?.id,user?.unidadeId]);

  const selectedPacienteCpf = useMemo(() => pacientes.find(p => p.id === form.paciente_id)?.cpf, [pacientes, form.paciente_id]);
  const selectedPacienteCns = useMemo(() => pacientes.find(p => p.id === form.paciente_id)?.cns, [pacientes, form.paciente_id]);
  const openPainelDoc = useCallback(() => setPainelDocOpen(true), []);
  const [trocarPacienteAberto, setTrocarPacienteAberto] = useState(false);
  useEffect(() => { if (!dialogOpen) setTrocarPacienteAberto(false); }, [dialogOpen]);
  const unidadeAtualNome = useMemo(() => unidades.find(u => u.id === user?.unidadeId)?.nome, [unidades, user?.unidadeId]);
  const soapValues = useMemo(() => ({
    soap_subjetivo: form.soap_subjetivo,
    soap_objetivo: form.soap_objetivo,
    soap_avaliacao: form.soap_avaliacao,
    soap_plano: form.soap_plano,
  }), [form.soap_avaliacao, form.soap_objetivo, form.soap_plano, form.soap_subjetivo]);
  const triagemHeaderData = useMemo(() => triagem ? {
    pressao_arterial: triagem.pressao_arterial,
    temperatura: triagem.temperatura,
    saturacao_oxigenio: triagem.saturacao_oxigenio,
    frequencia_cardiaca: triagem.frequencia_cardiaca,
    classificacao_risco: (triagem as any).classificacao_risco,
  } : null, [triagem]);
  const handleDynamicFieldChange = useCallback((key: string, value: any) => {
    setForm(previous => Object.is((previous as any)[key], value) ? previous : { ...previous, [key]: value });
  }, []);
  const textFieldHandlers = useMemo(() => Object.fromEntries(([...DRAFT_TEXT_FIELDS, "outro_procedimento"] as const).map(key => [key, (event: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const value = event.target.value;
    if (key !== "outro_procedimento") {
      bufferText(key, value);
      return;
    }
    setForm(previous => previous.outro_procedimento === value ? previous : { ...previous, outro_procedimento: value });
  }])), [bufferText]);
  const handleSoapChange = useCallback((field: keyof typeof soapValues, value: string) => {
    replaceText({ [field]: value });
  }, [replaceText]);
  const handleSoapTyping = useCallback((field: keyof typeof soapValues, value: string) => {
    bufferText(field, value);
  }, [bufferText]);
  const handleToggleSoap = useCallback((enabled: boolean) => {
    flushText();
    setSoapEnabled(enabled);
    void performAutosaveRef.current();
  }, [flushText]);
  const normalizePreviousSoap = (source: any) => ({
    soap_subjetivo: String(source?.soap_subjetivo ?? source?.subjetivo ?? ""),
    soap_objetivo: String(source?.soap_objetivo ?? source?.objetivo ?? ""),
    soap_avaliacao: String(source?.soap_avaliacao ?? source?.avaliacao ?? ""),
    soap_plano: String(source?.soap_plano ?? source?.plano ?? ""),
  });
  const hasSoapContent = (values: { soap_subjetivo: string; soap_objetivo: string; soap_avaliacao: string; soap_plano: string }) =>
    Object.values(values).some((value) => String(value || "").trim().length > 0);
  const parseSessionSoap = (raw: unknown) => {
    try {
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!parsed || typeof parsed !== "object") return null;
      const values = normalizePreviousSoap(parsed);
      return hasSoapContent(values) ? values : null;
    } catch {
      return null;
    }
  };
  const applyPreviousSoap = (values: { soap_subjetivo: string; soap_objetivo: string; soap_avaliacao: string; soap_plano: string }) => {
    replaceText(values);
    setSoapEnabled(true);
    setSoapErrors(false);
  };

  const handleLoadPreviousSoap = async () => {
    const patientId = formRef.current.paciente_id;
    const epoch = textEpoch.current;
    const unitId = user?.unidadeId || "";
    const professionalId = formRef.current.profissional_id || user?.id || "";
    if (!patientId || !unitId || !professionalId) {
      toast.error("Selecione um paciente e confirme a unidade e o profissional antes de recuperar a evolução.");
      return;
    }
    setSoapHistoryLoading(true);
    try {
      let candidate: { values: { soap_subjetivo: string; soap_objetivo: string; soap_avaliacao: string; soap_plano: string }; sourceLabel: string; date: string } | null = null;

      if (sessaoCycle?.id && sessaoCycle.patient_id === patientId) {
        let sessionQuery = (supabase as any)
          .from("treatment_sessions")
          .select("id,appointment_id,clinical_notes,scheduled_date,session_number,professional_id")
          .eq("cycle_id", sessaoCycle.id)
          .eq("status", "realizada")
          .order("session_number", { ascending: false })
          .limit(1);
        const currentSession = sessaoCycleSessions.find((session) =>
          (formRef.current.agendamento_id && session.appointment_id === formRef.current.agendamento_id) ||
          (session.scheduled_date && session.scheduled_date === formRef.current.data_atendimento && session.status !== "realizada")
        );
        if (currentSession?.session_number) {
          sessionQuery = sessionQuery.lt("session_number", currentSession.session_number);
        } else if (formRef.current.agendamento_id) {
          sessionQuery = sessionQuery.neq("appointment_id", formRef.current.agendamento_id);
        }
        const { data: previousSession, error: sessionError } = await sessionQuery.maybeSingle();
        if (sessionError) throw sessionError;
        const sessionSoap = previousSession ? parseSessionSoap(previousSession.clinical_notes) : null;
        if (sessionSoap) {
          candidate = { values: sessionSoap, sourceLabel: `sessão ${previousSession.session_number} do ciclo`, date: String(previousSession.scheduled_date || "") };
        } else if (previousSession?.appointment_id) {
          const { data: linkedProntuario, error: linkedError } = await (supabase as any)
            .from("prontuarios")
            .select("soap_subjetivo,soap_objetivo,soap_avaliacao,soap_plano,data_atendimento")
            .eq("agendamento_id", previousSession.appointment_id)
            .eq("paciente_id", patientId)
            .eq("unidade_id", unitId)
            .limit(1)
            .maybeSingle();
          if (linkedError) throw linkedError;
          if (linkedProntuario) {
            const values = normalizePreviousSoap(linkedProntuario);
            if (hasSoapContent(values)) candidate = { values, sourceLabel: `sessão ${previousSession.session_number} do ciclo`, date: String(linkedProntuario.data_atendimento || previousSession.scheduled_date || "") };
          }
        }
      } else {
        let attendanceQuery = (supabase as any)
          .from("atendimentos")
          .select("agendamento_id,data")
          .eq("paciente_id", patientId)
          .eq("profissional_id", professionalId)
          .eq("unidade_id", unitId)
          .eq("status", "finalizado")
          .order("data", { ascending: false })
          .limit(1);
        if (formRef.current.agendamento_id) {
          attendanceQuery = attendanceQuery.neq("agendamento_id", formRef.current.agendamento_id);
        }
        const { data: previousAttendance, error: attendanceError } = await attendanceQuery.maybeSingle();
        if (attendanceError) throw attendanceError;
        if (previousAttendance?.agendamento_id) {
          const { data: previousProntuario, error: prontuarioError } = await (supabase as any)
            .from("prontuarios")
            .select("soap_subjetivo,soap_objetivo,soap_avaliacao,soap_plano,data_atendimento")
            .eq("agendamento_id", previousAttendance.agendamento_id)
            .eq("paciente_id", patientId)
            .eq("unidade_id", unitId)
            .eq("profissional_id", professionalId)
            .limit(1)
            .maybeSingle();
          if (prontuarioError) throw prontuarioError;
          if (previousProntuario) {
            const values = normalizePreviousSoap(previousProntuario);
            if (hasSoapContent(values)) candidate = { values, sourceLabel: "atendimento ambulatorial anterior", date: String(previousProntuario.data_atendimento || previousAttendance.data || "") };
          }
        }
      }

      if (!candidate || !hasSoapContent(candidate.values)) {
        toast.info("Nenhuma evolução SOAP anterior concluída foi encontrada para este paciente neste contexto.");
        return;
      }
      if (formRef.current.paciente_id !== patientId || epoch !== textEpoch.current) return;
      setSoapHistoryCandidate(candidate);
      if (hasSoapContent(normalizePreviousSoap(readLatestForm()))) {
        setSoapHistoryConfirmOpen(true);
      } else {
        applyPreviousSoap(candidate.values);
        toast.success("Evolução anterior recuperada com sucesso. Faça os ajustes do atendimento de hoje.");
      }
    } catch (error) {
      console.error("[Prontuario] Falha ao recuperar evolução anterior:", error);
      toast.error("Não foi possível recuperar a evolução anterior. Tente novamente.");
    } finally {
      setSoapHistoryLoading(false);
    }
  };

  const confirmApplyPreviousSoap = () => {
    if (!soapHistoryCandidate) return;
    applyPreviousSoap(soapHistoryCandidate.values);
    setSoapHistoryConfirmOpen(false);
    toast.success("Evolução anterior recuperada com sucesso. Faça os ajustes do atendimento de hoje.");
  };

  const handleClearSoapErrors = useCallback(() => setSoapErrors(false), []);
  const handleEspecialidadeChange = useCallback((key: string, val: string) => {
    setEspecialidadeFields(prev => (prev[key] === val ? prev : { ...prev, [key]: val }));
  }, []);
  const persistTextBeforeLeaving = async () => {
    if (closingDraft.current) return false;
    if (savingRef.current || finalizingRef.current || registeringSessionRef.current) {
      toast.info("Aguarde a gravação em andamento antes de sair.");
      return false;
    }
    closingDraft.current = true;
    try {
      flushText();
      const started = Date.now();
      while (autosaveInFlightRef.current && Date.now() - started < 5000) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      // Never ignore selectors, prescriptions or metrics merely because text is unchanged.
      let saved = false;
      if (!autosaveInFlightRef.current) {
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
          saved = await Promise.race([
            performAutosaveRef.current(),
            new Promise<boolean>(resolve => { timeout = setTimeout(() => resolve(false), 5000); }),
          ]);
        } finally { if (timeout) clearTimeout(timeout); }
      }
      if (!saved || autosaveInFlightRef.current || savedTextRevision.current !== textRevision.current) {
        return false;
      }
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
      return true;
    } finally {
      closingDraft.current = false;
    }
  };

  const closeEditor = async () => {
    if (closingDraft.current || savingRef.current || finalizingRef.current || registeringSessionRef.current) {
      toast.info("Aguarde a gravação em andamento antes de sair.");
      return false;
    }
    const snapshot = flushText();
    // No clinical content is silently discarded, including text without a patient.
    let backedUp = false;
    let backupKey: string | null = editorDraftKeyRef.current;
    const backupLatest = () => {
      if (!user?.id) return false;
      const latest = readLatestForm();
      const targetKey = clinicalDraftKey(user.id, user.unidadeId || "", clinicalDraftContextId(latest, editIdRef.current));
      try {
        const confirmed = storeClinicalDraft(sessionStorage, targetKey, {
          form: latest, editId: editIdRef.current, selectedProcIds: selectedProcIdsRef.current,
          procDetails: procDetailsRef.current, selectedCidsByProc: selectedCidsByProcRef.current,
          listaExames: listaExamesRef.current, listaPrescricao: listaPrescricaoRef.current,
          especialidadeFields: especialidadeFieldsRef.current, ...recoveryExtrasRef.current,
        } satisfies RecoveryDraft);
        // Migrate the restored legacy/pre-insert key only after verified scoped storage.
        if (confirmed) {
          if (backupKey && backupKey !== targetKey) clearClinicalDraft(sessionStorage, backupKey);
          backupKey = targetKey;
          editorDraftKeyRef.current = targetKey;
        }
        return confirmed;
      } catch { return false; }
    };
    backedUp = backupLatest();
    const editableSnapshot = () => {
      const latest = readLatestForm();
      const responsible = resolveProntuarioProfessional(Boolean(editIdRef.current), latest, user);
      return JSON.stringify([{ ...latest, profissional_id: responsible.id, profissional_nome: responsible.nome },
        selectedProcIdsRef.current, procDetailsRef.current, selectedCidsByProcRef.current,
        listaExamesRef.current, listaPrescricaoRef.current, especialidadeFieldsRef.current,
        recoveryExtrasRef.current.customFields, recoveryExtrasRef.current.sigtapJustificationByProc,
        recoveryExtrasRef.current.soapEnabled]);
    };
    const sentSnapshot = editableSnapshot();
    const emptyUnlinked = !snapshot.paciente_id && textRevision.current === savedTextRevision.current
      && !selectedProcIds.length && !listaExames.length && !listaPrescricao.length
      && !Object.keys(especialidadeFields).length && !Object.keys(snapshot.custom_data || {}).length;
    const saveConfirmed = snapshot.paciente_id ? await persistTextBeforeLeaving() : false;
    const remoteSaved = saveConfirmed && sentSnapshot === editableSnapshot();
    if (!remoteSaved) backedUp = backupLatest();
    if (!canCloseClinicalDraft(remoteSaved, backedUp, emptyUnlinked)) {
      toast.error("Não foi possível guardar as alterações. O prontuário permanece aberto para proteger o preenchimento.");
      return false;
    }
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = null;
    flushText();
    if (remoteSaved || emptyUnlinked) {
      if (remoteSaved && recordStatusRef.current === 'rascunho') toast.success("Rascunho salvo no prontuário. Você pode continuar em outro dia.");
      if (backupKey) clearClinicalDraft(sessionStorage, backupKey);
      clearDraftForContext(readLatestForm(), editIdRef.current);
    } else {
      toast.info("Rascunho guardado somente nesta aba por até 8 horas. Retome e salve antes de fechar a aba.");
    }
    refreshRecoveryDrafts();
    beginEditorContext();
    // Invalidate acknowledgements from a request that outlives this editor.
    textEpoch.current += 1;
    dialogOpenRef.current = false;
    setDialogOpen(false);
    setActiveAtendimento(null);
    setSessionRegistrationRequested(false);
    setSoapErrors(false);
    return true;
  };

  const restoreClosedDraft = (key: string | null, persistedRecord?: ProntuarioDB, persistentDraft?: RecoveryDraft) => {
    if (!user?.id || !canEdit) return false;
    let draft: RecoveryDraft | null = persistentDraft || null;
    if (key) {
      try {
        if (!listClinicalDraftKeys(sessionStorage, user.id, user.unidadeId || "").includes(key)) return false;
        draft = readClinicalDraft<RecoveryDraft>(sessionStorage, key);
      } catch { return false; }
    }
    if (!draft?.form || !Array.isArray(draft.selectedProcIds) || !Array.isArray(draft.procedimentos)
      || !Array.isArray(draft.listaExames) || !Array.isArray(draft.listaPrescricao)
      || !draft.procDetails || !draft.selectedCidsByProc || !draft.especialidadeFields || !draft.customFields
      || (isProfissional && draft.form.profissional_id && draft.form.profissional_id !== user.id)) return false;
    beginEditorContext();
    editorDraftKeyRef.current = key;
    recordStatusRef.current = persistedRecord?.status || (persistentDraft ? "rascunho" : null);
    recordUpdatedAtRef.current = persistedRecord?.atualizado_em || null;
    const recordId = persistedRecord?.id || draft.editId;
    resetTextForm({ ...draft.form, custom_data: withoutPersistentClinicalDraft(draft.form.custom_data), ...(persistedRecord ? {
      profissional_id: persistedRecord.profissional_id || "", profissional_nome: persistedRecord.profissional_nome || "",
    } : {}) });
    // A local fallback is pending, never marked as remotely saved.
    textRevision.current += 1;
    setEditId(recordId); editIdRef.current = recordId;
    setSelectedProcIds(draft.selectedProcIds); setProcedimentos(draft.procedimentos);
    setProcDetails(draft.procDetails); setSelectedCidsByProc(draft.selectedCidsByProc);
    setListaExames(draft.listaExames); setListaPrescricao(draft.listaPrescricao);
    setEspecialidadeFields(draft.especialidadeFields); setCustomFields(draft.customFields);
    setSigtapJustificationByProc(draft.sigtapJustificationByProc);
    setSoapEnabled(draft.soapEnabled); setActiveAtendimento(draft.activeAtendimento);
    setSessionRegistrationRequested(false); setSoapErrors(false);
    if (draft.form.paciente_id) void loadEpisodios(draft.form.paciente_id);
    if (draft.form.agendamento_id) void loadTriagem(draft.form.agendamento_id, draft.form.paciente_id);
    dialogOpenRef.current = true;
    setDialogOpen(true);
    refreshRecoveryDrafts();
    toast.info("Rascunho recuperado deste atendimento.");
    return true;
  };

  const resumeDraft = async (key: string) => {
    if (!user?.id || !canEdit) return;
    if (dialogOpenRef.current && !(await closeEditor())) return;
    if (!listClinicalDraftKeys(sessionStorage, user.id, user.unidadeId || "").includes(key)) return;
    const draft = readClinicalDraft<RecoveryDraft>(sessionStorage, key);
    if (!draft?.form) { refreshRecoveryDrafts(); return; }
    if (draft.editId) {
      try { await openEdit(await loadFullProntuario(draft.editId)); }
      catch { toast.error("Não foi possível verificar o prontuário. O rascunho continua guardado nesta aba."); }
    } else restoreClosedDraft(key);
  };

  const handlePacienteChange = async (id: string, nome: string) => {
    const currentPatient = formRef.current.paciente_id;
    if (id === currentPatient) {
      setTrocarPacienteAberto(false);
      return;
    }
    if (!currentPatient) {
      flushText();
      setForm(current => ({ ...current, paciente_id: id, paciente_nome: nome }));
      if (id) loadEpisodios(id);
    } else {
      await openNew(id, nome);
    }
    setTrocarPacienteAberto(false);
  };

  const previousSoapActionRef = useRef(handleLoadPreviousSoap);
  previousSoapActionRef.current = handleLoadPreviousSoap;
  const onLoadPreviousSoap = useCallback(() => { void previousSoapActionRef.current(); }, []);
  const soapHeaderAction = useMemo(() => (
    <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={onLoadPreviousSoap} disabled={soapHistoryLoading || !form.paciente_id}>
      {soapHistoryLoading ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <History className="w-3.5 h-3.5 mr-1" />}
      Copiar da Sessão Anterior
    </Button>
  ), [soapHistoryLoading, form.paciente_id, onLoadPreviousSoap]);
  const addSoapOption = soapCustom.addOption;
  const addCustomSoapOption = useCallback((campo: string, opcao: string) => {
    void addSoapOption(campo, opcao, effectiveProfissao || '');
  }, [addSoapOption, effectiveProfissao]);


  return (
    <div className="clinical-performance space-y-4 animate-fade-in">
      {queryPacienteId ? (
        <ClinicalPatientHubHeader
          name={currentPacienteNome(queryPacienteId,queryPacienteNome||"Paciente")}
          loaded={filtered.length}
          hasMore={hasMoreProntuarios}
          loading={loading}
          canEdit={canEdit}
          printing={historyPrinting}
          outputBusy={!!outputId}
          section={hubSection}
          onSection={section=>setHubView({patientId:queryPacienteId,section})}
          onBack={()=>navigate("/painel/prontuario")}
          onNew={()=>openNew(queryPacienteId,queryPacienteNome||undefined)}
          onHistory={()=>{setHistoricoPacienteId({id:queryPacienteId,nome:currentPacienteNome(queryPacienteId,queryPacienteNome||"Paciente")});setHistoricoCompletoOpen(true);}}
          onPrint={()=>void handlePrintFullHistory(queryPacienteId,queryPacienteNome||"Paciente")}
          onDocument={()=>setDocModalOpen(true)}
          onDeclaration={()=>setDeclRapidaOpen(true)}
          onReferral={()=>setEncInternoOpen(true)}
          onTeam={()=>setTeamDialogOpen(true)}
        />
      ):(
        <header className="clinical-hub-hero flex flex-wrap items-center gap-3">
          <span className="clinical-patient-avatar flex items-center justify-center shrink-0"><ClipboardList className="w-5 h-5" aria-hidden="true" /></span>
          <div className="flex-1 min-w-[9rem]">
            <p className="clinical-hub-eyebrow">Documentação assistencial</p>
            <h1 className="clinical-hub-name text-xl font-bold font-display">Prontuários</h1>
            <p className="clinical-patient-sub text-xs mt-1">{loading ? "Carregando registros…" : filtered.length.toLocaleString("pt-BR") + " registro(s) carregado(s)" + (hasMoreProntuarios ? " · há mais resultados" : "")}</p>
          </div>
          {(canEdit || user?.role === 'master')&&<Button type="button" variant="outline" className="clinical-hub-new gap-2" onClick={()=>setBlankLibraryOpen(true)}><Printer className="w-4 h-4"/>Biblioteca de Documentos</Button>}
          {canEdit&&<Button type="button" onClick={()=>openNew(undefined,undefined)} className="clinical-hub-new"><Plus className="w-4 h-4"/>Novo Prontuário</Button>}
        </header>
      )}

      {canEdit && pendingDrafts.length > 0 && (
        <div className="flex justify-end">
          <DropdownMenu onOpenChange={open => { if (open) refreshRecoveryDrafts(); }}>
            <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="sm" className="gap-2">
              <History className="w-4 h-4" />{pendingDrafts.length} {pendingDrafts.length === 1 ? "rascunho em andamento" : "rascunhos em andamento"}
            </Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-64 max-w-[calc(100vw-2rem)] overflow-y-auto">
              {pendingDrafts.map(draft => <DropdownMenuItem key={draft.key} onSelect={() => { void resumeDraft(draft.key); }}>
                <span className="truncate">Retomar · {draft.name}</span>
              </DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {queryPacienteId&&hubSection==="history"&&(
        <section id="clinical-hub-history" aria-label="Histórico clínico" className="min-w-0">
          <Card className="clinical-premium"><CardContent className="p-3 sm:p-4">
            <SecondaryPanelBoundary key={queryPacienteId}><React.Suspense fallback={<p className="text-sm text-muted-foreground p-3">Carregando histórico…</p>}><HistoricoClinico
              pacienteId={queryPacienteId}
              pacienteNome={queryPacienteNome||""}
              currentProfissionalId={user?.id}
              unidades={unidades}
              onOpenFullHistory={()=>{setHistoricoPacienteId({id:queryPacienteId,nome:queryPacienteNome||"Paciente"});setHistoricoCompletoOpen(true);}}
            /></React.Suspense></SecondaryPanelBoundary>
          </CardContent></Card>
        </section>
      )}
      {queryPacienteId&&hubSection==="documents"&&(
        <section id="clinical-hub-documents" aria-label="Documentos emitidos" className="min-w-0">
          {(canEdit || user?.role === "master")&&<div className="clinical-premium p-3 mb-2 flex flex-wrap items-center gap-2"><span className="clinical-dock-icon clinical-tone-blue"><Printer className="h-4 w-4"/></span><div className="flex-1 min-w-[9rem]"><p className="font-semibold text-sm">Biblioteca de Documentos</p><p className="text-xs text-muted-foreground">Impressão de formulários sem dados pessoais</p></div><Button type="button" variant="outline" className="clinical-record-action gap-2" onClick={()=>setBlankLibraryOpen(true)}><Printer className="h-4 w-4"/>Formulários em branco</Button></div>}
          <Card className="clinical-premium"><CardContent className="p-3 sm:p-4 overflow-x-auto">
            <SecondaryPanelBoundary key={queryPacienteId}><React.Suspense fallback={<p className="text-sm text-muted-foreground p-3">Carregando documentos…</p>}><DocumentosHistorico key={queryPacienteId} pacienteId={queryPacienteId} pacienteNome={queryPacienteNome||"Paciente"}/></React.Suspense></SecondaryPanelBoundary>
          </CardContent></Card>
        </section>
      )}

      {(!queryPacienteId||hubSection==="records") && (
        <div className={cn("space-y-2", !queryPacienteId && "clinical-premium p-3")}>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder={queryPacienteId?"Buscar nos prontuários: profissional, setor ou procedimento...":"Buscar por paciente, profissional, CPF ou CNS..."}
                value={queryPacienteId?patientListSearch:search}
                onChange={(e)=>{if(queryPacienteId)setHubSearch({patientId:queryPacienteId,value:e.target.value});else setSearch(e.target.value);}}
                className={cn("pl-10", !queryPacienteId && "bg-background")}
              />
            </div>
            <Button
              type="button"
              variant={appliedListFilterCount > 0 ? "secondary" : "outline"}
              onClick={() => setListFiltersOpen((current) => !current)}
              aria-expanded={listFiltersOpen}
              aria-controls="prontuario-list-filters"
              className={cn("shrink-0", !queryPacienteId && "clinical-record-action", !queryPacienteId && appliedListFilterCount > 0 && "ring-1 ring-primary/50")}
            >
              <ListFilter className="mr-2 h-4 w-4" />
              Filtros{appliedListFilterCount > 0 ? ` (${appliedListFilterCount})` : ""}
              <ChevronDown className={cn("ml-2 h-4 w-4 transition-transform", listFiltersOpen && "rotate-180")} />
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {([{id:"all",label:"Todos"},{id:"today",label:"Hoje"},{id:"week",label:"7 dias"},{id:"month",label:"Este mês"}] as const).map(period=>{const bounds=periodBounds(period.id,todayLocalStr());const active=appliedListFilters.dataInicial===bounds.dataInicial&&appliedListFilters.dataFinal===bounds.dataFinal;return <Button key={period.id} type="button" size="sm" variant={active?"secondary":"outline"} aria-pressed={active} className={cn(!queryPacienteId && "clinical-record-action", !queryPacienteId && active && "clinical-action-main")} onClick={()=>quickListPeriod(period.id)}>{period.label}</Button>;})}
            {user?.id&&<Button type="button" size="sm" variant={appliedListFilters.profissionalId===user.id?"secondary":"outline"} aria-pressed={appliedListFilters.profissionalId===user.id} className={cn(!queryPacienteId && "clinical-record-action", !queryPacienteId && appliedListFilters.profissionalId===user.id && "clinical-action-main")} onClick={toggleMine}><User className="w-3.5 h-3.5 mr-1"/>Meus registros</Button>}
            {prontuariosFetching&&<span role="status" className="text-xs text-muted-foreground">Atualizando…</span>}
          </div>
          {listFiltersOpen && (
            <div id="prontuario-list-filters" className={cn("rounded-lg border p-3", queryPacienteId ? "bg-card" : "clinical-inset")}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 xl:items-end">
                <div className="space-y-1.5">
                  <Label className="text-xs">Data inicial</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button type="button" variant="outline" className={cn("w-full justify-start font-normal", !draftListFilters.dataInicial && "text-muted-foreground")}>
                        <Calendar className="mr-2 h-4 w-4" />
                        {formatFilterDate(draftListFilters.dataInicial)}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarPicker
                        mode="single"
                        selected={localDateFromYmd(draftListFilters.dataInicial)}
                        onSelect={(date) => {
                          setDraftListFilters((current) => ({ ...current, dataInicial: localYmdFromDate(date) }));
                          setListFiltersError("");
                        }}
                        initialFocus
                        className="p-3 pointer-events-auto"
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Data final</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button type="button" variant="outline" className={cn("w-full justify-start font-normal", !draftListFilters.dataFinal && "text-muted-foreground")}>
                        <Calendar className="mr-2 h-4 w-4" />
                        {formatFilterDate(draftListFilters.dataFinal)}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarPicker
                        mode="single"
                        selected={localDateFromYmd(draftListFilters.dataFinal)}
                        onSelect={(date) => {
                          setDraftListFilters((current) => ({ ...current, dataFinal: localYmdFromDate(date) }));
                          setListFiltersError("");
                        }}
                        initialFocus
                        className="p-3 pointer-events-auto"
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Profissional responsável</Label>
                  <div className="flex gap-2">
                    <Select
                      value={draftListFilters.profissionalId || "all"}
                      onValueChange={(value) => {
                        setDraftListFilters((current) => ({ ...current, profissionalId: value === "all" ? "" : value }));
                        setListFiltersError("");
                      }}
                    >
                      <SelectTrigger className="min-w-0 flex-1 bg-background">
                        <SelectValue placeholder="Todos os profissionais" />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        <SelectItem value="all">Todos os profissionais</SelectItem>
                        {listFilterProfessionals.map((funcionario) => (
                          <SelectItem key={funcionario.id} value={funcionario.id}>
                            {funcionario.nome}{funcionario.profissao ? ` — ${funcionario.profissao}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {draftListFilters.profissionalId && (
                      <Button type="button" variant="ghost" size="icon" onClick={clearDraftProfessionalFilter} title="Limpar profissional" aria-label="Limpar profissional">
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5"><Label className="text-xs">Tipo de atendimento</Label><Select value={draftListFilters.tipoRegistro||"all"} onValueChange={v=>setDraftListFilters(prev=>({...prev,tipoRegistro:v==="all"?"":v}))}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todos os tipos</SelectItem>{TIPOS_REGISTRO.map(t=><SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent></Select></div>
                <div className="flex flex-wrap gap-2 xl:justify-end">
                  <Button type="button" className={cn(!queryPacienteId && "clinical-record-action clinical-action-main")} onClick={applyListFilters}>Aplicar</Button>
                  <Button type="button" variant="ghost" className={cn(!queryPacienteId && "clinical-record-action")} onClick={clearListFilters}>Limpar filtros</Button>
                </div>
              </div>
              {listFiltersError && (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-destructive" role="alert">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {listFiltersError}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (open) {
            dialogOpenRef.current = true;
            setDialogOpen(true);
            return;
          }
          void closeEditor();
        }}
      >
        <DialogContent reducedEffects className="clinical-performance clinical-editor w-screen max-w-none h-[100dvh] sm:rounded-none p-0 flex flex-col overflow-hidden gap-0" onPointerDownOutside={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader className="clinical-editor-header pl-4 sm:pl-6 pr-14 py-3 border-b border-border shrink-0">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <DialogTitle className="font-display">{editId ? "Editar" : "Novo"} Prontuário</DialogTitle>
              <AutosaveBadge indicator={autosaveIndicator} />
            </div>
          </DialogHeader>
          {user?.role === "profissional" && <CockpitTurno professionalId={user.id} unitId={user.unidadeId || ""} enabled={dialogOpen} paused={!!form.paciente_id} />}

          <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,21rem)] min-h-0 overflow-hidden">
          <div className="flex min-w-0 flex-col min-h-0 overflow-hidden">
          <div className="clinical-editor-body flex-1 min-w-0 overflow-y-auto px-3 sm:px-6 py-4 space-y-4" aria-busy={structureLoading || professionalConfigLoading}>
          {(structureLoading || professionalConfigLoading) && <p role="status" className="text-sm text-muted-foreground">Carregando campos do prontuário…</p>}
          <div className={structureLoading || professionalConfigLoading ? "invisible pointer-events-none" : "contents"}>

          {activeAtendimento && (
            <AtendimentoTimer
              horaInicio={activeAtendimento.horaInicio}
              tempoLimite={tempoLimite}
              agendamentoId={activeAtendimento.agendamentoId}
            />
          )}

          {form.paciente_id && (
            <FichaPacienteCabecalho
              pacienteId={form.paciente_id}
              profissionalNome={form.profissional_nome || formProfessional?.nome || user?.nome || ""}
              profissionalId={form.profissional_id || user?.id || ""}
              agendamentoId={form.agendamento_id || undefined}
              triagem={triagemHeaderData}
              funcionarios={funcionariosLight}
              onPacienteUpdated={() => {
                loadProntuarios();
                void queryClient.invalidateQueries({ queryKey: ["bpa-cadastro-aviso", form.paciente_id] });
                void queryClient.invalidateQueries({ queryKey: ["passaporte-clinico", form.paciente_id] });
              }}
            />
          )}

          {triagem && (() => {
            const risco = (triagem as any).classificacao_risco as string | undefined;
            const RISCO_LABEL: Record<string, string> = {
              nao_urgente: "Não urgente",
              pouco_urgente: "Pouco urgente",
              urgente: "Urgente",
              muito_urgente: "Muito urgente",
              emergencia: "Emergência",
            };
            const RISCO_BG: Record<string, string> = {
              nao_urgente: "bg-emerald-50 text-emerald-700 border-emerald-200",
              pouco_urgente: "bg-amber-50 text-amber-700 border-amber-200",
              urgente: "bg-orange-50 text-orange-700 border-orange-200",
              muito_urgente: "bg-red-50 text-red-700 border-red-200",
              emergencia: "bg-red-100 text-red-800 border-red-300",
            };
            const vitais: { label: string; value: React.ReactNode }[] = [];
            if (triagem.peso) vitais.push({ label: "Peso", value: <>{triagem.peso} <span className="text-muted-foreground">kg</span></> });
            if (triagem.altura) vitais.push({ label: "Altura", value: <>{triagem.altura} <span className="text-muted-foreground">cm</span></> });
            if (triagem.imc) vitais.push({ label: "IMC", value: <>{triagem.imc} <span className="text-[10px] text-muted-foreground">({classificarIMC(triagem.imc)})</span></> });
            if (triagem.pressao_arterial) vitais.push({ label: "PA", value: <>{triagem.pressao_arterial} <span className="text-muted-foreground">mmHg</span></> });
            if (triagem.temperatura) vitais.push({ label: "Temp", value: <>{triagem.temperatura} <span className="text-muted-foreground">°C</span></> });
            if (triagem.frequencia_cardiaca) vitais.push({ label: "FC", value: <>{triagem.frequencia_cardiaca} <span className="text-muted-foreground">bpm</span></> });
            if (triagem.saturacao_oxigenio) vitais.push({ label: "SatO₂", value: <>{triagem.saturacao_oxigenio} <span className="text-muted-foreground">%</span></> });
            if (triagem.glicemia) vitais.push({ label: "Glicemia", value: <>{triagem.glicemia} <span className="text-muted-foreground">mg/dL</span></> });

            return (
              <div className="rounded-xl border border-border/60 bg-card shadow-sm overflow-hidden pointer-events-none select-text">
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-3 bg-muted/40 border-b border-border/40">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                      <Heart className="w-4 h-4 text-primary" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold font-display text-foreground tracking-wide">
                        Dados da Triagem
                      </h3>
                      <span className="text-[10px] text-muted-foreground uppercase tracking-wider">
                        Somente leitura · atendimento atual
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pointer-events-auto">
                  <button type="button" onClick={() => window.dispatchEvent(new Event("prontuario:abrir-triagens"))} className="text-[11px] font-medium text-primary hover:underline">
                    Ver triagens anteriores
                  </button>
                  {risco && RISCO_LABEL[risco] && (
                    <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${RISCO_BG[risco] || "bg-muted text-muted-foreground border-border"}`}>
                      {RISCO_LABEL[risco]}
                    </span>
                  )}
                  </div>
                </div>

                {/* Body */}
                <div className="px-5 py-4 space-y-3">
                  {/* Alergias destacadas */}
                  {triagem.alergias && triagem.alergias.length > 0 && (
                    <div className="flex items-start gap-2 rounded-lg border-l-4 border-l-destructive bg-destructive/10 p-3">
                      <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                      <div className="text-sm">
                        <strong className="text-destructive">Alergias:</strong>{" "}
                        <span className="text-foreground">{triagem.alergias.join(", ")}</span>
                      </div>
                    </div>
                  )}

                  {/* Sinais vitais em grade */}
                  {vitais.length > 0 && (
                    <div>
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                        Sinais vitais
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {vitais.map((v, i) => (
                          <div key={i} className="rounded-lg border border-border/50 bg-muted/30 px-3 py-2">
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{v.label}</p>
                            <p className="text-sm font-semibold text-foreground mt-0.5">{v.value}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Medicamentos em uso */}
                  {triagem.medicamentos && triagem.medicamentos.length > 0 && (
                    <div className="text-sm">
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                        Medicamentos em uso
                      </p>
                      <p className="text-foreground">{triagem.medicamentos.join(", ")}</p>
                    </div>
                  )}

                  {/* Comorbidades e Sintomas */}
                  {(triagem.custom_data?.comorbidades?.length > 0 || triagem.custom_data?.sintomas_30_dias?.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-border/40 pt-3">
                      {triagem.custom_data?.comorbidades?.length > 0 && (
                        <div className="text-sm">
                          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                            Comorbidades
                          </p>
                          <p className="text-foreground">{triagem.custom_data.comorbidades.join(", ")}</p>
                        </div>
                      )}
                      {triagem.custom_data?.sintomas_30_dias?.length > 0 && (
                        <div className="text-sm">
                          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                            Sintomas (últimos 30 dias)
                          </p>
                          <p className="text-foreground">{triagem.custom_data.sintomas_30_dias.join(", ")}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Queixa */}
                  {triagem.queixa && (
                    <div className="text-sm">
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                        Queixa principal
                      </p>
                      <p className="text-foreground whitespace-pre-wrap leading-relaxed">{triagem.queixa}</p>
                    </div>
                  )}

                  {/* Rodapé: profissional/data */}
                  {(triagem.tecnico_nome || triagem.confirmado_em) && (
                    <div className="text-[11px] text-muted-foreground pt-2 border-t border-border/40">
                      Realizada por{" "}
                      <strong className="text-foreground">{triagem.tecnico_nome || "—"}</strong>
                      {triagem.tecnico_coren && ` · COREN ${triagem.tecnico_coren}`}
                      {triagem.confirmado_em &&
                        ` · ${new Date(triagem.confirmado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
          {form.agendamento_id && !triagem && (
            <div className="rounded-xl border border-dashed border-border/60 bg-muted/20 px-5 py-4 text-center">
              <p className="text-sm text-muted-foreground italic">
                Nenhuma triagem registrada para este atendimento.
              </p>
            </div>
          )}

          {/* Histórico central removido — exibido apenas no painel lateral direito */}

          {/* form-content (was space-y-4 wrapper, removed for Tabs layout) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(!form.paciente_id || trocarPacienteAberto) ? (
                <div>
                  <Label>Paciente *</Label>
                  <BuscaPaciente
                    pacientes={pacientes}
                    value={form.paciente_id}
                    onChange={(id, nome) => { void handlePacienteChange(id, nome); }}
                  />
                </div>
              ) : (
                <div className="flex items-end">
                  {!editId && !form.agendamento_id && (
                    <Button type="button" variant="ghost" size="sm" className="text-xs text-muted-foreground" onClick={() => setTrocarPacienteAberto(true)}>
                      Trocar paciente
                    </Button>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Data *</Label>
                  <Input
                    type="date"
                    value={form.data_atendimento}
                    onChange={(e) => setForm((p) => ({ ...p, data_atendimento: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>Hora</Label>
                  <Input
                    type="time"
                    value={form.hora_atendimento}
                    onChange={(e) => setForm((p) => ({ ...p, hora_atendimento: e.target.value }))}
                  />
                </div>
              </div>
            </div>

            {/* Seletor de Profissional Responsável — somente Master ao editar */}
            {editId && user?.role === 'master' && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                <Label className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                  Profissional Responsável pelo Atendimento *
                </Label>
                <Select
                  value={form.profissional_id || ""}
                  onValueChange={(v) => {
                    const f = funcionarios.find((x) => x.id === v);
                    setForm((p) => ({
                      ...p,
                      profissional_id: v,
                      profissional_nome: f?.nome || p.profissional_nome,
                    }));
                  }}
                >
                  <SelectTrigger className="mt-1 bg-background">
                    <SelectValue placeholder="Selecione o profissional responsável" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {funcionarios
                      .filter((f) => f.ativo !== false)
                      .map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.nome}{f.profissao ? ` — ${f.profissao}` : ""}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Como Master, você pode corrigir o profissional responsável. A alteração ficará registrada na auditoria. O autor da edição (você) é gravado separadamente.
                </p>
              </div>
            )}

            {episodios.length > 0 && (
              <div>
                <Label>Episódio Clínico / Tratamento Ativo</Label>
                <Select
                  value={form.episodio_id || "no_episode"}
                  onValueChange={(v) => setForm((p) => ({ ...p, episodio_id: v === "no_episode" ? "" : v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Vincular a um tratamento (opcional)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no_episode">Nenhum</SelectItem>
                    {episodios.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.titulo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Tipo de Registro */}
            <div>
              <Label>Tipo de Registro *</Label>
              <Select
                value={form.tipo_registro}
                onValueChange={(v) => {
                  flushText();
                  setSessionRegistrationRequested((prev) => (v === 'sessao' ? prev : false));
                  setForm((p) => ({ ...p, tipo_registro: v }));
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIPOS_REGISTRO.map(t => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* ===== TYPE-SPECIFIC FORM SECTIONS ===== */}

            {/* SOAP Evolution — oculto para Visita Domiciliar */}
            {form.tipo_registro !== 'visita_domiciliar' && (
              <SoapFieldsAdaptive
                key={textEpoch.current}
                profissao={effectiveProfissao}
                values={soapValues}
                onChange={handleSoapChange}
                onTextChange={handleSoapTyping}
                bufferedResetKey={textResetKey}
                readBufferedValue={readBufferedValue}
                soapErrors={soapErrors}
                onClearErrors={handleClearSoapErrors}
                soapEnabled={soapEnabled}
                onToggleSoap={handleToggleSoap}
                highlightSOAP={sessaoHighlightSOAP}
                soapRef={soapRef as React.RefObject<HTMLDivElement>}
                headerAction={soapHeaderAction}
                customOptionsForField={showSoapDropdown ? soapCustom.getOptionsForField : undefined}
                customOptionsWithId={showSoapDropdown ? soapCustom.getOptionWithId : undefined}
                onAddCustomOption={showSoapDropdown ? addCustomSoapOption : undefined}
                onDeleteCustomOption={showSoapDropdown ? soapCustom.deleteOption : undefined}
              />
            )}


            {/* 🏠 PRONTUÁRIO — VISITA DOMICILIAR (isolado) */}
            {form.tipo_registro === 'visita_domiciliar' && (
              <VisitaDomiciliarProntuario
                value={(form.custom_data && (form.custom_data as any).visita_domiciliar) || {}}
                onChange={(value) =>
                  setForm((prev) => {
                    const nextForm = {
                      ...prev,
                      custom_data: {
                        ...(getCustomDataObject(prev)),
                        visita_domiciliar: value,
                      },
                    };
                    formRef.current = nextForm;
                    return nextForm;
                  })
                }
                disabled={saving}
                paciente={pacientes.find((p) => p.id === form.paciente_id)}
                profissional={{
                  id: form.profissional_id || user?.id,
                  nome: form.profissional_nome || user?.nome,
                  profissao: user?.profissao,
                  conselho: (user as any)?.numeroConselho,
                }}
                unidade={unidades.find((u) => u.id === user?.unidadeId)}
                dataAtendimento={form.data_atendimento}
              />
            )}

            {/* 🟢 PRONTUÁRIO 1 — AVALIAÇÃO INICIAL */}
            {form.tipo_registro === 'avaliacao_inicial' && (

              <div className="space-y-4">
                <div className="clinical-editor-section rounded-lg border border-border bg-card p-3 sm:p-4">
                  <h4 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                    <div className="w-1 h-4 rounded-full bg-primary" />
                    Avaliação Inicial
                  </h4>
                  <DynamicProntuarioFields
                    fields={structureFields}
                    values={form}
                    onChange={handleDynamicFieldChange}
                  />
                </div>

                {/* Card de Especialidade */}
                {effectiveProfissao && (
                  <CamposEspecialidade
                    profissao={effectiveProfissao}
                    profissionalId={form.profissional_id || user?.id || ""}
                    tipoProntuario={form.tipo_registro === 'avaliacao_inicial' ? 'avaliacao' : form.tipo_registro as any}
                    values={especialidadeFields}
                    onChange={handleEspecialidadeChange}
                  />
                )}


                {/* Decisão Clínica: PTS / Tratamento */}
                {!editId && form.paciente_id && (
                  <div className="bg-muted/30 rounded-lg p-4 border space-y-3">
                    <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                      <Heart className="w-4 h-4 text-primary" /> Decisão Clínica (opcional)
                    </h3>
                    <p className="text-xs text-muted-foreground">Crie PTS ou ciclo de tratamento para este paciente.</p>
                    <div className="flex gap-2 flex-wrap">
                      <Button type="button" variant="outline" size="sm" onClick={() => setPtsOpen(true)}>
                        <ClipboardList className="w-3.5 h-3.5 mr-1" /> Criar PTS
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => setCycleOpen(true)}>
                        <Activity className="w-3.5 h-3.5 mr-1" /> Criar Ciclo de Tratamento
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 🔵 PRONTUÁRIO 2 — RETORNO */}
            {form.tipo_registro === 'retorno' && (
              <div className="space-y-4">
                <div className="clinical-editor-section rounded-lg border border-border bg-card p-3 sm:p-4">
                  <h4 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                    <div className="w-1 h-4 rounded-full bg-primary" />
                    Retorno
                  </h4>
                  <div className="space-y-4">
                    {listDerivedPatientHistory.length > 0 && (
                      <div className="bg-muted/50 rounded-md p-2 border">
                        <p className="text-xs font-semibold text-muted-foreground mb-1">Resumo do último atendimento (somente leitura)</p>
                        <p className="text-sm text-foreground">{listDerivedPatientHistory[0]?.queixa_principal || "Sem queixa registrada"}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {new Date(listDerivedPatientHistory[0]?.data_atendimento + "T12:00:00").toLocaleDateString("pt-BR")} — {listDerivedPatientHistory[0]?.profissional_nome}
                        </p>
                      </div>
                    )}
                    <DynamicProntuarioFields
                      fields={structureFields}
                      values={form}
                      onChange={handleDynamicFieldChange}
                    />
                  </div>
                </div>

                {effectiveProfissao && (
                  <CamposEspecialidade
                    profissao={effectiveProfissao}
                    profissionalId={form.profissional_id || user?.id || ""}
                    tipoProntuario={form.tipo_registro as any}
                    values={especialidadeFields}
                    onChange={handleEspecialidadeChange}
                  />
                )}
              </div>
            )}

            {/* 🟡 PRONTUÁRIO 3 — SESSÃO */}
            {form.tipo_registro === 'sessao' && (
              <div className="space-y-4">
                {sessaoDataLoading ? (
                  <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
                ) : (
                  <>
                    {/* 1. CICLO DE TRATAMENTO ATIVO */}
                    <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                      <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between">
                        <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                          <Activity className="w-4 h-4 text-primary" /> Ciclo de Tratamento Ativo
                        </h4>
                        {sessaoCycle && (
                          <div className="flex items-center gap-2">
                            <Badge variant={['em_andamento', 'ativo'].includes(sessaoCycle.status) ? 'default' : sessaoCycle.status === 'concluido' ? 'secondary' : 'outline'} className="text-[10px] h-5">
                              {['em_andamento', 'ativo'].includes(sessaoCycle.status) ? 'Em andamento' : sessaoCycle.status === 'concluido' ? 'Alta pendente' : sessaoCycle.status === 'finalizado_alta' ? 'Finalizado (Alta)' : sessaoCycle.status}
                            </Badge>
                            {canDischargeCycle && (['em_andamento', 'ativo'].includes(sessaoCycle.status) || (sessaoCycle.status === 'concluido' && sessaoCycle.total_sessions > 0 && sessaoCycle.sessions_done >= sessaoCycle.total_sessions)) && (
                              <Button type="button" size="sm" variant="outline" className="h-7 text-xs border-destructive text-destructive" onClick={() => setDischargeCycleOpen(true)}>
                                <CheckCircle className="w-3.5 h-3.5 mr-1" /> Dar Alta
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                      
                      <div className="p-4 space-y-4">
                        {sessaoCycle ? (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-sm">
                              <div className="flex items-start gap-2">
                                <Activity className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                                <div>
                                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Tratamento</span>
                                  <strong className="text-foreground">{sessaoCycle.treatment_type}</strong>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <Target className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                                <div>
                                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Especialidade</span>
                                  <strong className="text-foreground">{sessaoCycle.specialty || '—'}</strong>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <User className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                                <div>
                                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Profissional</span>
                                  <strong className="text-foreground">
                                    {funcionarios.find(f => f.id === sessaoCycle.professional_id)?.nome || '—'}
                                  </strong>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <MapPin className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                                <div>
                                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Unidade</span>
                                  <strong className="text-foreground">
                                    {unidades.find(u => u.id === sessaoCycle.unit_id)?.nome || '—'}
                                  </strong>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <Calendar className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                                <div>
                                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Início</span>
                                  <strong className="text-foreground">{new Date(sessaoCycle.start_date + 'T12:00:00').toLocaleDateString('pt-BR')}</strong>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <Clock className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                                <div>
                                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Previsão</span>
                                  <strong className="text-foreground">{sessaoCycle.end_date_predicted ? new Date(sessaoCycle.end_date_predicted + 'T12:00:00').toLocaleDateString('pt-BR') : '—'}</strong>
                                </div>
                              </div>
                            </div>

                             <div className="pt-2 border-t space-y-2">
                               <div className="flex justify-between text-xs items-center">
                                 <span className="font-medium text-muted-foreground uppercase tracking-tight">Progresso do Ciclo</span>
                                 <Badge variant="secondary" className="h-4 text-[10px]">{Math.round((sessaoCycle.sessions_done / sessaoCycle.total_sessions) * 100)}%</Badge>
                               </div>
                               <Progress value={(sessaoCycle.sessions_done / sessaoCycle.total_sessions) * 100} className="h-1.5" />
                               <div className="flex justify-between text-[10px] text-muted-foreground">
                                 <span>{sessaoCycle.sessions_done} realizadas</span>
                                 <span>Total: {sessaoCycle.total_sessions} sessões</span>
                               </div>
                             </div>

                             <div className="pt-2 space-y-2">
                               <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest block mb-1">Sessões do ciclo</span>
                               <div className="max-h-[300px] overflow-y-auto border rounded-lg divide-y bg-background">
                                 {sessaoCycleSessions.map((s) => {
                                   const isPendente = s.status === "pendente_agendamento";
                                   const isAgendada = s.status === "agendada";
                                   const isRealizada = s.status === "realizada";
                                   const isFaltou = s.status === "paciente_faltou";
                                   
                                   const sessionStatusColors: Record<string, string> = {
                                     pendente_agendamento: "bg-warning/10 text-warning",
                                     agendada: "bg-info/10 text-info",
                                     realizada: "bg-success/10 text-success",
                                     paciente_faltou: "bg-destructive/10 text-destructive",
                                     cancelada: "bg-muted text-muted-foreground",
                                     remarcada: "bg-warning/10 text-warning",
                                   };

                                   return (
                                     <div key={s.id} className="p-2.5 flex flex-col gap-1.5">
                                       <div className="flex items-center gap-2">
                                         <span className="text-xs font-mono font-bold text-primary w-8 shrink-0">
                                           {s.session_number}/{s.total_sessions}
                                         </span>
                                         <div className="flex-1 min-w-0">
                                           <p className="text-xs font-medium">
                                             {s.scheduled_date ? new Date(s.scheduled_date + "T12:00:00").toLocaleDateString("pt-BR") : "Sem data"}
                                             {isPendente && <span className="ml-1 text-[10px] text-warning opacity-80">· Pendente</span>}
                                           </p>
                                         </div>
                                         <Badge className={cn("text-[9px] h-4 px-1.5 shrink-0", sessionStatusColors[s.status])}>
                                           {sessionStatusLabels[s.status] || s.status}
                                         </Badge>
                                       </div>
                                       
                                       <div className="flex gap-1.5 flex-wrap">
                                         {(isPendente || isAgendada) && sessaoCycle?.status === 'em_andamento' && (
                                           <Button 
                                             type="button" 
                                             size="sm" 
                                             variant="outline" 
                                             className="h-6 text-[10px] px-2 border-primary text-primary hover:bg-primary/5"
                                             onClick={() => {
                                               setAgendarSessaoTarget(s);
                                               setAgendarSessaoData("");
                                               setAgendarSessaoHora("");
                                               setAgendarSessaoSalaId("");
                                             }}
                                           >
                                             <Calendar className="w-2.5 h-2.5 mr-1" /> Agendar
                                           </Button>
                                         )}
                                         
                                         {isAgendada && sessaoCycle?.status === 'em_andamento' && (
                                           <>
                                             <Button 
                                               type="button" 
                                               size="sm" 
                                               variant="outline" 
                                               className="h-6 text-[10px] px-2 border-warning text-warning hover:bg-warning/5"
                                               onClick={() => setRemarcarTarget(s)}
                                             >
                                               <CalendarClock className="w-2.5 h-2.5 mr-1" /> Remarcar
                                             </Button>
                                             <Button 
                                               type="button" 
                                               size="sm" 
                                               variant="outline" 
                                               className="h-6 text-[10px] px-2 border-destructive text-destructive hover:bg-destructive/5"
                                               onClick={() => handleDesmarcarSessao(s)}
                                             >
                                               <X className="w-2.5 h-2.5 mr-1" /> Desmarcar
                                             </Button>
                                             {s.scheduled_date === todayLocalStr() && (
                                               <Button 
                                                 type="button" 
                                                 size="sm" 
                                                 variant="default" 
                                                 className="h-6 text-[10px] px-2 bg-success hover:bg-success/90"
                                                 onClick={() => handleConfirmSession(s)}
                                                 disabled={confirmingSessionId === s.id}
                                               >
                                                 {confirmingSessionId === s.id ? <Loader2 className="w-2.5 h-2.5 animate-spin mr-1" /> : <CheckCircle className="w-2.5 h-2.5 mr-1" />}
                                                 Confirmar
                                               </Button>
                                             )}
                                           </>
                                         )}

                                         {isRealizada && (
                                           <Button 
                                             type="button" 
                                             size="sm" 
                                             variant="outline" 
                                             className="h-6 text-[10px] px-2"
                                             onClick={() => handleClearRealizada(s)}
                                             disabled={clearingCompletedSession}
                                           >
                                             <Eraser className="w-2.5 h-2.5 mr-1" /> Limpar
                                           </Button>
                                         )}
                                       </div>
                                     </div>
                                   );
                                 })}
                               </div>
                             </div>

                            {(() => {
                              const nextSession = sessaoCycleSessions.find(s => s.status === 'agendada' && s.scheduled_date >= todayLocalStr());
                              const waitingSchedule = sessaoCycleSessions.filter(s => s.status === 'pendente_agendamento' || !s.appointment_id).length;
                              
                              if (!nextSession && waitingSchedule === 0) return null;
                              
                              return (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                                  {nextSession && (
                                    <div className="bg-primary/5 rounded-lg p-2 border border-primary/10">
                                      <span className="text-[9px] text-primary uppercase font-bold tracking-widest block">Próxima Sessão</span>
                                      <div className="flex items-center justify-between mt-1">
                                        <span className="text-xs font-semibold">{new Date(nextSession.scheduled_date + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                        <span className="text-[10px] text-muted-foreground font-mono">#{nextSession.session_number}</span>
                                      </div>
                                    </div>
                                  )}
                                  {waitingSchedule > 0 && (
                                    <div className="bg-amber-500/5 rounded-lg p-2 border border-amber-500/10">
                                      <span className="text-[9px] text-amber-600 uppercase font-bold tracking-widest block">Aguardando Agenda</span>
                                      <div className="flex items-center justify-between mt-1">
                                        <span className="text-xs font-semibold">{waitingSchedule} sessões</span>
                                        <span className="text-[10px] text-muted-foreground">Pendente</span>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            <div className="flex flex-wrap gap-2 pt-2 border-t">
                              <Button 
                                type="button"
                                variant="outline" 
                                size="sm" 
                                className="h-8 text-xs gap-1.5"
                                onClick={() => navigate(`/painel/tratamentos?cycleId=${sessaoCycle.id}`)}
                              >
                                <Eye className="w-3 h-3" /> Detalhes
                              </Button>
                              <Button 
                                type="button"
                                variant="default" 
                                size="sm" 
                                className="h-8 text-xs gap-1.5 gradient-primary"
                                onClick={handleRegistrarSessaoClick}
                              >
                                <CheckCircle className="w-3 h-3" /> Registrar sessão
                              </Button>
                              <Button 
                                type="button"
                                variant="outline" 
                                size="sm" 
                                className="h-8 text-xs gap-1.5"
                                onClick={() => navigate(`/painel/tratamentos?cycleId=${sessaoCycle.id}&action=schedule`)}
                              >
                                <Calendar className="w-3 h-3" /> Agendar
                              </Button>
                              {!sessaoPts && (
                                <Button 
                                  type="button"
                                  variant="outline" 
                                  size="sm" 
                                  className="h-8 text-xs gap-1.5 border-purple-200 text-purple-600 hover:bg-purple-50"
                                  onClick={() => setPtsOpen(true)}
                                >
                                  <Link2 className="w-3 h-3" /> Vincular PTS
                                </Button>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="flex flex-col items-center justify-center py-6 text-center space-y-3">
                            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                              <Activity className="w-5 h-5 text-muted-foreground/60" />
                            </div>
                            <div className="space-y-1">
                              <p className="text-sm font-medium text-foreground">{editId ? 'Nenhum ciclo/PTS vinculado a este prontuário.' : 'Nenhum ciclo de tratamento ativo.'}</p>
                              <p className="text-xs text-muted-foreground max-w-[280px]">{editId ? 'Este registro não possui ciclo compatível com o profissional e especialidade do prontuário.' : 'Crie um ciclo para acompanhar o progresso terapêutico.'}</p>
                            </div>
                            {!editId && (
                              <Button type="button" variant="default" size="sm" className="gradient-primary h-8" onClick={() => setCycleOpen(true)}>
                                <Plus className="w-3.5 h-3.5 mr-1" /> Criar ciclo
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 2. PTS VINCULADO */}
                    <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                      <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between">
                        <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                          <ClipboardList className="w-4 h-4 text-primary" /> PTS Vinculado
                        </h4>
                        {sessaoPts && (
                          <Badge variant="outline" className={cn(
                            "text-[10px] h-5",
                            sessaoPts.status === 'ativo' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-muted text-muted-foreground border-border'
                          )}>
                            {sessaoPts.status === 'ativo' ? 'Ativo' : sessaoPts.status}
                          </Badge>
                        )}
                      </div>

                      <div className="p-4 space-y-4">
                        {sessaoPts ? (
                          <>
                            <div className="space-y-3">
                              <div className="flex flex-wrap gap-1.5">
                                {sessaoPts.especialidades_envolvidas.map(e => (
                                  <Badge key={e} variant="secondary" className="text-[10px] h-5 px-2 bg-primary/5 text-primary border-primary/10 hover:bg-primary/10">{e}</Badge>
                                ))}
                              </div>

                              <div className="space-y-1">
                                <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest block">Diagnóstico Funcional</span>
                                <p className="text-sm text-foreground leading-relaxed line-clamp-2">{sessaoPts.diagnostico_funcional}</p>
                              </div>

                              <div className="space-y-1">
                                <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest block">Objetivos Terapêuticos</span>
                                <p className="text-sm text-foreground leading-relaxed line-clamp-2">{sessaoPts.objetivos_terapeuticos}</p>
                              </div>

                              <div className="grid grid-cols-1 gap-2">
                                <div className="rounded-lg p-2.5 border bg-primary/5 border-primary/10">
                                  <div className="flex items-center gap-2 mb-1">
                                    <Target className="w-3 h-3 text-primary" />
                                    <span className="text-[10px] font-bold text-primary uppercase tracking-widest">Metas de Curto Prazo</span>
                                  </div>
                                  <p className="text-xs text-foreground line-clamp-2">{sessaoPts.metas_curto_prazo || 'Não informada'}</p>
                                </div>
                                <div className="rounded-lg p-2.5 border bg-muted/30 border-border">
                                  <div className="flex items-center gap-2 mb-1">
                                    <ClipboardList className="w-3 h-3 text-muted-foreground" />
                                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Metas Médio/Longo Prazo</span>
                                  </div>
                                  <p className="text-xs text-foreground line-clamp-2">{sessaoPts.metas_medio_prazo || sessaoPts.metas_longo_prazo || 'Não informada'}</p>
                                </div>
                              </div>

                              <div className="flex items-center justify-between pt-2 text-[10px] text-muted-foreground border-t">
                                <span className="flex items-center gap-1">
                                  <Calendar className="w-3 h-3" /> {new Date(sessaoPts.created_at).toLocaleDateString('pt-BR')}
                                </span>
                                <span className="flex items-center gap-1">
                                  <User className="w-3 h-3" /> {funcionarios.find(f => f.id === sessaoPts.professional_id)?.nome || '—'}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-2 pt-2 border-t">
                              <Button 
                                type="button"
                                variant="outline" 
                                size="sm" 
                                className="h-8 text-xs gap-1.5"
                                onClick={() => navigate(`/painel/pts?id=${sessaoPts.id}`)}
                              >
                                <Eye className="w-3 h-3" /> Ver PTS
                              </Button>
                              <Button 
                                type="button"
                                variant="outline" 
                                size="sm" 
                                className="h-8 text-xs gap-1.5"
                                onClick={() => navigate(`/painel/pts?id=${sessaoPts.id}&edit=true`)}
                              >
                                <Pencil className="w-3 h-3" /> Editar
                              </Button>
                              {!sessaoCycle?.pts_id && sessaoCycle && (
                                <Button 
                                  type="button"
                                  variant="outline" 
                                  size="sm" 
                                  className="h-8 text-xs gap-1.5 border-primary/20 text-primary hover:bg-primary/5"
                                  onClick={async () => {
                                    const { error } = await supabase
                                      .from('treatment_cycles')
                                      .update({ pts_id: sessaoPts.id })
                                      .eq('id', sessaoCycle.id);
                                    if (error) toast.error('Erro ao vincular PTS');
                                    else {
                                      toast.success('PTS vinculado com sucesso');
                                      loadSessaoData(buildTreatmentContext());
                                    }
                                  }}
                                >
                                  <Link2 className="w-3 h-3" /> Vincular ao Ciclo
                                </Button>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="flex flex-col items-center justify-center py-6 text-center space-y-3">
                            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                              <ClipboardList className="w-5 h-5 text-muted-foreground/60" />
                            </div>
                            <div className="space-y-1">
                              <p className="text-sm font-medium text-foreground">PTS não cadastrado.</p>
                              <p className="text-xs text-muted-foreground max-w-[280px]">Crie um Projeto Terapêutico Singular para registrar objetivos e metas.</p>
                            </div>
                            <Button type="button" variant="default" size="sm" className="gradient-primary h-8" onClick={() => setPtsOpen(true)}>
                              <Plus className="w-3.5 h-3.5 mr-1" /> Criar PTS
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 3-5. Sessão fields */}
                    <div className="clinical-editor-section rounded-lg border border-border bg-card p-3">
                      <h4 className="text-sm font-semibold text-foreground mb-3">🟡 Sessão</h4>
                      {currentSessionForRegistration && sessaoHighlightSOAP && (
                        <div className="bg-primary/10 border border-primary/30 rounded-md p-2 mb-3 text-sm text-primary font-medium">
                          Registre os dados da evolução para a Sessão {currentSessionForRegistration.session_number}
                        </div>
                      )}
                      {/* Campos dinâmicos da configuração agora são a fonte única de verdade */}
                    </div>
                    {/* Specific fields for Session */}
                    <div className="clinical-editor-section rounded-lg border border-border bg-card p-3 sm:p-4">
                      <h4 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                        <div className="w-1 h-4 rounded-full bg-primary" />
                        Registro de Sessão
                      </h4>
                      <DynamicProntuarioFields
                        fields={structureFields}
                        values={form}
                        onChange={handleDynamicFieldChange}
                      />
                    </div>
                    {effectiveProfissao && (
                      <CamposEspecialidade
                        profissao={effectiveProfissao}
                        profissionalId={form.profissional_id || user?.id || ""}
                        tipoProntuario={'sessao'}
                        values={especialidadeFields}
                        onChange={handleEspecialidadeChange}
                      />
                    )}
                  </>
                )}
              </div>
            )}


            {/* 🔴 PRONTUÁRIO 4 — URGÊNCIA */}
            {form.tipo_registro === 'urgencia' && (
              <div className="space-y-4">
                <div className="bg-destructive/5 border border-destructive/20 rounded-lg p-4">
                  <h4 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-destructive" />
                    Atendimento de Urgência
                  </h4>
                  {triagem && (
                    <div className="bg-muted/50 rounded-md p-3 border text-xs space-y-1 mb-4">
                      <p className="font-semibold mb-2">Sinais Vitais (Triagem)</p>
                      <div className="flex flex-wrap gap-4">
                        {triagem.pressao_arterial && <span>PA: <strong>{triagem.pressao_arterial}</strong></span>}
                        {triagem.frequencia_cardiaca && <span>FC: <strong>{triagem.frequencia_cardiaca} bpm</strong></span>}
                        {triagem.temperatura && <span>Temp: <strong>{triagem.temperatura}°C</strong></span>}
                        {triagem.saturacao_oxigenio && <span>SatO₂: <strong>{triagem.saturacao_oxigenio}%</strong></span>}
                        {triagem.glicemia && <span>Glicemia: <strong>{triagem.glicemia} mg/dL</strong></span>}
                      </div>
                    </div>
                  )}
                  <DynamicProntuarioFields
                    fields={structureFields}
                    values={form}
                    onChange={handleDynamicFieldChange}
                  />
                </div>
                {effectiveProfissao && (
                  <CamposEspecialidade
                    profissao={effectiveProfissao}
                    profissionalId={form.profissional_id || user?.id || ""}
                    tipoProntuario={'urgencia'}
                    values={especialidadeFields}
                    onChange={handleEspecialidadeChange}
                  />
                )}
              </div>
            )}


            {/* 🟣 PRONTUÁRIO 5 — PROCEDIMENTO */}
            {form.tipo_registro === 'procedimento' && (
              <div className="space-y-4">
                <div className="clinical-editor-section rounded-lg border border-border bg-card p-3 sm:p-4">
                  <h4 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                    <div className="w-1 h-4 rounded-full bg-primary" />
                    Registro de Procedimento
                  </h4>
                  <DynamicProntuarioFields
                    fields={structureFields}
                    values={form}
                    onChange={handleDynamicFieldChange}
                  />
                </div>
                {effectiveProfissao && (
                  <CamposEspecialidade
                    profissao={effectiveProfissao}
                    profissionalId={form.profissional_id || user?.id || ""}
                    tipoProntuario={'procedimento'}
                    values={especialidadeFields}
                    onChange={handleEspecialidadeChange}
                  />
                )}
              </div>
            )}


            {/* Legacy types: show generic fields */}
            {!['avaliacao_inicial', 'retorno', 'sessao', 'urgencia', 'procedimento', 'visita_domiciliar'].includes(form.tipo_registro) && (
              <div className="space-y-3">
                <div><Label>Queixa Principal</Label><DebouncedTextarea buffered bufferedResetKey={textResetKey} rows={2} value={readBufferedValue("queixa_principal") ?? form.queixa_principal} onChange={textFieldHandlers.queixa_principal} /></div>
                <div><Label>Anamnese</Label><DebouncedTextarea buffered bufferedResetKey={textResetKey} rows={3} value={readBufferedValue("anamnese") ?? form.anamnese} onChange={textFieldHandlers.anamnese} /></div>
                <div><Label>Sinais e Sintomas</Label><DebouncedTextarea buffered bufferedResetKey={textResetKey} rows={2} value={readBufferedValue("sinais_sintomas") ?? form.sinais_sintomas} onChange={textFieldHandlers.sinais_sintomas} /></div>
                <div><Label>Exame Físico</Label><DebouncedTextarea buffered bufferedResetKey={textResetKey} rows={3} value={readBufferedValue("exame_fisico") ?? form.exame_fisico} onChange={textFieldHandlers.exame_fisico} /></div>
                <div><Label>Hipótese / Avaliação</Label><DebouncedTextarea buffered bufferedResetKey={textResetKey} rows={2} value={readBufferedValue("hipotese") ?? form.hipotese} onChange={textFieldHandlers.hipotese} /></div>
                <div><Label>Conduta</Label><DebouncedTextarea buffered bufferedResetKey={textResetKey} rows={2} value={readBufferedValue("conduta") ?? form.conduta} onChange={textFieldHandlers.conduta} /></div>
                <div><Label>Evolução</Label><DebouncedTextarea buffered bufferedResetKey={textResetKey} rows={2} value={readBufferedValue("evolucao") ?? form.evolucao} onChange={textFieldHandlers.evolucao} /></div>
                <div><Label>Observações Gerais</Label><DebouncedTextarea buffered bufferedResetKey={textResetKey} rows={2} value={readBufferedValue("observacoes") ?? form.observacoes} onChange={textFieldHandlers.observacoes} /></div>
              </div>
            )}

            {isProfBlocoVisible('procedimentos') && repeatHistoryError && (
              <p role="status" className="text-sm text-amber-700">Não foi possível consultar os procedimentos anteriores. Feche e abra o prontuário para tentar novamente.</p>
            )}
            {isProfBlocoVisible('procedimentos') && form.paciente_id && <BpaCadastroAviso patientId={form.paciente_id} />}
            {isProfBlocoVisible('procedimentos') && form.paciente_id && (
              <section className="clinical-procedure-history min-w-0 rounded-lg border border-border bg-card">
                <button type="button" aria-expanded={procedureHistoryOpen} aria-controls="clinical-procedure-history"
                  onClick={() => setProcedureHistoryExpandedScope(procedureHistoryOpen ? "" : procedureHistoryScope)}
                  className="flex w-full items-center justify-between gap-3 p-3 text-left text-sm font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="flex min-w-0 items-center gap-2"><History className="h-4 w-4 shrink-0 text-primary" /> Histórico de procedimentos</span>
                  <ChevronDown aria-hidden="true" className={cn("h-4 w-4 shrink-0", procedureHistoryOpen && "rotate-180")} />
                </button>
                {procedureHistoryOpen && <div id="clinical-procedure-history" className="max-h-64 space-y-3 overflow-y-auto border-t border-border p-3">
                  {procedureHistoryLoading && <p role="status" className="text-xs text-muted-foreground">Consultando procedimentos anteriores…</p>}
                  {procedureHistoryError && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
                    Não foi possível carregar o histórico.
                    <Button type="button" size="sm" variant="outline" onClick={() => setProcedureHistoryRetry(value => value + 1)}>Tentar novamente</Button>
                  </div>}
                  {!procedureHistoryLoading && !procedureHistoryError && procedureHistoryResultScope === procedureHistoryScope && pacienteProcHistory.length === 0 &&
                    <p className="text-xs text-muted-foreground">Nenhum procedimento anterior encontrado.</p>}
            {/* Repetir procedimentos do último atendimento (mesmo profissional) */}
            {isProfBlocoVisible('procedimentos') && ultimoAtendProcs && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  <div className="font-semibold text-primary flex items-center gap-1"><History className="h-3.5 w-3.5" /> Último atendimento ({ultimoAtendProcs.data})</div>
                  <div className="text-muted-foreground">{ultimoAtendProcs.itens.length} procedimento(s): {ultimoAtendProcs.itens.map((i) => i.id).join(", ")}</div>
                </div>
                <Button type="button" size="sm" onClick={repetirProcedimentosAnteriores}>
                  <Plus className="h-3 w-3 mr-1" /> Repetir procedimentos
                </Button>
              </div>
            )}

            {/* Histórico de Procedimentos do Paciente */}
            {isProfBlocoVisible('procedimentos') && form.paciente_id && procedureHistoryResultScope === procedureHistoryScope && pacienteProcHistory.length > 0 && (
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
                <Label className="mb-2 flex items-center gap-2 text-primary">
                  <History className="h-4 w-4" /> Histórico do paciente
                </Label>
                <div className="flex flex-wrap gap-2">
                  {pacienteProcHistory.slice(0, 6).map((h) => (
                    <Button
                      key={h.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-auto max-w-full whitespace-normal break-words py-2 text-left text-xs [overflow-wrap:anywhere]"
                      onClick={() => {
                        if (!selectedProcIds.includes(h.id)) {
                          setSelectedProcIds((prev) => [...prev, h.id]);
                          setProcDetails(prev => ({ ...prev, [h.id]: { quantidade: 1, observacao: "" } }));
                          setExpandedProcId(h.id);
                          loadCidsForProc(h.id);
                        } else {
                          setExpandedProcId(h.id);
                        }
                      }}
                    >
                      <Clock className="h-3 w-3 mr-1 shrink-0" /> {h.nome}
                      <span className="ml-1 text-muted-foreground">({h.ultima})</span>
                    </Button>
                  ))}
                </div>
              </div>
            )}


                </div>}
              </section>
            )}

            {loadingScheduledExams && <p role="status">Carregando exames do agendamento…</p>}
            <fieldset disabled={loadingScheduledExams} className="min-w-0">
            {/* Procedimentos Realizados — checkboxes */}
            {isProfBlocoVisible('procedimentos') && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <Label>Procedimentos Realizados</Label>
                  <div className="flex flex-wrap gap-2">
                    <Button asChild type="button" variant="outline" size="sm"><a href="/painel/procedimentos-sigtap" target="_blank" rel="noopener noreferrer">Consultar SIGTAP</a></Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setNovoProcOpen(true)}>
                      <Plus className="h-3 w-3 mr-1" /> Novo Procedimento
                    </Button>
                  </div>
                </div>
                {/* === Busca Unificada SIGTAP + CID-10 (índices GIN trigram) === */}
                <div className="relative mb-2">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-primary pointer-events-none" />
                  <Input
                    value={unifiedQuery}
                    onChange={(e) => { setUnifiedQuery(e.target.value); setUnifiedOpen(true); }}
                    onFocus={() => unifiedSearchReady && setUnifiedOpen(true)}
                    onBlur={() => setTimeout(() => setUnifiedOpen(false), 150)}
                    placeholder="🔎 Buscar SIGTAP ou CID-10 (código ou descrição)..."
                    className="pl-7 h-9 text-sm border-primary/30 focus-visible:ring-primary"
                  />
                  {unifiedOpen && unifiedSearchReady && (
                    <div className="absolute z-50 left-0 right-0 mt-1 rounded-md border bg-popover shadow-lg max-h-[420px] overflow-y-auto">
                      {unifiedLoading && (
                        <div className="px-3 py-2 text-xs text-muted-foreground flex items-center gap-2"><Loader2 className="h-3 w-3 animate-spin" /> Pesquisando procedimentos...</div>
                      )}
                      {!unifiedLoading && unifiedResults.procedimentos.length === 0 && unifiedResults.cids.length === 0 && (
                        <div className="px-3 py-3 text-xs text-muted-foreground text-center">Nenhum resultado encontrado.</div>
                      )}
                      {unifiedResults.procedimentos.length > 0 && (
                        <div>
                          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide bg-blue-500/10 text-blue-700 dark:text-blue-300 border-b">
                            🔵 Procedimentos SIGTAP ({unifiedResults.procedimentos.length})
                          </div>
                          {visibleUnifiedProcedures.map((p) => {
                            const already = selectedProcIds.some((id) => sigtapCodeKey(id) === sigtapCodeKey(p.codigo));
                            const viaCid = p.matched_by === 'cid';
                            return (
                              <button
                                key={`p-${p.codigo}`}
                                type="button"
                                disabled={already}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => !already && handlePickProcedimento(p.codigo, p.nome)}
                                className={`w-full text-left px-3 py-1.5 text-xs hover:bg-accent flex items-center gap-2 ${already ? 'opacity-50 cursor-not-allowed' : ''}`}
                                title={viaCid && p.cid_codigo ? `Vinculado pelo CID ${p.cid_codigo} — ${p.cid_descricao ?? ''}` : undefined}
                              >
                                <span className="font-mono text-[10px] text-muted-foreground shrink-0">{sigtapCodeLabel(p.codigo)}</span>
                                <span className="truncate flex-1">{p.nome}</span>
                                {viaCid && (
                                  <Badge variant="secondary" className="h-4 text-[9px] shrink-0">
                                    via CID {p.cid_codigo}
                                  </Badge>
                                )}
                                {already && <Badge variant="outline" className="h-4 text-[9px] shrink-0">já adicionado</Badge>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {visibleUnifiedCids.length > 0 && (
                        <div>
                          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-b">
                            🟢 CID-10 ({unifiedResults.cids.length})
                          </div>
                          {visibleUnifiedCids.map((c) => (
                            <button
                              key={`c-${c.codigo}`}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handlePickCid(c)}
                              className="w-full text-left px-3 py-1.5 text-xs hover:bg-accent flex items-center gap-2"
                            >
                              <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-300 shrink-0">{c.codigo}</span>
                              <span className="truncate flex-1">{c.descricao}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {unifiedResultCount > unifiedPage.limit && (
                        <button type="button" onMouseDown={(event) => event.preventDefault()}
                          onClick={unifiedPage.showMore}
                          className="w-full border-t px-3 py-2 text-xs font-semibold text-primary hover:bg-accent">
                          Ver mais resultados ({Math.min(unifiedPage.limit, unifiedResultCount)} de {unifiedResultCount})
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {listedProcedimentos.length > 0 ? (
                  <div className="flex flex-col gap-1.5 bg-muted/20 rounded-lg p-2 border max-h-72 overflow-y-auto">
                    {listedProcedimentos.map((proc) => {
                      const checked = selectedProcIdSet.has(proc.id);
                      const cidKey = `${cidCompetencia}:${proc.id}`;
                      const cids = cidsByProc[cidKey];
                      const selCids = selectedCidsByProc[proc.id] || [];
                      const isCustom = proc.origem === 'PERSONALIZADO';
                      const isExpanded = expandedProcId === proc.id;
                      const sigtapStatus = sigtapValidationByProc[proc.id];
                      const cidReady = !!cids && !cidErrorsByProc[cidKey];
                      const cidInvalid = cidReady && partitionProcedureCids(selCids, cids).rejected.length > 0;
                      const cidConfirmed = cidReady && !cidInvalid && selCids.length > 0;
                      return (
                        <div key={proc.id} className={`rounded-md border bg-background transition-colors ${checked ? 'border-primary/40' : ''}`}>
                          <div
                            className="flex flex-wrap items-center gap-2 cursor-pointer hover:bg-muted/40 rounded-md px-2 py-1.5"
                            onClick={() => toggleExpandProc(proc.id)}
                          >
                            <Checkbox
                              id={`proc-${proc.id}`}
                              checked={checked}
                              onClick={(e) => e.stopPropagation()}
                                onCheckedChange={(c) => {
                                  setSelectedProcIds((prev) => c ? [...prev, proc.id] : prev.filter((id) => id !== proc.id));
                                  if (c) {
                                    loadCidsForProc(proc.id);
                                    setProcDetails(prev => ({
                                      ...prev,
                                      [proc.id]: prev[proc.id] || { quantidade: 1, observacao: "" }
                                    }));
                                  }
                                }}
                            />
                            <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform shrink-0 ${isExpanded ? '' : '-rotate-90'}`} />
                            {isCustom
                              ? <PencilIcon className="h-3 w-3 text-accent-foreground shrink-0" />
                              : <Tag className="h-3 w-3 text-muted-foreground shrink-0" />}
                            <span className="text-sm flex-1 truncate select-none">
                              {!isCustom && (
                                <span className="font-mono text-[11px] text-muted-foreground mr-2">{sigtapCodeLabel(proc.id)}</span>
                              )}
                              {proc.nome}
                            </span>
                            {checked && selCids.length > 0 && (
                              <Badge variant="secondary" className="h-5 text-[10px] shrink-0">{selCids.length} CID</Badge>
                            )}
                            {checked && sigtapStatus?.bpaICompativel === false && (
                              <Badge variant="outline" className="h-5 text-[10px] shrink-0 border-amber-400 text-amber-700">{instrumentoBadge(sigtapStatus.instrumentos)}</Badge>
                            )}
                            {checked && sigtapStatus?.status === "compatível" && sigtapStatus.bpaICompativel === true && cidConfirmed && (
                              <Badge className="min-h-5 h-auto py-0.5 whitespace-normal text-[10px] bg-emerald-600 hover:bg-emerald-600">{cids?.length ? 'BPA-I: CID, CBO, idade e sexo conferidos' : 'CBO, idade e sexo conferidos · CID sem lista restritiva'}</Badge>
                            )}
                            {checked && (!cidConfirmed) && (
                              <Badge variant="outline" className="min-h-5 h-auto py-0.5 text-[10px] border-amber-500 text-amber-950 dark:text-amber-100">{cidInvalid ? 'CID não relacionado — revisar BPA-I' : selCids.length ? 'Conferência do CID pendente' : 'CID não informado'}</Badge>
                            )}
                            {checked && sigtapStatus?.status === "incompatível" && (
                              <Badge variant="destructive" className="h-5 text-[10px] shrink-0">SIGTAP incompatível</Badge>
                            )}
                            {checked && sigtapStatus?.competenciaReferencia && (
                              <Badge variant="outline" className="h-5 text-[10px] shrink-0">Referência {sigtapStatus.competenciaReferencia}</Badge>
                            )}
                            {checked && sigtapStatus?.status === "indeterminado" && !sigtapStatus.competenciaReferencia && !sigtapStatus.catalogoIndisponivel && !sigtapStatus.semRegrasProcedimento && (
                              <Badge variant="outline" className="h-5 text-[10px] shrink-0 border-amber-400 text-amber-700">Validação pendente</Badge>
                            )}
                          </div>
                          {isExpanded && (
                            <div className="px-3 pb-3 pt-1 border-t bg-muted/10 space-y-3">
                              {proc.especialidade && (
                                <p className="text-[11px] text-muted-foreground">{proc.especialidade}</p>
                              )}

                              {checked && sigtapStatus?.bpaICompativel === false && (
                                <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800">
                                  <div className="font-medium flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> {instrumentoBadge(sigtapStatus.instrumentos)}</div>
                                  <div className="mt-1 text-[11px]">{sigtapStatus.avisos.join(" ")}</div>
                                </div>
                              )}

                              {checked && sigtapStatus?.status === "compatível" && sigtapStatus.bpaICompativel === true && cidConfirmed && (
                                <div className="rounded-md border border-emerald-300 bg-emerald-50 p-2 text-xs text-emerald-800">
                                  <div className="font-medium flex items-center gap-1">
                                    <CheckCircle className="h-3.5 w-3.5" /> {cids?.length ? "BPA-I: CID, CBO, idade e sexo conferidos" : "CBO, idade e sexo conferidos · CID sem lista restritiva"}
                                  </div>
                                  <div className="mt-1 text-[11px]">
                                    Competência {sigtapStatus.competencia} · CBO {sigtapStatus.cbo}
                                  </div>
                                </div>
                              )}

                              {checked && sigtapStatus?.status === "incompatível" && (
                                <div className="rounded-md border border-red-300 bg-red-50 p-2 text-xs text-red-800 space-y-2">
                                  <div className="font-semibold flex items-center gap-1">
                                    <AlertTriangle className="h-3.5 w-3.5" /> Procedimento incompatível com o SIGTAP da competência
                                  </div>
                                  <div className="text-[11px] space-y-0.5">
                                    <div>Competência: {sigtapStatus.competencia || "—"} · CBO: {sigtapStatus.cbo || "—"}</div>
                                    {sigtapStatus.motivos.map((motivo, idx) => <div key={idx}>• {motivo}</div>)}
                                    <div className="font-medium pt-1">
                                      Pode permanecer no registro clínico mediante justificativa, mas não será incluído no BPA-I enquanto incompatível.
                                    </div>
                                  </div>
                                  <div>
                                    <Label className="text-[10px] uppercase text-red-800">Justificativa clínica obrigatória para manter</Label>
                                    <Textarea
                                      rows={2}
                                      value={sigtapJustificationByProc[proc.id] || ""}
                                      onChange={(e) => setSigtapJustificationByProc((prev) => ({ ...prev, [proc.id]: e.target.value }))}
                                      placeholder="Descreva por que este procedimento deve permanecer no registro clínico..."
                                      className="mt-1 bg-background text-foreground"
                                    />
                                  </div>
                                </div>
                              )}

                              {checked && sigtapStatus?.competenciaReferencia && sigtapStatus.motivos.length > 0 && (
                                <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800">
                                  {sigtapStatus.motivos.map((motivo, idx) => <div key={idx}>• {motivo}</div>)}
                                </div>
                              )}

                              {checked && sigtapStatus?.status === "indeterminado" && !sigtapStatus.competenciaReferencia && !sigtapStatus.catalogoIndisponivel && !sigtapStatus.semRegrasProcedimento && (
                                <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800">
                                  <div className="font-medium flex items-center gap-1">
                                    <AlertTriangle className="h-3.5 w-3.5" /> Não foi possível validar este procedimento
                                  </div>
                                  {!sigtapStatus.cbo && (
                                    <div className="mt-1 text-[11px]">
                                      Responsável validado: {editId ? (form.profissional_nome || "não identificado no prontuário") : (user?.nome || "não identificado")}.
                                      {editId && !form.profissional_id ? " O vínculo do profissional está vazio neste prontuário." : " Confira o CBO no cadastro desse profissional."}
                                    </div>
                                  )}
                                  <div className="mt-1 text-[11px]">
                                    {(sigtapStatus.avisos || []).join(" ") || "Verifique CBO, nascimento, sexo e competência SIGTAP."}
                                  </div>
                                </div>
                              )}

                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <Label className="text-[10px] uppercase text-muted-foreground">Quantidade</Label>
                                  <Input
                                    type="number"
                                    min={1}
                                    value={procDetails[proc.id]?.quantidade || 1}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value) || 1;
                                      setProcDetails(prev => ({
                                        ...prev,
                                        [proc.id]: { ...(prev[proc.id] || { observacao: "" }), quantidade: val }
                                      }));
                                    }}
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div>
                                  <Label className="text-[10px] uppercase text-muted-foreground">Observação do Procedimento</Label>
                                  <Input
                                    value={procDetails[proc.id]?.observacao || ""}
                                    onChange={(e) => {
                                      setProcDetails(prev => ({
                                        ...prev,
                                        [proc.id]: { ...(prev[proc.id] || { quantidade: 1 }), observacao: e.target.value }
                                      }));
                                    }}
                                    placeholder="Ex: Lado direito, observação clínica..."
                                    className="h-8 text-xs"
                                  />
                                </div>
                              </div>

                              <ProcedureCidPicker
                                key={cidKey}
                                options={cids}
                                selected={selCids}
                                error={cidErrorsByProc[cidKey]}
                                onAddManual={async typedCode => {
                                  const scope = cidSelectionEpochRef.current;
                                  const cid = await resolveManualProcedureCid(proc.id, cidCompetencia, typedCode);
                                  if (scope !== cidSelectionEpochRef.current) return;
                                  setSelectedCidsByProc(m => ({ ...m, [proc.id]: Array.from(new Set([...(m[proc.id] || []), cid.codigo])) }));
                                  setSelectedProcIds(prev => Array.from(new Set([...prev, proc.id])));
                                  setProcDetails(prev => ({ ...prev, [proc.id]: prev[proc.id] || { quantidade: 1, observacao: "" } }));
                                }}
                                onChange={codes => {
                                  setSelectedCidsByProc(m => ({ ...m, [proc.id]: codes }));
                                  if (codes.length && !selectedProcIdSet.has(proc.id)) {
                                    setSelectedProcIds(prev => Array.from(new Set([...prev, proc.id])));
                                    setProcDetails(prev => ({ ...prev, [proc.id]: prev[proc.id] || { quantidade: 1, observacao: "" } }));
                                  }
                                }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {unifiedSearchReady && !unifiedLoading
                      ? "Nenhum procedimento encontrado"
                      : "Digite código ou descrição para pesquisar procedimentos."}
                  </p>
                )}
              </div>
            )}

            </fieldset>
            <div>
              <Label>Outro Procedimento</Label>
              <DebouncedInput value={form.outro_procedimento} onChange={textFieldHandlers.outro_procedimento} placeholder="Descreva outro procedimento..." />
            </div>

            <NovoProcedimentoModal
              open={novoProcOpen}
              onOpenChange={setNovoProcOpen}
              defaultProfissao={user?.profissao}
              criadoPor={user?.id}
              onCreated={async (codigo) => {
                const created = await procedureService.getSpecific({ codes: [codigo] });
                mergeProcedimentos(created);
                setSelectedProcIds((prev) => prev.includes(codigo) ? prev : [...prev, codigo]);
                setProcDetails(prev => ({ ...prev, [codigo]: { quantidade: 1, observacao: "" } }));
                setExpandedProcId(codigo); // Auto-expand to show details/CIDs
              }}
            />

            {isProfBlocoVisible('indicacao_retorno') && (
            <div>
              <Label>Indicação de Retorno</Label>
              <Select value={form.indicacao_retorno || "no_indication"} onValueChange={(v) => setForm((p) => ({ ...p, indicacao_retorno: v === "no_indication" ? "" : v }))}>
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>
                  {retornoOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            )}

            {/* Prescrição de Medicamentos — ALL types */}
            {isProfBlocoVisible('prescricao') && (
            <PrescricaoMedicamentos
              profissionalId={user?.id || ""}
              pacienteId={form.paciente_id}
              unidadeId={user?.unidadeId || ""}
              prontuarioAtualId={editId}
              value={listaPrescricao}
              onChange={setListaPrescricao}
              pacienteNome={form.paciente_nome}
              pacienteCpf={selectedPacienteCpf}
              pacienteCns={selectedPacienteCns}
              dataAtendimento={form.data_atendimento}
              profissionalNome={user?.nome}
              profissionalConselho={user?.numeroConselho}
              profissionalTipoConselho={user?.tipoConselho}
              profissionalUfConselho={user?.ufConselho}
              unidadeNome={unidadeAtualNome}
            />
            )}

            {/* Solicitação de Exames — ALL types */}
            {isProfBlocoVisible('solicitacao_exames') && (
            <SolicitacaoExames
              profissionalId={user?.id || ""}
              value={listaExames}
              onChange={setListaExames}
              pacienteNome={form.paciente_nome}
              pacienteCpf={selectedPacienteCpf}
              pacienteCns={selectedPacienteCns}
              dataAtendimento={form.data_atendimento}
              profissionalNome={user?.nome}
              profissionalConselho={user?.numeroConselho}
              profissionalTipoConselho={user?.tipoConselho}
              profissionalUfConselho={user?.ufConselho}
              unidadeNome={unidadeAtualNome}
            />
            )}

            <LaudosDiagnosticosPaciente pacienteId={form.paciente_id} />

            {/* Resultado de Exame trazido pelo paciente (transcrição manual) */}
            <div className="bg-muted/30 rounded-lg p-4 border space-y-3 mt-2 mb-2">
              <div className="flex items-start gap-2">
                <FlaskConical className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                <div className="flex-1">
                  <Label className="text-sm font-semibold text-foreground">Resultado de Exame</Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Use este campo para registrar exames trazidos pelo paciente ou analisados durante o atendimento.
                  </p>
                </div>
              </div>
              <DebouncedTextarea buffered bufferedResetKey={textResetKey}
                value={readBufferedValue("resultado_exame") ?? form.resultado_exame}
                onChange={textFieldHandlers.resultado_exame}
                placeholder="Registre os resultados de exames apresentados pelo paciente, valores relevantes, alterações encontradas e interpretação clínica..."
                className="min-h-[140px] md:min-h-[160px] bg-background resize-y leading-relaxed"
              />
            </div>

            {/* Decisão Clínica: PTS / Tratamento — only for avaliacao_inicial handled above, and retorno */}
            {!editId && form.paciente_id && form.tipo_registro === 'retorno' && (
              <div className="bg-muted/30 rounded-lg p-4 border space-y-3">
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Heart className="w-4 h-4 text-primary" /> Decisão Clínica (opcional)
                </h3>
                <div className="flex gap-2 flex-wrap">
                  <Button type="button" variant="outline" size="sm" onClick={() => setPtsOpen(true)}>
                    <ClipboardList className="w-3.5 h-3.5 mr-1" /> Criar PTS
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setCycleOpen(true)}>
                    <Activity className="w-3.5 h-3.5 mr-1" /> Criar Ciclo de Tratamento
                  </Button>
                </div>
              </div>
            )}

            {editId && (
              <div>
                <Label className="text-muted-foreground">Motivo da Alteração <span className="text-xs">(opcional)</span></Label>
                <DebouncedTextarea buffered bufferedResetKey={textResetKey}
                  rows={2}
                  value={readBufferedValue("motivo_alteracao") ?? form.motivo_alteracao}
                  onChange={textFieldHandlers.motivo_alteracao}
                  placeholder="Ex: Correção de informação, complemento clínico..."
                  className="border-warning/50"
                />
              </div>
            )}

            {form.paciente_id && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setHistoricoCompletoOpen(true)}
                className="w-full"
              >
                <FileText className="w-4 h-4 mr-2" />
                Ver Histórico Completo do Paciente
              </Button>
            )}

            {/* Alerta inteligente de progresso do tratamento */}
            {sessaoCycle && form.tipo_registro === 'sessao' && (() => {
              const completedCount = sessaoCycleSessions.filter(s => s.status === 'realizada').length;
              const remaining = sessaoCycle.total_sessions - completedCount;
              const progressPercent = sessaoCycle.total_sessions > 0 ? Math.round((completedCount / sessaoCycle.total_sessions) * 100) : 0;
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Progresso do tratamento</span>
                    <span className="font-semibold">{completedCount}/{sessaoCycle.total_sessions} sessões</span>
                  </div>
                  <Progress value={progressPercent} className="h-2" />
                  <div className="flex items-center gap-2">
                    {remaining === 0 ? (
                      <Badge className="bg-info/10 text-info border-info/30">Sessões previstas registradas</Badge>
                    ) : remaining <= 2 ? (
                      <Badge variant="outline" className="bg-warning/10 text-warning border-warning/30">
                        <AlertTriangle className="w-3 h-3 mr-1" />
                        Atenção: {remaining === 1 ? 'última sessão' : `faltam ${remaining} sessões`}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Faltam {remaining} sessões</Badge>
                    )}
                  </div>
                  {remaining === 0 && sessaoCycle.status !== 'finalizado_alta' && (
                    <p className="text-xs text-muted-foreground">Avalie a evolução e confirme “Dar Alta” somente se o tratamento estiver encerrado.</p>
                  )}
                </div>
              );
            })()}
            {sessaoCycle && form.tipo_registro === 'sessao' && <>
              <div className="rounded-md border p-3 space-y-2">
                <p className="text-sm font-medium">Medidas clínicas deste atendimento (opcional)</p>
                <p className="text-xs text-muted-foreground">Registre apenas escalas realmente aplicadas. Os valores são preservados no prontuário deste ciclo.</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(Object.keys(CLINICAL_SCALES) as ClinicalScale[]).map((scale) => {
                    const def = CLINICAL_SCALES[scale];
                    return <div key={scale}><Label htmlFor={`clinical-${scale}`}>{def.label} ({def.min}–{def.max})</Label>
                      <Input id={`clinical-${scale}`} type="number" min={def.min} max={def.max} step={scale === "eva" ? "0.1" : "1"}
                        disabled={scale === "mrc" && !String(form.custom_data?.clinical_metrics_context?.mrc || "").trim()}
                        value={form.custom_data?.clinical_metrics?.[scale] ?? ""}
                        onChange={(event) => {
                          const value = validClinicalMetric(scale, event.target.value);
                          if (event.target.value !== "" && value === null) return;
                          setForm((current) => ({ ...current, custom_data: {
                            ...current.custom_data,
                            clinical_metrics: { ...current.custom_data?.clinical_metrics, [scale]: value ?? undefined },
                            clinical_metrics_cycle_id: sessaoCycle.id,
                            clinical_metrics_session: currentSessionForRegistration?.session_number ?? null,
                          } }));
                        }} />
                    </div>;
                  })}
                </div>
                <div className="max-w-sm"><Label htmlFor="clinical-mrc-context">Músculo e lado avaliados na MRC</Label>
                  <Input id="clinical-mrc-context" maxLength={80} placeholder="Ex.: quadríceps direito"
                    value={form.custom_data?.clinical_metrics_context?.mrc || ""}
                    onChange={(event) => setForm((current) => ({ ...current, custom_data: {
                      ...current.custom_data,
                      clinical_metrics_context: { ...current.custom_data?.clinical_metrics_context, mrc: event.target.value },
                      clinical_metrics: { ...current.custom_data?.clinical_metrics, mrc: event.target.value.trim() ? current.custom_data?.clinical_metrics?.mrc : undefined },
                      clinical_metrics_cycle_id: sessaoCycle.id,
                      clinical_metrics_session: currentSessionForRegistration?.session_number ?? null,
                    } }))} />
                  <p className="text-[11px] text-muted-foreground">A curva MRC compara apenas medidas do mesmo músculo e lado.</p>
                </div>
              </div>
              <EvolucaoClinica patientId={form.paciente_id} cycleId={sessaoCycle.id} />
            </>}

          </div>{/* end configured fields */}
          </div>{/* end scroll area */}
          </div>{/* end left column */}

          {/* Painel direito fixo — Histórico do paciente */}
          <SecondaryPanelBoundary><React.Suspense fallback={null}><HistoricoPacientePanel
            pacienteId={form.paciente_id || undefined}
            paciente={pacienteForPanel}
            currentId={editId || undefined}
            unidadeId={user?.unidadeId}
            isGlobalAdmin={isGlobalAdmin}
            enabled={dialogOpen}
            onView={handleViewProntuarioFromHistory}
            onGerarDocumento={form.paciente_id ? openPainelDoc : undefined}
            documentosRefreshKey={painelDocRefresh}
          /></React.Suspense></SecondaryPanelBoundary>
          </div>{/* end grid split */}

            <div className="clinical-editor-footer flex items-center justify-between gap-2 flex-wrap shrink-0 border-t border-border py-3 px-3 sm:px-6 bg-card">
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={() => { void closeEditor(); }}><X className="w-4 h-4 mr-2" />Sair</Button>
                {canFinalize && (
                  <Button onClick={() => { void handleSave(); }} disabled={loadingScheduledExams || saving} variant="outline" size="sm" className="border-primary/40 text-foreground hover:bg-accent">
                    {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Salvar Rascunho
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {form.paciente_id && <Button type="button" variant="outline" onClick={() => setTeamDialogOpen(true)}>Avaliação em equipe</Button>}
                {form.paciente_id && callUnitId && (
                  <ChamarPacienteButton
                    unidadeId={callUnitId}
                    pacienteNome={form.paciente_nome || currentAppointmentForCall?.pacienteNome || currentAppointmentForCall?.paciente_nome || "Paciente"}
                    profissionalNome={callProfessionalName}
                    defaultLocal={callRoomName || undefined}
                    priorizarSalaPadrao={!!callRoomName}
                    buttonLabel="Chamar Paciente"
                    className="border border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary focus-visible:ring-ring"
                  />
                )}
                {form.tipo_registro === 'sessao' && currentSessionForRegistration && sessaoCycle && (
                  <Button
                    type="button"
                    onClick={handleRegistrarSessaoOnly}
                    disabled={loadingScheduledExams || saving || finalizing}
                    variant="outline"
                    className="border-primary/50 text-primary hover:bg-primary/10"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                    <Activity className="w-4 h-4 mr-2" />
                    Registrar Sessão {currentSessionForRegistration.session_number}
                  </Button>
                )}
                {canFinalize ? (
                  <>
                  <Button
                    type="button"
                    onClick={() => { void handleFinalizarAtendimento(false); }}
                    disabled={loadingScheduledExams || saving || finalizing}
                    className="bg-success hover:bg-success/90 text-success-foreground min-w-[200px]"
                  >
                    {finalizing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle className="w-4 h-4 mr-2" />}
                    Finalizar Prontuário
                  </Button>
                  {Boolean(activeAtendimento?.agendamentoId || form.agendamento_id) && (
                    <Button
                      type="button"
                      onClick={() => { void handleFinalizarAtendimento(true); }}
                      disabled={loadingScheduledExams || saving || finalizing}
                      className="bg-primary hover:bg-primary/90 text-primary-foreground min-w-[220px]"
                    >
                      {finalizing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Megaphone className="w-4 h-4 mr-2" />}
                      Finalizar e Chamar Próximo
                    </Button>
                  )}
                  </>
                ) : (
                  <Button
                    onClick={() => { void handleSave(); }}
                    disabled={loadingScheduledExams || saving}
                    className="gradient-primary text-primary-foreground min-w-[200px]"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                    {editId ? "Salvar Alterações" : "Registrar Prontuário"}
                  </Button>
                )}
              </div>
            </div>
        </DialogContent>
      </Dialog>

      {/* Esteira clínica: chamada, entrada e falta auditada do próximo paciente */}
      <Dialog
        open={!!proximoPacienteFila}
        onOpenChange={(open) => {
          if (!open && !transicaoBusy && !transicaoChamadaBusy) handleVoltarDaEsteira();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-sky-600" />
              {transicaoFaltaConfirmada ? "Falta registrada" : "Esteira de Atendimento"}
            </DialogTitle>
            <DialogDescription>
              {transicaoFaltaConfirmada
                ? "O paciente foi marcado como falta no agendamento e no histórico de auditoria."
                : "O atendimento anterior foi finalizado. Confirme a entrada do próximo paciente ou controle a chamada."}
            </DialogDescription>
          </DialogHeader>

          {proximoPacienteFila && (
            <div className="space-y-4">
              <div className="rounded-lg border bg-muted/30 p-4 space-y-1">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {transicaoFaltaConfirmada ? "Paciente ausente" : "Chamando paciente"}
                </p>
                <p className="text-lg font-semibold">{proximoPacienteFila.paciente_nome}</p>
                <p className="text-sm text-muted-foreground">
                  {transicaoFaltaConfirmada
                    ? "A falta foi registrada. Você pode chamar o próximo da fila."
                    : transicaoSala
                      ? "Chamando " + proximoPacienteFila.paciente_nome + " para " + transicaoSala
                      : "Informe a sala ou consultório para enviar a chamada à TV."}
                </p>
              </div>

              {!transicaoFaltaConfirmada && (
                <div className="space-y-2">
                  <Label htmlFor="esteira-sala">Sala / consultório</Label>
                  <select id="esteira-sala" className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={transicaoSalaId} disabled={transicaoBusy || transicaoChamadaBusy}
                    onChange={event => {
                      const id = event.target.value;
                      setTransicaoSalaId(id);
                      setTransicaoSala(salas.find(room => room.id === id)?.nome || '');
                    }}>
                    <option value="">Selecione a sala utilizada</option>
                    {salas.filter(room => room.ativo && room.unidadeId === proximoPacienteFila.unidade_id)
                      .map(room => <option key={room.id} value={room.id}>{room.nome}</option>)}
                    <option value="__none__">Sem sala física definida</option>
                  </select>
                </div>
              )}

              {transicaoFaltaConfirmada ? (
                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                  <Button variant="outline" onClick={handleVoltarDaEsteira} disabled={transicaoBusy}>
                    Voltar para a Agenda
                  </Button>
                  <Button onClick={() => { void handleChamarProximoAposFalta(); }} disabled={transicaoBusy || transicaoChamadaBusy}>
                    <Megaphone className="h-4 w-4 mr-2" />
                    Chamar Próximo
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Button
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => { void handlePacienteEntrouNaEsteira(); }}
                    disabled={transicaoBusy || transicaoChamadaBusy || !transicaoSalaId}
                  >
                    {transicaoBusy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <UserCheck className="h-4 w-4 mr-2" />}
                    Paciente Entrou / Iniciar Atendimento
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => { void enviarChamadaDaEsteira(proximoPacienteFila, transicaoSala, true); }}
                    disabled={transicaoBusy || transicaoChamadaBusy || !transicaoSala.trim()}
                  >
                    {transicaoChamadaBusy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <PhoneCall className="h-4 w-4 mr-2" />}
                    Chamar Novamente na TV
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => { void handleMarcarFaltaNaEsteira(); }}
                    disabled={transicaoBusy || transicaoChamadaBusy}
                  >
                    {transicaoBusy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <UserX className="h-4 w-4 mr-2" />}
                    Não Compareceu / Marcar Falta
                  </Button>
                  <Button variant="ghost" onClick={handleVoltarDaEsteira} disabled={transicaoBusy || transicaoChamadaBusy}>
                    Voltar para a Agenda
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={soapHistoryConfirmOpen} onOpenChange={setSoapHistoryConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Substituir evolução SOAP atual?</AlertDialogTitle>
            <AlertDialogDescription>
              Já existem anotações nesta sessão. Deseja substituir os quatro campos SOAP pela evolução de {soapHistoryCandidate?.sourceLabel || "sessão anterior"}?
              O conteúdo atual só será substituído após sua confirmação.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter evolução atual</AlertDialogCancel>
            <AlertDialogAction onClick={confirmApplyPreviousSoap}>Substituir pela evolução anterior</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* PTS Dialog */}
      <Dialog open={ptsOpen} onOpenChange={setPtsOpen}>
        <DialogContent onPointerDownOutside={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()} className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Criar PTS — {form.paciente_nome}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Diagnóstico Funcional *</Label>
              <DebouncedTextarea rows={3} debounceMs={350} buffered bufferedResetKey={ptsFormResetKey} value={readPtsForm().diagnostico_funcional}
                          onChange={e => setPtsFormText('diagnostico_funcional', e.target.value)} onBlur={flushPtsForm}
                placeholder="Descrição funcional global do paciente..." />
            </div>
            <div>
              <Label>Objetivos Terapêuticos *</Label>
              <DebouncedTextarea rows={2} debounceMs={350} buffered bufferedResetKey={ptsFormResetKey} value={readPtsForm().objetivos_terapeuticos}
                          onChange={e => setPtsFormText('objetivos_terapeuticos', e.target.value)} onBlur={flushPtsForm} />
            </div>
            <div>
              <Label>Metas de Curto Prazo</Label>
              <DebouncedTextarea rows={2} debounceMs={350} buffered bufferedResetKey={ptsFormResetKey} value={readPtsForm().metas_curto_prazo}
                          onChange={e => setPtsFormText('metas_curto_prazo', e.target.value)} onBlur={flushPtsForm} />
            </div>
            <div>
              <Label>Metas de Médio Prazo</Label>
              <DebouncedTextarea rows={2} debounceMs={350} buffered bufferedResetKey={ptsFormResetKey} value={readPtsForm().metas_medio_prazo}
                          onChange={e => setPtsFormText('metas_medio_prazo', e.target.value)} onBlur={flushPtsForm} />
            </div>
            <div>
              <Label>Metas de Longo Prazo</Label>
              <DebouncedTextarea rows={2} debounceMs={350} buffered bufferedResetKey={ptsFormResetKey} value={readPtsForm().metas_longo_prazo}
                          onChange={e => setPtsFormText('metas_longo_prazo', e.target.value)} onBlur={flushPtsForm} />
            </div>
            <div>
              <Label className="mb-2 block">Especialidades Envolvidas</Label>
              <div className="grid grid-cols-2 gap-2">
                {PTS_SPECIALTIES.map(spec => (
                  <div key={spec} className="flex items-center gap-2">
                    <Checkbox id={`pts-spec-${spec}`}
                      checked={ptsForm.especialidades.includes(spec)}
                      onCheckedChange={(checked) => {
                        setPtsForm(p => ({
                          ...p,
                          especialidades: checked
                            ? [...p.especialidades, spec]
                            : p.especialidades.filter(s => s !== spec)
                        }));
                      }} />
                    <label htmlFor={`pts-spec-${spec}`} className="text-sm cursor-pointer">{spec}</label>
                  </div>
                ))}
              </div>
            </div>
            <Button onClick={handleCreatePTS} disabled={ptsSaving} className="w-full gradient-primary text-primary-foreground">
              {ptsSaving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              Criar PTS
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Agendar Sessão */}
      <ModalAgendarSessao
        open={!!agendarSessaoTarget}
        onClose={() => setAgendarSessaoTarget(null)}
        session={agendarSessaoTarget}
        cycle={sessaoCycle}
        pacienteNome={form.paciente_nome}
        profissionalNome={funcionarios.find(f => f.id === sessaoCycle?.professional_id)?.nome || ''}
        salas={(salas || []).filter((s: any) => s.unidadeId === sessaoCycle?.unit_id && s.ativo)}
        availableDates={sessaoCycle ? getAvailableDates(sessaoCycle.professional_id, sessaoCycle.unit_id) : []}
        getAvailableSlots={getAvailableSlots}
        getTurnoInfo={getTurnoInfo}
        onConfirm={async (data, hora, salaId, reason) => {
          if (!agendarSessaoTarget || !sessaoCycle) return;
          await sessionOperations.schedule({
            session: agendarSessaoTarget,
            cycle: sessaoCycle,
            duplicateScope: 'patient',
            checkPatientAbsenceBlock: true,
            reason,
            appointment: {
              id: `ag${crypto.randomUUID()}`, pacienteId: sessaoCycle.patient_id, pacienteNome: form.paciente_nome,
              unidadeId: sessaoCycle.unit_id, salaId: salaId || '', setorId: '',
              profissionalId: sessaoCycle.professional_id, profissionalNome: funcionarios.find((f) => f.id === sessaoCycle.professional_id)?.nome || '',
              data, hora, status: 'confirmado', tipo: 'Sessão de Tratamento',
              observacoes: `Sessão ${agendarSessaoTarget.session_number}/${sessaoCycle.total_sessions} — ${sessaoCycle.treatment_type}`,
              origem: 'profissional', criadoEm: new Date().toISOString(), criadoPor: user?.id || '',
            },
          });
          toast.success('Sessão e agendamento confirmados juntos.');
          await loadSessaoData(buildTreatmentContext());
        }}
        mode="agendar"
        isMaster={user?.role === 'master' || isProfissional}
      />

      <ModalAgendarSessao
        open={!!remarcarTarget}
        onClose={() => setRemarcarTarget(null)}
        session={remarcarTarget}
        cycle={sessaoCycle}
        pacienteNome={form.paciente_nome}
        profissionalNome={funcionarios.find(f => f.id === sessaoCycle?.professional_id)?.nome || ''}
        salas={(salas || []).filter((s: any) => s.unidadeId === sessaoCycle?.unit_id && s.ativo)}
        availableDates={sessaoCycle ? getAvailableDates(sessaoCycle.professional_id, sessaoCycle.unit_id) : []}
        getAvailableSlots={getAvailableSlots}
        getTurnoInfo={getTurnoInfo}
        onConfirm={async (data, hora, salaId, reason) => {
          if (!remarcarTarget || !sessaoCycle) return;
          await sessionOperations.reschedule({ session: remarcarTarget, cycle: sessaoCycle, newDate: data, newTime: hora, newRoomId: salaId, reason, checkPatientConflict: true });
          toast.success('Data da sessão e do agendamento atualizadas juntas.');
          await loadSessaoData(buildTreatmentContext());
        }}
        mode="remarcar"
        isMaster={user?.role === 'master' || isProfissional}
      />

      <Dialog open={selectSessionOpen} onOpenChange={setSelectSessionOpen}>
        <DialogContent className="sm:max-w-md max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Selecione a sessão a registrar</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Apenas sessões agendadas para{" "}
              <strong>
                {funcionarios.find((f) => f.id === sessaoCycle?.professional_id)?.nome || "este profissional"}
              </strong>{" "}
              são listadas. Registrar não afeta sessões de outros profissionais.
            </p>
            {(() => {
              const sessoesDisponiveis = sessaoCycleSessions
                .filter(
                  (s) =>
                    !!s.scheduled_date && ["agendada", "pendente_agendamento"].includes(s.status) &&
                    s.professional_id === sessaoCycle?.professional_id,
                )
                .sort((a, b) => a.session_number - b.session_number);

              if (sessoesDisponiveis.length === 0) {
                return (
                  <div className="p-6 text-center text-sm text-muted-foreground border rounded-lg bg-muted/30">
                    Nenhuma sessão disponível para registrar.
                  </div>
                );
              }

              return sessoesDisponiveis.map((s) => {
                const dataFmt = s.scheduled_date
                  ? new Date(s.scheduled_date + "T12:00:00").toLocaleDateString("pt-BR", {
                      weekday: "short",
                      day: "2-digit",
                      month: "2-digit",
                    })
                  : "Sem data";

                // Check for appointment time in agendamentos
                const ag = agendamentos.find(a => 
                  a.pacienteId === s.patient_id && 
                  a.profissionalId === s.professional_id && 
                  a.data === s.scheduled_date &&
                  !["cancelado", "falta", "remarcado"].includes(a.status)
                );

                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSelectSessionToRegister(s)}
                    className="w-full text-left p-3 rounded-lg border hover:border-primary hover:bg-primary/5 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold">
                        Sessão {s.session_number}/{sessaoCycle?.total_sessions}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {dataFmt}
                        {ag?.hora ? ` • ${ag.hora.slice(0, 5)}` : ""}
                      </p>
                    </div>
                    <Badge variant={s.status === "agendada" ? "default" : "secondary"} className="text-xs shrink-0">
                      {sessionStatusLabels[s.status] || s.status}
                    </Badge>
                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </button>
                );
              });
            })()}
          </div>
        </DialogContent>
      </Dialog>

      {/* Treatment Cycle Dialog */}
      <Dialog open={cycleOpen} onOpenChange={setCycleOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Criar Ciclo de Tratamento — {form.paciente_nome}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Tipo de Tratamento *</Label>
              <Input value={cycleForm.treatment_type}
                onChange={(e) => setCycleForm(p => ({ ...p, treatment_type: e.target.value }))}
                placeholder="Ex: Fisioterapia motora, Fonoterapia..." />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Frequência *</Label>
                <Select value={cycleForm.frequency} onValueChange={(v) => {
                  setCycleForm(p => ({ ...p, frequency: v, weekdays: [] }));
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {FREQUENCY_OPTIONS_NEW.map(f => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Duração (meses)</Label>
                <Input type="number" min={1} max={24} value={cycleForm.duration_months}
                  onChange={(e) => setCycleForm(p => ({ ...p, duration_months: parseInt(e.target.value) || 1 }))} />
              </div>
            </div>

            {isWeekdayFrequency(cycleForm.frequency) && (
              <div>
                <Label className="mb-2 block">Dias da Semana * (selecione {getMaxWeekdays(cycleForm.frequency)})</Label>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAY_LABELS.map(day => {
                    const checked = cycleForm.weekdays.includes(day.value);
                    const maxReached = cycleForm.weekdays.length >= getMaxWeekdays(cycleForm.frequency);
                    return (
                      <label key={day.value} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border cursor-pointer text-sm transition-colors ${checked ? 'bg-primary/10 border-primary text-primary' : maxReached ? 'opacity-40 cursor-not-allowed border-border' : 'border-border hover:bg-accent'}`}>
                        <Checkbox
                          checked={checked}
                          disabled={!checked && maxReached}
                          onCheckedChange={(c) => {
                            setCycleForm(p => ({
                              ...p,
                              weekdays: c
                                ? [...p.weekdays, day.value]
                                : p.weekdays.filter(d => d !== day.value),
                            }));
                          }}
                        />
                        {day.label}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {cycleForm.frequency === 'manual' && (
              <div>
                <Label>Sessões Previstas</Label>
                <Input type="number" min={1} value={cycleForm.total_sessions}
                  onChange={(e) => setCycleForm(p => ({ ...p, total_sessions: parseInt(e.target.value) || 1 }))} />
              </div>
            )}

            <div>
              <Label>Data de Início</Label>
              <Input type="date" value={cycleForm.start_date}
                onChange={(e) => setCycleForm(p => ({ ...p, start_date: e.target.value }))} />
            </div>

            <div className="p-3 bg-muted/50 rounded-lg text-sm space-y-1">
              <div>
                <span className="text-muted-foreground">Sessões previstas: </span>
                <strong>
                  {cycleForm.frequency === 'manual'
                    ? cycleForm.total_sessions
                    : calculateTotalSessions(cycleForm.frequency, cycleForm.duration_months, cycleForm.weekdays)}
                </strong>
              </div>
              <div>
                <span className="text-muted-foreground">Previsão término: </span>
                <strong>
                  {(() => {
                    const total = cycleForm.frequency === 'manual' ? cycleForm.total_sessions : calculateTotalSessions(cycleForm.frequency, cycleForm.duration_months, cycleForm.weekdays);
                    const ranges = buildBlockedRanges(bloqueios, user?.id || '', user?.unidadeId || '');
                    const dates = generateSessionDates(cycleForm.start_date, cycleForm.frequency, cycleForm.weekdays, total, ranges);
                    return dates.length > 0 ? new Date(dates[dates.length - 1] + 'T12:00:00').toLocaleDateString('pt-BR') : '—';
                  })()}
                </strong>
              </div>
            </div>

            <div>
              <Label>Notas Clínicas</Label>
              <Textarea rows={2} value={cycleForm.clinical_notes}
                onChange={(e) => setCycleForm(p => ({ ...p, clinical_notes: e.target.value }))} />
            </div>
            <div className="p-3 bg-warning/10 border border-warning/30 rounded-lg text-xs text-warning">
              ℹ️ As sessões serão criadas com status <strong>Aguardando Agendamento</strong>. A recepção agendará cada sessão individualmente.
            </div>
            <Button onClick={handleCreateCycle} disabled={cycleSaving} className="w-full gradient-primary text-primary-foreground">
              {cycleSaving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              Criar Ciclo de Tratamento
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {dischargeCycleOpen && <SecondaryPanelBoundary onClose={() => setDischargeCycleOpen(false)}><React.Suspense fallback={null}>
      <AltaTratamentoDialog
        open={dischargeCycleOpen}
        onOpenChange={setDischargeCycleOpen}
        cycle={sessaoCycle}
        patientName={form.paciente_nome || "Paciente"}
        onSuccess={handleDischargeCycleSuccess}
      />
      </React.Suspense></SecondaryPanelBoundary>}

      <section id={queryPacienteId?"clinical-hub-records":undefined} aria-label="Registros de prontuário" hidden={!!queryPacienteId&&hubSection!=="records"}>
      {prontuariosError&&<div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 p-3 text-sm">Não foi possível atualizar os prontuários.<Button variant="outline" size="sm" onClick={()=>void refetchProntuarios()}>Tentar novamente</Button></div>}
      {loading ? (
        <div className="space-y-3" aria-label="Carregando prontuários">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={`pr-skel-${i}`} className="shadow-card border-0">
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <Skeleton className="h-4 w-48" />
                      <Skeleton className="h-4 w-24 rounded-full" />
                    </div>
                    <Skeleton className="h-3 w-2/5" />
                    <Skeleton className="h-3 w-3/5" />
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {Array.from({ length: 5 }).map((__, j) => (
                      <Skeleton key={j} className="h-8 w-8 rounded-md" />
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="shadow-card border-0">
          <CardContent className="p-8 text-center">
            <FileText className="w-12 h-12 mx-auto text-muted-foreground mb-3" />
            <p className="text-muted-foreground">Nenhum prontuário encontrado.</p>
          </CardContent>
        </Card>
      ) : (
        <div
          ref={listParentRef}
          className="overflow-auto rounded-lg"
          style={{ height: queryPacienteId?"clamp(280px, calc(100dvh - 340px), 760px)":"calc(100vh - 280px)", minHeight: queryPacienteId?280:420, contain: "strict" }}
        >
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: "100%",
              position: "relative",
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const p = filtered[virtualRow.index];
              if (!p) return null;
              const isOwn = p.profissional_id === user?.id;
              return (
                <div
                  key={p.id}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${virtualRow.start}px)`,
                    paddingBottom: 12,
                  }}
                  onMouseEnter={() => handleProntuarioHover(p.id)}
                  onFocus={() => handleProntuarioHover(p.id)}
                >
                  {(virtualRow.index===0||filtered[virtualRow.index-1]?.data_atendimento!==p.data_atendimento)&&<div className="clinical-date-divider flex items-center gap-2 px-1 pb-2 text-xs font-semibold text-muted-foreground"><Calendar className="w-3.5 h-3.5"/>{formatFilterDate(p.data_atendimento)}</div>}
                  <Card className={cn("clinical-premium clinical-record-card",expandedRecord===p.id&&"clinical-record-expanded")}>
                    <CardContent className="clinical-record-layout p-0">
                      <div className="clinical-record-rail"><span className="clinical-record-time tabular-nums">{p.hora_atendimento||"—"}</span><span className="clinical-dock-icon clinical-tone-blue" aria-hidden="true"><ClipboardList className="w-4 h-4"/></span></div>
                      <div className="min-w-0 p-3 space-y-2">
                      <div className="flex gap-2 items-start">
                        <button type="button" className="flex flex-1 min-w-0 items-start gap-2.5 text-left rounded-md focus-visible:ring-2 focus-visible:ring-ring" aria-expanded={expandedRecord===p.id} onClick={()=>setExpandedRecord(x=>x===p.id?"":p.id)}>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-sm sm:text-base break-words [overflow-wrap:anywhere]">{queryPacienteId?(p.profissional_nome||"Profissional não informado"):currentPacienteNome(p.paciente_id,p.paciente_nome)}</p>
                            <p className="text-xs text-muted-foreground break-words">{queryPacienteId?(p.setor||""):(p.profissional_nome||"Profissional não informado")+(p.setor?" · "+p.setor:"")}</p>
                            <div className="flex flex-wrap gap-1.5 mt-1 items-center text-xs text-muted-foreground">{p.status==="rascunho"&&<Badge variant="secondary" className="text-[10px]">Em andamento · rascunho salvo</Badge>}<span className="clinical-record-type font-semibold">{TIPOS_REGISTRO.find(t=>t.value===(p as any).tipo_registro)?.label.replace(/^[🟢🔵🟡🔴🟣🏠]\s*/u,"")||((p as any).tipo_registro||"Tipo não informado").replace(/_/g," ")}</span>{isProfissional&&!isOwn&&<span className="inline-flex items-center gap-1"><Lock className="w-3 h-3"/>Somente leitura</span>}{p.indicacao_retorno&&p.indicacao_retorno!=="sem_retorno"&&p.indicacao_retorno!=="no_indication"&&<Badge variant="outline" className="text-[10px]">Retorno: {retornoOptions.find(o=>o.value===p.indicacao_retorno)?.label||p.indicacao_retorno}</Badge>}</div>
                          </div>
                          <div className="shrink-0 text-right text-xs text-muted-foreground"><ChevronDown className={cn("ml-auto mt-1 w-4 h-4",expandedRecord===p.id&&"rotate-180")}/></div>
                        </button>
                        <DropdownMenu><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="Mais ações" className="shrink-0 h-8 w-8"><MoreVertical className="w-4 h-4"/></Button></DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem disabled={!!outputId||historyPrinting} onSelect={()=>void handlePrint(p)}><Printer className="mr-2 w-4 h-4"/>Imprimir</DropdownMenuItem>
                            <DropdownMenuItem disabled={!!outputId||historyPrinting} onSelect={()=>void handleDownloadPdf(p)}><FileDown className="mr-2 w-4 h-4"/>Salvar PDF (impressão)</DropdownMenuItem>
                            <DropdownMenuItem onSelect={()=>{const blob=new Blob([JSON.stringify(p,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`prontuario_${p.id}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast.success("JSON da listagem exportado");}}><Download className="mr-2 w-4 h-4"/>Exportar JSON (resumo)</DropdownMenuItem>
                            <DropdownMenuItem onSelect={()=>{void navigator.clipboard.writeText(`${window.location.origin}/painel/prontuario?pacienteId=${p.paciente_id}&pacienteNome=${encodeURIComponent(p.paciente_nome)}`).then(()=>toast.success("Link copiado")).catch(()=>toast.error("Não foi possível copiar o link"));}}><Link2 className="mr-2 w-4 h-4"/>Copiar link</DropdownMenuItem>
                            <DropdownMenuItem onSelect={()=>navigate(`/painel/prontuario?pacienteId=${p.paciente_id}&pacienteNome=${encodeURIComponent(p.paciente_nome)}`)}><FileText className="mr-2 w-4 h-4"/>Abrir histórico completo</DropdownMenuItem>
                            {(canDelete||(isProfissional&&isOwn))&&<><DropdownMenuSeparator/><DropdownMenuItem className="text-destructive" onSelect={()=>setDeleteRecord(p)}><Trash2 className="mr-2 w-4 h-4"/>Excluir prontuário</DropdownMenuItem></>}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      {p.procedimentos_texto&&<div className="clinical-record-summary rounded-md px-2.5 py-2 text-xs"><span className="clinical-field-label font-semibold">Procedimentos: </span><span className={cn("text-muted-foreground break-words [overflow-wrap:anywhere]",expandedRecord!==p.id&&"line-clamp-1")}>{p.procedimentos_texto}</span></div>}
                      {p.queixa_principal&&<p className={cn("text-xs break-words [overflow-wrap:anywhere]",expandedRecord!==p.id&&"line-clamp-1")}><strong>QP:</strong> {p.queixa_principal}</p>}
                      <div className="flex flex-wrap gap-1.5 items-center">
                        <Button type="button" size="sm" variant="outline" className="clinical-record-action clinical-action-main gap-1.5" onClick={()=>handleViewProntuarioFromHistory(p)}><Eye className="w-4 h-4"/>Visualizar</Button>
                        <Button type="button" size="sm" variant="ghost" className="clinical-record-action clinical-action-history gap-1.5" title="Abrir histórico assistencial completo" onClick={()=>{setHistoricoPacienteId({id:p.paciente_id,nome:p.paciente_nome});setHistoricoCompletoOpen(true);}}><History className="w-4 h-4"/>Histórico Completo</Button>
                        {!queryPacienteId&&<Button type="button" size="sm" variant="outline" className="clinical-record-action gap-1.5" title="Abrir todos os prontuários e ações deste paciente" onClick={()=>navigate(`/painel/prontuario?pacienteId=${p.paciente_id}&pacienteNome=${encodeURIComponent(p.paciente_nome)}`)}><FileText className="w-4 h-4 text-primary"/>Prontuários do paciente</Button>}
                        {canEdit&&(!isProfissional||isOwn)&&<Button type="button" size="sm" variant="ghost" className="clinical-record-action clinical-action-edit gap-1.5" onClick={()=>void openEdit(p)}><Pencil className="w-3.5 h-3.5"/>{p.status==="rascunho"?"Continuar":"Editar"}</Button>}
                        {outputId===p.id&&<span role="status" className="text-xs text-muted-foreground">Preparando…</span>}
                      </div>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!loading && filtered.length > 0 && hasMoreProntuarios && (
        <div className="flex justify-center pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={loadMoreProntuarios}
            disabled={prontuariosFetching}
          >
            {prontuariosFetching ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ChevronDown className="w-4 h-4 mr-2" />}
            {prontuariosFetching ? "Carregando…" : "Carregar mais"}
          </Button>
        </div>
      )}

      </section>
      <AlertDialog open={!!deleteRecord} onOpenChange={open=>{if(!open)setDeleteRecord(null);}}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Excluir prontuário?</AlertDialogTitle><AlertDialogDescription>Excluir o prontuário de {deleteRecord?.paciente_nome} ({deleteRecord&&formatFilterDate(deleteRecord.data_atendimento)})?</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={()=>{if(deleteRecord)void handleDelete(deleteRecord);}}>Excluir</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
      <div ref={printRef} className="hidden" />

      {declRapidaOpen && (
        <DeclaracaoRapidaModal
          open={declRapidaOpen}
          onOpenChange={setDeclRapidaOpen}
          paciente={(() => {
            const p = pacientes.find(x => x.id === queryPacienteId);
            return p ? { nome: p.nome, cpf: p.cpf, cns: p.cns, cid: p.cid } : undefined;
          })()}
          profissional={user ? { nome: user.nome, profissao: user.profissao, numero_conselho: user.numeroConselho, tipo_conselho: user.tipoConselho, uf_conselho: user.ufConselho } : undefined}
          unidade={unidades.find(u => u.id === user?.unidadeId)?.nome}
        />
      )}

      {teamDialogOpen && (
        <Dialog open={teamDialogOpen} onOpenChange={setTeamDialogOpen}>
          <DialogContent className="flex max-h-[calc(100dvh-1rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-3xl sm:p-0">
            <DialogHeader className="shrink-0 border-b bg-primary/[0.04] px-5 py-5 pr-12 text-left sm:px-6 sm:pr-14">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-primary">Prontuário · cuidado compartilhado</p>
              <DialogTitle className="text-xl leading-snug">Avaliação em equipe</DialogTitle>
              <p className="pt-1 text-sm text-muted-foreground">{(dialogOpen ? form.paciente_nome : queryPacienteNome) || 'Paciente'}</p>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto p-2 sm:p-3">
              <React.Suspense fallback={<p className="p-4 text-sm text-muted-foreground">Carregando equipe…</p>}>
                <TeamEvaluationPanel patientId={(dialogOpen ? form.paciente_id : queryPacienteId) || undefined} patientName={(dialogOpen ? form.paciente_nome : queryPacienteNome) || undefined} />
              </React.Suspense>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {blankLibraryOpen && (canEdit || user?.role === 'master') && <LocalErrorBoundary label="a biblioteca de formulários" onReset={()=>setBlankLibraryOpen(false)}><GerarDocumentoModal open={blankLibraryOpen} onOpenChange={setBlankLibraryOpen} initialMode="blank"/></LocalErrorBoundary>}

      {/* Modal Gerar Documento Clínico */}
      {docModalOpen && (
        <LocalErrorBoundary label="o gerador de documentos" onReset={() => setDocModalOpen(false)}>
        <GerarDocumentoModal
          open={docModalOpen}
          onOpenChange={setDocModalOpen}
          paciente={(() => {
            const p = pacientes.find(x => x.id === queryPacienteId);
            return p ? { id: p.id, nome: p.nome, cpf: p.cpf, cns: p.cns, data_nascimento: p.dataNascimento, cid: p.cid, especialidade_destino: '' } : undefined;
          })()}
          profissional={user ? { id: user.id, nome: user.nome, profissao: user.profissao, numero_conselho: user.numeroConselho, tipo_conselho: user.tipoConselho, uf_conselho: user.ufConselho } : undefined}
          unidade={unidades.find(u => u.id === user?.unidadeId)?.nome}
          dataAtendimento={new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
        />
        </LocalErrorBoundary>
      )}

      {/* Modal Gerar Documento — aberto pelo painel lateral do prontuário em edição */}
      {painelDocOpen && form.paciente_id && (
        <LocalErrorBoundary label="o gerador de documentos" onReset={() => setPainelDocOpen(false)}>
        <GerarDocumentoModal
          open={painelDocOpen}
          onOpenChange={(o) => {
            setPainelDocOpen(o);
            if (!o) setPainelDocRefresh((k) => k + 1);
          }}
          paciente={(() => {
            const p = pacientes.find(x => x.id === form.paciente_id);
            return p ? { id: p.id, nome: p.nome, cpf: p.cpf, cns: p.cns, data_nascimento: p.dataNascimento, cid: p.cid, especialidade_destino: '' } : undefined;
          })()}
          profissional={user ? { id: user.id, nome: user.nome, profissao: user.profissao, numero_conselho: user.numeroConselho, tipo_conselho: user.tipoConselho, uf_conselho: user.ufConselho } : undefined}
          unidade={unidades.find(u => u.id === user?.unidadeId)?.nome}
          dataAtendimento={new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
        />
        </LocalErrorBoundary>
      )}

      {/* Modal Encaminhamento Interno */}
      {encInternoOpen && queryPacienteId && (() => {
        const p = pacientes.find(x => x.id === queryPacienteId);
        if (!p) return null;
        return (
          <EncaminhamentoInternoModal
            open={encInternoOpen}
            onOpenChange={setEncInternoOpen}
            paciente={{
              id: p.id,
              nome: p.nome,
              cpf: p.cpf,
              cns: p.cns,
              data_nascimento: p.dataNascimento,
              cid: p.cid,
              unidadeId: p.unidadeId,
            }}
          />
        );
      })()}

      {/* Histórico Completo Modal */}
      {historicoCompletoOpen && (historicoPacienteId || queryPacienteId || form.paciente_id) && (
        <SecondaryPanelBoundary onClose={() => { setHistoricoCompletoOpen(false); setHistoricoPacienteId(null); }}><React.Suspense fallback={null}>
        <HistoricoCompletoModal
          open={historicoCompletoOpen}
          onOpenChange={(open) => {
            setHistoricoCompletoOpen(open);
            if (!open) setHistoricoPacienteId(null);
          }}
          pacienteId={historicoPacienteId?.id || queryPacienteId || form.paciente_id}
          pacienteNome={historicoPacienteId?.nome || queryPacienteNome || form.paciente_nome || "Paciente"}
          unidades={unidades}
          currentProfissionalId={user?.id}
          onViewProntuario={(p) => { setViewerProntuario(p); setHistoricoCompletoOpen(false); }}
        />
        </React.Suspense></SecondaryPanelBoundary>
      )}

      {/* Drawer de visualização rápida do prontuário */}
      <Sheet open={!!viewerProntuario||viewerLoading} onOpenChange={open=>{if(!open){viewerRequest.current++;setViewerLoading(false);setViewerProntuario(null);}}}>
        <SheetContent side="right" className="w-full sm:max-w-3xl p-0 flex flex-col overflow-hidden">
          {viewerLoading&&<SheetHeader className="p-5"><SheetTitle>Carregando prontuário</SheetTitle><SheetDescription>Consultando os dados completos do atendimento…</SheetDescription></SheetHeader>}
          {viewerProntuario && (
            <>
              <SheetHeader className="shrink-0 p-5 pr-12 border-b bg-background">
                <SheetTitle className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-primary" />
                  Prontuário — {currentPacienteNome(viewerProntuario.paciente_id, viewerProntuario.paciente_nome)}
                </SheetTitle>
                <SheetDescription>
                  {new Date(viewerProntuario.data_atendimento + "T12:00:00").toLocaleDateString("pt-BR")}
                  {viewerProntuario.hora_atendimento && ` às ${viewerProntuario.hora_atendimento}`}
                  {" • "}Prof. {viewerProntuario.profissional_nome}
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 text-sm">
                <div className="flex justify-between items-center bg-muted/20 p-3 rounded-lg border border-border/40">
                  <div className="flex items-center gap-3">
                    <Badge variant="outline" className="bg-background font-semibold capitalize">
                      {viewerProntuario.tipo_registro?.replace(/_/g, ' ') || 'Consulta'}
                    </Badge>
                    {viewerProntuario.setor && (
                      <Badge variant="secondary" className="text-[10px] uppercase">
                        {viewerProntuario.setor}
                      </Badge>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-foreground font-mono bg-background px-2 py-0.5 rounded border">
                    ID: {viewerProntuario.id.slice(0, 8)}
                  </div>
                </div>

                {(() => {
                  const renderSection = (label: string, value: any, options: { icon?: React.ReactNode, isWide?: boolean } = {}) => {
                    const text = getObservacoesTexto(value);
                    if (!text || !text.trim()) return null;
                    return (
                      <div key={label} className={cn(
                        "border-b border-border/20 pb-4 last:border-0",
                        options.isWide ? "col-span-full" : ""
                      )}>
                        <div className="flex items-center gap-2 mb-2">
                          {options.icon}
                          <p className="text-[11px] font-bold text-primary/80 uppercase tracking-widest">{label}</p>
                        </div>
                        <div className="text-foreground whitespace-pre-wrap leading-relaxed bg-muted/5 p-3 rounded-md border border-border/10">
                          {text}
                        </div>
                      </div>
                    );
                  };

                  const dynamicContent = [];
                  if (viewerProntuario.custom_data && typeof viewerProntuario.custom_data === 'object') {
                    Object.entries(viewerProntuario.custom_data).forEach(([key, val]) => {
                      if (key.startsWith('esp_')) return; // skip esp_ prefix duplicates
                      
                      // Check if it's already rendered by a static section
                      const staticKeys = ['queixa_principal', 'anamnese', 'soap_subjetivo', 'soap_objetivo', 'soap_avaliacao', 'soap_plano', 'sinais_sintomas', 'exame_fisico', 'hipotese', 'conduta', 'evolucao', 'observacoes', 'procedimentos_texto', 'prescricao', 'solicitacao_exames', 'resultado_exame'];
                      if (staticKeys.includes(key)) return;

                      let label = key.replace(/_/g, ' ');
                      // Try to find label in system_config if possible (optional enhancement)
                      
                      const section = renderSection(label, val, { icon: <Tag className="w-3.5 h-3.5 text-primary" /> });
                      if (section) dynamicContent.push(section);
                    });
                  }


                  const sections = [
                    { key: 'queixa_principal', label: 'Queixa Principal', icon: <Activity className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'anamnese', label: 'Anamnese / Histórico', icon: <ClipboardList className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'soap_subjetivo', label: 'S — Subjetivo', icon: <User className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'soap_objetivo', label: 'O — Objetivo', icon: <Eye className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'soap_avaliacao', label: 'A — Avaliação', icon: <Target className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'soap_plano', label: 'P — Plano', icon: <Calendar className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'sinais_sintomas', label: 'Sinais e Sintomas' },
                    { key: 'exame_fisico', label: 'Exame Físico' },
                    { key: 'hipotese', label: 'Hipótese / Avaliação' },
                    { key: 'conduta', label: 'Conduta', icon: <CheckCircle className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'evolucao', label: 'Evolução', icon: <History className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'observacoes', label: 'Observações Gerais' },
                    { key: 'procedimentos_texto', label: 'Procedimentos Realizados', icon: <Activity className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'prescricao', label: 'Prescrição Médica', icon: <FileText className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'solicitacao_exames', label: 'Solicitação de Exames', icon: <FlaskConical className="w-3.5 h-3.5 text-primary" /> },
                    { key: 'resultado_exame', label: 'Resultados de Exames' },
                    { key: 'indicacao_retorno', label: 'Indicação de Retorno', icon: <CalendarClock className="w-3.5 h-3.5 text-primary" /> },
                  ];

                  const rendered = sections.map(s => renderSection(s.label, (viewerProntuario as any)[s.key], { icon: s.icon }));
                  
                  // Handle custom_data (Dynamic Fields)
                  if (viewerProntuario.custom_data && typeof viewerProntuario.custom_data === 'object') {
                    Object.entries(viewerProntuario.custom_data).forEach(([key, val]) => {
                      if (val && !key.startsWith('esp_') && !sections.some(s => s.key === key)) {
                        const label = key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                        rendered.push(renderSection(label, val, { icon: <Tag className="w-3.5 h-3.5 text-primary" /> }));
                      }
                    });

                    // Specialty fields (esp_ prefix)
                    Object.entries(viewerProntuario.custom_data).forEach(([key, val]) => {
                      if (key.startsWith('esp_') && val) {
                        const label = key.replace('esp_', '').replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                        rendered.push(renderSection(`Especialidade: ${label}`, val, { icon: <Heart className="w-3.5 h-3.5 text-primary" /> }));
                      }
                    });
                  }

                  const filtered = rendered.filter(Boolean);
                  return filtered.length > 0 
                    ? <div className="grid grid-cols-1 gap-4">{filtered}</div>
                    : <div className="text-center py-12 bg-muted/10 rounded-xl border border-dashed border-border/60 mt-4">
                        <AlertTriangle className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
                        <p className="text-muted-foreground font-medium italic">Nenhum dado clínico registrado neste prontuário.</p>
                      </div>;
                })()}
              </div>

              <div className="shrink-0 flex flex-wrap gap-2 p-3 border-t bg-background">
                <Button size="sm" disabled={!!outputId||historyPrinting} onClick={() => handleDownloadPdf(viewerProntuario)}>
                  <FileDown className="w-3.5 h-3.5 mr-1" /> Salvar PDF (impressão)
                </Button>
                <Button size="sm" variant="outline" disabled={!!outputId||historyPrinting} onClick={() => handlePrint(viewerProntuario)}>
                  <Printer className="w-3.5 h-3.5 mr-1" /> Imprimir
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setHistoricoPacienteId({ id: viewerProntuario.paciente_id, nome: viewerProntuario.paciente_nome });
                    setHistoricoCompletoOpen(true);
                  }}
                >
                  <History className="w-3.5 h-3.5 mr-1" /> Histórico completo
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default ProntuarioPage;
