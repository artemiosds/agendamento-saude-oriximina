import { updateAgendaWithTreatment } from "@/services/agendaTreatmentSync";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useOperacional } from "@/contexts/OperacionalContext";
import {
  useRealtimeSync,
  type RealtimeSyncPayload,
} from "@/hooks/useRealtimeSync";
import { queryKeys } from "@/hooks/queries/queryKeys";
import { addDaysToDateStr, localDateStr, nowMinutesInBrazil, todayLocalStr } from "@/lib/utils";
import { getFilaSnapshot } from "@/contexts/_filaBridge";
import { setAgendamentosSnapshot, setCompleteAgendaDates } from "@/contexts/_agendamentosBridge";
import type { Agendamento, Atendimento, FilaEspera } from "@/types";

/**
 * AgendamentosContext — Fase 5 (Passo 3.1): dono próprio de `agendamentos`,
 * `atendimentos`, loaders (`loadAgendamentos`, `ensureAgendamentosForRange`,
 * `ensureAgendamentosForDate`), CRUDs (`addAgendamento`, `updateAgendamento`,
 * `cancelAgendamento`, `deleteAgendamento`, `addAtendimento`,
 * `updateAtendimento`) e canal Realtime `public.agendamentos` com
 * upsert incremental interiorizado (`applyAgendamentoRealtimeEvent`).
 */
interface AgendamentosContextType {
  agendamentos: Agendamento[];
  addAgendamento: (ag: Agendamento) => Promise<void>;
  addAgendamentoTransactionally: (
    ag: Agendamento,
    persist: (normalized: Agendamento) => Promise<{ appointment: Agendamento; created: boolean }>,
  ) => Promise<{ appointment: Agendamento; created: boolean }>;
  updateAgendamento: (id: string, data: Partial<Agendamento>) => Promise<void>;
  cancelAgendamento: (id: string) => Promise<FilaEspera[]>;
  deleteAgendamento: (id: string) => Promise<void>;
  deleteAgendamentoTransactionally: (id: string, persist: () => Promise<void>) => Promise<void>;
  applyTreatmentAgendamentoUpdate: (appointment: Agendamento) => void;
  applyCareFlowAgendamentoUpdate: (row: Record<string, unknown>) => void;
  applyPlannedProceduresUpdate: (row: {id:string;custom_data:Record<string,unknown>|null;procedimento_sigtap:string|null;nome_procedimento:string|null})=>void;
  refreshAgendamentos: () => Promise<void>;
  activateLegacyAgendamentos: () => Promise<void>;
  ensureAgendamentosForDate: (date: string) => Promise<void>;
  ensureAgendamentosForRange: (startDate: string, endDate: string) => Promise<void>;
  activateAgendaMode: () => void;
  loadAgendaRange: (startDate: string, endDate: string, options?: { force?: boolean; visible?: boolean }) => Promise<void>;
  completeAgendaDates: ReadonlySet<string>;
  /** Identity certificate for the read-only sidebar count; no additional fetch. */
  completeAgendaDatesScope: string;
  setAgendaSelectedDate: (date: string) => void;
  loadAgendaExceptions: (kind: 'online' | 'historical') => Promise<Agendamento[]>;
  agendaRevision: number;
  atendimentos: Atendimento[];
  addAtendimento: (a: Atendimento) => Promise<void>;
  updateAtendimento: (id: string, data: Partial<Atendimento>) => void;
}

const AgendamentosContext = createContext<AgendamentosContextType | null>(null);

const priorityRank: Record<string, number> = {
  urgente: 0,
  gestante: 1,
  idoso: 2,
  alta: 3,
  pcd: 4,
  crianca: 5,
  normal: 6,
};

const agendamentoColumns =
  "id,paciente_id,paciente_nome,unidade_id,sala_id,setor_id,profissional_id,profissional_nome,data,hora,status,tipo,observacoes,origem,agendado_por_externo,google_event_id,sync_status,criado_em,criado_por,custom_data,procedimento_sigtap,nome_procedimento,prioridade_perfil";

const mapAgendamentoRow = (a: any): Agendamento => ({
  id: a.id,
  procedimentoSigtap: a.procedimento_sigtap, nomeProcedimento: a.nome_procedimento,
  pacienteId: a.paciente_id,
  prioridadePerfil: a.prioridade_perfil || "normal",
  pacienteNome: a.paciente_nome,
  unidadeId: a.unidade_id,
  salaId: a.sala_id || "",
  setorId: a.setor_id || "",
  profissionalId: a.profissional_id,
  profissionalNome: a.profissional_nome,
  data: a.data,
  hora: a.hora,
  status: a.status,
  tipo: a.tipo,
  observacoes: a.observacoes || "",
  origem: (a.origem || "recepcao") as any,
  agendadoPorExterno: (a as any).agendado_por_externo || "",
  googleEventId: a.google_event_id || "",
  syncStatus: a.sync_status || "",
  criadoEm: a.criado_em || "",
  criadoPor: a.criado_por || "",
  horaChegada: a.hora_chegada || "",
  customData: a.custom_data && typeof a.custom_data === "object" ? a.custom_data : {},
});

