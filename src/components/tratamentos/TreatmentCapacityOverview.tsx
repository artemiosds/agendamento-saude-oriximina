import RegulationCockpit from "./RegulationCockpit";
import TreatmentAdmissionPanel from "./TreatmentAdmissionPanel";
import type { AdmissionFrequencyHistory } from "@/lib/treatmentAdmissionPlanning";
import MapaVagasSemanalPrint from "./MapaVagasSemanalPrint";
import { resolveProfessionalCbo } from "@/lib/sigtapClinicalValidation";
import { statusOcupaVaga } from "@/lib/appointmentCapacity";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, RefreshCw, Users, CalendarDays, LayoutDashboard, BrainCircuit, ClipboardList } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useUnidadeFilter } from "@/hooks/useUnidadeFilter";
import { usePermissions } from "@/contexts/PermissionsContext";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addDaysToDateStr, isoDayOfWeek, todayLocalStr } from "@/lib/utils";
import {
  buildTreatmentCapacitySnapshot,
  classifyTreatmentCapacitySpecialty,
  isTreatmentSchedulingDemand,
  extractExplicitCboCode,
  type CapacityBlockInput,
  type CapacityProfessionalInput,
  type PendingTreatmentSessionInput,
  type QueueDemandInput,
  type TreatmentCapacitySnapshot,
  type TreatmentCapacitySpecialty,
} from "@/lib/treatmentCapacityAnalytics";
import {
  buildTreatmentCapacityPlan,
  getTreatmentCycleForecastDays,
  buildTreatmentCycleFeasibility,
  type CapacityPlanningAppointmentInput,
  type CapacityPlanningAvailabilityInput,
  type CapacityPlanningInput,
  type CapacityPlanningProfessionalInput,
  type TreatmentCycleFeasibilityResult,
  type TreatmentCycleShiftFilter,
  type TreatmentCapacityPlan,
} from "@/lib/treatmentCapacityPlanning";
import type { ExternalQuotaWindow } from "@/lib/externalQuota";
import { buildSharedPatientsSummary, type SharedPatientsSummary } from "@/lib/sharedTreatmentPatients";
import TreatmentDemandScenario from "@/components/tratamentos/TreatmentDemandScenario";
import type { TreatmentDemandScenarioGroupInput } from "@/lib/treatmentDemandScenario";

import { ACTIVE_TREATMENT_CYCLE_STATUSES } from "@/lib/treatmentCycleStatus";
import { getDefaultSessionsByProfession } from "@/lib/treatmentSessionDefaults";

export interface TreatmentSimulationDraft {
  professionalId: string;
  unitId: string;
  frequency: string;
  totalSessions: number;
  startDate: string;
  weekdays: number[];
  treatmentType: string;
}

interface Props {
  onCreateFromSimulation?: (draft: TreatmentSimulationDraft) => void;
}

const PAGE_SIZE = 1000;
const CYCLE_FORECAST_MAX_DAYS = 3650;
const CYCLE_WEEKDAYS = [{ value: 1, label: "Seg" }, { value: 2, label: "Ter" }, { value: 3, label: "Qua" }, { value: 4, label: "Qui" }, { value: 5, label: "Sex" }, { value: 6, label: "Sáb" }];
const FREQUENCY_WEEKDAY_COUNT: Record<string, number> = { "1x_semana": 1, "2x_semana": 2, "3x_semana": 3, "4x_semana": 4, "5x_semana": 5, "6x_semana": 6 };
const ACTIVE_CYCLE_STATUSES: string[] = [...ACTIVE_TREATMENT_CYCLE_STATUSES];

