import { professionalLabel, professionalDescription } from '@/lib/professionalPresentation';
import { carenessMessage, checkPatientProfessionCareness, createPolicyExceptionAppointment, requestCarenessException } from '@/services/patientProfessionCareness';
import { ABSENCE_BLOCK_MESSAGE, checkQueueAbsenceBlock, requestAbsenceException, queueOverrideReason } from '@/services/queueAbsencePolicy';
import ProfessionalPicker from '@/components/ProfessionalPicker';
import { patientCpfError } from '@/lib/patientCpf';
import { filaEntryMatchesProfession } from '@/lib/filaSpecialtyMatch';
import { isPacienteIsentoBloqueio } from '@/lib/faltasUtils';
import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";

import { usePacientes } from "@/contexts/PacientesContext";
import { useFila } from "@/contexts/FilaContext";
import { useOperacional } from "@/contexts/OperacionalContext";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/contexts/PermissionsContext";
import { useWebhookNotify } from "@/hooks/useWebhookNotify";
import { useFilaAutomatica } from "@/hooks/useFilaAutomatica";
import { useEnsurePortalAccess } from "@/hooks/useEnsurePortalAccess";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DebouncedInput } from "@/components/ui/debounced-input";
import { DebouncedTextarea } from "@/components/ui/debounced-textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ProfissaoCboSelect, { getProfissaoLabel } from "@/components/fila/ProfissaoCboSelect";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Bell,
  Play,
  CheckCircle,
  XCircle,
  Pencil,
  Trash2,
  UserPlus,
  Clock,
  Users,
  ArrowRight,
  Timer,
  Plus,
  FileUp,
  AlertTriangle,
  AlertCircle,
  Eye,
  Search,
  CalendarClock,
  TriangleAlert,
} from "lucide-react";
import ContactActionButton from "@/components/ContactActionButton";
import DetalheDrawer, {
  Secao,
  Campo,
  StatusBadge,
  calcularIdade,
  formatarData,
  formatarDataHora,
} from "@/components/DetalheDrawer";
import { CalendarioDisponibilidade } from "@/components/CalendarioDisponibilidade";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { validatePacienteFields } from "@/lib/validation";
import { checkPatientDuplicity } from "@/lib/paciente-duplicity";
import { useUnidadeFilter } from "@/hooks/useUnidadeFilter";
import { supabase } from "@/integrations/supabase/client";
import { getManchesterConfig } from "@/lib/manchesterProtocol";
import { compareClinicalAndLegalPriority, hasTriageTea, legalPriorityKey } from "@/lib/queuePriority";
import FilaEsperaItemRow from "./fila/FilaEsperaItemRow";
import PassaporteClinico from "@/components/prontuario/PassaporteClinico";

const ABSENCE_REASONS = [
  { value: "saude", label: "Problema de Saúde" },
  { value: "transporte", label: "Transporte" },
  { value: "sem_contato", label: "Sem Contato" },
  { value: "trabalho", label: "Compromisso de Trabalho" },
  { value: "esquecimento", label: "Esquecimento" },
  { value: "outro", label: "Outro" },
];

const prioridadeColors: Record<string, string> = {
  normal: "bg-muted text-muted-foreground",
  alta: "bg-warning/10 text-warning",
  urgente: "bg-destructive/10 text-destructive",
  gestante: "bg-pink-500/10 text-pink-600",
  idoso: "bg-amber-500/10 text-amber-600",
  pcd: "bg-blue-500/10 text-blue-600",
  crianca: "bg-green-500/10 text-green-600",
};

const prioridadeLabel: Record<string, string> = {
  normal: "Normal",
  alta: "Alta",
  urgente: "Urgente",
  gestante: "Gestante",
  idoso: "Idoso 60+",
  pcd: "PNE",
  crianca: "Criança 0-12",
};

const statusLabels: Record<string, { label: string; color: string }> = {
  aguardando: { label: "Aguardando (fila)", color: "bg-warning/10 text-warning" },
  chegada_confirmada: { label: "Chegada confirmada", color: "bg-info/10 text-info" },
  aguardando_triagem: { label: "Aguardando triagem", color: "bg-warning/10 text-warning" },
  aguardando_atendimento: { label: "Aguardando atendimento", color: "bg-info/10 text-info" },
  aguardando_enfermagem: { label: "Aguardando Enfermagem", color: "bg-blue-500/10 text-blue-600" },
  aguardando_agendamento_interno: {
    label: "Aguard. Agendamento (Encaminhamento Interno)",
    color: "bg-indigo-500/10 text-indigo-600",
  },
  apto_agendamento: { label: "Apto p/ Agendamento", color: "bg-success/10 text-success" },
  aguardando_multiprofissional: { label: "Avaliação Multiprofissional", color: "bg-purple-500/10 text-purple-600" },
  indeferido: { label: "Indeferido", color: "bg-destructive/10 text-destructive" },
  encaixado: { label: "Encaixado", color: "bg-primary/10 text-primary" },
  chamado: { label: "Chamado", color: "bg-info/10 text-info" },
  em_atendimento: { label: "Em Atendimento", color: "bg-success/10 text-success" },
  atendido: { label: "Atendido", color: "bg-muted text-muted-foreground" },
  falta: { label: "Faltou", color: "bg-destructive/10 text-destructive" },
  cancelado: { label: "Cancelado", color: "bg-muted text-muted-foreground" },
};

interface ReservaInfo {
  filaId: string;
  slot: {
    data: string;
    hora: string;
    profissionalId: string;
    profissionalNome: string;
    unidadeId: string;
    salaId?: string;
    tipo?: string;
  };
  expiresAt: number;
}

const reservasAreEqual = (current: Record<string, ReservaInfo>, next: Record<string, ReservaInfo>): boolean => {
  const currentKeys = Object.keys(current).sort();
  const nextKeys = Object.keys(next).sort();

  if (currentKeys.length !== nextKeys.length) return false;

  return currentKeys.every((key, index) => {
    if (key !== nextKeys[index]) return false;
    return JSON.stringify(current[key]) === JSON.stringify(next[key]);
  });
};

// Calculate wait time in minutes from criadoEm or horaChegada
const getWaitMinutes = (f: { criadoEm?: string; horaChegada: string }, nowMs: number): number => {
  if (f.criadoEm) {
    const entryTime = new Date(f.criadoEm).getTime();
    if (!isNaN(entryTime)) return Math.floor((nowMs - entryTime) / 60000);
  }
  const [h, m] = f.horaChegada.split(":").map(Number);
  if (!isNaN(h) && !isNaN(m)) {
    const today = new Date();
    today.setHours(h, m, 0, 0);
    return Math.max(0, Math.floor((nowMs - today.getTime()) / 60000));
  }
  return 0;
};

const getWaitColor = (minutes: number, prioridade: string): { bg: string; text: string; label: string } => {
  if (prioridade === "urgente") return { bg: "bg-destructive", text: "text-destructive-foreground", label: "Urgente" };
  if (minutes > 60) return { bg: "bg-muted", text: "text-muted-foreground", label: `${minutes}min` };
  if (minutes >= 30) return { bg: "bg-warning", text: "text-warning-foreground", label: `${minutes}min` };
  return { bg: "bg-success", text: "text-success-foreground", label: `${minutes}min` };
};

const formatWaitTime = (minutes: number): string => {
  if (minutes < 60) return `${Math.max(0, minutes)}min`;
  const totalH = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (totalH < 24) return m > 0 ? `${totalH}h ${m}min` : `${totalH}h`;
  const totalD = Math.floor(totalH / 24);
  const h = totalH % 24;
  if (totalD < 30) return h > 0 ? `${totalD} ${totalD === 1 ? "dia" : "dias"} ${h}h` : `${totalD} ${totalD === 1 ? "dia" : "dias"}`;
  const meses = Math.floor(totalD / 30);
  const d = totalD % 30;
  const mesTxt = `${meses} ${meses === 1 ? "mês" : "meses"}`;
  return d > 0 ? `${mesTxt} ${d} ${d === 1 ? "dia" : "dias"}` : mesTxt;
};