const dateKeysBetween = (startDate: string, endDate: string) => {
  const start = startDate <= endDate ? startDate : endDate;
  const end = startDate <= endDate ? endDate : startDate;
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  const cursor = new Date(Date.UTC(sy, sm - 1, sd));
  const last = new Date(Date.UTC(ey, em - 1, ed));
  const keys: string[] = [];
  while (cursor <= last) {
    keys.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
};

const upsertById = <T extends { id: string }>(prev: T[], nextItem: T) => {
  const index = prev.findIndex((item) => item.id === nextItem.id);
  if (index === -1) return [nextItem, ...prev];
  const cloned = [...prev];
  cloned[index] = nextItem;
  return cloned;
};

const removeById = <T extends { id: string }>(prev: T[], id: string) =>
  prev.filter((item) => item.id !== id);

export const AgendamentosSliceProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const queryClient = useQueryClient();
  const { user: authUser } = useAuth();
  const { getTurnoInfo, logAction } = useOperacional();
  const isGlobalAdmin = authUser?.usuario === "admin.sms";
  const userUnidadeId = authUser?.unidadeId || "";

  const [agendamentos, setAgendamentos] = useState<Agendamento[]>([]);
  const [atendimentos, setAtendimentos] = useState<Atendimento[]>([]);
  const agendamentosRef = useRef(agendamentos);
  agendamentosRef.current = agendamentos;
  const loadedExtraDatesRef = useRef<Set<string>>(new Set());
  const agendaModeRef = useRef(false);
  const agendaDatesRef = useRef(new Set<string>());
  const [completeAgendaDates, setCompleteAgendaDatesState] = useState<ReadonlySet<string>>(new Set());
  const [completeAgendaDatesScope,setCompleteAgendaDatesScope]=useState("");
  const agendaVisibleRef = useRef<[string, string] | null>(null);
  const agendaSelectedRef = useRef<string | null>(null);
  const agendaVisibleAbortRef = useRef<AbortController | null>(null);
  const agendaEpochRef = useRef(0);
  const agendaDateGenerationRef = useRef(new Map<string, number>());
  const agendaInFlightDatesRef = useRef(new Map<string, number>());
  const agendaExceptionIdsRef = useRef({ online: new Set<string>(), historical: new Set<string>() });
  const agendaRequestSequenceRef = useRef(0);
  const [agendaRevision, setAgendaRevision] = useState(0);
  const legacyActiveRef = useRef(false);
  const legacyLoadedRef = useRef(false);
  const legacyLoadRef = useRef<Promise<void> | null>(null);
  const scopeKey = `${authUser?.id || "anonymous"}|${authUser?.role || "none"}|${isGlobalAdmin ? "all" : userUnidadeId || "none"}`;
  const scopeKeyRef = useRef(scopeKey);
  scopeKeyRef.current = scopeKey;

  const publishAgendaDates = useCallback(() => {
    const dates = new Set(agendaDatesRef.current);
    setCompleteAgendaDates(dates);
    setCompleteAgendaDatesState(dates);
    setCompleteAgendaDatesScope(scopeKeyRef.current);
  }, []);

  const activateAgendaMode = useCallback(() => {
    if (agendaModeRef.current) return;
    agendaModeRef.current = true;
    agendaEpochRef.current++;
    legacyActiveRef.current = false;
    legacyLoadedRef.current = false;
    legacyLoadRef.current = null;
    agendaVisibleAbortRef.current?.abort();
    agendaDatesRef.current.clear();
    agendaDateGenerationRef.current.clear();
    agendaInFlightDatesRef.current.clear();
    agendaExceptionIdsRef.current = { online: new Set(), historical: new Set() };
    agendaVisibleRef.current = null;
    agendaSelectedRef.current = null;
    publishAgendaDates();
    agendamentosRef.current = [];
    setAgendamentosSnapshot([]);
    setAgendamentos([]);
  }, [publishAgendaDates]);

  const setAgendaSelectedDate = useCallback((date: string) => {
    agendaSelectedRef.current = date;
  }, []);

  const loadAgendaRange = useCallback(async (
    startDate: string, endDate: string, options: { force?: boolean; visible?: boolean } = {},
  ) => {
    if (!startDate || !endDate || startDate > endDate) return;
    activateAgendaMode();
    if (options.visible) {
      agendaVisibleRef.current = [startDate, endDate];
      agendaVisibleAbortRef.current?.abort();
    }
    const missing = dateKeysBetween(startDate, endDate).filter(date => options.force || !agendaDatesRef.current.has(date));
    if (!missing.length) return;
    const epoch = agendaEpochRef.current;
    const token = ++agendaRequestSequenceRef.current;
    missing.forEach(date => {
      agendaDateGenerationRef.current.set(date, token);
      agendaInFlightDatesRef.current.set(date, token);
    });
    const controller = new AbortController();
    if (options.visible) agendaVisibleAbortRef.current = controller;
    const rows: any[] = [];
    try {
      // Dias já completos não são consultados novamente ao alternar mês, semana e dia.
      const spans: Array<[string, string]> = [];
      for (const date of missing) {
        const last = spans[spans.length - 1];
        if (last && date === addDaysToDateStr(last[1], 1)) last[1] = date;
        else spans.push([date, date]);
      }
      for (const [first, last] of spans) {
        for (let from = 0; ; from += 1000) {
          let query = supabase.from('agendamentos' as any).select(agendamentoColumns)
            .gte('data', first).lte('data', last)
            .order('data', { ascending: false }).order('hora', { ascending: true })
            .order('id', { ascending: true }).range(from, from + 999)
            .abortSignal(controller.signal);
          if (!isGlobalAdmin) {
            if (!userUnidadeId) throw new Error('Unidade do usuário indisponível');
            query = query.eq('unidade_id', userUnidadeId);
          }
          if (authUser?.role === 'profissional') query = query.eq('profissional_id', authUser.id);
          const { data, error } = await query;
          if (error || !data) throw error || new Error('Resposta de agendamentos ausente');
          rows.push(...data);
          if (data.length < 1000) break;
        }
      }
      if (controller.signal.aborted || epoch !== agendaEpochRef.current || scopeKeyRef.current !== scopeKey ||
        missing.some(date => agendaDateGenerationRef.current.get(date) !== token)) {
        return; // leitura mais recente já em andamento; não é erro para o usuário
      }
      const days = new Set(missing);
      const merged = new Map(agendamentosRef.current.filter(a => !days.has(a.data)).map(a => [a.id, a] as const));
      rows.map(mapAgendamentoRow).forEach(a => merged.set(a.id, a));
      const next = [...merged.values()];
      agendamentosRef.current = next;
      setAgendamentosSnapshot(next);
      setAgendamentos(next);
      missing.forEach(date => agendaDatesRef.current.add(date));
      publishAgendaDates();
    } catch (error) {
      if (!controller.signal.aborted && epoch === agendaEpochRef.current) throw error;
    } finally {
      if (epoch === agendaEpochRef.current) {
        missing.forEach(date => {
          if (agendaInFlightDatesRef.current.get(date) === token) agendaInFlightDatesRef.current.delete(date);
        });
      }
    }
  }, [activateAgendaMode, isGlobalAdmin, userUnidadeId, authUser?.role, authUser?.id, scopeKey, publishAgendaDates]);

  const loadAgendaExceptions = useCallback(async (kind: 'online' | 'historical') => {
    activateAgendaMode();
    const epoch = agendaEpochRef.current;
    const scope = scopeKey;
    const today = todayLocalStr();
    const now = nowMinutesInBrazil();
    const hour = `${String(Math.floor(now / 60)).padStart(2, '0')}:${String(now % 60).padStart(2, '0')}`;
    const pending = ['confirmado', 'aguardando', 'confirmado_chegada', 'chegada_confirmada',
      'apto_atendimento', 'chamado', 'em_atendimento', 'triagem_concluida',
      'aguardando_atendimento', 'aguardando_triagem'];
    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
      let query = supabase.from('agendamentos' as any).select(agendamentoColumns)
        .order('data', { ascending: false }).order('hora', { ascending: true })
        .order('id', { ascending: true }).range(from, from + 999);
      query = kind === 'online'
        ? query.eq('origem', 'online').eq('status', 'pendente')
        : query.in('status', pending).or(`data.lt.${today},and(data.eq.${today},hora.lt.${hour})`);
      if (!isGlobalAdmin) {
        if (!userUnidadeId) throw new Error('Unidade do usuário indisponível');
        query = query.eq('unidade_id', userUnidadeId);
      }
      if (authUser?.role === 'profissional') query = query.eq('profissional_id', authUser.id);
      const { data, error } = await query;
      if (error || !data) throw error || new Error('Resposta de pendências ausente');
      rows.push(...data);
      if (data.length < 1000) break;
    }
    if (epoch !== agendaEpochRef.current || scope !== scopeKeyRef.current || !agendaModeRef.current) {
      throw new Error('Leitura de pendências obsoleta');
    }
    const mapped = rows.map(mapAgendamentoRow);
    const previousIds = agendaExceptionIdsRef.current[kind];
    const byId = new Map(agendamentosRef.current
      .filter(a => agendaDatesRef.current.has(a.data) || !previousIds.has(a.id))
      .map(a => [a.id, a] as const));
    mapped.forEach(a => byId.set(a.id, a));
    agendaExceptionIdsRef.current[kind] = new Set(mapped.map(a => a.id));
    const next = [...byId.values()];
    agendamentosRef.current = next;
    setAgendamentosSnapshot(next);
    setAgendamentos(next);
    return mapped;
  }, [activateAgendaMode, scopeKey, isGlobalAdmin, userUnidadeId, authUser?.role, authUser?.id]);

  // Mantém o snapshot module-level em dia para o bridge com o DataProvider
  // (memos `appointmentCountsByKey`/`appointmentsByDateProfUnit`).
  useEffect(() => {
    setAgendamentosSnapshot(agendamentos);
  }, [agendamentos]);

  const invalidateCache = useCallback(
    (...keys: (readonly string[])[]) => {
      keys.forEach((key) => queryClient.invalidateQueries({ queryKey: key }));
    },
    [queryClient],
  );

  const loadAgendamentos = useCallback(async () => {
    const requestedScope = scopeKey;
    try {
      // PERF: reduced window from 30 to 14 days back to keep startup fast.
      // Older appointments remain accessible through the Histórico/Auditoria pages,
      // but unfinished past appointments must stay in Agenda so atendimento can start.
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - 14);
      const cutoff = localDateStr(cutoffDate);

      const terminalPastStatuses = [
        "cancelado",
        "cancelada",
        "falta",
        "faltou",
        "concluido",
        "finalizado",
        "atendido",
        "atendimento_encerrado",
        "prontuario_finalizado",
        "excluido",
        "removido",
        "inativo",
      ];

      const fetchAgendamentosPage = async (scope: "recent" | "openPast") => {
        const rows: any[] = [];
        let from = 0;
        const PAGE = 1000;
        while (true) {
          let query = supabase
            .from("agendamentos" as any)
            .select(agendamentoColumns)
            .order("data", { ascending: false })
            .range(from, from + PAGE - 1);

          query =
            scope === "recent"
              ? query.gte("data", cutoff)
              : query
                  .lt("data", cutoff)
                  .not("status", "in", `(${terminalPastStatuses.join(",")})`);

          if (!isGlobalAdmin && userUnidadeId)
            query = query.eq("unidade_id", userUnidadeId);
          const { data, error } = await query;
          if (error || !data || data.length === 0) break;
          rows.push(...data);
          if (data.length < PAGE) break;
          from += PAGE;
        }
        return rows;
      };

      const recentRows = await fetchAgendamentosPage("recent");
      const openPastRows = await fetchAgendamentosPage("openPast");
      const allData = Array.from(
        new Map(
          [...recentRows, ...openPastRows].map((row) => [row.id, row]),
        ).values(),
      );
      const mapped = allData.map(mapAgendamentoRow);
      if (scopeKeyRef.current !== requestedScope || agendaModeRef.current) return;
      setAgendamentos((prev) => {
        const scopeKey = userUnidadeId || "all";
        const map = new Map<string, Agendamento>();
        for (const item of prev) {
          if (
            loadedExtraDatesRef.current.has(`${item.data}|${scopeKey}`)
          )
            map.set(item.id, item);
        }
        for (const item of mapped) map.set(item.id, item);
        return Array.from(map.values());
      });
    } catch (err) {
      console.error("Error loading agendamentos:", err);
    }
  }, [isGlobalAdmin, userUnidadeId, scopeKey]);

  // On-demand loaders: fetch ALL agendamentos (any status) for past days/ranges
  // and merge into memory, preserving them across realtime polling refreshes.
  const ensureAgendamentosForRange = useCallback(
    async (startDate: string, endDate: string) => {
      try {
        if (!startDate || !endDate) return;
        const scopeKey = userUnidadeId || "all";
        const requestedDates = dateKeysBetween(startDate, endDate);
        const missingDates = requestedDates.filter(
          (date) => !loadedExtraDatesRef.current.has(`${date}|${scopeKey}`),
        );
        if (missingDates.length === 0) return;
        missingDates.forEach((date) =>
          loadedExtraDatesRef.current.add(`${date}|${scopeKey}`),
        );

        const queryStart = missingDates[0];
        const queryEnd = missingDates[missingDates.length - 1];
        const PAGE = 1000;
        let allData: any[] = [];
        let from = 0;
        while (true) {
          let query = supabase
            .from("agendamentos" as any)
            .select(agendamentoColumns)
            .gte("data", queryStart)
            .lte("data", queryEnd)
            .order("data", { ascending: true })
            .order("hora", { ascending: true })
            .range(from, from + PAGE - 1);
          if (!isGlobalAdmin && userUnidadeId)
            query = query.eq("unidade_id", userUnidadeId);
          const { data, error } = await query;
          if (error) {
            missingDates.forEach((date) =>
              loadedExtraDatesRef.current.delete(`${date}|${scopeKey}`),
            );
            console.error("ensureAgendamentosForRange query error:", error);
            return;
          }
          if (!data || data.length === 0) break;
          allData = allData.concat(data);
          if (data.length < PAGE) break;
          from += PAGE;
        }
        if (allData.length === 0) return;

        const mapped = allData.map(mapAgendamentoRow);

        setAgendamentos((prev) => {
          const map = new Map(prev.map((p) => [p.id, p] as const));
          for (const m of mapped) map.set(m.id, m);
          return Array.from(map.values());
        });
      } catch (err) {
        console.error("ensureAgendamentosForRange error:", err);
      }
    },
    [isGlobalAdmin, userUnidadeId],
  );

  const ensureAgendamentosForDate = useCallback(
    async (date: string) => {
      await ensureAgendamentosForRange(date, date);
    },
    [ensureAgendamentosForRange],
  );

  const refreshAgendamentos = useCallback(async () => {
    if (agendaModeRef.current && window.location.pathname === '/painel/agenda') {
      const visible = agendaVisibleRef.current;
      if (visible) await loadAgendaRange(visible[0], visible[1], { force: true });
      const selected = agendaSelectedRef.current;
      if (selected && (!visible || selected < visible[0] || selected > visible[1])) {
        await loadAgendaRange(selected, selected, { force: true });
      }
      return;
    }
    agendaModeRef.current = false;
    legacyActiveRef.current = true;
    await loadAgendamentos();
    if (scopeKeyRef.current === scopeKey) legacyLoadedRef.current = true;
  }, [loadAgendamentos, loadAgendaRange, scopeKey]);

  const activateLegacyAgendamentos = useCallback(async () => {
    if (agendaModeRef.current) {
      agendaModeRef.current = false;
      agendaVisibleAbortRef.current?.abort();
      agendaEpochRef.current++;
      agendaDatesRef.current.clear();
      publishAgendaDates();
      legacyLoadedRef.current = false;
    }
    legacyActiveRef.current = true;
    if (legacyLoadedRef.current) return;
    if (legacyLoadRef.current) return legacyLoadRef.current;

    const pending = loadAgendamentos().then(() => {
      if (scopeKeyRef.current === scopeKey) legacyLoadedRef.current = true;
    }).finally(() => {
      if (legacyLoadRef.current === pending) legacyLoadRef.current = null;
    });
    legacyLoadRef.current = pending;
    return pending;
  }, [loadAgendamentos, scopeKey, publishAgendaDates]);

  // Handler de upsert incremental do canal `agendamentos`.
  const applyAgendamentoRealtimeEvent = useCallback(
    (payload: RealtimeSyncPayload) => {
      if (agendaModeRef.current && window.location.pathname === '/painel/agenda') {
        const oldRow = payload.old as any;
        const row = payload.new as any;
        const existing = agendamentosRef.current.find(a => a.id === (row?.id || oldRow?.id));
        const inScope = row && (isGlobalAdmin || row.unidade_id === userUnidadeId) &&
          (authUser?.role !== 'profissional' || row.profissional_id === authUser.id);
        // Chegada em item já carregado: o evento contém o registro persistido.
        // Mudanças de data/vínculo e leituras em voo mantêm a reconciliação existente.
        if (payload.eventType === 'UPDATE' && inScope && existing &&
          ['confirmado_chegada', 'apto_atendimento'].includes(row.status) &&
          (existing.status === 'confirmado' || existing.status === row.status) &&
          row.data === existing.data && row.hora === existing.hora &&
          row.paciente_id === existing.pacienteId && row.unidade_id === existing.unidadeId &&
          row.profissional_id === existing.profissionalId && typeof row.tipo === 'string' &&
          agendaDatesRef.current.has(existing.data) && !agendaInFlightDatesRef.current.has(existing.data)) {
          const next = upsertById(agendamentosRef.current, mapAgendamentoRow(row));
          agendamentosRef.current = next;
          setAgendamentosSnapshot(next);
          setAgendamentos(next);
          publishAgendaDates();
          setAgendaRevision(v => v + 1);
          return;
        }
        const isException = row && inScope &&
          ((row.origem === 'online' && row.status === 'pendente') ||
            (row.data < todayLocalStr() && ['confirmado', 'aguardando', 'confirmado_chegada',
              'chegada_confirmada', 'apto_atendimento', 'chamado', 'em_atendimento',
              'triagem_concluida', 'aguardando_atendimento', 'aguardando_triagem'].includes(row.status)));
        if (existing && !agendaDatesRef.current.has(existing.data)) {
          const next = payload.eventType === 'DELETE' || !isException
            ? removeById(agendamentosRef.current, existing.id)
            : upsertById(agendamentosRef.current, mapAgendamentoRow(row));
          agendamentosRef.current = next;
          setAgendamentos(next);
        } else if (!existing && isException &&
          (authUser?.role !== 'profissional' || row.profissional_id === authUser.id)) {
          const next = upsertById(agendamentosRef.current, mapAgendamentoRow(row));
          agendamentosRef.current = next;
          setAgendamentos(next);
        }
        setAgendaRevision(v => v + 1);
        const affected = [...new Set([oldRow?.data, existing?.data, row?.data].filter(Boolean) as string[])];
        const visible = agendaVisibleRef.current;
        const loaded = affected.filter(date => agendaDatesRef.current.has(date));
        loaded.forEach(date => agendaDatesRef.current.delete(date));
        if (loaded.length) publishAgendaDates();
        if (visible && affected.some(date => date >= visible[0] && date <= visible[1]) &&
          affected.some(date => !loaded.includes(date))) {
          void loadAgendaRange(visible[0], visible[1], { force: true, visible: true })
            .catch(error => console.error('Erro ao atualizar Agenda em Realtime:', error));
        } else {
          void (async () => {
            for (const date of loaded) await loadAgendaRange(date, date, { force: true });
          })().catch(error => console.error('Erro ao atualizar data da Agenda:', error));
        }
        return;
      }
      if (payload.eventType === "DELETE") {
        const id = String((payload.old as any)?.id || "");
        if (id) setAgendamentos((prev) => removeById(prev, id));
        return;
      }
      const row = payload.new as any;
      if (!row?.id) return;
      // Unit isolation: skip events from other units
      if (
        !isGlobalAdmin &&
        userUnidadeId &&
        row.unidade_id &&
        row.unidade_id !== userUnidadeId
      )
        return;
      setAgendamentos((prev) =>
        upsertById(prev, {
          id: row.id,
          pacienteId: row.paciente_id,
          pacienteNome: row.paciente_nome,
          unidadeId: row.unidade_id,
          salaId: row.sala_id || "",
          setorId: row.setor_id || "",
          profissionalId: row.profissional_id,
          profissionalNome: row.profissional_nome,
          data: row.data,
          hora: row.hora,
          status: row.status,
          tipo: row.tipo,
          observacoes: row.observacoes || "",
          origem: (row.origem || "recepcao") as any,
          agendadoPorExterno: (row as any).agendado_por_externo || "",
          googleEventId: row.google_event_id || "",
          syncStatus: row.sync_status || "",
          criadoEm: row.criado_em || "",
          criadoPor: row.criado_por || "",
          horaChegada: row.hora_chegada || "",
          customData: row.custom_data && typeof row.custom_data === "object" ? row.custom_data : {},
        }),
      );
    },
    [isGlobalAdmin, userUnidadeId, authUser?.role, authUser?.id, loadAgendaRange, publishAgendaDates],
  );

  const addAgendamentoTransactionally = useCallback(
    async (
      ag: Agendamento,
      persist: (normalized: Agendamento) => Promise<{ appointment: Agendamento; created: boolean }>,
    ) => {
      if (agendaModeRef.current && !agendaDatesRef.current.has(ag.data)) {
        await loadAgendaRange(ag.data, ag.data);
        if (!agendaDatesRef.current.has(ag.data)) throw new Error('Ocupação da data indisponível');
      }
      const userRole = authUser?.role || "";
      const rolesToBlock = ["recepcao", "gestao", "coordenador"];

      if (rolesToBlock.includes(userRole) && ag.customData?.sala_tipo !== "aparelho_diagnostico") {
        const turnos = getTurnoInfo(ag.profissionalId, ag.unidadeId, ag.data);
        const meuTurno = turnos.find(
          (t) => ag.hora >= t.horaInicio && ag.hora < t.horaFim,
        );

        if (meuTurno) {
          if (meuTurno.vagasLivresInternas <= 0) {
            toast.error(
              `Limite de vagas excedido para este turno (${meuTurno.nome}).`,
            );
            throw new Error("Limite de vagas excedido.");
          }
        }
      }

      const STATUS_INICIAIS_PERMITIDOS = ["confirmado", "pendente", "agendado"];
      const statusInicial = STATUS_INICIAIS_PERMITIDOS.includes(
        ag.status as string,
      )
        ? ag.status
        : "confirmado";
      const normalized = { ...ag, status: statusInicial as Agendamento["status"] };
      const result = await persist(normalized);
      const committedAppointment = result.appointment;
      setAgendamentos((prev) => upsertById(prev, committedAppointment));
      if (result.created) {
        await logAction({
          acao: "criar",
          entidade: "agendamento",
          entidadeId: committedAppointment.id,
          unidadeId: committedAppointment.unidadeId,
          detalhes: {
            data: committedAppointment.data,
            hora: committedAppointment.hora,
            profissionalId: committedAppointment.profissionalId,
          },
        });
        invalidateCache(queryKeys.agendamentos.all, queryKeys.fila.all);
      } else invalidateCache(queryKeys.agendamentos.all, queryKeys.fila.all);
      return result;
    },
    [logAction, invalidateCache, authUser?.role, getTurnoInfo, loadAgendaRange],
  );

  const addAgendamento = useCallback(
    async (ag: Agendamento) => {
      await addAgendamentoTransactionally(ag, async (normalized) => {
        const { error } = await supabase.from("agendamentos" as any).insert({
          id: normalized.id,
          paciente_id: normalized.pacienteId,
          paciente_nome: normalized.pacienteNome,
          unidade_id: normalized.unidadeId,
          sala_id: normalized.salaId,
          setor_id: normalized.setorId,
          profissional_id: normalized.profissionalId,
          profissional_nome: normalized.profissionalNome,
          data: normalized.data,
          hora: normalized.hora,
          status: normalized.status,
          tipo: normalized.tipo,
          observacoes: normalized.observacoes,
          origem: normalized.origem,
          google_event_id: normalized.googleEventId || "",
          sync_status: normalized.syncStatus || "pendente",
          criado_por: normalized.criadoPor || "",
          procedimento_sigtap: normalized.procedimentoSigtap, nome_procedimento: normalized.nomeProcedimento,
          prioridade_perfil: normalized.prioridadePerfil || "normal",
          ...(normalized.customData ? { custom_data: normalized.customData } : {}),
        } as any);
        if (error) {
          console.error("Error adding agendamento:", error);
          throw error;
        }
        return { appointment: normalized, created: true };
      });
    },
    [addAgendamentoTransactionally],
  );

  const updateAgendamento = useCallback(
    async (id: string, data: Partial<Agendamento>) => {
      const dbData: any = {};
      if (data.status !== undefined) dbData.status = data.status;
      if (data.hora !== undefined) dbData.hora = data.hora;
      if (data.data !== undefined) dbData.data = data.data;
      if (data.tipo !== undefined) dbData.tipo = data.tipo;
      if (data.observacoes !== undefined) dbData.observacoes = data.observacoes;
      if (data.googleEventId !== undefined)
        dbData.google_event_id = data.googleEventId;
      if (data.syncStatus !== undefined) dbData.sync_status = data.syncStatus;
      if (data.salaId !== undefined) dbData.sala_id = data.salaId;
      if (data.horaChegada !== undefined) dbData.hora_chegada = data.horaChegada;
      if (data.customData !== undefined) dbData.custom_data = data.customData;
      if (data.profissionalId !== undefined)
        dbData.profissional_id = data.profissionalId;
      if (data.profissionalNome !== undefined)
        dbData.profissional_nome = data.profissionalNome;
      if (
        data.status === "remarcado" ||
        data.data !== undefined ||
        data.hora !== undefined
      ) {
        dbData.lembrete_24h_enviado_em = null;
        dbData.lembrete_proximo_enviado_em = null;
      }

      // Validação de vaga se estiver remarcando (mudando data/hora) ou trocando profissional
      const needsQuotaCheck =
        data.data !== undefined ||
        data.hora !== undefined ||
        data.profissionalId !== undefined;
      if (needsQuotaCheck) {
        const agOriginal = agendamentosRef.current.find((a) => a.id === id);
        if (agOriginal) {
          const newData = data.data || agOriginal.data;
          if (agendaModeRef.current && !agendaDatesRef.current.has(newData)) {
            await loadAgendaRange(newData, newData);
            if (!agendaDatesRef.current.has(newData)) throw new Error('Ocupação da data indisponível');
          }
          const newHora = data.hora || agOriginal.hora;
          const newProfId = data.profissionalId || agOriginal.profissionalId;
          const newUnidId = agOriginal.unidadeId;

          const userRole = authUser?.role || "";
          const rolesToBlock = ["recepcao", "gestao", "coordenador"];

          if (rolesToBlock.includes(userRole)) {
            const turnos = getTurnoInfo(newProfId, newUnidId, newData);
            const meuTurno = turnos.find(
              (t) => newHora >= t.horaInicio && newHora < t.horaFim,
            );

            if (meuTurno) {
              const isSameTurno =
                agOriginal.data === newData &&
                agOriginal.profissionalId === newProfId &&
                agOriginal.hora >= meuTurno.horaInicio &&
                agOriginal.hora < meuTurno.horaFim;

              // Se mudou de turno ou prof, precisa de vaga livre.
              // Se manteve o mesmo turno, a vaga dele já está ocupada, então não bloqueamos.
              if (!isSameTurno && meuTurno.vagasLivresInternas <= 0) {
                toast.error(
                  `Limite de vagas excedido para este turno (${meuTurno.nome}).`,
                );
                throw new Error("Limite de vagas excedido.");
              }
            }
          }
        }
      }

      const { data: persisted, error } = needsQuotaCheck
        ? await updateAgendaWithTreatment(id, dbData, agendamentosRef.current.find(a => a.id === id))
        : await supabase.from("agendamentos" as any).update(dbData).eq("id", id).select("id").maybeSingle();
      if (!error && persisted) {
        setAgendamentos((prev) =>
          prev.map((a) => (a.id === id ? { ...a, ...data } : a)),
        );
        await logAction({
          acao: "editar",
          entidade: "agendamento",
          entidadeId: id,
          detalhes: data as Record<string, unknown>,
        });
        invalidateCache(queryKeys.agendamentos.all);
      } else {
        console.error("Error updating agendamento:", error || "Nenhum registro foi atualizado");
        toast.error("Erro ao atualizar agendamento");
        throw error || new Error("Nenhum agendamento foi atualizado no banco.");
      }
    },
    [logAction, invalidateCache, authUser?.role, getTurnoInfo, loadAgendaRange],
  );

  const cancelAgendamento = useCallback(
    async (id: string): Promise<FilaEspera[]> => {
      const ag = agendamentosRef.current.find((a) => a.id === id);
      if (!ag) return [];
      const previousStatus = ag.status;
      // Optimistic update: reflete o cancelamento imediato na UI.
      setAgendamentos((prev) =>
        prev.map((a) =>
          a.id === id ? { ...a, status: "cancelado" as const } : a,
        ),
      );
      const { error } = await supabase
        .from("agendamentos" as any)
        .update({ status: "cancelado" })
        .eq("id", id);
      if (error) {
        // Rollback em caso de falha (RLS/rede) para não mentir para o usuário.
        setAgendamentos((prev) =>
          prev.map((a) =>
            a.id === id ? { ...a, status: previousStatus } : a,
          ),
        );
        console.error("Error cancelling agendamento:", error);
        throw new Error("Erro ao cancelar agendamento.");
      }
      invalidateCache(queryKeys.agendamentos.all, queryKeys.fila.all);
      // Filtragem da fila reproduzida inline via snapshot module-level.
      const filaSnapshot = getFilaSnapshot();
      return filaSnapshot
        .filter(
          (f) =>
            f.status === "aguardando" &&
            f.unidadeId === ag.unidadeId &&
            (!f.profissionalId || f.profissionalId === ag.profissionalId),
        )
        .sort((a, b) => {
          const aRank = priorityRank[a.prioridade] ?? 99;
          const bRank = priorityRank[b.prioridade] ?? 99;
          if (aRank !== bRank) return aRank - bRank;
          return a.horaChegada.localeCompare(b.horaChegada);
        });
    },
    [invalidateCache],
  );

  /**
   * DELETE real do agendamento — usado por "Desmarcar" (libera o slot).
   * Diferente de cancelAgendamento (que mantém histórico com status "cancelado").
   */
  const deleteAgendamentoTransactionally = useCallback(
    async (id: string, persist: () => Promise<void>): Promise<void> => {
      const previous = agendamentosRef.current.find((a) => a.id === id);
      // Optimistic remove
      setAgendamentos((prev) => prev.filter((a) => a.id !== id));
      try {
        await persist();
      } catch (error) {
        // Rollback: reinsere o registro se o delete falhar.
        if (previous)
          setAgendamentos((prev) =>
            prev.some((a) => a.id === id) ? prev : [...prev, previous],
          );
        console.error("Error deleting agendamento:", error);
        throw error instanceof Error ? error : new Error("Erro ao excluir agendamento.");
      }
      invalidateCache(queryKeys.agendamentos.all, queryKeys.fila.all);
    },
    [invalidateCache],
  );

  const deleteAgendamento = useCallback(
    async (id: string): Promise<void> => {
      await deleteAgendamentoTransactionally(id, async () => {
        const { error } = await supabase
          .from("agendamentos" as any)
          .delete()
          .eq("id", id);
        if (error) throw new Error("Erro ao excluir agendamento.");
      });
    },
    [deleteAgendamentoTransactionally],
  );

  const applyTreatmentAgendamentoUpdate = useCallback(
    (appointment: Agendamento) => {
      setAgendamentos((prev) => upsertById(prev, appointment));
      invalidateCache(queryKeys.agendamentos.all, queryKeys.fila.all);
    },
    [invalidateCache],
  );

  const applyCareFlowAgendamentoUpdate = useCallback((row: Record<string, unknown>) => {
    applyTreatmentAgendamentoUpdate(mapAgendamentoRow(row));
  }, [applyTreatmentAgendamentoUpdate]);

  const applyPlannedProceduresUpdate=useCallback((row:{id:string;custom_data:Record<string,unknown>|null;procedimento_sigtap:string|null;nome_procedimento:string|null})=>{
    setAgendamentos(prev=>prev.map(a=>a.id===row.id?{...a,customData:{...(a.customData||{}),procedimentos_agendados:row.custom_data?.procedimentos_agendados||[]},procedimentoSigtap:row.procedimento_sigtap||"",nomeProcedimento:row.nome_procedimento||""}:a));
    invalidateCache(queryKeys.agendamentos.all);
    void Promise.resolve(logAction({acao:"editar_procedimentos_agendados",entidade:"agendamento",entidadeId:row.id,detalhes:{procedimentos_agendados:row.custom_data?.procedimentos_agendados||[]}})).catch(error=>console.error("Falha na auditoria de procedimentos agendados:",error));
  },[invalidateCache,logAction]);

  const addAtendimento = useCallback(
    async (a: Atendimento) => {
      try {
        const { data: persisted, error } = await supabase.from("atendimentos" as any).insert({
          id: a.id,
          agendamento_id: a.agendamentoId,
          paciente_id: a.pacienteId,
          paciente_nome: a.pacienteNome,
          profissional_id: a.profissionalId,
          profissional_nome: a.profissionalNome,
          unidade_id: a.unidadeId,
          sala_id: a.salaId || "",
          setor: a.setor || "",
          procedimento: a.procedimento,
          observacoes: a.observacoes || "",
          data: a.data,
          hora_inicio: a.horaInicio,
          hora_fim: a.horaFim || "",
          status: a.status,
        } as any).select("id").single();
        if (error || !persisted) {
          console.error("Error persisting atendimento:", error || "Nenhum registro foi retornado");
          throw error || new Error("O banco não confirmou o início do atendimento.");
        }
      } catch (err) {
        console.error("Error adding atendimento:", err);
        throw err;
      }
      setAtendimentos((prev) => [...prev, a]);
      invalidateCache(queryKeys.atendimentos.all);
    },
    [invalidateCache],
  );

  const updateAtendimento = useCallback(
    (id: string, data: Partial<Atendimento>) => {
      setAtendimentos((prev) =>
        prev.map((a) => (a.id === id ? { ...a, ...data } : a)),
      );
      invalidateCache(queryKeys.atendimentos.all);
    },
    [invalidateCache],
  );

  // A1.1: mantém o provider montado, mas só ativa a carga legada sob demanda.
  useEffect(() => {
    agendaVisibleAbortRef.current?.abort();
    agendaEpochRef.current++;
    agendaDatesRef.current.clear();
    agendaDateGenerationRef.current.clear();
    agendaInFlightDatesRef.current.clear();
    agendaExceptionIdsRef.current = { online: new Set(), historical: new Set() };
    agendaRequestSequenceRef.current = 0;
    agendaModeRef.current = false;
    publishAgendaDates();
    legacyActiveRef.current = false;
    legacyLoadedRef.current = false;
    legacyLoadRef.current = null;
    loadedExtraDatesRef.current.clear();
    setAgendamentos([]);
  }, [scopeKey]);

  // Realtime ownership migrado do DataProvider (rt:public:agendamentos:all).
  // Handler preserva upsert incremental interiorizado neste slice.
  useRealtimeSync({
    enabled: !!authUser,
    table: "agendamentos",
    onEvent: applyAgendamentoRealtimeEvent,
    poll: () => {
      if (agendaModeRef.current && window.location.pathname === '/painel/agenda') return refreshAgendamentos();
      if (legacyActiveRef.current) return loadAgendamentos();
      return Promise.resolve();
    },
  });

  const value = useMemo<AgendamentosContextType>(
    () => ({
      agendamentos,
      addAgendamento,
      addAgendamentoTransactionally,
      updateAgendamento,
      cancelAgendamento,
      deleteAgendamento,
      deleteAgendamentoTransactionally,
      applyTreatmentAgendamentoUpdate,
      applyCareFlowAgendamentoUpdate,
      applyPlannedProceduresUpdate,
      refreshAgendamentos,
      activateLegacyAgendamentos,
      ensureAgendamentosForDate,
      ensureAgendamentosForRange,
      activateAgendaMode,
      loadAgendaRange,
      completeAgendaDates,
      completeAgendaDatesScope,
      setAgendaSelectedDate,
      loadAgendaExceptions,
      agendaRevision,
      atendimentos,
      addAtendimento,
      updateAtendimento,
    }),
    [
      agendamentos,
      addAgendamento,
      addAgendamentoTransactionally,
      updateAgendamento,
      cancelAgendamento,
      deleteAgendamento,
      deleteAgendamentoTransactionally,
      applyTreatmentAgendamentoUpdate,
      applyCareFlowAgendamentoUpdate,
      applyPlannedProceduresUpdate,
      refreshAgendamentos,
      activateLegacyAgendamentos,
      ensureAgendamentosForDate,
      ensureAgendamentosForRange,
      activateAgendaMode,
      loadAgendaRange,
      completeAgendaDates,
      completeAgendaDatesScope,
      setAgendaSelectedDate,
      loadAgendaExceptions,
      agendaRevision,
      atendimentos,
      addAtendimento,
      updateAtendimento,
    ],
  );

  return (
    <AgendamentosContext.Provider value={value}>
      {children}
    </AgendamentosContext.Provider>
  );
};

export const useAgendamentos = () => {
  const ctx = useContext(AgendamentosContext);
  if (!ctx)
    throw new Error(
      "useAgendamentos must be used within AgendamentosSliceProvider",
    );
  return ctx;
};
