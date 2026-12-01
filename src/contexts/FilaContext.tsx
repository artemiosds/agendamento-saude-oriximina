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
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useOperacional } from "@/contexts/OperacionalContext";
import { useAgendamentos } from "@/contexts/AgendamentosContext";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { queryKeys } from "@/hooks/queries/queryKeys";
import { setFilaSnapshot } from "@/contexts/_filaBridge";
import type { Agendamento, FilaEspera } from "@/types";
import { filaEntryMatchesProfession } from "@/lib/filaSpecialtyMatch";
import { isPacienteBloqueadoParaProfissional, MSG_BLOQUEIO_FALTAS } from "@/lib/faltasUtils";

/**
 * FilaContext — Fase 5 (Passo 3.1): dono próprio de `fila`, loader,
 * CRUDs (`addToFila`, `updateFila`, `removeFromFila`), helpers
 * (`checkFilaForSlot`, `encaixarDaFila`) e canal Realtime `public.fila_espera`.
 */
interface FilaContextType {
  fila: FilaEspera[];
  addToFila: (f: FilaEspera, throwOnError?: boolean) => Promise<void>;
  updateFila: (id: string, data: Partial<FilaEspera>, throwOnError?: boolean) => Promise<void>;
  removeFromFila: (id: string) => Promise<void>;
  refreshFila: () => Promise<void>;
  checkFilaForSlot: (
    profissionalId: string,
    unidadeId: string,
    data: string,
    hora: string,
  ) => FilaEspera[];
  encaixarDaFila: (
    filaId: string,
    agendamento: Omit<Agendamento, "id" | "criadoEm">,
  ) => void;
}

const FilaContext = createContext<FilaContextType | null>(null);

const priorityRank: Record<string, number> = {
  urgente: 0,
  gestante: 1,
  idoso: 2,
  alta: 3,
  pcd: 4,
  crianca: 5,
  normal: 6,
};

/**
 * Fila operacional: apenas os status que a recepção/triagem/enfermagem
 * atendem no dia. O backlog `apto_atendimento` (triados aguardando
 * agendamento, ~11 mil linhas) ficou fora de propósito — ele é visto em
 * Pacientes/Agenda/Relatórios e não participa do encaixe (a Agenda usa o
 * status do próprio agendamento).
 */
const STATUS_OPERACIONAIS = [
  "aguardando",
  "chamado",
  "em_atendimento",
  "chegada_confirmada",
  "aguardando_triagem",
  "aguardando_enfermagem",
  "aguardando_atendimento",
  "aguardando_agendamento_interno",
  "encaixado",
] as const;

const STATUS_OPERACIONAIS_SET = new Set<string>(STATUS_OPERACIONAIS);

const FILA_COLUMNS =
  "id,paciente_id,paciente_nome,unidade_id,profissional_id,setor,prioridade,prioridade_perfil,status,posicao,hora_chegada,hora_chamada,observacoes,descricao_clinica,cid,criado_por,criado_em,data_solicitacao_original,origem_cadastro,especialidade_destino,custom_data";

const mapFilaRow = (f: any): FilaEspera => ({
  id: f.id,
  pacienteId: f.paciente_id,
  pacienteNome: f.paciente_nome,
  unidadeId: f.unidade_id,
  profissionalId: f.profissional_id || "",
  setor: f.setor || "",
  prioridade: (f.prioridade_perfil && f.prioridade_perfil !== "normal"
    ? f.prioridade_perfil
    : f.prioridade) as FilaEspera["prioridade"],
  status: f.status as FilaEspera["status"],
  posicao: f.posicao,
  horaChegada: f.hora_chegada,
  horaChamada: f.hora_chamada || "",
  observacoes: f.observacoes || "",
  descricaoClinica: f.descricao_clinica || "",
  cid: f.cid || "",
  criadoPor: f.criado_por || "",
  criadoEm: f.criado_em || "",
  dataSolicitacaoOriginal: f.data_solicitacao_original || "",
  origemCadastro: f.origem_cadastro || "normal",
  especialidadeDestino: f.especialidade_destino || "",
  customData: f.custom_data && typeof f.custom_data === "object" && !Array.isArray(f.custom_data) ? f.custom_data : {},
});