async function fetchAllPages<T>(createQuery: (from: number, to: number) => any): Promise<T[]> {
  const all: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await createQuery(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data || []) as T[];
    all.push(...page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return all;
}

function chunk<T>(items: T[], size = 100) {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("pt-BR").format(value);
}

function specialtyColor(specialty: string) {
  return specialty === "Fisioterapia"
    ? "border-sky-500/25 bg-sky-500/5"
    : "border-violet-500/25 bg-violet-500/5";
}

export default function TreatmentCapacityOverview({ onCreateFromSimulation }: Props) {
  const { user, isGlobalAdmin } = useAuth();
  const { unidadesVisiveis, userUnidadeId } = useUnidadeFilter();
  const { can: hasPermission, loading: permissionsLoading } = usePermissions();
  const [isOpen, setIsOpen] = useState(false);
  const [planningOpenRequest,setPlanningOpenRequest]=useState(0);
  const [periodDays, setPeriodDays] = useState("30");
  const [unitFilter, setUnitFilter] = useState(isGlobalAdmin ? "all" : userUnidadeId);
  const [specialtyFilter, setSpecialtyFilter] = useState("all");
  const [professionalFilter, setProfessionalFilter] = useState("all");
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => { setProfessionalFilter("all"); }, [unitFilter, specialtyFilter]);
  const [snapshot, setSnapshot] = useState<TreatmentCapacitySnapshot | null>(null);
  const [capacityPlan, setCapacityPlan] = useState<TreatmentCapacityPlan | null>(null);
  const [cycleCapacityInput, setCycleCapacityInput] = useState<CapacityPlanningInput | null>(null);
  const [admissionFrequencyHistory,setAdmissionFrequencyHistory]=useState<AdmissionFrequencyHistory[]>([]);
  const [cycleSimulationProfessional, setCycleSimulationProfessional] = useState("");
  const [cycleSimulationFrequency, setCycleSimulationFrequency] = useState("1x_semana");
  const [cycleSimulationSessions, setCycleSimulationSessions] = useState("10");
  const [cycleSimulationStart, setCycleSimulationStart] = useState(todayLocalStr());
  const [cycleSimulationWeekdays, setCycleSimulationWeekdays] = useState<number[]>([Math.max(1, isoDayOfWeek(todayLocalStr()))]);
  const [cycleSimulationShift, setCycleSimulationShift] = useState<TreatmentCycleShiftFilter>("qualquer");
  const [cycleSimulationTreatmentType, setCycleSimulationTreatmentType] = useState("");
  const [sharedPatients, setSharedPatients] = useState<SharedPatientsSummary | null>(null);
  const [queueDemandRows, setQueueDemandRows] = useState<QueueDemandInput[]>([]);
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadedAt, setLoadedAt] = useState(0);
  const [loadedPeriodDays, setLoadedPeriodDays] = useState("30");
  const extendForecast = useCallback((days:number)=>setRequestedForecastDays(value=>Math.max(value,days)),[]);
  const [requestedForecastDays, setRequestedForecastDays] = useState(90);
  const [error, setError] = useState("");
  const [queueReadStatus, setQueueReadStatus] = useState<"loading" | "available" | "unavailable">("loading");
  const [queueWarning, setQueueWarning] = useState("");
  const requestRef = useRef(0);
  const lastRequestKeyRef = useRef("");
  const dataScopeRef = useRef("");
  const snapshotRef = useRef<TreatmentCapacitySnapshot | null>(null);
  const visibleUnitsRef = useRef(unidadesVisiveis);
  visibleUnitsRef.current = unidadesVisiveis;
  const lastKnownQueueAccessRef = useRef(false);
  const grantedQueueAccess = hasPermission("fila", "can_view");
  if (!permissionsLoading) lastKnownQueueAccessRef.current = grantedQueueAccess;
  const mayReadQueue = Boolean(isGlobalAdmin || user?.role === "master" ||
    (permissionsLoading ? lastKnownQueueAccessRef.current : grantedQueueAccess));

  useEffect(() => {
    if (isGlobalAdmin) setUnitFilter("all");
    else if (userUnidadeId) setUnitFilter(userUnidadeId);
  }, [isGlobalAdmin, userUnidadeId]);

  const authorizedDataScope=!!user&&!permissionsLoading&&dataScopeRef.current===JSON.stringify([isGlobalAdmin?unitFilter:userUnidadeId,user?.id,user?.role,isGlobalAdmin,mayReadQueue]);
  const simulationForecastDays = getTreatmentCycleForecastDays(todayLocalStr(), cycleSimulationStart, cycleSimulationFrequency, Number(cycleSimulationSessions));

  useEffect(() => {
    let cancelled = false;
    let finished = false;
    let started = false;

    const run = async () => {
      if (!isOpen) {
        lastRequestKeyRef.current = "";
        setLoading(false);
        setIsRefreshing(false);
        return;
      }
      if (permissionsLoading) {
        const pendingScope = JSON.stringify([isGlobalAdmin ? unitFilter : userUnidadeId, user?.id, user?.role, isGlobalAdmin, mayReadQueue]);
        if (dataScopeRef.current && dataScopeRef.current !== pendingScope) {
          dataScopeRef.current = pendingScope;
          lastRequestKeyRef.current = "";
          snapshotRef.current = null;
          setSnapshot(null);
          setCapacityPlan(null);
          setCycleCapacityInput(null);
          setQueueDemandRows([]);
          setQueueReadStatus("loading");
        }
        if (!snapshotRef.current) setLoading(true);
        return;
      }
      if (!isGlobalAdmin && !userUnidadeId) {
        snapshotRef.current = null;
        setSnapshot(null);
        setCapacityPlan(null);
        setCycleCapacityInput(null);
        setQueueDemandRows([]);
        setError("Seu usuário não possui unidade definida. A consulta foi interrompida para evitar exibição fora do escopo.");
        setLoading(false);
        setIsRefreshing(false);
        return;
      }

      const effectiveUnit = isGlobalAdmin ? unitFilter : userUnidadeId;
      if (!effectiveUnit) {
        setLoading(false);
        setIsRefreshing(false);
        return;
      }

      const scopeKey = JSON.stringify([effectiveUnit, user?.id, user?.role, isGlobalAdmin, mayReadQueue]);
      const requestKey = JSON.stringify([scopeKey, periodDays, refreshKey, requestedForecastDays]);
      if (lastRequestKeyRef.current === requestKey) return;
      lastRequestKeyRef.current = requestKey;
      started = true;
      const requestId = ++requestRef.current;
      const sameScope = dataScopeRef.current === scopeKey;
      dataScopeRef.current = scopeKey;
      const hasCached = sameScope && !!snapshotRef.current;
      if (!sameScope) {
        snapshotRef.current = null;
        setSnapshot(null);
        setCapacityPlan(null);
        setCycleCapacityInput(null);
        setQueueDemandRows([]);
      }
      setLoading(!hasCached);
      setIsRefreshing(hasCached);
      setError("");
      if (!hasCached) {
        setQueueReadStatus("loading");
        setQueueWarning("");
      }
      const today = todayLocalStr();
      const horizon = Number(periodDays);
      const endDate = addDaysToDateStr(today, horizon - 1);
      const periodDates = Array.from({ length: horizon }, (_, index) => addDaysToDateStr(today, index));
      const cycleForecastDays = Math.min(CYCLE_FORECAST_MAX_DAYS, Math.max(90, horizon, requestedForecastDays));
      const cycleEndDate = addDaysToDateStr(today, Math.min(CYCLE_FORECAST_MAX_DAYS, cycleForecastDays) - 1);
      const cyclePeriodDates = Array.from({ length: Math.min(CYCLE_FORECAST_MAX_DAYS, cycleForecastDays) }, (_, index) => addDaysToDateStr(today, index));

      try {
        const availabilityRows = await fetchAllPages<any>((from, to) => {
          let query = supabase
            .from("disponibilidades" as any)
            .select("id,profissional_id,unidade_id,data_inicio,data_fim,hora_inicio,hora_fim,dias_semana,vagas_por_hora,vagas_por_dia,duracao_consulta")
            .gte("data_fim", today)
            .lte("data_inicio", cycleEndDate);
          if (effectiveUnit !== "all") query = query.eq("unidade_id", effectiveUnit);
          if (user?.role === "profissional" && user?.id) query = query.eq("profissional_id", user.id);
          return query.order("id").range(from, to);
        });

        const availabilityProfessionalIds = [...new Set(
          availabilityRows.map((row) => String(row.profissional_id || "")).filter(Boolean),
        )];

        const loadStaff = async (ids?: string[]) => {
          if (ids && ids.length === 0) return [];
          const results: any[] = [];
          const groups = ids ? chunk(ids, 100) : [null];
          for (const group of groups) {
            const rows = await fetchAllPages<any>((from, to) => {
              let query = supabase
                .from("funcionarios" as any)
                .select("id,nome,profissao,role,unidade_id,ativo,tempo_atendimento,custom_data")
                .eq("ativo", true)
                .eq("role", "profissional");
              if (group) query = query.in("id", group);
              else if (effectiveUnit !== "all") query = query.eq("unidade_id", effectiveUnit);
              if (user?.role === "profissional" && user?.id) query = query.eq("id", user.id);
              return query.order("nome", { ascending: true }).range(from, to);
            });
            results.push(...rows);
          }
          return results;
        };

        const primaryStaff = await loadStaff();
        const knownStaffIds = new Set(primaryStaff.map((row) => String(row.id)));
        const additionalIds = availabilityProfessionalIds.filter((id) => !knownStaffIds.has(id));
        const additionalStaff: any[] = [];
        for (const ids of chunk(additionalIds, 100)) additionalStaff.push(...await loadStaff(ids));

        const staffById = new Map<string, any>();
        [...primaryStaff, ...additionalStaff].forEach((row) => staffById.set(String(row.id), row));
        const targetStaff = [...staffById.values()].filter((row) =>
          row.ativo === true &&
          row.role === "profissional" &&
          !!String(row.profissao || "").trim() &&
          (user?.role !== "profissional" || String(row.id) === String(user.id)),
        );

        const unitNameById = new Map(
          visibleUnitsRef.current.map((unit) => [String(unit.id), String(unit.nome || unit.nomeExibicao || unit.id)] as const),
        );

        if (targetStaff.length === 0) {
          const emptySnapshot = buildTreatmentCapacitySnapshot({
            today,
            periodDates,
            professionals: [],
            availabilities: [],
            appointments: [],
            blocks: [],
            pendingSessions: [],
            queueDemand: [],
          });
          if (!cancelled && requestRef.current === requestId) {
            snapshotRef.current = emptySnapshot;
            setSnapshot(emptySnapshot);
            setCapacityPlan({ professionals: [], suggestions: [] });
            setCycleCapacityInput(null);
            setQueueDemandRows([]);
            setQueueReadStatus("unavailable");
            setQueueWarning("A consulta da fila não foi executada porque não há profissionais-alvo no escopo selecionado.");
            setError("Não foram encontrados profissionais ativos com profissão cadastrada no escopo selecionado.");
          }
          return;
        }

        const targetIds = targetStaff.map((row) => String(row.id));
        const [appointmentRows, blockRows, quotaRows] = await Promise.all([
          (async () => {
            const rows: any[] = [];
            for (const ids of chunk(targetIds, 100)) {
              rows.push(...await fetchAllPages<any>((from, to) => {
                let query = supabase
                  .from("agendamentos" as any)
                  .select("id,paciente_id,profissional_id,unidade_id,data,hora,status,origem")
                  .in("profissional_id", ids)
                  .gte("data", today)
                  .lte("data", cycleEndDate);
                if (effectiveUnit !== "all") query = query.eq("unidade_id", effectiveUnit);
                return query.order("id").range(from, to);
              }));
            }
            return rows;
          })(),
          fetchAllPages<any>((from, to) => supabase
            .from("bloqueios" as any)
            .select("data_inicio,data_fim,unidade_id,profissional_id,dia_inteiro,hora_inicio,hora_fim")
            .lte("data_inicio", cycleEndDate)
            .gte("data_fim", today)
            .order("id").range(from, to)),
          (async () => {
            const rows: any[] = [];
            for (const ids of chunk(targetIds, 100)) {
              rows.push(...await fetchAllPages<any>((from, to) => {
                let query = supabase
                  .from("quotas_externas" as any)
                  .select("id,profissional_interno_id,unidade_id,periodo_inicio,periodo_fim,turno,horario_inicio,horario_fim,dia_semana,ativo,vagas_total,vagas_usadas")
                  .eq("ativo", true)
                  .in("profissional_interno_id", ids)
                  .lte("periodo_inicio", cycleEndDate)
                  .gte("periodo_fim", today);
                if (effectiveUnit !== "all") query = query.eq("unidade_id", effectiveUnit);
                return query.order("id").range(from, to);
              }));
            }
            return rows;
          })(),
        ]);

        const targetPairs = new Map<string, { staff: any; unitId: string }>();
        for (const staff of targetStaff) {
          const id = String(staff.id);
          const units = new Set<string>();
          const primaryUnit = String(staff.unidade_id || "");
          if (primaryUnit && (effectiveUnit === "all" || effectiveUnit === primaryUnit)) units.add(primaryUnit);
          for (const availability of availabilityRows) {
            if (String(availability.profissional_id) !== id) continue;
            const unitId = String(availability.unidade_id || "");
            if (unitId && (effectiveUnit === "all" || effectiveUnit === unitId)) units.add(unitId);
          }
          for (const unitId of units) targetPairs.set(id + "|" + unitId, { staff, unitId });
        }

        const activePairs = new Set(targetPairs.keys());
        const cycleRows: any[] = [];
        for (const ids of chunk(targetIds, 100)) {
          cycleRows.push(...await fetchAllPages<any>((from, to) => {
            let query = supabase
              .from("treatment_cycles" as any)
              .select("id,professional_id,unit_id,status,patient_id,specialty,treatment_type,frequency")
              .in("professional_id", ids)
              .in("status", ACTIVE_CYCLE_STATUSES);
            if (effectiveUnit !== "all") query = query.eq("unit_id", effectiveUnit);
            return query.order("id").range(from, to);
          }));
        }

        const relevantCycles = cycleRows.filter((cycle) =>
          activePairs.has(String(cycle.professional_id) + "|" + String(cycle.unit_id)),
        );
        const cycleById = new Map<string, any>(
          relevantCycles.map((cycle) => [String(cycle.id), cycle] as const),
        );
        const cycleIds = relevantCycles.map((cycle) => String(cycle.id));
        const sessionRows: any[] = [];
        for (const ids of chunk(cycleIds, 100)) {
          sessionRows.push(...await fetchAllPages<any>((from, to) => supabase
            .from("treatment_sessions" as any)
            .select("cycle_id,professional_id,status,scheduled_date,appointment_id")
            .in("cycle_id", ids)
            .eq("status", "pendente_agendamento")
            .order("id").range(from, to)));
        }

        const fetchQueue = (term: string) => fetchAllPages<any>((from, to) => {
          let query = supabase
            .from("fila_espera" as any)
            .select("id,paciente_id,paciente_nome,unidade_id,profissional_id,especialidade_destino,setor,data_solicitacao_original,custom_data,status,origem_cadastro")
            .in("status", ["apto_atendimento", "apto_agendamento", "aguardando_agendamento_interno"])
            .or("especialidade_destino.ilike.%" + term + "%,setor.ilike.%" + term + "%");
          if (user?.role === "profissional") query = query.eq("profissional_id", user.id);
          if (effectiveUnit !== "all") query = query.eq("unidade_id", effectiveUnit);
          return query.order("id").range(from, to);
        });

        let queueRows: any[] = [];
        let nextQueueReadStatus: "available" | "unavailable" = "unavailable";
        let nextQueueWarning = "";
        if (mayReadQueue) {
          try {
            const queueResults = await Promise.all([
              "fisioterap", "fonoaud", "psicolog", "nutric",
              "assistente social", "enferm", "medic", "odont",
            ].map(fetchQueue));
            const uniqueQueue = new Map<string, any>();
            queueResults.flat().forEach((row) => uniqueQueue.set(String(row.id), row));
            queueRows = [...uniqueQueue.values()].filter((row) => isTreatmentSchedulingDemand({
              id: String(row.id), unitId: String(row.unidade_id || ""),
              destinationProfession: row.especialidade_destino,
              sector: row.setor, status: row.status, origin: row.origem_cadastro,
            }));
            nextQueueReadStatus = "available";
          } catch (queueError: any) {
            nextQueueWarning = queueError?.message
              ? "A demanda para agendamento não pôde ser consultada: " + queueError.message
              : "A demanda para agendamento não pôde ser consultada. Os indicadores de fila serão exibidos como não disponíveis.";
          }
        } else {
          nextQueueWarning = "Seu perfil não possui permissão de leitura da fila. Os indicadores de fila não serão exibidos.";
        }

        const professionals: CapacityPlanningProfessionalInput[] = [...targetPairs.values()].map(({ staff, unitId }) => ({
          id: String(staff.id),
          name: String(staff.nome || "Profissional sem nome"),
          profession: String(staff.profissao || ""),
          unitId,
          unitName: unitNameById.get(unitId) || unitId,
          cboCode: resolveProfessionalCbo(staff),
          appointmentDurationMinutes: Math.max(15, Number(staff.tempo_atendimento) || 30),
        }));

        const availabilities: CapacityPlanningAvailabilityInput[] = availabilityRows
          .filter((row) => targetStaff.some((staff) => String(staff.id) === String(row.profissional_id)))
          .filter((row) => effectiveUnit === "all" || String(row.unidade_id) === effectiveUnit)
          .map((row) => ({
            professionalId: String(row.profissional_id),
            unitId: String(row.unidade_id),
            startDate: String(row.data_inicio),
            endDate: String(row.data_fim),
            weekdays: Array.isArray(row.dias_semana) ? row.dias_semana.map(Number) : [],
            vacanciesPerDay: Math.max(0, Number(row.vagas_por_dia) || 0),
            startTime: String(row.hora_inicio || ""),
            endTime: String(row.hora_fim || ""),
            vacanciesPerHour: Math.max(0, Number(row.vagas_por_hora) || 0),
          }));

        const appointments: CapacityPlanningAppointmentInput[] = appointmentRows.map((row) => ({
          id: String(row.id || ""),
          patientId: String(row.paciente_id || ""),
          professionalId: String(row.profissional_id),
          unitId: String(row.unidade_id),
          date: String(row.data || ""),
          time: row.hora ? String(row.hora) : null,
          status: String(row.status || ""),
          origin: row.origem ? String(row.origem) : null,
        }));

        const blocks: CapacityBlockInput[] = blockRows.map((row) => ({
          startDate: String(row.data_inicio || ""),
          endDate: String(row.data_fim || ""),
          unitId: row.unidade_id ? String(row.unidade_id) : null,
          professionalId: row.profissional_id ? String(row.profissional_id) : null,
          allDay: row.dia_inteiro === true || (row.dia_inteiro == null && (!row.hora_inicio || !row.hora_fim)),
          startTime: row.hora_inicio ? String(row.hora_inicio) : null,
          endTime: row.hora_fim ? String(row.hora_fim) : null,
        }));

        const pendingSessions: PendingTreatmentSessionInput[] = sessionRows.flatMap((session) => {
          const cycle = cycleById.get(String(session.cycle_id));
          if (!cycle) return [];
          return [{
            professionalId: String(session.professional_id || cycle.professional_id),
            unitId: String(cycle.unit_id),
            cycleStatus: String(cycle.status),
            status: String(session.status),
            scheduledDate: session.scheduled_date ? String(session.scheduled_date) : null,
            appointmentId: session.appointment_id ? String(session.appointment_id) : null,
          }];
        });

        const appointmentLinks = new Set<string>();
        // Only check candidates that could actually enter the regulated roster.
        const possible = queueRows.filter(r => r.status === "apto_atendimento" && r.especialidade_destino && extractExplicitCboCode(r.custom_data, r.especialidade_destino));
        for (const ids of chunk(possible.map(r=>String(r.id)))) {
          const { data, error } = await supabase.from("agendamentos").select("id").in("id", ids);
          if (error) { nextQueueReadStatus = "unavailable"; nextQueueWarning = "Não foi possível conferir vínculos da fila."; break; }
          data.forEach(a=>appointmentLinks.add(a.id));
        }
        const patientKey = (patient: string, unit: string, specialty: string) => JSON.stringify([patient,unit,classifyTreatmentCapacitySpecialty(specialty)]);
        const bookedPatients = new Set(appointmentRows.filter(a=>statusOcupaVaga(a.status)).map(a=>patientKey(a.paciente_id,a.unidade_id,staffById.get(a.profissional_id)?.profissao)));
        const inTreatment = new Set(relevantCycles.map(c=>patientKey(c.patient_id,c.unit_id,c.specialty || staffById.get(c.professional_id)?.profissao)));
        const queueDemand: QueueDemandInput[] = queueRows.map((row) => ({
          id: String(row.id),
          unitId: String(row.unidade_id || ""),
          professionalId: row.profissional_id ? String(row.profissional_id) : null,
          patientId: row.paciente_id || undefined,
          patientName: row.paciente_nome || undefined,
          linkedToAppointment: appointmentLinks.has(row.id) || bookedPatients.has(patientKey(row.paciente_id,row.unidade_id,row.especialidade_destino)),
          inTreatment: inTreatment.has(patientKey(row.paciente_id,row.unidade_id,row.especialidade_destino)),
          destinationProfession: row.especialidade_destino ? String(row.especialidade_destino) : null,
          sector: row.setor ? String(row.setor) : null,
          requestDate: row.data_solicitacao_original ? String(row.data_solicitacao_original) : null,
          cboCode: extractExplicitCboCode(row.custom_data, row.especialidade_destino),
          status: String(row.status || ""),
          origin: row.origem_cadastro ? String(row.origem_cadastro) : null,
        }));

        const capacityInput: CapacityPlanningInput = {
          today, endDate, periodDates, professionals, availabilities, appointments,
          blocks, externalQuotas: quotaRows as ExternalQuotaWindow[], pendingSessions, queueDemand,
        };
        const nextCapacityPlan = buildTreatmentCapacityPlan({
          today,
          endDate,
          periodDates,
          professionals,
          availabilities,
          appointments,
          blocks,
          externalQuotas: quotaRows as ExternalQuotaWindow[],
          pendingSessions,
          queueDemand,
        });
        const nextCycleCapacityInput: CapacityPlanningInput = {
          ...capacityInput, endDate: cycleEndDate, periodDates: cyclePeriodDates,
        };

        const nextSnapshot = buildTreatmentCapacitySnapshot({
          today,
          periodDates,
          professionals,
          availabilities,
          appointments,
          blocks,
          pendingSessions,
          queueDemand,
        });

        if (!cancelled && requestRef.current === requestId) {
          snapshotRef.current = nextSnapshot;
          setSnapshot(nextSnapshot);
          setSharedPatients(buildSharedPatientsSummary(relevantCycles.map((c) => ({ patientId: String(c.patient_id || ""), specialty: c.specialty || c.treatment_type }))));
          setCapacityPlan(nextCapacityPlan);
          setCycleCapacityInput(nextCycleCapacityInput);
          setAdmissionFrequencyHistory(relevantCycles.map(c=>({professional_id:String(c.professional_id),unit_id:String(c.unit_id),status:String(c.status),frequency:String(c.frequency||"")})));
          setQueueDemandRows(nextQueueReadStatus === "available" ? queueDemand : []);
          setQueueReadStatus(nextQueueReadStatus);
          setQueueWarning(nextQueueWarning);
          setError("");
          setLoadedAt(Date.now());
          setLoadedPeriodDays(periodDays);
        }
      } catch (loadError: any) {
        if (!cancelled && requestRef.current === requestId) {
          if (!hasCached) {
            snapshotRef.current = null;
            setSnapshot(null);
            setCapacityPlan(null);
            setCycleCapacityInput(null);
            setQueueDemandRows([]);
            setQueueReadStatus("unavailable");
            setQueueWarning("Os indicadores de fila estão indisponíveis porque a leitura geral falhou.");
          }
          setError((hasCached ? "A atualização falhou; os dados anteriores foram mantidos. " : "") +
            (loadError?.message || "Não foi possível consultar os dados de capacidade e demanda."));
        }
      } finally {
        finished = true;
        if (!cancelled && requestRef.current === requestId) {
          setLoading(false);
          setIsRefreshing(false);
        }
      }
    };

    void run();
    return () => { cancelled = true; if (started && !finished) lastRequestKeyRef.current = ""; };
  }, [isOpen, periodDays, unitFilter, refreshKey, isGlobalAdmin, userUnidadeId, user?.id, user?.role, permissionsLoading, mayReadQueue, requestedForecastDays]);

  const professionalOptions = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.professionals.filter((row) =>
      specialtyFilter === "all" || row.specialty === specialtyFilter,
    );
  }, [snapshot, specialtyFilter]);

  useEffect(() => {
    if (!cycleCapacityInput?.professionals.length) { setCycleSimulationProfessional(""); return; }
    const keys = new Set(cycleCapacityInput.professionals.map((row) => row.id + "|" + row.unitId));
    if (!keys.has(cycleSimulationProfessional)) {
      const first = cycleCapacityInput.professionals[0];
      setCycleSimulationProfessional(first.id + "|" + first.unitId);
      setCycleSimulationSessions(String(getDefaultSessionsByProfession(first.profession)));
    }
  }, [cycleCapacityInput, cycleSimulationProfessional]);

  const cycleSimulationResult = useMemo<TreatmentCycleFeasibilityResult | null>(() => {
    if (!cycleCapacityInput || !cycleSimulationProfessional) return null;
    const [professionalId, unitId] = cycleSimulationProfessional.split("|");
    return buildTreatmentCycleFeasibility({ ...cycleCapacityInput, professionalId, unitId, startDate: cycleSimulationStart, frequency: cycleSimulationFrequency, weekdays: cycleSimulationWeekdays, totalSessions: Number(cycleSimulationSessions), shift: cycleSimulationShift });
  }, [cycleCapacityInput, cycleSimulationProfessional, cycleSimulationStart, cycleSimulationFrequency, cycleSimulationWeekdays, cycleSimulationSessions, cycleSimulationShift]);

  const toggleCycleWeekday = (weekday: number, checked: boolean) => setCycleSimulationWeekdays((current) => checked ? [...new Set([...current, weekday])].sort((a, b) => a - b) : current.filter((day) => day !== weekday));

  const visibleProfessionals = useMemo(() => {
    return professionalOptions.filter((row) =>
      professionalFilter === "all" ||
      professionalFilter === row.professionalId + "|" + row.unitId,
    );
  }, [professionalOptions, professionalFilter]);

  const selectedProfessional = professionalOptions.find((row) =>
    professionalFilter === row.professionalId + "|" + row.unitId,
  );

  const visibleProfessionalPlans = useMemo(() => {
    const visibleKeys = new Set(visibleProfessionals.map((row) => row.professionalId + "|" + row.unitId));
    return (capacityPlan?.professionals || []).filter((row) =>
      visibleKeys.has(row.professionalId + "|" + row.unitId),
    );
  }, [capacityPlan, visibleProfessionals]);

  const operationalProfessionals = useMemo(() => {
    const keys = new Set(visibleProfessionals.map(row => row.professionalId + "|" + row.unitId));
    return (cycleCapacityInput?.professionals || []).filter(row => keys.has(row.id + "|" + row.unitId));
  }, [cycleCapacityInput, visibleProfessionals]);

  const planByProfessional = useMemo(() => new Map(
    visibleProfessionalPlans.map((row) => [row.professionalId + "|" + row.unitId, row] as const),
  ), [visibleProfessionalPlans]);

  const visibleSuggestions = useMemo(() => {
    return (capacityPlan?.suggestions || []).filter((row) =>
      (specialtyFilter === "all" || row.specialty === specialtyFilter) &&
      (!selectedProfessional ||
        (row.professionalId === selectedProfessional.professionalId &&
          row.unitId === selectedProfessional.unitId)),
    );
  }, [capacityPlan, specialtyFilter, selectedProfessional]);

  const visibleSpecialties = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.specialties
      .filter((row) =>
        (specialtyFilter === "all" || row.specialty === specialtyFilter) &&
        (!selectedProfessional || row.specialty === selectedProfessional.specialty),
      )
      .map((summary) => {
        const rows = visibleProfessionals.filter((row) => row.specialty === summary.specialty);
        const plans = visibleProfessionalPlans.filter((row) => row.specialty === summary.specialty);
        const sum = (selector: (row: (typeof rows)[number]) => number) =>
          rows.reduce((total, row) => total + selector(row), 0);
        const sumPlan = (selector: (row: (typeof plans)[number]) => number) =>
          plans.reduce((total, row) => total + selector(row), 0);
        return {
          ...summary,
          configuredSlots: sum((row) => row.configuredSlots),
          scheduledDays: sum((row) => row.scheduledDays),
          blockedDays: sum((row) => row.blockedDays),
          partialBlockDays: sum((row) => row.partialBlockDays),
          multipleWindowDays: sum((row) => row.multipleWindowDays),
          occupiedAppointments: sum((row) => row.occupiedAppointments),
          appointmentsWithoutAvailableSchedule: sum((row) => row.appointmentsWithoutAvailableSchedule),
          pendingSessions: sum((row) => row.pendingSessions),
          pendingDated: sum((row) => row.pendingDated),
          pendingUndated: sum((row) => row.pendingUndated),
          pendingOverdue: sum((row) => row.pendingOverdue),
          pendingWithAppointmentLink: sum((row) => row.pendingWithAppointmentLink),
          queueAssignedCompatible: sum((row) => row.assignedQueueDemand),
          queueAssignedUnconfirmable: sum((row) => row.assignedQueueUnconfirmable),
          queueAssignedIncompatible: sum((row) => row.assignedQueueIncompatible),
          availableAppointments: sumPlan((row) => row.availableAppointments),
          availableAfterProjectedDemand: sumPlan((row) => row.availableAfterProjectedDemand),
          sameDayExternalReserved: sumPlan((row) => row.sameDayExternalReserved),
          periodQuotaRemaining: sumPlan((row) => row.periodQuotaRemaining),
          reviewDays: sumPlan((row) => row.reviewDays),
        };
      });
  }, [snapshot, specialtyFilter, selectedProfessional, visibleProfessionals, visibleProfessionalPlans]);

  const unitSummaries = useMemo(() => {
    const units = new Map<string, {
      unitId: string;
      unitName: string;
      professionals: number;
      configuredSlots: number;
      occupiedAppointments: number;
      pendingSessions: number;
      queueCompatible: number;
      queueUnconfirmable: number;
      availableAppointments: number;
      sameDayExternalReserved: number;
      periodQuotaRemaining: number;
      reviewDays: number;
    }>();
    for (const row of visibleProfessionals) {
      const key = row.unitId;
      const current = units.get(key) || {
        unitId: row.unitId,
        unitName: row.unitName,
        professionals: 0,
        configuredSlots: 0,
        occupiedAppointments: 0,
        pendingSessions: 0,
        queueCompatible: 0,
        queueUnconfirmable: 0,
        availableAppointments: 0,
        sameDayExternalReserved: 0,
        periodQuotaRemaining: 0,
        reviewDays: 0,
      };
      const plan = planByProfessional.get(row.professionalId + "|" + row.unitId);
      current.professionals += 1;
      current.configuredSlots += row.configuredSlots;
      current.occupiedAppointments += row.occupiedAppointments;
      current.pendingSessions += row.pendingSessions;
      current.queueCompatible += row.assignedQueueDemand;
      current.queueUnconfirmable += row.assignedQueueUnconfirmable + row.assignedQueueIncompatible;
      current.availableAppointments += plan?.availableAppointments || 0;
      current.sameDayExternalReserved += plan?.sameDayExternalReserved || 0;
      current.periodQuotaRemaining += plan?.periodQuotaRemaining || 0;
      current.reviewDays += plan?.reviewDays || 0;
      units.set(key, current);
    }
    return [...units.values()].sort((a, b) => a.unitName.localeCompare(b.unitName, "pt-BR"));
  }, [visibleProfessionals, planByProfessional]);

  const scenarioGroups = useMemo<TreatmentDemandScenarioGroupInput[]>(() => {
    const groups = new Map<string, TreatmentDemandScenarioGroupInput>();
    const ensureGroup = (unitId: string, specialty: TreatmentCapacitySpecialty) => {
      const key = unitId + "|" + specialty;
      const existing = groups.get(key);
      if (existing) return existing;
      const professional = visibleProfessionals.find((row) => row.unitId === unitId && row.specialty === specialty);
      const unitName = professional?.unitName ||
        unidadesVisiveis.find((unit) => String(unit.id) === unitId)?.nome ||
        unitId;
      const created: TreatmentDemandScenarioGroupInput = {
        unitId,
        unitName,
        specialty,
        availableAppointments: 0,
        pendingSessions: 0,
        requestDates: [],
      };
      groups.set(key, created);
      return created;
    };

    visibleProfessionalPlans.forEach((plan) => {
      ensureGroup(plan.unitId, plan.specialty).availableAppointments += plan.availableAppointments;
    });
    visibleProfessionals.forEach((professional) => {
      ensureGroup(professional.unitId, professional.specialty).pendingSessions += professional.pendingSessions;
    });
    queueDemandRows.forEach((request) => {
      if (request.professionalId || !request.unitId) return;
      const specialty = classifyTreatmentCapacitySpecialty(request.destinationProfession || "") ||
        classifyTreatmentCapacitySpecialty(request.sector || "");
      if (!specialty) return;
      ensureGroup(request.unitId, specialty).requestDates.push(request.requestDate || null);
    });

    return [...groups.values()].filter((group) => group.requestDates.length > 0);
  }, [visibleProfessionalPlans, visibleProfessionals, queueDemandRows, unidadesVisiveis]);

  return (
    <section className="clinical-premium space-y-3 p-3" aria-label="Visão de capacidade e demanda">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-0"><span className="clinical-dock-icon clinical-tone-teal"><Users className="w-4 h-4"/></span><div className="min-w-0"><h2 className="text-sm font-semibold">Capacidade e demanda</h2><p className="text-xs text-muted-foreground">Mapa de vagas, ciclos em andamento e planejamento de novas admissões por unidade e profissional.</p></div></div>
        <div className="flex flex-wrap gap-2">
          {isOpen && authorizedDataScope && !loading && !error && cycleCapacityInput && <MapaVagasSemanalPrint input={cycleCapacityInput} professionals={operationalProfessionals} loadedAt={loadedAt} periodDays={Number(loadedPeriodDays)} disabled={isRefreshing || loadedPeriodDays !== periodDays} />}
          {isOpen && (
            <Button variant="outline" size="sm" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading || isRefreshing}>
              <RefreshCw className={`mr-2 h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} /> {isRefreshing ? "Atualizando…" : "Atualizar"}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setIsOpen((value) => !value)}>
            {isOpen ? "Recolher análise" : "Abrir análise"}
          </Button>
        </div>
      </div>

      {isOpen && (
      <>
      {isRefreshing && <p role="status" className="text-xs text-muted-foreground">Atualizando os dados em segundo plano; a análise anterior permanece disponível.</p>}
      {snapshot && loadedPeriodDays !== periodDays && <p role="status" className="text-xs text-muted-foreground">Exibindo o período anterior ({loadedPeriodDays} dias) até a atualização de {periodDays} dias terminar.</p>}
      <div className="rounded-xl border bg-card p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-teal-600"/><div><h3 className="font-semibold text-sm">Filtros do planejamento</h3><p className="text-xs text-muted-foreground">Aplicados à visão geral, mapa, admissões e impressão.</p></div></div>{snapshot&&<p className="text-xs text-muted-foreground">Base: {loadedPeriodDays} dias · {loadedAt?new Date(loadedAt).toLocaleString("pt-BR"):"—"}</p>}</div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Período da capacidade</p>
          <Select value={periodDays} onValueChange={(value) => { setPeriodDays(value); setRequestedForecastDays(90); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Próximos 7 dias</SelectItem>
              <SelectItem value="15">Próximos 15 dias</SelectItem>
              <SelectItem value="30">Próximos 30 dias</SelectItem>
              <SelectItem value="60">Próximos 60 dias</SelectItem>
              <SelectItem value="90">Próximos 90 dias</SelectItem>
            </SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">Janela de ofertas e inícios. A continuidade pode exigir projeção além deste período.</p>
        </div>
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Unidade</p>
          {isGlobalAdmin ? (
            <Select value={unitFilter} onValueChange={(value) => { setUnitFilter(value); setRequestedForecastDays(90); }}>
              <SelectTrigger><SelectValue placeholder="Selecione a unidade" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as unidades</SelectItem>
                {unidadesVisiveis.map((unit) => (
                  <SelectItem key={unit.id} value={unit.id}>{unit.nome || unit.nomeExibicao || unit.id}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="flex h-10 items-center rounded-md border border-input px-3 text-sm">
              {unidadesVisiveis.find((unit) => unit.id === userUnidadeId)?.nome || userUnidadeId || "Unidade não definida"}
            </div>
          )}
        </div>
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Especialidade</p>
          <Select value={specialtyFilter} onValueChange={setSpecialtyFilter}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as profissões</SelectItem>
              {(snapshot?.specialties || []).map((row) => (
                <SelectItem key={row.specialty} value={row.specialty}>{row.specialty}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Profissional</p>
          <Select value={professionalFilter} onValueChange={setProfessionalFilter}>
            <SelectTrigger><SelectValue placeholder="Todos os profissionais" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os profissionais</SelectItem>
              {professionalOptions.map((row) => (
                <SelectItem key={row.professionalId + "|" + row.unitId} value={row.professionalId + "|" + row.unitId}>
                  {row.professionalName} · {row.unitName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      </div>

      {queueWarning && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-700 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{queueWarning}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((item) => <div key={item} className="h-24 animate-pulse rounded-lg bg-muted" />)}
        </div>
      ) : snapshot && authorizedDataScope ? (
        <>
          <nav aria-label="Navegação da capacidade e demanda" className="flex flex-wrap gap-2 rounded-lg border bg-muted/30 p-2 text-xs">{[{id:"capacidade-visao-geral",label:"Visão geral e mapa",Icon:LayoutDashboard},{id:"capacidade-planejamento",label:"Admissões e linha do tempo",Icon:BrainCircuit},{id:"capacidade-auditoria",label:"Simulação individual e auditoria",Icon:ClipboardList}].filter(x=>x.id!=="capacidade-planejamento"||hasPermission("tratamento","can_view")).map(({id,label,Icon})=><button key={id} type="button" className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-2 font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={()=>{if(id==="capacidade-planejamento")setPlanningOpenRequest(v=>v+1);const target=document.getElementById(id);if(target instanceof HTMLDetailsElement)target.open=true;target?.scrollIntoView?.({block:"start",behavior:"smooth"});}}><Icon className="h-4 w-4"/>{label}</button>)}</nav>
          <div id="capacidade-visao-geral" className="scroll-mt-20">{cycleCapacityInput && <RegulationCockpit input={cycleCapacityInput} period={Number(loadedPeriodDays)} professionals={operationalProfessionals}
            queueAvailable={mayReadQueue && !permissionsLoading && queueReadStatus === "available"} canSchedule={!isRefreshing && !error && !permissionsLoading && loadedPeriodDays===periodDays && !!user && ["recepcao","master","gestao","coordenador"].includes(user.role) && hasPermission("agenda","can_view") && hasPermission("agenda","can_create")} />}</div>
          <div id="capacidade-planejamento" className="scroll-mt-20">{cycleCapacityInput && hasPermission("tratamento","can_view") && <TreatmentAdmissionPanel input={cycleCapacityInput} professionals={operationalProfessionals}
            frequencyHistory={admissionFrequencyHistory} queueAvailable={mayReadQueue && !permissionsLoading && queueReadStatus === "available" && (isGlobalAdmin || user?.role === "master" || (hasPermission("agenda","can_view") && hasPermission("fila","can_view")))} periodDays={Number(loadedPeriodDays)} loadedAt={loadedAt} disabled={isRefreshing || !!error || permissionsLoading || loadedPeriodDays !== periodDays}
            maySeeNames={!!user && ["master","profissional","gestao","coordenador"].includes(user.role) && !permissionsLoading && hasPermission("tratamento","can_view") && hasPermission("pacientes","can_view")}
            scopeKey={JSON.stringify([user?.id,user?.role,isGlobalAdmin,unitFilter,userUnidadeId,mayReadQueue,specialtyFilter,professionalFilter])}
            openRequest={planningOpenRequest} preferredProfessionalKey={professionalFilter==="all"?"":professionalFilter}
            onRefreshCapacity={()=>setRefreshKey(v=>v+1)} onExtendForecast={extendForecast} />}</div>
          <details id="capacidade-auditoria" className="space-y-4 scroll-mt-20 rounded-xl border bg-card p-3"><summary className="cursor-pointer font-semibold">Simulação individual, detalhamento técnico e auditoria de capacidade</summary>
          <div className="space-y-4 rounded-lg border border-border p-4" aria-label="Simulação de tratamento completo">
            <div><h3 className="font-semibold text-foreground">Verificar capacidade para tratamento completo</h3><p className="text-sm text-muted-foreground">Simula todas as sessões conforme frequência, dias escolhidos, turno, horários livres, bloqueios, agendamentos e sessões pendentes com data. A janela é calculada conforme o ciclo, com limite de 10 anos. Não reserva vagas nem cria agendamentos.</p></div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="space-y-1"><Label>Profissional</Label><Select value={cycleSimulationProfessional} onValueChange={(value) => {
                setCycleSimulationProfessional(value);
                const professional = cycleCapacityInput?.professionals.find((row) => row.id + "|" + row.unitId === value);
                if (professional) setCycleSimulationSessions(String(getDefaultSessionsByProfession(professional.profession)));
              }}><SelectTrigger><SelectValue placeholder="Selecione o profissional" /></SelectTrigger><SelectContent>{(cycleCapacityInput?.professionals || []).map((row) => <SelectItem key={row.id + "|" + row.unitId} value={row.id + "|" + row.unitId}>{row.name} · {row.unitName}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1"><Label>Frequência</Label><Select value={cycleSimulationFrequency} onValueChange={setCycleSimulationFrequency}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="1x_semana">1 vez por semana</SelectItem><SelectItem value="2x_semana">2 vezes por semana</SelectItem><SelectItem value="3x_semana">3 vezes por semana</SelectItem><SelectItem value="4x_semana">4 vezes por semana</SelectItem><SelectItem value="5x_semana">5 vezes por semana</SelectItem><SelectItem value="6x_semana">6 vezes por semana</SelectItem><SelectItem value="mensal">Mensal</SelectItem><SelectItem value="manual">Manual (semanal)</SelectItem></SelectContent></Select></div>
              <div className="space-y-1"><Label htmlFor="cycle-simulation-sessions">Quantidade de sessões</Label><Input id="cycle-simulation-sessions" type="number" min={1} max={200} value={cycleSimulationSessions} onChange={(event) => setCycleSimulationSessions(event.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="cycle-simulation-start">Data inicial</Label><Input id="cycle-simulation-start" type="date" min={cycleCapacityInput?.today || todayLocalStr()} value={cycleSimulationStart} onChange={(event) => setCycleSimulationStart(event.target.value)} /></div>
              <div className="space-y-1"><Label>Turno</Label><Select value={cycleSimulationShift} onValueChange={(value) => setCycleSimulationShift(value as TreatmentCycleShiftFilter)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="qualquer">Qualquer turno</SelectItem><SelectItem value="Manhã">Manhã</SelectItem><SelectItem value="Tarde">Tarde</SelectItem><SelectItem value="Noite">Noite</SelectItem></SelectContent></Select></div>
              {onCreateFromSimulation && <div className="space-y-1 md:col-span-3"><Label htmlFor="cycle-simulation-type">Tipo de tratamento (necessário para criar o ciclo)</Label><Input id="cycle-simulation-type" value={cycleSimulationTreatmentType} onChange={(event) => setCycleSimulationTreatmentType(event.target.value)} placeholder="Descreva o tratamento definido pelo profissional" /></div>}
            </div>
            {FREQUENCY_WEEKDAY_COUNT[cycleSimulationFrequency] && <div className="space-y-2"><Label>Dias da semana ({cycleSimulationWeekdays.length}/{FREQUENCY_WEEKDAY_COUNT[cycleSimulationFrequency]})</Label><div className="flex flex-wrap gap-4">{CYCLE_WEEKDAYS.map((day) => <label key={day.value} className="flex items-center gap-2 text-sm"><Checkbox checked={cycleSimulationWeekdays.includes(day.value)} onCheckedChange={(checked) => toggleCycleWeekday(day.value, checked === true)} />{day.label}</label>)}</div></div>}
            {cycleSimulationResult && <div className="rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{cycleSimulationResult.status === "confirmável" ? "Capacidade encontrada para o ciclo completo" : cycleSimulationResult.status === "revisão" ? "Necessita revisão" : cycleSimulationResult.status === "insuficiente" ? "Capacidade insuficiente" : "Revise os dados"}</p><span className="text-sm tabular-nums">{cycleSimulationResult.feasibleSessions}/{cycleSimulationResult.requestedSessions} sessões</span></div>
              <p className="mt-1 text-sm">{cycleSimulationResult.message}</p>
              {cycleCapacityInput && cycleSimulationProfessional && simulationForecastDays > cycleCapacityInput.periodDates.length &&
                (cycleSimulationResult.status === "insuficiente" || (cycleSimulationResult.status === "inválido" && cycleSimulationStart > cycleCapacityInput.endDate)) &&
                <Button type="button" size="sm" variant="outline" className="mt-3" disabled={isRefreshing || loading}
                  onClick={() => setRequestedForecastDays(simulationForecastDays)}>
                  Ampliar análise para {simulationForecastDays} dias
                </Button>}
              {cycleSimulationResult.status === "confirmável" && onCreateFromSimulation && <div className="mt-3 space-y-2">
                <Button type="button" size="sm" onClick={() => {
                  const [professionalId, unitId] = cycleSimulationProfessional.split("|");
                  onCreateFromSimulation({ professionalId, unitId, frequency: cycleSimulationFrequency,
                    totalSessions: Number(cycleSimulationSessions), startDate: cycleSimulationStart,
                    weekdays: [...cycleSimulationWeekdays], treatmentType: cycleSimulationTreatmentType.trim() });
                }}>Criar ciclo com estes parâmetros</Button>
                <p className="text-xs text-muted-foreground">O paciente e o tipo de tratamento são obrigatórios no formulário. {cycleSimulationShift !== "qualquer" && `O turno ${cycleSimulationShift.toLowerCase()} foi usado apenas na simulação e não é fixado no ciclo. `}Nada é salvo antes da confirmação.</p>
              </div>}
              {cycleSimulationResult.dates.length > 0 && <div className="mt-3 grid grid-cols-1 gap-1 text-xs sm:grid-cols-2 lg:grid-cols-3">{cycleSimulationResult.dates.slice(0, 12).map((row) => <div key={row.date} className="rounded border border-border/60 px-2 py-1">{row.date.split("-").reverse().join("/")} · {row.shiftLabels.join(" | ")}</div>)}</div>}
            </div>}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {visibleSpecialties.map((row) => (
              <Card key={row.specialty} className={specialtyColor(row.specialty)}>
                <CardHeader className="pb-2"><CardTitle className="text-base">{row.specialty}</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div><p className="text-xs text-muted-foreground">Vagas programadas (brutas)</p><p className="font-semibold tabular-nums">{formatNumber(row.configuredSlots)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Capacidade disponível após demanda</p><p className="font-semibold tabular-nums">{capacityPlan ? formatNumber(row.availableAfterProjectedDemand) : "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Reserva externa de data específica</p><p className="font-semibold tabular-nums">{capacityPlan ? formatNumber(row.sameDayExternalReserved) : "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Saldo de cotas de período (externas)</p><p className="font-semibold tabular-nums">{capacityPlan ? formatNumber(row.periodQuotaRemaining) : "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Dias que exigem revisão da grade</p><p className="font-semibold tabular-nums">{capacityPlan ? formatNumber(row.reviewDays) : "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Agendamentos ativos</p><p className="font-semibold tabular-nums">{formatNumber(row.occupiedAppointments)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Sessões pendentes</p><p className="font-semibold tabular-nums">{formatNumber(row.pendingSessions)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Solicitações aptas</p><p className="font-semibold tabular-nums">{queueReadStatus === "available" ? formatNumber(row.queueDemand) : "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Sessões com data vencida</p><p className="font-semibold tabular-nums">{formatNumber(row.pendingOverdue)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Sessões sem data</p><p className="font-semibold tabular-nums">{formatNumber(row.pendingUndated)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Dias com bloqueio integral</p><p className="font-semibold tabular-nums">{formatNumber(row.blockedDays)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Dias com bloqueio parcial</p><p className="font-semibold tabular-nums">{formatNumber(row.partialBlockDays)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Atribuições compatíveis por CBO</p><p className="font-semibold tabular-nums">{queueReadStatus === "available" ? formatNumber(row.queueAssignedCompatible) : "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Atribuições incompatíveis</p><p className="font-semibold tabular-nums">{queueReadStatus === "available" ? formatNumber(row.queueAssignedIncompatible) : "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Atribuições não confirmáveis</p><p className="font-semibold tabular-nums">{queueReadStatus === "available" ? formatNumber(row.queueAssignedUnconfirmable) : "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Solicitações sem CBO de destino</p><p className="font-semibold tabular-nums">{queueReadStatus === "available" ? formatNumber(row.queueWithoutCbo) : "—"}</p></div>
                  <div className="col-span-2 border-t border-border/60 pt-2">
                    <p className="text-xs text-muted-foreground">Espera com data original válida</p>
                    <p className="font-semibold">{row.averageWaitDays === null ? "Sem base de datas válida" : "Média de " + formatNumber(row.averageWaitDays) + " dia(s) • Mais antiga: " + formatNumber(row.oldestWaitDays || 0) + " dia(s)"}</p>
                    <p className="text-xs text-muted-foreground">{queueReadStatus === "available" ? formatNumber(row.queueWithoutValidRequestDate) : "—"} solicitação(ões) sem data original válida, fora da média</p>
                    <p className="text-xs text-muted-foreground">{queueReadStatus === "available" ? formatNumber(row.queueUnassigned) : "—"} solicitação(ões) sem profissional direcionado</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="min-w-[760px] w-full text-left text-sm">
              <caption className="px-3 py-2 text-left font-semibold">Resumo por unidade no escopo selecionado</caption>
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Unidade</th>
                  <th className="px-3 py-2 text-right font-medium">Profissionais</th>
                  <th className="px-3 py-2 text-right font-medium">Vagas programadas</th>
                  <th className="px-3 py-2 text-right font-medium">Capacidade livre estimada</th>
                  <th className="px-3 py-2 text-right font-medium">Agendamentos</th>
                  <th className="px-3 py-2 text-right font-medium">Sessões pendentes</th>
                  <th className="px-3 py-2 text-right font-medium">Fila compatível / não confirmável</th>
                </tr>
              </thead>
              <tbody>
                {unitSummaries.map((row) => (
                  <tr key={row.unitId} className="border-t border-border">
                    <td className="px-3 py-3 font-medium">{row.unitName}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.professionals)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.configuredSlots)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{capacityPlan ? formatNumber(row.availableAppointments) : "—"}<p className="text-xs text-muted-foreground">{formatNumber(row.reviewDays)} dia(s) para revisar</p></td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.occupiedAppointments)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.pendingSessions)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{queueReadStatus === "available" ? formatNumber(row.queueCompatible) + " / " + formatNumber(row.queueUnconfirmable) : "—"}</td>
                  </tr>
                ))}
                {unitSummaries.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">Nenhuma unidade encontrada para os filtros selecionados.</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="min-w-[1040px] w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Profissional</th>
                  <th className="px-3 py-2 font-medium">Especialidade / CBO</th>
                  <th className="px-3 py-2 font-medium">Unidade</th>
                  <th className="px-3 py-2 text-right font-medium">Vagas programadas</th>
                  <th className="px-3 py-2 text-right font-medium">Capacidade livre calculada</th>
                  <th className="px-3 py-2 font-medium">Próximos horários/faixas</th>
                  <th className="px-3 py-2 text-right font-medium">Agendamentos</th>
                  <th className="px-3 py-2 text-right font-medium">Sessões pendentes</th>
                  <th className="px-3 py-2 text-right font-medium">Fila compatível</th>
                  <th className="px-3 py-2 text-right font-medium">Fila não confirmável</th>
                </tr>
              </thead>
              <tbody>
                {visibleProfessionals.map((row) => (
                  <tr key={row.professionalId + "|" + row.unitId} className="border-t border-border">
                    <td className="px-3 py-3 font-medium">{row.professionalName}</td>
                    <td className="px-3 py-3">{row.specialty}<p className="text-xs text-muted-foreground">{row.cboCode ? "CBO " + row.cboCode : "CBO não cadastrado"}</p></td>
                    <td className="px-3 py-3">{row.unitName}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.configuredSlots)}<p className="text-xs text-muted-foreground">{formatNumber(row.scheduledDays)} dia(s) programado(s) • {formatNumber(row.multipleWindowDays)} com múltiplas faixas</p></td>
                    <td className="px-3 py-3 text-right tabular-nums">{capacityPlan ? formatNumber(planByProfessional.get(row.professionalId + "|" + row.unitId)?.availableAfterProjectedDemand || 0) : "—"}<p className="text-xs text-muted-foreground">{capacityPlan ? formatNumber(planByProfessional.get(row.professionalId + "|" + row.unitId)?.availableForInitialEvaluation || 0) + " vaga(s) simples para avaliação inicial" : "—"}</p>{capacityPlan && (planByProfessional.get(row.professionalId + "|" + row.unitId)?.shiftCapacity || []).length > 0 && <p className="text-xs text-muted-foreground">{(planByProfessional.get(row.professionalId + "|" + row.unitId)?.shiftCapacity || []).map((shift) => shift.shift + ": " + formatNumber(shift.availableAppointments)).join(" • ")} por turno, antes da demanda pendente</p>}<p className="text-xs text-amber-600">Ciclo completo: exige simulação individual</p></td>
                    <td className="px-3 py-3 text-right text-xs">{(planByProfessional.get(row.professionalId + "|" + row.unitId)?.nextWindows || []).map((window) => <div key={window.date + window.label}>{window.date} · {window.shift}: {window.label} ({typeof window.freeAppointments === "number" ? formatNumber(window.freeAppointments) : "—"})</div>)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.occupiedAppointments)}{row.appointmentsWithoutAvailableSchedule > 0 && <p className="text-xs text-amber-600">{formatNumber(row.appointmentsWithoutAvailableSchedule)} sem grade ou dentro de bloqueio</p>}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.pendingSessions)}<p className="text-xs text-muted-foreground">{formatNumber(row.pendingUndated)} sem data • {formatNumber(row.pendingOverdue)} vencida(s)</p>{row.pendingWithAppointmentLink > 0 && <p className="text-xs text-amber-600">{formatNumber(row.pendingWithAppointmentLink)} pendente(s) com vínculo</p>}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{queueReadStatus === "available" ? formatNumber(row.assignedQueueDemand) : "—"}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{queueReadStatus === "available" ? formatNumber(row.assignedQueueUnconfirmable + row.assignedQueueIncompatible) : "—"}</td>
                  </tr>
                ))}
                {visibleProfessionals.length === 0 && <tr><td colSpan={10} className="px-3 py-6 text-center text-muted-foreground">Nenhum profissional encontrado para os filtros selecionados.</td></tr>}
              </tbody>
            </table>
          </div>

          {sharedPatients && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><Users className="h-4 w-4" />Pacientes compartilhados (multiprofissional)</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p><strong>{formatNumber(sharedPatients.totalPatients)}</strong> paciente(s) com ciclos ativos em 2 ou mais especialidades no escopo selecionado.</p>
                {sharedPatients.combinations.map((c) => (<p key={c.label} className="text-muted-foreground">{c.label}: {formatNumber(c.count)}</p>))}
                <p className="text-xs text-muted-foreground">Indicador apenas informativo: ajuda a combinar horários no mesmo deslocamento. Não altera ciclos nem agenda.</p>
              </CardContent>
            </Card>
          )}

          {queueReadStatus === "available" && (
            <div className="space-y-3 rounded-lg border border-border p-3">
              <div>
                <h3 className="font-semibold text-foreground">Sugestões para organizar a demanda</h3>
                <p className="text-xs text-muted-foreground">Alternativas para avaliação da gestão. Não atribuem pacientes, não alteram a fila e não criam agendamentos. O CBO é comparado somente quando foi explicitamente registrado no destino; solicitações antigas sem esse metadado permanecem não comparáveis.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-[980px] w-full text-left text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Especialidade / unidade</th>
                      <th className="px-3 py-2 text-right font-medium">Demanda sem profissional</th>
                      <th className="px-3 py-2 text-right font-medium">Espera mais antiga</th>
                      <th className="px-3 py-2 font-medium">Profissional candidato</th>
                      <th className="px-3 py-2 text-right font-medium">Capacidade livre</th>
                      <th className="px-3 py-2 text-right font-medium">Sessões pendentes</th>
                      <th className="px-3 py-2 text-right font-medium">Capacidade residual</th>
                      <th className="px-3 py-2 text-right font-medium">Para avaliação</th>
                      <th className="px-3 py-2 font-medium">Compatibilidade CBO</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleSuggestions.map((row, index) => (
                      <tr key={row.unitId + "|" + row.specialty + "|" + (row.professionalId || "none") + "|" + index} className="border-t border-border">
                        <td className="px-3 py-3">{row.specialty}<p className="text-xs text-muted-foreground">{row.unitName}</p></td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.unassignedDemand)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{row.oldestWaitDays === null ? "Sem data válida" : formatNumber(row.oldestWaitDays) + " dia(s)"}</td>
                        <td className="px-3 py-3 font-medium">{row.professionalName}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.availableAppointments)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.pendingSessions)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.residualCapacity)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.suggestedForReview)}</td>
                        <td className="px-3 py-3 text-xs">{row.cboStatus}</td>
                      </tr>
                    ))}
                    {visibleSuggestions.length === 0 && (
                      <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">Não há solicitações sem profissional direcionado que gerem uma alternativa neste filtro.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {queueReadStatus === "available" && (
            <TreatmentDemandScenario
              groups={scenarioGroups}
              periodDays={Math.max(1, Number(loadedPeriodDays) || 30)}
              today={todayLocalStr()}
              professionalFilterActive={professionalFilter !== "all"}
            />
          )}

          <p className="text-xs text-muted-foreground">
            Leitura gerencial: capacidade disponível desconta as sessões pendentes sem vínculo, de forma conservadora; vagas simples podem apoiar uma avaliação inicial, mas não comprovam a disponibilidade seriada necessária para o tratamento completo. A confirmação de ciclo exige o plano individual com frequência, quantidade total de sessões e dias escolhidos. Faixas horárias contínuas são divididas nos limites de manhã, tarde e noite; turnos configurados como vaga única usam o horário inicial cadastrado. A capacidade interna livre é uma estimativa por grade horária, limite diário e por hora, agendamentos ocupantes, bloqueios integrais/parciais e reservas externas de data específica. Feriados, férias/recessos e indisponibilidades só são considerados quando registrados em Feriados e Bloqueios. Não presumimos feriados municipais, estaduais ou futuros que não estejam cadastrados; a importação automática disponível no cadastro contém a lista nacional de 2026. Cotas externas de período são exibidas separadamente como saldo; não são descontadas repetidamente de cada dia. Sobreposição de faixas ou múltiplas grades horárias no mesmo dia suspende o cálculo daquele dia e exige revisão. Sessões pendentes e fila apta são fontes distintas e não são somadas. A espera considera somente data_solicitacao_original válida. As sugestões são agrupadas por unidade e profissão, usam apenas capacidade residual depois das sessões pendentes e nunca atribuem pacientes ou agendam automaticamente. Novos direcionamentos registram o CBO de destino quando selecionado no formulário. Registros históricos sem esse metadado permanecem não comparáveis; nenhum CBO é preenchido retroativamente por suposição.
          </p>
          <p className="text-xs text-muted-foreground">
            Os indicadores gerais usam o período carregado; a simulação do ciclo consulta inicialmente 90 dias e permite ampliar a análise conforme a frequência e a quantidade de sessões, até o limite de 10 anos. A distribuição por turno mostra vagas livres estimadas antes de alocar sessões pendentes sem horário/turno informado; por isso, não deve ser somada como capacidade adicional. Sessões pendentes e solicitações aptas representam estoques de demanda, independentemente do período selecionado.
          </p>
          </details>
        </>
      ) : null}
      </>
      )}
    </section>
  );
}