const FilaEspera: React.FC = () => {
  const { pacientes, addPaciente } = usePacientes();
  const { fila, addToFila, updateFila, removeFromFila } = useFila();
  const {
    funcionarios,
    unidades,
    logAction,
    getAvailableDates,
    getAvailableSlots,
    getDayInfoMap,
  } = useOperacional();
  const { user } = useAuth();
  const { can } = usePermissions();
  const [detalheOpen, setDetalheOpen] = useState(false);

  const pacienteMap = useMemo(() => {
    const map = new Map<string, (typeof pacientes)[0]>();
    pacientes.forEach((p) => map.set(p.id, p));
    return map;
  }, [pacientes]);

  const unitMap = useMemo(() => {
    const map = new Map<string, (typeof unidades)[0]>();
    unidades.forEach((u) => map.set(u.id, u));
    return map;
  }, [unidades]);

  const employeeMap = useMemo(() => {
    const map = new Map<string, (typeof funcionarios)[0]>();
    funcionarios.forEach((f) => map.set(f.id, f));
    return map;
  }, [funcionarios]);

  const resolveProfessionalCbo = (professionalId: string): string => {
    if (!professionalId) return "";
    const professional = employeeMap.get(professionalId);
    const custom = professional?.customData || (professional as any)?.custom_data || {};
    const value = custom.cbo_codigo;
    return value === null || value === undefined ? "" : String(value).trim().toUpperCase();
  };

  const resolvePaciente = useCallback(
    (pacienteId: string, fallbackNome?: string): string => {
      return pacienteMap.get(pacienteId)?.nome || fallbackNome || "Paciente não encontrado";
    },
    [pacienteMap],
  );

  const [detalheFila, setDetalheFila] = useState<(typeof fila)[0] | null>(null);
  const { notify } = useWebhookNotify();
  const { chamarProximoDaFila, confirmarEncaixe, expirarReserva, getNextInQueue } = useFilaAutomatica();
  const { ensurePortalAccess } = useEnsurePortalAccess();
  const canManage = can("fila", "can_edit");
  const { unidadesVisiveis, profissionaisVisiveis } = useUnidadeFilter();
  const profissionais = profissionaisVisiveis;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [filterUnidade, setFilterUnidade] = useState("all");
  const [filterProf, setFilterProf] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterEspecialidade, setFilterEspecialidade] = useState("all");
  const [sortField, setSortField] = useState<"prioridade" | "tempo" | "entrada" | "solicitacao">("prioridade");
  const [reservas, setReservas] = useState<Record<string, ReservaInfo>>({});
  const reservasProcessandoRef = useRef<Set<string>>(new Set());
  const componentMountedRef = useRef(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [now, setNow] = useState(Date.now());
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 30;

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearchQuery(searchQuery), 500);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const [absenceModalOpen, setAbsenceModalOpen] = useState(false);
  const [absenceFilaItem, setAbsenceFilaItem] = useState<(typeof fila)[0] | null>(null);
  const [absenceReason, setAbsenceReason] = useState("");
  const [absenceObs, setAbsenceObs] = useState("");
  const [absenceWantsReschedule, setAbsenceWantsReschedule] = useState(false);

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleFilaItem, setRescheduleFilaItem] = useState<(typeof fila)[0] | null>(null);
  const [rescheduleSlot, setRescheduleSlot] = useState({ data: "", hora: "", profissionalId: "", unidadeId: "" });

  const [absenceHistory, setAbsenceHistory] = useState<Record<string, { reason: string; obs: string; date: string }>>(
    {},
  );

  const [criarPaciente, setCriarPaciente] = useState(false);
  const [novoPaciente, setNovoPaciente] = useState({
    nome: "",
    cpf: "",
    cns: "",
    nomeMae: "",
    telefone: "",
    email: "",
    dataNascimento: "",
    endereco: "",
    sexo: "",
    descricaoClinica: "",
    cid: "",
  });
  const [duplicataEncontrada, setDuplicataEncontrada] = useState<(typeof pacientes)[0] | null>(null);
  const [pacienteErrors, setPacienteErrors] = useState<Record<string, string>>({});

  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importForm, setImportForm] = useState({
    nome: "",
    telefone: "",
    cpf: "",
    cns: "",
    nomeMae: "",
    email: "",
    dataNascimento: "",
    sexo: "",
    unidadeId: "",
    profissionalId: "",
    especialidadeDestino: "",
    cboDestino: "",
    tipo: "primeira_consulta",
    dataSolicitacaoOriginal: "",
    descricaoClinica: "",
    cid: "",
    observacoes: "",
    prioridade: "normal",
  });
  const [importDup, setImportDup] = useState<(typeof pacientes)[0] | null>(null);
  const [importErrors, setImportErrors] = useState<Record<string, string>>({});
  const [importSaving, setImportSaving] = useState(false);
  const [importDirecionamento, setImportDirecionamento] = useState<"profissional" | "profissao">("profissional");


  const [form, setForm] = useState({
    pacienteNome: "",
    pacienteId: "",
    unidadeId: "",
    profissionalId: "",
    setor: "",
    prioridade: "normal" as string,
    observacoes: "",
    descricaoClinica: "",
    cid: "",
    especialidadeDestino: "",
    cboDestino: "",
  });
  /** "profissional" = profissional individual | "profissao" = aberto por profissão/CBO */
  const [modoDirecionamento, setModoDirecionamento] = useState<"profissional" | "profissao">("profissional");

  useEffect(() => {
    return () => {
      componentMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const loadReservas = () => {
      const loaded: Record<string, ReservaInfo> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith("fila_reserva_")) {
          try {
            const val = JSON.parse(localStorage.getItem(key)!);
            loaded[val.filaId] = val;
          } catch {
            /* ignore */
          }
        }
      }
      setReservas((current) => (reservasAreEqual(current, loaded) ? current : loaded));
    };
    loadReservas();
    const interval = setInterval(() => {
      setNow(Date.now());
      loadReservas();
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const loadAbsenceHistory = async () => {
      const { data } = await supabase
        .from("action_logs")
        .select("entidade_id, detalhes, created_at")
        .eq("acao", "marcar_falta")
        .eq("entidade", "fila_espera")
        .order("created_at", { ascending: false })
        .limit(500);
      if (data) {
        const history: Record<string, { reason: string; obs: string; date: string }> = {};
        data.forEach((log) => {
          const d = log.detalhes as any;
          const pacienteId = d?.pacienteId;
          if (pacienteId && !history[pacienteId]) {
            history[pacienteId] = {
              reason: d?.motivo || "",
              obs: d?.observacaoFalta || "",
              date: log.created_at?.split("T")[0] || "",
            };
          }
        });
        setAbsenceHistory(history);
      }
    };
    loadAbsenceHistory();
  }, []);

  useEffect(() => {
    const processarReservasExpiradas = async () => {
      for (const reserva of Object.values(reservas)) {
        if (reserva.expiresAt > now || reservasProcessandoRef.current.has(reserva.filaId)) {
          continue;
        }

        reservasProcessandoRef.current.add(reserva.filaId);

        try {
          const filaItem = fila.find((item) => item.id === reserva.filaId && item.status === "chamado");

          if (filaItem) {
            await expirarReserva(reserva.filaId, reserva.slot, user);
          }

          localStorage.removeItem(`fila_reserva_${reserva.filaId}`);

          if (componentMountedRef.current) {
            setReservas((current) => {
              if (!current[reserva.filaId]) return current;
              const updated = { ...current };
              delete updated[reserva.filaId];
              return updated;
            });
          }
        } catch (error) {
          console.error("Erro ao processar reserva expirada:", error);
        } finally {
          reservasProcessandoRef.current.delete(reserva.filaId);
        }
      }
    };

    void processarReservasExpiradas();
  }, [now, reservas, fila, expirarReserva, user]);

  const manchesterOrder: Record<string, number> = {
    vermelho: 1,
    laranja: 2,
    amarelo: 3,
    verde: 4,
    azul: 5,
  };

  // FilaContext stores administrative priority, not the clinical triage record.
  const filaIds = useMemo(() => fila.map((f) => f.id).sort().join(","), [fila]);
  const [triageByFilaId, setTriageByFilaId] = useState<Record<string, { risco: string; tea: boolean }>>({});
  useEffect(() => {
    const ids = filaIds ? filaIds.split(",") : [];
    if (!ids.length) { setTriageByFilaId({}); return; }
    let cancelled = false;
    (async () => {
      const records: Record<string, { risco: string; tea: boolean }> = {};
      for (let i = 0; i < ids.length; i += 500) {
        const { data, error } = await supabase.from("triage_records")
          .select("agendamento_id, classificacao_risco, custom_data")
          .in("agendamento_id", ids.slice(i, i + 500));
        if (error) break;
        for (const row of data || []) {
          const custom = row.custom_data as { comorbidades?: unknown } | null;
          records[row.agendamento_id] = {
            risco: String(row.classificacao_risco || "").toLowerCase(),
            tea: hasTriageTea(custom?.comorbidades),
          };
        }
      }
      if (!cancelled) setTriageByFilaId(records);
    })();
    const visible = new Set(ids);
    const channel = supabase.channel("triage-fila-priority")
      .on("postgres_changes", { event: "*", schema: "public", table: "triage_records" }, (payload) => {
        const row = (payload.new || payload.old) as { agendamento_id?: string; classificacao_risco?: string; custom_data?: { comorbidades?: unknown } };
        if (!row.agendamento_id || !visible.has(row.agendamento_id)) return;
        setTriageByFilaId((previous) => ({ ...previous, [row.agendamento_id!]: {
          risco: String(row.classificacao_risco || "").toLowerCase(),
          tea: hasTriageTea(row.custom_data?.comorbidades),
        } }));
      }).subscribe();
    return () => { cancelled = true; void supabase.removeChannel(channel); };
  }, [filaIds]);

  const sortTimestamp = sortField === "tempo" ? now : 0;

  const profissoesAbertas = useMemo(() => {
    const destinos = new Set<string>();
    for (const item of fila) {
      if (user?.unidadeId && user?.usuario !== "admin.sms" && item.unidadeId !== user.unidadeId) continue;
      if (filterUnidade !== "all" && item.unidadeId !== filterUnidade) continue;
      if (!item.profissionalId && item.especialidadeDestino) destinos.add(item.especialidadeDestino);
    }
    return [...destinos].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [fila, user?.unidadeId, user?.usuario, filterUnidade]);

  // Reuse the authorized, locally loaded queue for filters and counters.
  const scopedFila = useMemo(() => {
    const query = debouncedSearchQuery.toLowerCase().trim();
    const cpfQuery = /^[\d.\s-]+$/.test(query) ? query.replace(/\D/g, "") : "";
    return fila
      .filter((f) => !query || resolvePaciente(f.pacienteId, f.pacienteNome).toLowerCase().includes(query) || !!cpfQuery && String(pacienteMap.get(f.pacienteId)?.cpf || "").replace(/\D/g, "").includes(cpfQuery))
      .filter((f) => !(user?.unidadeId && user?.usuario !== "admin.sms") || f.unidadeId === user?.unidadeId)
      .filter((f) => filterUnidade === "all" || f.unidadeId === filterUnidade)
      .filter((f) => filterProf === "all" || f.profissionalId === filterProf)
      .filter((f) => filterEspecialidade === "all" || (!f.profissionalId && !!f.especialidadeDestino
        && (filterEspecialidade === "open" || f.especialidadeDestino === filterEspecialidade)));
  }, [fila, debouncedSearchQuery, resolvePaciente, pacienteMap, user?.unidadeId, user?.usuario, filterUnidade, filterProf, filterEspecialidade]);

  const filteredFila = useMemo(() => {
    const keys = new Map(scopedFila.map((f) => {
      const patient = pacienteMap.get(f.pacienteId);
      const priority = legalPriorityKey(patient, triageByFilaId[f.id]?.tea);
      // Keep an explicitly registered queue priority when the patient record is incomplete.
      if (priority.tier === 3 && ["gestante", "idoso", "pcd", "crianca"].includes(f.prioridade)) priority.tier = 2;
      return [f.id, { priority, risk: manchesterOrder[triageByFilaId[f.id]?.risco] ?? 6 }] as const;
    }));

    return scopedFila.filter((f) => filterStatus === "all" || f.status === filterStatus)
      .sort((a, b) => {
        // Keep patients awaiting a call above the other states in every sort mode.
        // Within each group, preserve the selected clinical/time ordering below.
        const waitingOrder = Number(b.status === "aguardando") - Number(a.status === "aguardando");
        if (waitingOrder) return waitingOrder;
        if (sortField === "prioridade") {
          const aKey = keys.get(a.id);
          const bKey = keys.get(b.id);
          if (aKey && bKey) {
            const order = compareClinicalAndLegalPriority(aKey.risk, aKey.priority, bKey.risk, bKey.priority);
            if (order) return order;
          }
          // Same clinical and legal priority: first arrival first.
          return (a.horaChegada || a.criadoEm).localeCompare(b.horaChegada || b.criadoEm);
        }
        if (sortField === "tempo") {
          const aMin = getWaitMinutes(a, sortTimestamp);
          const bMin = getWaitMinutes(b, sortTimestamp);
          return bMin - aMin;
        }
        if (sortField === "solicitacao") {
          if (a.dataSolicitacaoOriginal && b.dataSolicitacaoOriginal)
            return a.dataSolicitacaoOriginal.localeCompare(b.dataSolicitacaoOriginal);
          if (a.dataSolicitacaoOriginal) return -1;
          if (b.dataSolicitacaoOriginal) return 1;
          return (a.criadoEm || a.horaChegada).localeCompare(b.criadoEm || b.horaChegada);
        }
        return (a.criadoEm || a.horaChegada).localeCompare(b.criadoEm || b.horaChegada);
      });
  }, [scopedFila, pacienteMap, triageByFilaId, filterStatus, sortField, sortTimestamp]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of scopedFila) counts[item.status] = (counts[item.status] || 0) + 1;
    return counts;
  }, [scopedFila]);

  const advancedFilterCount = [filterUnidade, filterProf, filterEspecialidade, filterStatus].filter(value => value !== "all").length + Number(sortField !== "prioridade");
  const activeFilterCount = [filterUnidade, filterProf, filterEspecialidade, filterStatus]
    .filter((value) => value !== "all").length + Number(!!searchQuery.trim()) + Number(sortField !== "prioridade");
  const clearFilters = () => {
    setFilterUnidade("all");
    setFilterProf("all");
    setFilterEspecialidade("all");
    setFilterStatus("all");
    setSortField("prioridade");
    setSearchQuery("");
    setDebouncedSearchQuery("");
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filteredFila.length / PAGE_SIZE));
  const pageStart = (page - 1) * PAGE_SIZE;

  const paginatedFila = useMemo(() => filteredFila.slice(pageStart, pageStart + PAGE_SIZE), [filteredFila, pageStart]);
  const [absenceBlocks, setAbsenceBlocks] = useState<Record<string, boolean>>({});
  const visiblePatientIds = useMemo(() => [...new Set(paginatedFila.map(f => f.pacienteId).filter(Boolean))].sort().join(","), [paginatedFila]);
  useEffect(() => {
    if (!visiblePatientIds) { setAbsenceBlocks({}); return; }
    let cancelled = false;
    const ids = visiblePatientIds.split(",");
    void (async () => {
      const [patients, statuses] = await Promise.all([
        supabase.from("pacientes").select("id,is_tfd,possui_ordem_judicial,custom_data,status_falta").in("id", ids),
        supabase.from("paciente_profissional_status").select("paciente_id,profissional_id,status_falta").in("paciente_id", ids).eq("status_falta", "BLOQUEADO"),
      ]);
      if (cancelled) return;
      if (patients.error || statuses.error) { setAbsenceBlocks({}); return; }
      const result: Record<string, boolean> = {};
      for (const patient of patients.data || []) {
        if (!isPacienteIsentoBloqueio(patient as any))
          result[patient.id] = patient.status_falta === "BLOQUEADO" || !!statuses.data?.some(s => s.paciente_id === patient.id);
      }
      setAbsenceBlocks(result);
    })();
    return () => { cancelled = true; };
  }, [visiblePatientIds]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearchQuery, filterUnidade, filterProf, filterStatus, filterEspecialidade, sortField]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const openNew = () => {
    setEditId(null);
    setForm({
      pacienteNome: "",
      pacienteId: "",
      unidadeId: "",
      profissionalId: "",
      setor: "",
      prioridade: "normal",
      observacoes: "",
      descricaoClinica: "",
      cid: "",
      especialidadeDestino: "",
    cboDestino: "",
    });
    setModoDirecionamento("profissional");
    setCriarPaciente(false);
    setNovoPaciente({
      nome: "",
      cpf: "",
      cns: "",
      nomeMae: "",
      telefone: "",
      email: "",
      dataNascimento: "",
      endereco: "",
      sexo: "",
      descricaoClinica: "",
      cid: "",
    });
    setDuplicataEncontrada(null);
    setPacienteErrors({});
    setDialogOpen(true);
  };

  const openEdit = (f: (typeof fila)[0]) => {
    setEditId(f.id);
    setForm({
      pacienteNome: f.pacienteNome,
      pacienteId: f.pacienteId,
      unidadeId: f.unidadeId,
      profissionalId: f.profissionalId || "",
      setor: f.setor,
      prioridade: f.prioridade,
      observacoes: f.observacoes || "",
      descricaoClinica: f.descricaoClinica || "",
      cid: f.cid || "",
      especialidadeDestino: (f as any).especialidadeDestino || "",
      cboDestino: String(f.customData?.cbo_destino || ""),
    });
    setModoDirecionamento(
      !f.profissionalId && (f as any).especialidadeDestino ? "profissao" : "profissional",
    );
    setCriarPaciente(false);
    setDuplicataEncontrada(null);
    setPacienteErrors({});
    setDialogOpen(true);
  };

  const checkDuplicidade = async (dados: { nome: string; dataNascimento: string; cpf?: string; cns?: string }) => {
    return await checkPatientDuplicity(dados);
  };

  const handleCriarPacienteEAdicionarFila = async () => {
    const newErrors: Record<string, string> = {};
    if (!novoPaciente.nome?.trim()) newErrors.nome = "Nome é obrigatório";
    const cpfError = patientCpfError(novoPaciente.cpf);
    if (cpfError) newErrors.cpf = cpfError;
    if (!novoPaciente.nomeMae?.trim()) newErrors.nomeMae = "Nome da mãe é obrigatório";
    if (!novoPaciente.dataNascimento) newErrors.dataNascimento = "Data de nascimento é obrigatória";
    // CNS opcional; se preenchido, exige 15 dígitos.
    if (String(novoPaciente.cns || "").replace(/\D/g, "").length && String(novoPaciente.cns || "").replace(/\D/g, "").length !== 15) newErrors.cns = "CNS deve conter 15 dígitos";
    if (!novoPaciente.telefone?.trim()) newErrors.telefone = "Telefone é obrigatório";
    if (!novoPaciente.sexo) newErrors.sexo = "Sexo é obrigatório";

    const err = validatePacienteFields({
      nome: novoPaciente.nome,
      telefone: novoPaciente.telefone,
      email: novoPaciente.email,
    });

    if (err || Object.keys(newErrors).length > 0) {
      if (err) {
        if (err.includes("Nome")) newErrors.nome = err;
        else if (err.includes("Telefone") || err.includes("telefone")) newErrors.telefone = err;
        else if (err.includes("mail")) newErrors.email = err;
      }
      setPacienteErrors(newErrors);
      const firstError = Object.values(newErrors)[0];
      toast.error(firstError);
      return;
    }
    setPacienteErrors({});
    const duplicity = await checkDuplicidade(novoPaciente);
    if (duplicity.isDuplicate) {
      toast.error(duplicity.message);
      if (duplicity.existingPatient) {
        setDuplicataEncontrada({
          id: duplicity.existingPatient.id,
          nome: duplicity.existingPatient.nome,
        } as any);
      }
      return;
    }
    const pacienteId = `p${Date.now()}`;
    try {
      await addPaciente({
        id: pacienteId,
        nome: novoPaciente.nome,
        cpf: (novoPaciente.cpf || "").replace(/\D/g, ""),
        cns: (novoPaciente.cns || "").replace(/\D/g, "").slice(0, 15),
        nomeMae: novoPaciente.nomeMae || "",
        telefone: novoPaciente.telefone,
        email: novoPaciente.email,
        dataNascimento: novoPaciente.dataNascimento,
        endereco: novoPaciente.endereco,
        observacoes: "",
        descricaoClinica: novoPaciente.descricaoClinica || "",
        cid: novoPaciente.cid || "",
        criadoEm: new Date().toISOString(),
        custom_data: { sexo: novoPaciente.sexo },
      });
      await logAction({
        acao: "criar",
        entidade: "paciente",
        entidadeId: pacienteId,
        detalhes: { nome: novoPaciente.nome, origem: "fila_espera" },
        user,
      });
      setForm((prev) => ({ ...prev, pacienteNome: novoPaciente.nome, pacienteId }));
      setCriarPaciente(false);
      toast.success(`Paciente ${novoPaciente.nome} cadastrado!`);
      await addToFilaWithPatient(pacienteId, novoPaciente.nome, novoPaciente.telefone, novoPaciente.email);
    } catch {
      toast.error("Erro ao cadastrar paciente.");
    }
  };

  const usarPacienteExistente = (p: (typeof pacientes)[0]) => {
    setForm((prev) => ({ ...prev, pacienteNome: p.nome, pacienteId: p.id }));
    setCriarPaciente(false);
    setDuplicataEncontrada(null);
    toast.info(`Paciente ${p.nome} selecionado.`);
  };

  const addToFilaWithPatient = async (pacienteId: string, pacienteNome: string, telefone: string, email: string) => {
    if (!form.unidadeId) {
      toast.error("Selecione a unidade antes de adicionar.");
      return;
    }
    const newId = `f${Date.now()}`;
    const destinationCbo = form.cboDestino;
    await addToFila({
      id: newId,
      pacienteId,
      pacienteNome,
      unidadeId: form.unidadeId,
      profissionalId: modoDirecionamento === "profissao" ? "" : form.profissionalId,
      especialidadeDestino: modoDirecionamento === "profissao" ? form.especialidadeDestino : "",
      customData: destinationCbo ? { cbo_destino: destinationCbo } : {},
      setor: form.setor,
      prioridade: form.prioridade as any,
      status: "aguardando",
      posicao: fila.length + 1,
      horaChegada: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      criadoPor: user?.id || "sistema",
      observacoes: form.observacoes,
      descricaoClinica: form.descricaoClinica,
      cid: form.cid,
    });
    const unidade = unitMap.get(form.unidadeId);
    const prof = form.profissionalId ? employeeMap.get(form.profissionalId) : null;
    ensurePortalAccess({
      pacienteId,
      contexto: "fila",
      unidade: unidade?.nome || "",
      profissional: prof?.nome || "",
      posicaoFila: fila.length + 1,
    })
      .then((result) => {
        if (result.created)
          toast.info(`Acesso ao portal criado para ${pacienteNome}. ${result.emailSent ? "E-mail enviado." : ""}`);
      })
      .catch(() => {});
    await notify({
      evento: "fila_entrada",
      paciente_nome: pacienteNome,
      telefone,
      email,
      data_consulta: new Date().toISOString().split("T")[0],
      hora_consulta: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      unidade: unidade?.nome || "",
      profissional: prof?.nome || "",
      tipo_atendimento: "Fila de Espera",
      status_agendamento: "aguardando",
      id_agendamento: "",
    });
    await logAction({
      acao: "criar",
      entidade: "fila_espera",
      entidadeId: newId,
      detalhes: {
        pacienteNome,
        unidade: unidade?.nome,
        descricaoClinica: form.descricaoClinica || undefined,
        cid: form.cid || undefined,
      },
      user,
      modulo: "fila_espera",
    });
    toast.success("Paciente adicionado à fila!");
    setDialogOpen(false);
  };

  const handleSave = async () => {
    if (!form.pacienteNome || !form.unidadeId) {
      toast.error("Informe o paciente e a unidade.");
      return;
    }
    if (modoDirecionamento === "profissao" && !form.especialidadeDestino) {
      toast.error("Selecione a profissão/CBO ou escolha um profissional específico.");
      return;
    }
    if (editId) {
      const currentFilaRow = fila.find((row) => row.id === editId);
      const destinationCbo = form.cboDestino;
      const customData = { ...(currentFilaRow?.customData || {}) };
      if (destinationCbo) customData.cbo_destino = destinationCbo;
      else delete customData.cbo_destino;
      const { cboDestino: _cboDestino, ...formData } = form;
      await updateFila(editId, {
        ...formData,
        prioridade: form.prioridade as any,
        profissionalId: modoDirecionamento === "profissao" ? "" : form.profissionalId,
        especialidadeDestino: modoDirecionamento === "profissao" ? form.especialidadeDestino : "",
        customData,
      });
      toast.success("Registro atualizado!");
      setDialogOpen(false);
    } else {
      const pac = pacienteMap.get(form.pacienteId);
      await addToFilaWithPatient(form.pacienteId, form.pacienteNome, pac?.telefone || "", pac?.email || "");
    }
  };

  const checkImportDuplicidade = async (dados: typeof importForm) => {
    return await checkPatientDuplicity({
      nome: dados.nome,
      dataNascimento: dados.dataNascimento,
      cpf: dados.cpf,
      cns: dados.cns,
    });
  };

  const handleImportSave = async (existingPatient?: (typeof pacientes)[0]) => {
    if (!importForm.nome.trim() && !existingPatient) {
      toast.error("Informe o nome do paciente.");
      return;
    }
    if (!importForm.sexo && !existingPatient) {
      toast.error("Sexo é obrigatório.");
      return;
    }
    if (!importForm.unidadeId) {
      toast.error("Selecione a unidade.");
      return;
    }
    if (!importForm.dataSolicitacaoOriginal) {
      toast.error("Informe a data de solicitação original.");
      return;
    }
    setImportSaving(true);
    try {
      let pacienteId: string;
      let pacienteNome: string;
      let telefone: string;
      let email: string;
      if (existingPatient) {
        pacienteId = existingPatient.id;
        pacienteNome = existingPatient.nome;
        telefone = existingPatient.telefone;
        email = existingPatient.email;
      } else {
        const cpfError = patientCpfError(importForm.cpf);
        if (cpfError) {
          setImportErrors({ cpf: cpfError });
          toast.error(cpfError);
          return;
        }
        const duplicity = await checkImportDuplicidade(importForm);
        if (duplicity.isDuplicate && !importDup) {
          setImportDup({
            id: duplicity.existingPatient!.id,
            nome: duplicity.existingPatient!.nome,
          } as any);
          setImportSaving(false);
          return;
        }
        const err = validatePacienteFields({
          nome: importForm.nome,
          telefone: importForm.telefone,
          email: importForm.email,
        });
        if (err) {
          const newErrors: Record<string, string> = {};
          if (err.includes("Nome")) newErrors.nome = err;
          else if (err.includes("Telefone") || err.includes("telefone")) newErrors.telefone = err;
          else if (err.includes("mail")) newErrors.email = err;
          setImportErrors(newErrors);
          toast.error(err);
          setImportSaving(false);
          return;
        }
        pacienteId = `p${Date.now()}`;
        pacienteNome = importForm.nome;
        telefone = importForm.telefone;
        email = importForm.email;
        await addPaciente({
          id: pacienteId,
          nome: importForm.nome,
          cpf: (importForm.cpf || "").replace(/\D/g, ""),
          cns: (importForm.cns || "").replace(/\D/g, "").slice(0, 15),
          nomeMae: (importForm as any).nomeMae || "",
          telefone: importForm.telefone,
          email: importForm.email,
          dataNascimento: importForm.dataNascimento,
          endereco: "",
          observacoes: importForm.observacoes,
          descricaoClinica: importForm.descricaoClinica || "",
          cid: importForm.cid || "",
          criadoEm: new Date().toISOString(),
          custom_data: { sexo: importForm.sexo },
        });
        await logAction({
          acao: "criar",
          entidade: "paciente",
          entidadeId: pacienteId,
          detalhes: {
            nome: importForm.nome,
            origem: "demanda_reprimida",
            dataSolicitacaoOriginal: importForm.dataSolicitacaoOriginal,
          },
          user,
        });
      }
      let sortableDate = importForm.dataSolicitacaoOriginal;
      const parts = sortableDate.split("/");
      if (parts.length === 3 && parts[0].length <= 2) {
        sortableDate = `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
      }
      const newId = `f${Date.now()}`;
      const destinationCbo = importForm.cboDestino;
      await addToFila({
        id: newId,
        pacienteId,
        pacienteNome,
        unidadeId: importForm.unidadeId,
        profissionalId: importDirecionamento === "profissao" ? "" : importForm.profissionalId,
        especialidadeDestino:
          importDirecionamento === "profissao" ? importForm.especialidadeDestino : "",
        customData: destinationCbo ? { cbo_destino: destinationCbo } : {},
        setor: "",
        prioridade: importForm.prioridade as any,
        status: "aguardando",
        posicao: fila.length + 1,
        horaChegada: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
        criadoPor: user?.id || "sistema",
        observacoes: importForm.observacoes,
        descricaoClinica: importForm.descricaoClinica,
        cid: importForm.cid,
        dataSolicitacaoOriginal: sortableDate,
        origemCadastro: "demanda_reprimida",
      });
      const unidade = unitMap.get(importForm.unidadeId);
      const prof = importForm.profissionalId ? employeeMap.get(importForm.profissionalId) : null;
      ensurePortalAccess({
        pacienteId,
        contexto: "fila",
        unidade: unidade?.nome || "",
        profissional: prof?.nome || "",
        posicaoFila: fila.length + 1,
      }).catch(() => {});
      if (email) {
        await notify({
          evento: "fila_entrada",
          paciente_nome: pacienteNome,
          telefone,
          email,
          data_consulta: new Date().toISOString().split("T")[0],
          hora_consulta: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
          unidade: unidade?.nome || "",
          profissional: prof?.nome || "",
          tipo_atendimento: importForm.tipo === "retorno" ? "Retorno" : "Primeira Consulta",
          status_agendamento: "aguardando",
          id_agendamento: "",
        });
      }
      await logAction({
        acao: "criar",
        entidade: "fila_espera",
        entidadeId: newId,
        detalhes: {
          pacienteNome,
          unidade: unidade?.nome,
          profissional: prof?.nome,
          origemCadastro: "demanda_reprimida",
          dataSolicitacaoOriginal: sortableDate,
          descricaoClinica: importForm.descricaoClinica || undefined,
          cid: importForm.cid || undefined,
        },
        user,
        modulo: "fila_espera",
      });
      toast.success(`${pacienteNome} importado da lista antiga para a fila!`);
      setImportDialogOpen(false);
      setImportDup(null);
      setImportErrors({});
    } catch {
      toast.error("Erro ao importar paciente.");
    } finally {
      setImportSaving(false);
    }
  };

  const getReservaTimeLeft = (filaId: string) => {
    const r = reservas[filaId];
    if (!r) return null;
    const remaining = Math.max(0, r.expiresAt - now);
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    return { minutes, seconds, slot: r.slot, expired: remaining <= 0 };
  };

  const [manualCallDialog, setManualCallDialog] = useState(false);
  const [manualSlot, setManualSlot] = useState({ data: "", hora: "", profissionalId: "", unidadeId: "" });

  const manualCallDates = useMemo(() => {
    if (!manualCallDialog || !manualSlot.profissionalId || !manualSlot.unidadeId) return [];
    return getAvailableDates(manualSlot.profissionalId, manualSlot.unidadeId, false);
  }, [manualCallDialog, manualSlot.profissionalId, manualSlot.unidadeId, getAvailableDates]);

  const manualCallDayInfoMap = useMemo(() => {
    if (!manualCallDialog || !manualSlot.profissionalId || !manualSlot.unidadeId) return {};
    return getDayInfoMap(manualSlot.profissionalId, manualSlot.unidadeId, false);
  }, [manualCallDialog, manualSlot.profissionalId, manualSlot.unidadeId, getDayInfoMap]);

  const manualNextQueue = useMemo(() => {
    if (!manualCallDialog || !manualSlot.profissionalId || !manualSlot.unidadeId) return [];
    return getNextInQueue(manualSlot.profissionalId, manualSlot.unidadeId);
  }, [manualCallDialog, manualSlot.profissionalId, manualSlot.unidadeId, getNextInQueue]);

  const handleManualCall = async () => {
    if (!manualSlot.hora || !manualSlot.profissionalId || !manualSlot.unidadeId) {
      toast.error("Preencha todos os campos.");
      return;
    }
    const prof = employeeMap.get(manualSlot.profissionalId);
    await chamarProximoDaFila(
      {
        data: manualSlot.data,
        hora: manualSlot.hora,
        profissionalId: manualSlot.profissionalId,
        profissionalNome: prof?.nome || "",
        unidadeId: manualSlot.unidadeId,
      },
      user,
    );
    setManualCallDialog(false);
  };

  const openAbsenceModal = (f: (typeof fila)[0]) => {
    setAbsenceFilaItem(f);
    setAbsenceReason("");
    setAbsenceObs("");
    setAbsenceWantsReschedule(false);
    setAbsenceModalOpen(true);
  };

  const handleAbsenceConfirm = async () => {
    if (!absenceFilaItem) return;
    if (!absenceReason) {
      toast.error("Selecione o motivo da falta.");
      return;
    }
    await updateFila(absenceFilaItem.id, { status: "falta" });
    await logAction({
      acao: "marcar_falta",
      entidade: "fila_espera",
      entidadeId: absenceFilaItem.id,
      detalhes: {
        pacienteNome: absenceFilaItem.pacienteNome,
        pacienteId: absenceFilaItem.pacienteId,
        motivo: absenceReason,
        observacaoFalta: absenceObs,
      },
      user,
      modulo: "fila_espera",
    });
    setAbsenceHistory((prev) => ({
      ...prev,
      [absenceFilaItem.pacienteId]: {
        reason: ABSENCE_REASONS.find((r) => r.value === absenceReason)?.label || absenceReason,
        obs: absenceObs,
        date: new Date().toISOString().split("T")[0],
      },
    }));
    toast.success("Falta registrada.");
    setAbsenceModalOpen(false);
    if (absenceWantsReschedule) openRescheduleModal(absenceFilaItem);
  };

  const openRescheduleModal = (f: (typeof fila)[0]) => {
    setRescheduleFilaItem(f);
    setRescheduleSlot({ data: "", hora: "", profissionalId: f.profissionalId || "", unidadeId: f.unidadeId || "" });
    setRescheduleOpen(true);
  };

  const rescheduleDates = useMemo(() => {
    if (!rescheduleOpen || !rescheduleSlot.profissionalId || !rescheduleSlot.unidadeId) return [];
    return getAvailableDates(rescheduleSlot.profissionalId, rescheduleSlot.unidadeId, false);
  }, [rescheduleOpen, rescheduleSlot.profissionalId, rescheduleSlot.unidadeId, getAvailableDates]);

  const rescheduleDayInfoMap = useMemo(() => {
    if (!rescheduleOpen || !rescheduleSlot.profissionalId || !rescheduleSlot.unidadeId) return {};
    return getDayInfoMap(rescheduleSlot.profissionalId, rescheduleSlot.unidadeId, false);
  }, [rescheduleOpen, rescheduleSlot.profissionalId, rescheduleSlot.unidadeId, getDayInfoMap]);

  const handleRescheduleConfirm = async () => {
    if (
      !rescheduleFilaItem ||
      !rescheduleSlot.data ||
      !rescheduleSlot.hora ||
      !rescheduleSlot.profissionalId ||
      !rescheduleSlot.unidadeId
    ) {
      toast.error("Selecione data e horário disponíveis.");
      return;
    }
    if (rescheduleFilaItem.customData?.origem_fluxo === 'abandono_ciclo' &&
        (rescheduleFilaItem.unidadeId !== rescheduleSlot.unidadeId || !filaEntryMatchesProfession(rescheduleFilaItem, rescheduleSlot.profissionalId, employeeMap.get(rescheduleSlot.profissionalId)?.profissao, String(employeeMap.get(rescheduleSlot.profissionalId)?.customData?.cbo_codigo || '')))) {
      toast.error('Este paciente deve ser agendado na unidade e especialidade do ciclo de origem.');
      return;
    }
    let carenessOverrideReason = '';
    let absenceOverrideReason = '';
    try {
      const blocked = await checkQueueAbsenceBlock(rescheduleFilaItem.pacienteId, rescheduleSlot.profissionalId);
      if (blocked) {
        if (!(user?.usuario === 'admin.sms' || (user?.role === 'master' && user.unidadeId === rescheduleSlot.unidadeId))) {
          toast.error(ABSENCE_BLOCK_MESSAGE);
          return;
        }
        const reason = requestAbsenceException();
        if (reason === null) return;
        absenceOverrideReason = reason;
      }
      const carencia = await checkPatientProfessionCareness({
        patientId: rescheduleFilaItem.pacienteId,
        professionalId: rescheduleSlot.profissionalId,
        unitId: rescheduleSlot.unidadeId,
      });
      if (carencia.blocked) {
        if (user?.role !== 'master') {
          toast.error(carenessMessage(carencia));
          return;
        }
        const reason = requestCarenessException(carencia);
        if (reason === null) return;
        carenessOverrideReason = reason;
      }
    } catch (error) {
      toast.error((error as Error).message);
      return;
    }
    const { data: checkResult } = await supabase.rpc("check_slot_availability", {
      p_profissional_id: rescheduleSlot.profissionalId,
      p_unidade_id: rescheduleSlot.unidadeId,
      p_data: rescheduleSlot.data,
      p_hora: rescheduleSlot.hora,
    });
    const result = checkResult as any;
    if (!result?.available) {
      const reasons: Record<string, string> = {
        date_blocked: "Esta data está bloqueada.",
        no_availability: "Sem disponibilidade configurada.",
        day_full: "Vagas esgotadas para esta data.",
        hour_full: "Vagas esgotadas para este horário.",
      };
      toast.error(reasons[result?.reason] || "Horário indisponível.");
      return;
    }
    const prof = employeeMap.get(rescheduleSlot.profissionalId);
    const pac = pacienteMap.get(rescheduleFilaItem.pacienteId);
    const agId = `ag${Date.now()}`;
    const appointmentPayload = {
      id: agId,
      paciente_id: rescheduleFilaItem.pacienteId,
      paciente_nome: rescheduleFilaItem.pacienteNome,
      profissional_id: rescheduleSlot.profissionalId,
      profissional_nome: prof?.nome || "",
      unidade_id: rescheduleSlot.unidadeId,
      data: rescheduleSlot.data,
      hora: rescheduleSlot.hora,
      tipo: "Consulta",
      status: "pendente",
      criado_por: user?.id || "sistema",
      origem: "fila_espera",
      sala_id: "",
      setor_id: "",
      observacoes: `Reagendamento da fila de espera`,
      prioridade_perfil: rescheduleFilaItem.prioridade || "normal",
    };
    try {
      if (carenessOverrideReason || absenceOverrideReason) {
        await createPolicyExceptionAppointment(appointmentPayload, queueOverrideReason(absenceOverrideReason, carenessOverrideReason), !!carenessOverrideReason);
      } else {
        const { error } = await supabase.from("agendamentos").insert(appointmentPayload);
        if (error) throw error;
      }
    } catch (error) {
      toast.error("Não foi possível criar o agendamento. O paciente permanece na fila.");
      return;
    }
    await updateFila(rescheduleFilaItem.id, { status: "encaixado" });
    await logAction({
      acao: "reagendar",
      entidade: "fila_espera",
      entidadeId: rescheduleFilaItem.id,
      detalhes: {
        pacienteNome: rescheduleFilaItem.pacienteNome,
        novaData: rescheduleSlot.data,
        novaHora: rescheduleSlot.hora,
        profissional: prof?.nome,
        agendamentoId: agId,
        ...((carenessOverrideReason || absenceOverrideReason) ? { motivo_alteracao: queueOverrideReason(absenceOverrideReason, carenessOverrideReason) } : {}),
      },
      user,
      modulo: "fila_espera",
    });
    const unidade = unitMap.get(rescheduleSlot.unidadeId);
    await notify({
      evento: "reagendamento",
      paciente_nome: rescheduleFilaItem.pacienteNome,
      telefone: pac?.telefone || "",
      email: pac?.email || "",
      data_consulta: rescheduleSlot.data,
      hora_consulta: rescheduleSlot.hora,
      unidade: unidade?.nome || "",
      profissional: prof?.nome || "",
      tipo_atendimento: "Reagendamento",
      status_agendamento: "pendente",
      id_agendamento: agId,
    });
    toast.success(`Reagendamento criado para ${rescheduleSlot.data} às ${rescheduleSlot.hora}!`);
    setRescheduleOpen(false);
  };

  const matchingPacientes = useMemo(() => {
    const query = form.pacienteNome.trim().toLowerCase();
    if (query.length < 2 || form.pacienteId) return [];

    return pacientes.filter((paciente) => paciente.nome.toLowerCase().includes(query)).slice(0, 5);
  }, [pacientes, form.pacienteNome, form.pacienteId]);

  // Refs para handlers estáveis passados ao FilaEsperaItemRow memoizado.
  const confirmarEncaixeRef = useRef(confirmarEncaixe);
  const expirarReservaRef = useRef(expirarReserva);
  const updateFilaRef = useRef(updateFila);
  const removeFromFilaRef = useRef(removeFromFila);
  const notifyRef = useRef(notify);
  const openAbsenceModalRef = useRef(openAbsenceModal);
  const openRescheduleModalRef = useRef(openRescheduleModal);
  const openEditRef = useRef(openEdit);
  const pacienteMapRef = useRef(pacienteMap);
  const unitMapRef = useRef(unitMap);
  const employeeMapRef = useRef(employeeMap);
  confirmarEncaixeRef.current = confirmarEncaixe;
  expirarReservaRef.current = expirarReserva;
  updateFilaRef.current = updateFila;
  removeFromFilaRef.current = removeFromFila;
  notifyRef.current = notify;
  openAbsenceModalRef.current = openAbsenceModal;
  openRescheduleModalRef.current = openRescheduleModal;
  openEditRef.current = openEdit;
  pacienteMapRef.current = pacienteMap;
  unitMapRef.current = unitMap;
  employeeMapRef.current = employeeMap;

  const stableConfirmarEncaixe = useCallback(
    (f: any, slot: any) => confirmarEncaixeRef.current(f.id, slot, user),
    [user],
  );
  const stableExpirarReserva = useCallback(
    (f: any, slot: any) => expirarReservaRef.current(f.id, slot, user),
    [user],
  );
  const chamadasEmAndamento = useRef(new Set<string>());
  const stableChamar = useCallback(async (f: any) => {
    if (chamadasEmAndamento.current.has(f.id)) return;
    chamadasEmAndamento.current.add(f.id);
    try {
    await updateFilaRef.current(f.id, {
      status: "chamado",
      horaChamada: new Date().toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    }, true);
    const pac = pacienteMapRef.current.get(f.pacienteId);
    const unidadeN = unitMapRef.current.get(f.unidadeId);
    const prof = f.profissionalId ? employeeMapRef.current.get(f.profissionalId) : null;
    const result = await notifyRef.current({
      evento: "fila_chamada",
      paciente_nome: f.pacienteNome,
      telefone: pac?.telefone || "",
      email: pac?.email || "",
      data_consulta: new Date().toISOString().split("T")[0],
      hora_consulta: new Date().toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      unidade: unidadeN?.nome || "",
      profissional: prof?.nome || "",
      tipo_atendimento: "Chamada da Fila",
      status_agendamento: "chamado",
      id_agendamento: "",
    });
    if (result.success) toast.info("Chamada registrada e notificação enviada.");
    else toast.warning("Chamada registrada na fila, mas a notificação não foi confirmada.");
    } catch (error) {
      toast.error("Não foi possível concluir a chamada: " + ((error as Error)?.message || "tente novamente"));
    } finally { chamadasEmAndamento.current.delete(f.id); }
  }, []);
  const stableIniciar = useCallback(
    (f: any) => updateFilaRef.current(f.id, { status: "em_atendimento" }),
    [],
  );
  const stableFinalizar = useCallback(
    (f: any) => updateFilaRef.current(f.id, { status: "atendido" }),
    [],
  );
  const stableMarcarFalta = useCallback((f: any) => openAbsenceModalRef.current(f), []);
  const stableReagendar = useCallback((f: any) => openRescheduleModalRef.current(f), []);
  const stableDetalhes = useCallback((f: any) => {
    setDetalheFila(f);
    setDetalheOpen(true);
  }, []);
  const stableEditar = useCallback((f: any) => openEditRef.current(f), []);
  const stableRemover = useCallback(async (f: any) => {
    await removeFromFilaRef.current(f.id);
    toast.success("Removido da fila!");
  }, []);


  return (
    <div className="clinical-hub operational-compact space-y-2 min-w-0">
      <header className="clinical-hub-hero flex flex-wrap items-center gap-2">
        <span className="clinical-patient-avatar flex items-center justify-center shrink-0" aria-hidden="true"><Users className="w-5 h-5" /></span>
        <div className="flex-1 min-w-[9rem]">
          <h1 className="clinical-hub-name text-xl font-bold font-display">Fila de Espera</h1>
          <p className="clinical-patient-sub text-xs">Demanda, oferta de vagas e acompanhamento da fila.</p>
        </div>
        <div className="flex gap-1.5 flex-wrap sm:justify-end">
          {canManage && (
            <>
              <Button
                type="button"
                variant="outline"
                className="clinical-hub-new h-8 text-xs"
                onClick={() => {
                  setImportForm({
                    nome: "",
                    telefone: "",
                    cpf: "",
                    cns: "",
                    nomeMae: "",
                    email: "",
                    dataNascimento: "",
                    sexo: "",
                    unidadeId: "",
                    profissionalId: "",
                    especialidadeDestino: "",
    cboDestino: "",
                    tipo: "primeira_consulta",
                    dataSolicitacaoOriginal: "",
                    descricaoClinica: "",
                    cid: "",
                    observacoes: "",
                    prioridade: "normal",
                  } as any);
                  setImportDirecionamento("profissional");
                  setImportDup(null);
                  setImportErrors({});
                  setImportDialogOpen(true);
                }}
              >
                <FileUp className="w-4 h-4 mr-2" />
                Importar Lista Antiga
              </Button>
              <Button
                type="button"
                variant="outline"
                className="clinical-hub-new h-8 text-xs"
                onClick={() => {
                  setManualSlot({ data: "", hora: "", profissionalId: "", unidadeId: "" });
                  setManualCallDialog(true);
                }}
              >
                <ArrowRight className="w-4 h-4 mr-2" />
                Ofertar próxima vaga
              </Button>
              <Button type="button" onClick={openNew} className="clinical-hub-new h-8 text-xs font-semibold">
                <UserPlus className="w-4 h-4 mr-2" />
                Adicionar à Fila
              </Button>
            </>
          )}
        </div>
      </header>

      <section aria-label="Indicadores da fila" className="clinical-premium flex flex-wrap items-center gap-1 p-1">
        {[
          { status: "all", label: "Todos", count: scopedFila.length },
          { status: "aguardando", label: "Aguardando", count: statusCounts.aguardando || 0 },
          { status: "chamado", label: "Chamados", count: statusCounts.chamado || 0 },
          { status: "em_atendimento", label: "Em atendimento", count: statusCounts.em_atendimento || 0 },
        ].map((item) => (
          <button key={item.status} type="button" aria-pressed={filterStatus === item.status}
            onClick={() => setFilterStatus(item.status)}
            className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs min-w-[7rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              filterStatus === item.status && "bg-primary/10 text-primary font-semibold")}>
            <span>{item.label}:</span>
            <strong className="tabular-nums">{item.count}</strong>
          </button>
        ))}
      </section>

      <section aria-label="Filtros da fila" className="clinical-premium p-2 space-y-2">
      <div className="relative">
        <Search className="absolute z-10 pointer-events-none left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Pesquisar paciente por nome ou CPF..."
          aria-label="Pesquisar paciente por nome ou CPF"
          className="pl-9 bg-background backdrop-blur-none placeholder:text-muted-foreground"
        />
      </div>
      <details>
        <summary className="cursor-pointer text-xs font-semibold text-primary py-1">Filtros Avançados ({advancedFilterCount} ativos)</summary>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] items-end gap-3">
        <div className="space-y-1 min-w-0"><Label htmlFor="fila-unidade" className="text-xs font-semibold clinical-field-label">Unidade de saúde</Label>
        <Select value={filterUnidade} onValueChange={setFilterUnidade}>
          <SelectTrigger id="fila-unidade" className="min-w-0 text-left text-foreground [&>span]:text-left [&>svg]:shrink-0">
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
        </Select></div>
        <div className="space-y-1 min-w-0"><Label htmlFor="fila-profissional" className="text-xs font-semibold clinical-field-label">Profissional</Label>
        <ProfessionalPicker value={filterProf} onValueChange={(value) => { setFilterProf(value); if (value !== "all") setFilterEspecialidade("all"); }} professionals={profissionais} emptyValue="all" emptyLabel="Todos Profissionais" id="fila-profissional" /></div>
        <div className="space-y-1 min-w-0">
          <Label htmlFor="fila-profissao-filter" className="text-xs font-semibold clinical-field-label">Profissão / CBO (qualquer profissional)</Label>
          <Select value={filterEspecialidade} onValueChange={(value) => {
            setFilterEspecialidade(value);
            if (value !== "all") setFilterProf("all");
          }}>
            <SelectTrigger id="fila-profissao-filter" className="min-w-0 text-left text-foreground [&>span]:text-left [&>svg]:shrink-0">
              <SelectValue placeholder="Profissão / CBO" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os direcionamentos</SelectItem>
              <SelectItem value="open">Todas as profissões — sem profissional definido</SelectItem>
              {profissoesAbertas.map((profissao) => (
                <SelectItem key={profissao} value={profissao}>Aberto para: {getProfissaoLabel(profissionais, profissao)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1 min-w-0"><Label htmlFor="fila-status" className="text-xs font-semibold clinical-field-label">Situação</Label>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger id="fila-status" className="min-w-0 text-left text-foreground [&>span]:text-left [&>svg]:shrink-0">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos Status</SelectItem>
            <SelectItem value="aguardando">Aguardando (fila)</SelectItem>
            <SelectItem value="chegada_confirmada">Chegada confirmada</SelectItem>
            <SelectItem value="aguardando_triagem">Aguardando triagem</SelectItem>
            <SelectItem value="aguardando_enfermagem">Aguardando enfermagem</SelectItem>
            <SelectItem value="aguardando_atendimento">Aguardando atendimento</SelectItem>
            <SelectItem value="aguardando_agendamento_interno">Agendamento interno</SelectItem>
            <SelectItem value="encaixado">Encaixado</SelectItem>
            <SelectItem value="chamado">Chamado</SelectItem>
            <SelectItem value="em_atendimento">Em Atendimento</SelectItem>
            <SelectItem value="atendido">Atendido</SelectItem>
            <SelectItem value="falta">Faltou</SelectItem>
            <SelectItem value="cancelado">Cancelado</SelectItem>
          </SelectContent>
        </Select></div>
        <div className="space-y-1 min-w-0"><Label htmlFor="fila-ordenacao" className="text-xs font-semibold clinical-field-label">Ordenar por</Label>
        <Select value={sortField} onValueChange={(v) => setSortField(v as any)}>
          <SelectTrigger id="fila-ordenacao" className="min-w-0 text-left text-foreground [&>span]:text-left [&>svg]:shrink-0">
            <SelectValue placeholder="Ordenar por" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="prioridade">Prioridade</SelectItem>
            <SelectItem value="tempo">Tempo de espera</SelectItem>
            <SelectItem value="entrada">Data de entrada</SelectItem>
            <SelectItem value="solicitacao">Data solicitação original</SelectItem>
          </SelectContent>
        </Select></div>
      </div>
      </details>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">{filteredFila.length} registro(s) no recorte. Tempo de espera não equivale a risco clínico.</p>
        {activeFilterCount > 0 && <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={clearFilters}>Limpar filtros ({activeFilterCount})</Button>}
      </div>
      </section>

      {/* Manual Call Dialog */}
      <Dialog open={manualCallDialog} onOpenChange={setManualCallDialog}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Chamar Próximo da Fila</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Selecione a vaga disponível para chamar o próximo paciente elegível.
          </p>
          <div className="space-y-4 mt-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Unidade *</Label>
                <Select
                  value={manualSlot.unidadeId}
                  onValueChange={(v) =>
                    setManualSlot((p) => ({ ...p, unidadeId: v, profissionalId: "", data: "", hora: "" }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {unidadesVisiveis.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Profissional *</Label>
                <ProfessionalPicker
                  value={manualSlot.profissionalId}
                  onValueChange={(v) => setManualSlot((p) => ({ ...p, profissionalId: v, data: "", hora: "" }))}
                 professionals={profissionais
                      .filter((p) => !manualSlot.unidadeId || p.unidadeId === manualSlot.unidadeId)} />
              </div>
            </div>
            {manualCallDialog && manualSlot.profissionalId && manualSlot.unidadeId ? (
              (() => {
                const dates = manualCallDates;
                const dayInfo = manualCallDayInfoMap;
                const slots =
                  manualCallDialog && manualSlot.data
                    ? getAvailableSlots(manualSlot.profissionalId, manualSlot.unidadeId, manualSlot.data, false)
                    : [];
                return (
                  <>
                    {dates.length === 0 ? (
                      <div className="flex items-center gap-3 p-4 bg-warning/10 rounded-lg">
                        <AlertCircle className="w-5 h-5 text-warning shrink-0" />
                        <p className="text-sm text-warning">
                          Não há datas disponíveis para este profissional nesta unidade.
                        </p>
                      </div>
                    ) : (
                      <div>
                        <Label>Selecione a data *</Label>
                        <div className="mt-2">
                          <CalendarioDisponibilidade
                            availableDates={dates.slice(0, 60)}
                            selectedDate={manualSlot.data}
                            onSelectDate={(d) => setManualSlot((p) => ({ ...p, data: d, hora: "" }))}
                            dayInfoMap={dayInfo}
                            blockToday={false}
                          />
                        </div>
                      </div>
                    )}
                    {manualSlot.data && (
                      <div>
                        <Label>Horário Disponível *</Label>
                        {slots.length === 0 ? (
                          <p className="text-sm text-warning mt-1">Todos os horários desta data estão ocupados.</p>
                        ) : (
                          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 mt-2">
                            {slots.map((slot) => (
                              <Button
                                key={slot}
                                variant={manualSlot.hora === slot ? "default" : "outline"}
                                className={manualSlot.hora === slot ? "gradient-primary text-primary-foreground" : ""}
                                size="sm"
                                onClick={() => setManualSlot((p) => ({ ...p, hora: slot }))}
                              >
                                {slot}
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()
            ) : (
              <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg text-sm text-muted-foreground">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Selecione a unidade e o profissional para ver as datas disponíveis.</span>
              </div>
            )}
            {manualSlot.unidadeId && manualSlot.profissionalId && (
              <div className="p-3 rounded-lg bg-muted/50 text-sm">
                <p className="font-medium flex items-center gap-1">
                  <Users className="w-4 h-4" /> Próximos na fila:
                </p>
                {manualNextQueue.slice(0, 3).map((f, i) => (
                  <p key={f.id} className="ml-5 text-muted-foreground">
                    {i + 1}. {resolvePaciente(f.pacienteId, f.pacienteNome)} (
                    {prioridadeLabel[f.prioridade] || f.prioridade})
                  </p>
                ))}
                {manualNextQueue.length === 0 && (
                  <p className="ml-5 text-muted-foreground italic">Nenhum paciente na fila</p>
                )}
              </div>
            )}
            <Button
              onClick={handleManualCall}
              disabled={!manualSlot.data || !manualSlot.hora || !manualSlot.profissionalId || !manualSlot.unidadeId}
              className="w-full gradient-primary text-primary-foreground"
            >
              <Bell className="w-4 h-4 mr-2" />
              Chamar Próximo
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">{editId ? "Editar" : "Adicionar à"} Fila de Espera</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {!criarPaciente ? (
              <div>
                <Label>Paciente *</Label>
                <Input
                  value={form.pacienteNome}
                  onChange={(e) => setForm((p) => ({ ...p, pacienteNome: e.target.value, pacienteId: "" }))}
                  placeholder="Buscar paciente pelo nome..."
                />
                {form.pacienteNome.length >= 2 && !form.pacienteId && (
                  <div className="mt-1 max-h-32 overflow-y-auto border rounded-md bg-background">
                    {matchingPacientes.map((p) => (
                      <button
                        key={p.id}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-muted border-b last:border-b-0"
                        onClick={() => setForm((prev) => ({ ...prev, pacienteNome: p.nome, pacienteId: p.id }))}
                      >
                        <span className="font-medium">{p.nome}</span>
                        <span className="text-muted-foreground ml-2">— {p.telefone}</span>
                      </button>
                    ))}
                    {matchingPacientes.length === 0 && (
                      <div className="px-3 py-2 text-sm text-muted-foreground italic">Nenhum paciente encontrado</div>
                    )}
                  </div>
                )}
                {!editId && (
                  <Button
                    variant="link"
                    size="sm"
                    className="mt-1 h-auto p-0 text-primary"
                    onClick={() => {
                      setCriarPaciente(true);
                      setNovoPaciente({
                        nome: form.pacienteNome || "",
                        cpf: "",
                        cns: "",
                        nomeMae: "",
                        telefone: "",
                        email: "",
                        dataNascimento: "",
                        endereco: "",
                        sexo: "",
                        descricaoClinica: "",
                        cid: "",
                      });
                      setDuplicataEncontrada(null);
                      setPacienteErrors({});
                    }}
                  >
                    <Plus className="w-3 h-3 mr-1" /> Criar novo paciente
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3 p-3 rounded-lg border bg-muted/30">
                <div className="flex items-center justify-between">
                  <Label className="text-base font-semibold">Novo Paciente</Label>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setCriarPaciente(false);
                      setDuplicataEncontrada(null);
                      setPacienteErrors({});
                    }}
                  >
                    Voltar à busca
                  </Button>
                </div>
                {duplicataEncontrada && (
                  <div className="p-3 rounded-lg border border-warning bg-warning/10 text-sm space-y-2">
                    <p className="font-medium text-warning">⚠️ Paciente semelhante encontrado:</p>
                    <p>
                      <strong>{duplicataEncontrada.nome}</strong> — {duplicataEncontrada.telefone} —{" "}
                      {duplicataEncontrada.cpf || "Sem CPF"}
                    </p>
                    <Button size="sm" variant="outline" onClick={() => usarPacienteExistente(duplicataEncontrada)}>
                      Selecionar este paciente
                    </Button>
                  </div>
                )}
                <div>
                  <Label>Nome completo *</Label>
                  <DebouncedInput
                    value={novoPaciente.nome}
                    onChange={(e) => setNovoPaciente((p) => ({ ...p, nome: e.target.value }))}
                  />
                  {pacienteErrors.nome && <p className="text-xs text-destructive mt-1">{pacienteErrors.nome}</p>}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="fila-cpf">CPF *</Label>
                    <DebouncedInput
                      id="fila-cpf"
                      aria-required
                      aria-invalid={!!pacienteErrors.cpf}
                      value={novoPaciente.cpf}
                      onChange={(e) => setNovoPaciente((p) => ({ ...p, cpf: e.target.value }))}
                      placeholder="000.000.000-00"
                    />
                    {pacienteErrors.cpf && <p role="alert" className="text-xs text-destructive mt-1">{pacienteErrors.cpf}</p>}
                  </div>
                  <div>
                    <Label>Cartão SUS / CNS</Label>
                    <DebouncedInput
                      value={novoPaciente.cns}
                      onChange={(e) => setNovoPaciente((p) => ({ ...p, cns: e.target.value }))}
                      placeholder="Nº do cartão SUS"
                    />
                  </div>
                </div>
                <div>
                  <Label>Nome da Mãe</Label>
                  <DebouncedInput
                    value={novoPaciente.nomeMae}
                    onChange={(e) => setNovoPaciente((p) => ({ ...p, nomeMae: e.target.value }))}
                    placeholder="Nome completo da mãe"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Telefone *</Label>
                    <DebouncedInput
                      value={novoPaciente.telefone}
                      onChange={(e) => setNovoPaciente((p) => ({ ...p, telefone: e.target.value }))}
                      placeholder="(93) 99999-0000"
                    />
                    {pacienteErrors.telefone && (
                      <p className="text-xs text-destructive mt-1">{pacienteErrors.telefone}</p>
                    )}
                  </div>
                  <div>
                    <Label>E-mail (opcional)</Label>
                    <DebouncedInput
                      type="email"
                      value={novoPaciente.email}
                      onChange={(e) => setNovoPaciente((p) => ({ ...p, email: e.target.value }))}
                    />
                    {pacienteErrors.email && <p className="text-xs text-destructive mt-1">{pacienteErrors.email}</p>}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Data Nasc.</Label>
                    <DebouncedInput
                      type="date"
                      value={novoPaciente.dataNascimento}
                      onChange={(e) => setNovoPaciente((p) => ({ ...p, dataNascimento: e.target.value }))}
                    />
                  </div>
                  <div>
                    <Label>Sexo *</Label>
                    <Select
                      value={novoPaciente.sexo}
                      onValueChange={(v) => setNovoPaciente((p) => ({ ...p, sexo: v }))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="masculino">Masculino</SelectItem>
                        <SelectItem value="feminino">Feminino</SelectItem>
                      </SelectContent>
                    </Select>
                    {pacienteErrors.sexo && <p className="text-xs text-destructive mt-1">{pacienteErrors.sexo}</p>}
                  </div>
                  <div>
                    <Label>Endereço</Label>
                    <DebouncedInput
                      value={novoPaciente.endereco}
                      onChange={(e) => setNovoPaciente((p) => ({ ...p, endereco: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="border-t pt-3 mt-1">
                  <p className="text-sm font-semibold text-foreground mb-2">Informações Clínicas</p>
                  <div className="space-y-3">
                    <div>
                      <Label>Descrição Clínica</Label>
                      <DebouncedInput
                        value={novoPaciente.descricaoClinica}
                        onChange={(e) => setNovoPaciente((p) => ({ ...p, descricaoClinica: e.target.value }))}
                        placeholder="Ex: dor lombar crônica, avaliação psicológica..."
                      />
                    </div>
                    <div>
                      <Label>CID (opcional)</Label>
                      <DebouncedInput
                        value={novoPaciente.cid}
                        onChange={(e) => setNovoPaciente((p) => ({ ...p, cid: e.target.value }))}
                        placeholder="Ex: F41.1"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
            <div>
              <Label>Unidade *</Label>
              <Select value={form.unidadeId} onValueChange={(v) => setForm((p) => ({ ...p, unidadeId: v }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {unidadesVisiveis.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Direcionar para</Label>
              <Select
                value={modoDirecionamento}
                onValueChange={(v: "profissional" | "profissao") => {
                  setModoDirecionamento(v);
                  setForm((p) => ({
                    ...p,
                    profissionalId: v === "profissao" ? "" : p.profissionalId,
                    especialidadeDestino: v === "profissional" ? "" : p.especialidadeDestino,
                    cboDestino: "",
                  }));
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="profissional">Profissional específico</SelectItem>
                  <SelectItem value="profissao">Profissão / CBO (qualquer profissional)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {modoDirecionamento === "profissional" ? (
              <div>
                <Label>Profissional (opcional)</Label>
                <ProfessionalPicker
                  value={form.profissionalId || "none"}
                  onValueChange={(v) => {
                    const professionalId = v === "none" ? "" : v;
                    setForm((p) => ({ ...p, profissionalId: professionalId, cboDestino: resolveProfessionalCbo(professionalId) }));
                  }}
                 professionals={profissionais} emptyValue="none" emptyLabel="Qualquer profissional" />
              </div>
            ) : (
              <div>
                <Label>Profissão / CBO</Label>
                <ProfissaoCboSelect
                  profissionais={profissionais}
                  value={form.especialidadeDestino}
                  cboValue={form.cboDestino}
                  onChange={(value) => setForm((p) => ({ ...p, especialidadeDestino: value, profissionalId: "" }))}
                  onCboChange={(code) => setForm((p) => ({ ...p, cboDestino: code || "" }))}
                  placeholder="Qualquer profissão ou selecione uma profissão"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  A fila ficará aberta para qualquer profissional desta profissão.
                </p>
              </div>
            )}
            <div>
              <Label>Prioridade</Label>
              <Select value={form.prioridade} onValueChange={(v) => setForm((p) => ({ ...p, prioridade: v }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="gestante">Gestante</SelectItem>
                  <SelectItem value="idoso">Idoso 60+</SelectItem>
                  <SelectItem value="urgente">Urgente</SelectItem>
                  <SelectItem value="crianca">Criança 0-12</SelectItem>
                  <SelectItem value="pcd">PNE</SelectItem>
                  <SelectItem value="alta">Alta</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Observação Geral</Label>
              <DebouncedInput
                value={form.observacoes}
                onChange={(e) => setForm((p) => ({ ...p, observacoes: e.target.value }))}
                placeholder="Observações administrativas ou complementares..."
              />
            </div>
            <div className="border-t pt-3 mt-1">
              <p className="text-sm font-semibold text-foreground mb-2">Informações Clínicas</p>
              <div className="space-y-3">
                <div>
                  <Label>Descrição Clínica</Label>
                  <DebouncedInput
                    value={form.descricaoClinica}
                    onChange={(e) => setForm((p) => ({ ...p, descricaoClinica: e.target.value }))}
                    placeholder="Motivo de espera / queixa principal..."
                  />
                </div>
                <div>
                  <Label>CID (opcional)</Label>
                  <DebouncedInput
                    value={form.cid}
                    onChange={(e) => setForm((p) => ({ ...p, cid: e.target.value }))}
                    placeholder="Ex: F41.1"
                  />
                </div>
              </div>
            </div>
            {criarPaciente ? (
              <Button
                onClick={handleCriarPacienteEAdicionarFila}
                className="w-full gradient-primary text-primary-foreground"
              >
                Cadastrar Paciente e Adicionar à Fila
              </Button>
            ) : (
              <Button onClick={handleSave} className="w-full gradient-primary text-primary-foreground">
                {editId ? "Atualizar" : "Adicionar"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Import Old List Dialog */}
      <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-2">
              <FileUp className="w-5 h-5" /> Importar Lista Antiga (Demanda Reprimida)
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Cadastre pacientes da lista em papel anterior ao sistema. Eles entrarão na fila de espera com a etiqueta
            DEMANDA REPRIMIDA.
          </p>
          {importDup && (
            <div className="p-3 rounded-lg border border-warning bg-warning/10 text-sm space-y-2">
              <p className="font-medium text-warning flex items-center gap-1">
                <AlertTriangle className="w-4 h-4" /> Paciente já cadastrado:
              </p>
              <p>
                <strong>{importDup.nome}</strong> — {importDup.telefone} — {importDup.cpf || "Sem CPF"}
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    handleImportSave(importDup);
                  }}
                >
                  Usar este e adicionar à fila
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setImportDup(null)}>
                  Corrigir dados
                </Button>
              </div>
            </div>
          )}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label>Nome Completo *</Label>
                <DebouncedInput
                  value={importForm.nome}
                  onChange={(e) => setImportForm((p) => ({ ...p, nome: e.target.value }))}
                />
                {importErrors.nome && <p className="text-xs text-destructive mt-1">{importErrors.nome}</p>}
              </div>
              <div>
                <Label>Telefone *</Label>
                <DebouncedInput
                  value={importForm.telefone}
                  onChange={(e) => setImportForm((p) => ({ ...p, telefone: e.target.value }))}
                  placeholder="(93) 99999-0000"
                />
                {importErrors.telefone && <p className="text-xs text-destructive mt-1">{importErrors.telefone}</p>}
              </div>
              <div>
                <Label htmlFor="demanda-cpf">CPF *</Label>
                <DebouncedInput
                  id="demanda-cpf"
                  aria-invalid={!!importErrors.cpf}
                  value={importForm.cpf}
                  onChange={(e) => setImportForm((p) => ({ ...p, cpf: e.target.value }))}
                  placeholder="000.000.000-00"
                />
                {importErrors.cpf && <p role="alert" className="text-xs text-destructive mt-1">{importErrors.cpf}</p>}
              </div>
              <div>
                <Label>CNS / Cartão SUS</Label>
                <DebouncedInput
                  value={importForm.cns}
                  onChange={(e) => setImportForm((p) => ({ ...p, cns: e.target.value }))}
                  placeholder="Nº do Cartão SUS"
                />
              </div>
              <div className="col-span-2">
                <Label>Nome da Mãe</Label>
                <DebouncedInput
                  value={(importForm as any).nomeMae || ""}
                  onChange={(e) => setImportForm((p) => ({ ...p, nomeMae: e.target.value }) as any)}
                  placeholder="Nome completo da mãe"
                />
              </div>
              <div>
                <Label>E-mail (opcional)</Label>
                <DebouncedInput
                  type="email"
                  value={importForm.email}
                  onChange={(e) => setImportForm((p) => ({ ...p, email: e.target.value }))}
                />
                {importErrors.email && <p className="text-xs text-destructive mt-1">{importErrors.email}</p>}
              </div>
              <div>
                <Label>Data Nasc.</Label>
                <DebouncedInput
                  type="date"
                  value={importForm.dataNascimento}
                  onChange={(e) => setImportForm((p) => ({ ...p, dataNascimento: e.target.value }))}
                />
              </div>
              <div>
                <Label>Sexo *</Label>
                <Select value={importForm.sexo} onValueChange={(v) => setImportForm((p) => ({ ...p, sexo: v }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="masculino">Masculino</SelectItem>
                    <SelectItem value="feminino">Feminino</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="border-t pt-3">
              <p className="text-sm font-semibold text-foreground mb-2">📋 Dados da Fila</p>
              <div className="space-y-3">
                <div>
                  <Label>
                    Data de Solicitação Original *{" "}
                    <span className="text-xs text-muted-foreground">(da ficha de papel)</span>
                  </Label>
                  <DebouncedInput
                    type="date"
                    value={importForm.dataSolicitacaoOriginal}
                    onChange={(e) => setImportForm((p) => ({ ...p, dataSolicitacaoOriginal: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>Unidade *</Label>
                  <Select
                    value={importForm.unidadeId}
                    onValueChange={(v) => setImportForm((p) => ({ ...p, unidadeId: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      {unidadesVisiveis.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Direcionar para</Label>
                  <Select
                    value={importDirecionamento}
                    onValueChange={(v: "profissional" | "profissao") => {
                      setImportDirecionamento(v);
                      setImportForm((p) => ({
                        ...p,
                        profissionalId: v === "profissao" ? "" : p.profissionalId,
                        especialidadeDestino: v === "profissional" ? "" : p.especialidadeDestino,
                    cboDestino: "",
                      }));
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="profissional">Profissional específico</SelectItem>
                      <SelectItem value="profissao">Profissão / CBO (qualquer profissional)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {importDirecionamento === "profissional" ? (
                  <div>
                    <Label>Profissional Desejado</Label>
                    <ProfessionalPicker
                      value={importForm.profissionalId || "none"}
                      onValueChange={(v) => {
                        const professionalId = v === "none" ? "" : v;
                        setImportForm((p) => ({ ...p, profissionalId: professionalId, cboDestino: resolveProfessionalCbo(professionalId) }));
                      }}
                     professionals={profissionais} emptyValue="none" emptyLabel="Qualquer profissional" />
                  </div>
                ) : (
                  <div>
                    <Label>Profissão / CBO Desejada</Label>
                    <ProfissaoCboSelect
                      profissionais={profissionais}
                      value={importForm.especialidadeDestino}
                      cboValue={importForm.cboDestino}
                      onChange={(value) =>
                        setImportForm((p) => ({ ...p, especialidadeDestino: value, profissionalId: "" }))
                      }
                      onCboChange={(code) => setImportForm((p) => ({ ...p, cboDestino: code || "" }))}
                      placeholder="Qualquer profissão ou selecione uma profissão"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      A fila ficará aberta para qualquer profissional desta profissão.
                    </p>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Tipo</Label>
                    {/* ✅ ALTERAÇÃO: opções de tipo expandidas */}
                    <Select value={importForm.tipo} onValueChange={(v) => setImportForm((p) => ({ ...p, tipo: v }))}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="primeira_consulta">Primeira Consulta</SelectItem>
                        <SelectItem value="retorno">Retorno</SelectItem>
                        <SelectItem value="sessao tratamento">Sessão Tratamento</SelectItem>
                        <SelectItem value="urgencia">Urgência</SelectItem>
                        <SelectItem value="procedimento">Procedimento</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Prioridade</Label>
                    <Select
                      value={importForm.prioridade}
                      onValueChange={(v) => setImportForm((p) => ({ ...p, prioridade: v }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="normal">Normal</SelectItem>
                        <SelectItem value="gestante">Gestante</SelectItem>
                        <SelectItem value="idoso">Idoso 60+</SelectItem>
                        <SelectItem value="urgente">Urgente</SelectItem>
                        <SelectItem value="crianca">Criança 0-12</SelectItem>
                        <SelectItem value="pcd">PNE</SelectItem>
                        <SelectItem value="alta">Alta</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </div>
            <div className="border-t pt-3">
              <p className="text-sm font-semibold text-foreground mb-2">🩺 Informações Clínicas</p>
              <div className="space-y-3">
                <div>
                  <Label>Descrição Clínica (opcional)</Label>
                  <DebouncedTextarea
                    value={importForm.descricaoClinica}
                    onChange={(e) => setImportForm((p) => ({ ...p, descricaoClinica: e.target.value }))}
                    placeholder="Motivo de espera / queixa principal..."
                    rows={2}
                  />
                </div>
                <div>
                  <Label>CID (opcional)</Label>
                  <DebouncedInput
                    value={importForm.cid}
                    onChange={(e) => setImportForm((p) => ({ ...p, cid: e.target.value }))}
                    placeholder="Ex: F41.1"
                  />
                </div>
                <div>
                  <Label>Observações</Label>
                  <DebouncedTextarea
                    value={importForm.observacoes}
                    onChange={(e) => setImportForm((p) => ({ ...p, observacoes: e.target.value }))}
                    placeholder="Observações administrativas..."
                    rows={2}
                  />
                </div>
              </div>
            </div>
            <Button
              onClick={() => handleImportSave()}
              className="w-full gradient-primary text-primary-foreground"
              disabled={importSaving}
            >
              {importSaving ? "Importando..." : "Importar para Fila de Espera"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <div className={`space-y-2 ${paginatedFila.length > 50 ? 'perf-dense' : ''}`}>
        {filteredFila.length === 0 ? (
          <Card className="shadow-card border-0">
            <CardContent className="p-8 text-center text-muted-foreground">{activeFilterCount > 0 ? "Nenhum registro encontrado com os filtros selecionados." : "Fila vazia."}</CardContent>
          </Card>
        ) : (
          paginatedFila.map((f, i) => {
            const prof = f.profissionalId ? employeeMap.get(f.profissionalId) : null;
            const unidade = unitMap.get(f.unidadeId);
            const reservaTime = getReservaTimeLeft(f.id);
            const isChamado = f.status === "chamado";
            const isActive = ["aguardando", "chamado", "em_atendimento"].includes(f.status);
            const waitMin = getWaitMinutes(f, now);
            const jaEncaminhado = f.status !== "aguardando" || !!reservaTime;
            const waitColor = jaEncaminhado
              ? { bg: "bg-primary", text: "text-primary-foreground", label: "" }
              : getWaitColor(waitMin, f.prioridade);
            const manchesterRisco = getManchesterConfig(triageByFilaId[f.id]?.risco);
            const profLabel = prof
              ? professionalLabel(prof)
              : (f as any).especialidadeDestino
                ? `Aberto para: ${getProfissaoLabel(profissionais, (f as any).especialidadeDestino)}`
                : "Qualquer profissional";
            const professionalCbo = resolveProfessionalCbo(f.profissionalId) || String(f.customData?.cbo_destino || "");
            const professionalCboLabel = professionalDescription({ ...prof, profissao: prof?.profissao || f.especialidadeDestino, cbo_codigo: professionalCbo });
            const statusInfo = statusLabels[f.status];
            return (
              <FilaEsperaItemRow
                key={f.id}
                f={f}
                numero={pageStart + i + 1}
                pacienteNomeResolved={resolvePaciente(f.pacienteId, f.pacienteNome)}
                pacienteTelefone={pacienteMap.get(f.pacienteId)?.telefone}
                pacienteCondicao={(() => { const pc: any = pacienteMap.get(f.pacienteId); return pc ? { tipoCondicao: pc.tipo_condicao, mobilidade: pc.mobilidade, isAutista: pc.isAutista } : undefined; })()}
                profLabel={profLabel}
                atendimentoProfissionalNome={prof?.nome}
                profissionalCboLabel={professionalCboLabel}
                unidadeNome={unidade?.nome || ""}
                isChamado={isChamado}
                isActive={isActive}
                waitMin={waitMin}
                waitBgClass={waitColor.bg}
                waitTextClass={waitColor.text}
                waitLabel={formatWaitTime(waitMin)}
                reservaTime={reservaTime as any}
                manchesterRisco={manchesterRisco as any}
                absenceInfo={absenceHistory[f.pacienteId]}
                absenceBlocked={!!absenceBlocks[f.pacienteId]}
                prioridadeBadgeClass={prioridadeColors[f.prioridade] || prioridadeColors.normal}
                prioridadeLabelText={prioridadeLabel[f.prioridade] || f.prioridade}
                legalPriorityLabels={(() => {
                  const patient = pacienteMap.get(f.pacienteId);
                  const key = legalPriorityKey(patient, triageByFilaId[f.id]?.tea);
                  return [key.age !== null && key.age >= 80 ? "Idoso 80+" : key.age !== null && key.age >= 60 ? "Idoso 60+" : "",
                    patient?.isGestante ? "Gestante" : "", patient?.isPne ? "PNE" : "",
                    patient?.isAutista || triageByFilaId[f.id]?.tea ? "TEA" : ""].filter(Boolean);
                })()}
                statusLabelText={statusInfo?.label || f.status}
                statusLabelClass={statusInfo?.color || ""}
                canManage={canManage}
                passportProfessionalId={user?.role === "profissional" && can("prontuario", "can_view") ? user.id : undefined}
                passportProfession={user?.profissao || ""}
                onConfirmarEncaixe={stableConfirmarEncaixe}
                onExpirarReserva={stableExpirarReserva}
                onChamar={stableChamar}
                onIniciar={stableIniciar}
                onFinalizar={stableFinalizar}
                onMarcarFalta={stableMarcarFalta}
                onReagendar={stableReagendar}
                onDetalhes={stableDetalhes}
                onEditar={stableEditar}
                onRemover={stableRemover}
              />
            );
          })

        )}
      </div>

      {filteredFila.length > PAGE_SIZE && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 py-2">
          <p className="text-sm text-muted-foreground">
            Exibindo {pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, filteredFila.length)} de {filteredFila.length}{" "}
            pacientes
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page === 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Anterior
            </Button>
            <span className="text-sm">
              Página {page} de {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page === totalPages}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              Próxima
            </Button>
          </div>
        </div>
      )}

      {/* Absence Modal */}
      <Dialog open={absenceModalOpen} onOpenChange={setAbsenceModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-2">
              <XCircle className="w-5 h-5 text-destructive" /> Registrar Falta
            </DialogTitle>
          </DialogHeader>
          {absenceFilaItem && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Paciente: <strong>{resolvePaciente(absenceFilaItem.pacienteId, absenceFilaItem.pacienteNome)}</strong>
              </p>
              <div>
                <Label>Motivo da Falta *</Label>
                <Select value={absenceReason} onValueChange={setAbsenceReason}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o motivo" />
                  </SelectTrigger>
                  <SelectContent>
                    {ABSENCE_REASONS.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Observações</Label>
                <DebouncedTextarea
                  value={absenceObs}
                  onChange={(e) => setAbsenceObs(e.target.value)}
                  placeholder="Detalhes adicionais sobre a falta..."
                  rows={3}
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="wantsReschedule"
                  checked={absenceWantsReschedule}
                  onChange={(e) => setAbsenceWantsReschedule(e.target.checked)}
                  className="rounded border-input"
                />
                <Label htmlFor="wantsReschedule" className="cursor-pointer text-sm">
                  Reagendar este paciente após registrar falta
                </Label>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setAbsenceModalOpen(false)}>
                  Cancelar
                </Button>
                <Button
                  className="flex-1 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={handleAbsenceConfirm}
                >
                  Confirmar Falta
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Reschedule Modal */}
      <Dialog open={rescheduleOpen} onOpenChange={setRescheduleOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-primary" /> Reagendar Paciente
            </DialogTitle>
          </DialogHeader>
          {rescheduleFilaItem && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Reagendando{" "}
                <strong>{resolvePaciente(rescheduleFilaItem.pacienteId, rescheduleFilaItem.pacienteNome)}</strong>
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Unidade *</Label>
                  <Select
                    value={rescheduleSlot.unidadeId}
                    onValueChange={(v) =>
                      setRescheduleSlot((p) => ({ ...p, unidadeId: v, profissionalId: "", data: "", hora: "" }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      {unidadesVisiveis.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Profissional *</Label>
                  <ProfessionalPicker
                    value={rescheduleSlot.profissionalId}
                    onValueChange={(v) => setRescheduleSlot((p) => ({ ...p, profissionalId: v, data: "", hora: "" }))}
                   professionals={profissionais
                        .filter((p) => !rescheduleSlot.unidadeId || p.unidadeId === rescheduleSlot.unidadeId)} />
                </div>
              </div>
              {rescheduleOpen && rescheduleSlot.profissionalId && rescheduleSlot.unidadeId ? (
                (() => {
                  const dates = rescheduleDates;
                  const dayInfo = rescheduleDayInfoMap;
                  const slots =
                    rescheduleOpen && rescheduleSlot.data
                      ? getAvailableSlots(
                          rescheduleSlot.profissionalId,
                          rescheduleSlot.unidadeId,
                          rescheduleSlot.data,
                          false,
                        )
                      : [];
                  return (
                    <>
                      {dates.length === 0 ? (
                        <div className="flex items-center gap-3 p-4 bg-warning/10 rounded-lg">
                          <AlertCircle className="w-5 h-5 text-warning shrink-0" />
                          <p className="text-sm text-warning">Não há datas disponíveis.</p>
                        </div>
                      ) : (
                        <div>
                          <Label>Selecione a data *</Label>
                          <div className="mt-2">
                            <CalendarioDisponibilidade
                              availableDates={dates.slice(0, 60)}
                              selectedDate={rescheduleSlot.data}
                              onSelectDate={(d) => setRescheduleSlot((p) => ({ ...p, data: d, hora: "" }))}
                              dayInfoMap={dayInfo}
                              blockToday={false}
                            />
                          </div>
                        </div>
                      )}
                      {rescheduleSlot.data && (
                        <div>
                          <Label>Horário Disponível *</Label>
                          {slots.length === 0 ? (
                            <div className="flex items-center gap-2 p-3 mt-1 bg-destructive/10 rounded-lg">
                              <AlertCircle className="w-4 h-4 text-destructive" />
                              <p className="text-sm text-destructive font-medium">Vagas esgotadas para esta data.</p>
                            </div>
                          ) : (
                            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 mt-2">
                              {slots.map((slot) => (
                                <Button
                                  key={slot}
                                  variant={rescheduleSlot.hora === slot ? "default" : "outline"}
                                  className={
                                    rescheduleSlot.hora === slot ? "gradient-primary text-primary-foreground" : ""
                                  }
                                  size="sm"
                                  onClick={() => setRescheduleSlot((p) => ({ ...p, hora: slot }))}
                                >
                                  {slot}
                                </Button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()
              ) : (
                <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg text-sm text-muted-foreground">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Selecione a unidade e o profissional para ver as datas disponíveis.</span>
                </div>
              )}
              <Button
                onClick={handleRescheduleConfirm}
                disabled={
                  !rescheduleSlot.data ||
                  !rescheduleSlot.hora ||
                  !rescheduleSlot.profissionalId ||
                  !rescheduleSlot.unidadeId
                }
                className="w-full gradient-primary text-primary-foreground"
              >
                <CalendarClock className="w-4 h-4 mr-2" /> Confirmar Reagendamento
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Detalhe Drawer - Fila */}
      <DetalheDrawer open={detalheOpen} onOpenChange={setDetalheOpen} titulo="Detalhes da Fila">
        {detalheFila &&
          (() => {
            const pac = pacienteMap.get(detalheFila.pacienteId);
            const prof = detalheFila.profissionalId ? employeeMap.get(detalheFila.profissionalId) : null;
            const unidade = unitMap.get(detalheFila.unidadeId);
            return (
              <>
                <Secao titulo="Dados do Paciente">
                  <Campo label="Nome" valor={pac?.nome || detalheFila.pacienteNome} />
                  {user?.role === "profissional" && can("prontuario", "can_view") && detalheFila.pacienteId &&
                    <PassaporteClinico patientId={detalheFila.pacienteId} professionalId={user.id} profession={user.profissao || ""} enabled={detalheOpen} />}
                  <Campo label="CPF" valor={pac?.cpf} />
                  <Campo label="Telefone" valor={pac?.telefone} />
                  <Campo label="E-mail" valor={pac?.email} hide />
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
                <Secao titulo="Dados da Fila">
                  <Campo label="Posição" valor={detalheFila.posicao} />
                  <div className="flex justify-between items-center py-1">
                    <span className="text-xs text-muted-foreground">Prioridade</span>
                    <StatusBadge
                      label={prioridadeLabel[detalheFila.prioridade] || detalheFila.prioridade}
                      className={prioridadeColors[detalheFila.prioridade]}
                    />
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-xs text-muted-foreground">Status</span>
                    <StatusBadge
                      label={statusLabels[detalheFila.status]?.label || detalheFila.status}
                      className={statusLabels[detalheFila.status]?.color}
                    />
                  </div>
                  <Campo
                    label="Entrada na fila"
                    valor={detalheFila.criadoEm ? formatarDataHora(detalheFila.criadoEm) : detalheFila.horaChegada}
                  />
                  <Campo label="Solicitação original" valor={detalheFila.dataSolicitacaoOriginal} hide />
                  <Campo label="Hora chamada" valor={detalheFila.horaChamada} hide />
                  <Campo
                    label="Origem"
                    valor={
                      detalheFila.origemCadastro === "demanda_reprimida"
                        ? "Demanda Reprimida"
                        : detalheFila.origemCadastro === "normal"
                          ? "Normal"
                          : detalheFila.origemCadastro
                    }
                    hide
                  />
                </Secao>
                <Secao titulo="Atendimento">
                  <Campo label="Unidade" valor={unidade?.nome} />
                  <Campo
                    label="Profissional"
                    valor={
                      prof ? professionalLabel(prof) : "Qualquer profissional"
                    }
                  />
                </Secao>
                {(detalheFila.cid || detalheFila.descricaoClinica || detalheFila.observacoes) && (
                  <Secao titulo="Clínico / Observação">
                    <Campo label="CID" valor={detalheFila.cid} hide />
                    <Campo label="Descrição clínica" valor={detalheFila.descricaoClinica} hide />
                    <Campo label="Observações" valor={detalheFila.observacoes} hide />
                  </Secao>
                )}
              </>
            );
          })()}
      </DetalheDrawer>
    </div>
  );
};

export default FilaEspera;