export const FilaSliceProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const queryClient = useQueryClient();
  const { user: authUser } = useAuth();
  const { logAction, funcionarios } = useOperacional();
  const funcionariosRef = useRef(funcionarios);
  funcionariosRef.current = funcionarios;
  const { addAgendamento } = useAgendamentos();
  const isGlobalAdmin = authUser?.usuario === "admin.sms";
  const userUnidadeId = authUser?.unidadeId || "";

  const [fila, setFila] = useState<FilaEspera[]>([]);
  const filaRef = useRef(fila);
  filaRef.current = fila;

  // Mantém o snapshot module-level em dia para o bridge com o DataProvider.
  useEffect(() => {
    setFilaSnapshot(fila);
  }, [fila]);

  const invalidateCache = useCallback(
    (...keys: (readonly string[])[]) => {
      keys.forEach((key) => queryClient.invalidateQueries({ queryKey: key }));
    },
    [queryClient],
  );

  const loadFila = useCallback(async () => {
    try {
      const columns = FILA_COLUMNS;

      let allData: any[] = [];
      let from = 0;
      const PAGE = 1000;
      while (true) {
        let query = supabase
          .from("fila_espera" as any)
          .select(columns)
          .in("status", STATUS_OPERACIONAIS)
          .order("criado_em", { ascending: true })
          .range(from, from + PAGE - 1);
        if (!isGlobalAdmin && userUnidadeId)
          query = query.eq("unidade_id", userUnidadeId);
        const { data, error } = await query;
        if (error) throw error;
        if (!data) throw new Error("Não foi possível consultar a fila.");
        if (data.length === 0) break;
        allData = allData.concat(data);
        if (data.length < PAGE) break;
        from += PAGE;
      }

      setFila(allData.map(mapFilaRow));
    } catch (err) {
      console.error("Error loading fila:", err);
    }
  }, [isGlobalAdmin, userUnidadeId]);

  const refreshFila = useCallback(async () => {
    await loadFila();
  }, [loadFila]);

  const addToFila = useCallback(
    async (f: FilaEspera, throwOnError = false) => {
      const { error } = await supabase.from("fila_espera" as any).insert({
        id: f.id,
        paciente_id: f.pacienteId,
        paciente_nome: f.pacienteNome,
        unidade_id: f.unidadeId,
        profissional_id: f.profissionalId || "",
        setor: f.setor,
        prioridade: ["normal", "alta", "urgente"].includes(f.prioridade)
          ? f.prioridade
          : "normal",
        prioridade_perfil: f.prioridade,
        status: f.status,
        posicao: f.posicao,
        hora_chegada: f.horaChegada,
        observacoes: f.observacoes || "",
        descricao_clinica: f.descricaoClinica || "",
        cid: f.cid || "",
        criado_por: f.criadoPor || authUser?.nome || "sistema",
        data_solicitacao_original: f.dataSolicitacaoOriginal || "",
        origem_cadastro: f.origemCadastro || "normal",
        especialidade_destino: f.especialidadeDestino || "",
        custom_data: f.customData || {},
      } as any);
      if (!error) {
        setFila((prev) => [...prev, f]);
        await logAction({
          acao: "criar",
          entidade: "fila_espera",
          entidadeId: f.id,
          user: authUser,
          unidadeId: f.unidadeId,
          detalhes: {
            prioridade: f.prioridade,
            origemCadastro: f.origemCadastro,
          },
        });
        invalidateCache(queryKeys.fila.all);
      } else {
        console.error("Error adding to fila:", error);
        if (throwOnError) throw error;
      }
    },
    [authUser, logAction, invalidateCache],
  );

  const updateFila = useCallback(
    async (id: string, data: Partial<FilaEspera>, throwOnError = false) => {
      const dbData: any = {};
      if (data.status !== undefined) dbData.status = data.status;
      if (data.prioridade !== undefined) {
        dbData.prioridade = ["normal", "alta", "urgente"].includes(
          data.prioridade,
        )
          ? data.prioridade
          : "normal";
        dbData.prioridade_perfil = data.prioridade;
      }
      if (data.profissionalId !== undefined)
        dbData.profissional_id = data.profissionalId;
      if (data.unidadeId !== undefined) dbData.unidade_id = data.unidadeId;
      if (data.observacoes !== undefined) dbData.observacoes = data.observacoes;
      if (data.descricaoClinica !== undefined)
        dbData.descricao_clinica = data.descricaoClinica;
      if (data.cid !== undefined) dbData.cid = data.cid;
      if (data.horaChegada !== undefined) dbData.hora_chegada = data.horaChegada;
      if (data.horaChamada !== undefined) dbData.hora_chamada = data.horaChamada;
      if (data.pacienteNome !== undefined)
        dbData.paciente_nome = data.pacienteNome;
      if (data.pacienteId !== undefined) dbData.paciente_id = data.pacienteId;
      if (data.setor !== undefined) dbData.setor = data.setor;
      if ((data as any).especialidadeDestino !== undefined)
        dbData.especialidade_destino = (data as any).especialidadeDestino;
      if (data.customData !== undefined) dbData.custom_data = data.customData || {};
      const query = supabase.from("fila_espera" as any).update(dbData).eq("id", id);
      const { data: updatedRows, error } = throwOnError
        ? await query.select("id")
        : await query;
      if (throwOnError && !error && !updatedRows?.length) {
        throw new Error("Registro da fila não encontrado para atualizar.");
      }
      if (!error) {
        setFila((prev) =>
          prev.map((f) => (f.id === id ? { ...f, ...data } : f)),
        );
        await logAction({
          acao: "editar",
          entidade: "fila_espera",
          entidadeId: id,
          user: authUser,
          detalhes: data as Record<string, unknown>,
        });
        invalidateCache(queryKeys.fila.all);
      } else {
        console.error("Error updating fila:", error);
        if (throwOnError) throw error;
      }
    },
    [authUser, logAction, invalidateCache],
  );

  const removeFromFila = useCallback(
    async (id: string) => {
      const { error } = await supabase
        .from("fila_espera" as any)
        .delete()
        .eq("id", id);
      if (!error) {
        setFila((prev) => prev.filter((f) => f.id !== id));
        await logAction({
          acao: "excluir",
          entidade: "fila_espera",
          entidadeId: id,
          user: authUser,
        });
        invalidateCache(queryKeys.fila.all);
      } else console.error("Error removing from fila:", error);
    },
    [authUser, logAction, invalidateCache],
  );

  const checkFilaForSlot = useCallback(
    (
      profissionalId: string,
      unidadeId: string,
      _data: string,
      _hora: string,
    ): FilaEspera[] => {
      return filaRef.current
        .filter(
          (f) =>
            f.status === "aguardando" &&
            f.unidadeId === unidadeId &&
            filaEntryMatchesProfession(
              f,
              profissionalId,
              funcionariosRef.current?.find((fn) => fn.id === profissionalId)?.profissao,
              String(funcionariosRef.current?.find((fn) => fn.id === profissionalId)?.customData?.cbo_codigo || ""),
            ),
        )
        .sort((a, b) => {
          const aRank = priorityRank[a.prioridade] ?? 99;
          const bRank = priorityRank[b.prioridade] ?? 99;
          if (aRank !== bRank) return aRank - bRank;
          return a.horaChegada.localeCompare(b.horaChegada);
        });
    },
    [],
  );

  const encaixarDaFila = useCallback(
    async (
      filaId: string,
      agData: Omit<Agendamento, "id" | "criadoEm">,
    ) => {
      if (await isPacienteBloqueadoParaProfissional(agData.pacienteId, agData.profissionalId)) {
        throw new Error(MSG_BLOQUEIO_FALTAS);
      }
      const newAg: Agendamento = {
        ...agData,
        id: `ag${Date.now()}`,
        criadoEm: new Date().toISOString(),
      };
      await addAgendamento(newAg);
      await updateFila(filaId, { status: "encaixado" as const });
    },
    [addAgendamento, updateFila],
  );

  // Carrega quando o usuário autenticar
  useEffect(() => {
    if (!authUser) return;
    loadFila();
  }, [authUser, loadFila]);

  /**
   * Realtime incremental (patch em memória) — não relê a tabela inteira.
   * O SELECT completo só volta a rodar via `poll` (fallback de queda de
   * conexão do próprio useRealtimeSync) ou `refreshFila()` manual.
   */
  const applyRealtimeEvent = useCallback(
    (payload: any) => {
      const row = payload?.new && Object.keys(payload.new).length ? payload.new : null;
      const oldRow = payload?.old || null;
      const id = String(row?.id ?? oldRow?.id ?? "");
      if (!id) return;

      if (payload?.eventType === "DELETE") {
        setFila((prev) => prev.filter((f) => f.id !== id));
        return;
      }
      if (!row) return;

      // Isolamento por unidade: ignora eventos de outras unidades.
      const rowUnidade = String(row.unidade_id || "");
      if (!isGlobalAdmin && userUnidadeId && rowUnidade !== userUnidadeId) {
        setFila((prev) => prev.filter((f) => f.id !== id));
        return;
      }

      // Saiu da fila operacional (atendido, cancelado, apto_atendimento, etc.)
      if (!STATUS_OPERACIONAIS_SET.has(String(row.status || ""))) {
        setFila((prev) => prev.filter((f) => f.id !== id));
        return;
      }

      const mapped = mapFilaRow(row);
      setFila((prev) => {
        const idx = prev.findIndex((f) => f.id === id);
        if (idx === -1) return [...prev, mapped];
        const next = [...prev];
        next[idx] = { ...next[idx], ...mapped };
        return next;
      });
    },
    [isGlobalAdmin, userUnidadeId],
  );

  useRealtimeSync({
    enabled: !!authUser,
    table: "fila_espera",
    debounceMs: 0,
    onEvent: applyRealtimeEvent,
    poll: refreshFila,
  });

  const value = useMemo<FilaContextType>(
    () => ({
      fila,
      addToFila,
      updateFila,
      removeFromFila,
      refreshFila,
      checkFilaForSlot,
      encaixarDaFila,
    }),
    [
      fila,
      addToFila,
      updateFila,
      removeFromFila,
      refreshFila,
      checkFilaForSlot,
      encaixarDaFila,
    ],
  );

  return <FilaContext.Provider value={value}>{children}</FilaContext.Provider>;
};

export const useFila = () => {
  const ctx = useContext(FilaContext);
  if (!ctx) throw new Error("useFila must be used within FilaSliceProvider");
  return ctx;
};
