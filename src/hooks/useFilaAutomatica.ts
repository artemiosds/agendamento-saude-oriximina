import { useCallback } from 'react';
import { useFila } from '@/contexts/FilaContext';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useOperacional } from '@/contexts/OperacionalContext';
import { useAgendamentos } from '@/contexts/AgendamentosContext';
import { useWebhookNotify } from '@/hooks/useWebhookNotify';
import { useEnsurePortalAccess } from '@/hooks/useEnsurePortalAccess';
import { toast } from 'sonner';
import { filaEntryMatchesProfession } from '@/lib/filaSpecialtyMatch';
import { carenessMessage, checkPatientProfessionCareness, createPolicyExceptionAppointment, requestCarenessException } from '@/services/patientProfessionCareness';
import { ABSENCE_BLOCK_MESSAGE, checkQueueAbsenceBlock, requestAbsenceException, queueOverrideReason } from '@/services/queueAbsencePolicy';

const RESERVA_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

interface SlotInfo {
  data: string;
  hora: string;
  profissionalId: string;
  profissionalNome: string;
  unidadeId: string;
  salaId?: string;
  tipo?: string;
  agendamentoOrigemId?: string;
}

export function useFilaAutomatica() {
  const { user: authUser } = useAuth();
  const { fila, updateFila, refreshFila } = useFila();
  const { funcionarios, unidades, logAction, configuracoes } = useOperacional();
  // Trava de chamada (Configurações → Fila de espera → Modo de encaixe).
  // 'assistido' = chamada manual: a fila nunca avança sozinha.
  const modoEncaixe = configuracoes?.filaEspera?.modoEncaixe ?? 'assistido';
  const { addAgendamento, addAgendamentoTransactionally, refreshAgendamentos } = useAgendamentos();
  const { notify } = useWebhookNotify();
  const { ensurePortalAccess } = useEnsurePortalAccess();

  const consultarContato = useCallback(async (pacienteId: string, unidadeId: string) => {
    if (!authUser || (authUser.usuario !== 'admin.sms' && authUser.unidadeId !== unidadeId)) {
      throw new Error('Sem acesso ao contato deste paciente na unidade.');
    }
    let query = supabase.from('pacientes').select('id,telefone,email,unidade_id').eq('id', pacienteId);
    if (authUser.usuario !== 'admin.sms') {
      query = query.or(`unidade_id.eq.${unidadeId},unidade_id.is.null,unidade_id.eq.`);
    }
    const { data, error } = await query.maybeSingle();
    if (error || !data || data.id !== pacienteId || (!data.telefone && !data.email)) {
      throw new Error('Não foi possível obter o contato do paciente escolhido.');
    }
    return { telefone: data.telefone || '', email: data.email || '' };
  }, [authUser]);

  /**
   * Find the next eligible patient in the queue for a given slot,
   * sorted by priority then entry time.
   */
  const getNextInQueue = useCallback((profissionalId: string, unidadeId: string) => {
    const professional = funcionarios.find(fn => fn.id === profissionalId);
    const profissao = professional?.profissao || '';
    const priorityRank: Record<string, number> = {
      urgente: 0, gestante: 1, idoso: 2, alta: 3, pcd: 4, crianca: 5, normal: 6,
    };

    return [...fila]
      .filter(f =>
        f.status === 'aguardando' &&
        f.unidadeId === unidadeId &&
        filaEntryMatchesProfession(f, profissionalId, profissao, String(professional?.customData?.cbo_codigo || ''))
      )
      .sort((a, b) => {
        // 1. Priority (lower rank = higher priority)
        const aRank = priorityRank[a.prioridade] ?? 99;
        const bRank = priorityRank[b.prioridade] ?? 99;
        if (aRank !== bRank) return aRank - bRank;
        // 2. dataSolicitacaoOriginal ASC (oldest first) — stored as YYYY-MM-DD
        if (a.dataSolicitacaoOriginal && b.dataSolicitacaoOriginal) {
          const cmp = a.dataSolicitacaoOriginal.localeCompare(b.dataSolicitacaoOriginal);
          if (cmp !== 0) return cmp;
        }
        if (a.dataSolicitacaoOriginal && !b.dataSolicitacaoOriginal) return -1;
        if (!a.dataSolicitacaoOriginal && b.dataSolicitacaoOriginal) return 1;
        // 3. criadoEm ASC (oldest record first)
        const aCreated = a.criadoEm || '';
        const bCreated = b.criadoEm || '';
        if (aCreated && bCreated) return aCreated.localeCompare(bCreated);
        if (aCreated) return -1;
        if (bCreated) return 1;
        return 0;
      });
  }, [fila, funcionarios]);

  /**
   * Notify the next patient in queue about an available slot.
   * Marks the queue entry as "chamado" and sets a 30-min reservation timer.
   * Returns true if someone was notified, false if queue was empty.
   */
  const chamarProximoDaFila = useCallback(async (slot: SlotInfo, user?: any): Promise<boolean> => {
    const candidates = getNextInQueue(slot.profissionalId, slot.unidadeId);
    if (candidates.length === 0) return false;

    const next = candidates[0];
    let contato;
    try {
      contato = await consultarContato(next.pacienteId, slot.unidadeId);
    } catch (error) {
      toast.error((error as Error).message);
      return false;
    }
    const unidade = unidades.find(u => u.id === slot.unidadeId);
    const prof = funcionarios.find(f => f.id === slot.profissionalId);

    // Mark as "chamado" with reservation timestamp
    const agora = new Date();
    const horaChamada = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    await updateFila(next.id, {
      status: 'chamado',
      horaChamada,
      observacoes: `Vaga disponível: ${slot.data} às ${slot.hora} com ${slot.profissionalNome}. Reserva expira em 30min.`,
    });

    // Log the queue call
    await logAction({
      acao: 'fila_vaga_liberada',
      entidade: 'fila_espera',
      entidadeId: next.id,
      user,
      unidadeId: slot.unidadeId,
      detalhes: {
        pacienteNome: next.pacienteNome,
        profissionalNome: slot.profissionalNome,
        data: slot.data,
        hora: slot.hora,
        motivo: slot.agendamentoOrigemId ? 'cancelamento/falta' : 'manual',
      },
    });

    // Send notification via webhook + email
    await notify({
      evento: 'vaga_liberada',
      paciente_nome: next.pacienteNome,
      telefone: contato.telefone,
      email: contato.email,
      data_consulta: slot.data,
      hora_consulta: slot.hora,
      unidade: unidade?.nome || '',
      profissional: prof?.nome || slot.profissionalNome,
      tipo_atendimento: slot.tipo || 'Consulta',
      status_agendamento: 'aguardando',
      id_agendamento: slot.agendamentoOrigemId || '',
      observacoes: `Vaga disponível. Confirme em até 30 minutos.`,
    });

    toast.info(`Vaga notificada para ${next.pacienteNome} (fila de espera). Reserva de 30 min.`);

    // Set reservation expiry timer
    const reservaKey = `fila_reserva_${next.id}`;
    localStorage.setItem(reservaKey, JSON.stringify({
      filaId: next.id,
      slot,
      expiresAt: agora.getTime() + RESERVA_TIMEOUT_MS,
    }));

    // Auto-expire after 30 min
    setTimeout(async () => {
      const stored = localStorage.getItem(reservaKey);
      if (!stored) return;
      const parsed = JSON.parse(stored);
      // Check if still in "chamado" status (not confirmed yet)
      localStorage.removeItem(reservaKey);
      // We can't reliably check current state from a timer in React,
      // so we'll handle expiration check on the FilaEspera page
    }, RESERVA_TIMEOUT_MS);

    return true;
  }, [getNextInQueue, consultarContato, unidades, funcionarios, updateFila, logAction, notify]);

  /**
   * Confirm a queue patient into the slot — creates the appointment.
   */
  const confirmarEncaixe = useCallback(async (filaId: string, slot: SlotInfo, user?: any) => {
    const filaItem = fila.find(f => f.id === filaId);
    if (!filaItem) return;
    if (filaItem.customData?.origem_fluxo === 'abandono_ciclo' &&
        (filaItem.unidadeId !== slot.unidadeId || !filaEntryMatchesProfession(filaItem, slot.profissionalId, funcionarios.find(f => f.id === slot.profissionalId)?.profissao, String(funcionarios.find(f => f.id === slot.profissionalId)?.customData?.cbo_codigo || '')))) {
      toast.error('Este paciente deve ser agendado na unidade e especialidade do ciclo de origem.');
      return;
    }
    let carenessOverrideReason = '';
    let absenceOverrideReason = '';
    try {
      const blocked = await checkQueueAbsenceBlock(filaItem.pacienteId, slot.profissionalId);
      if (blocked) {
        if (!(authUser?.usuario === 'admin.sms' || (authUser?.role === 'master' && authUser.unidadeId === slot.unidadeId))) {
          toast.error(ABSENCE_BLOCK_MESSAGE);
          return;
        }
        const reason = requestAbsenceException();
        if (reason === null) return;
        absenceOverrideReason = reason;
      }
      const carencia = await checkPatientProfessionCareness({ patientId: filaItem.pacienteId, professionalId: slot.profissionalId, unitId: slot.unidadeId });
      if (carencia.blocked) {
        if (authUser?.role !== 'master') {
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
    let contato;
    try {
      contato = await consultarContato(filaItem.pacienteId, slot.unidadeId);
    } catch (error) {
      toast.error((error as Error).message);
      return;
    }

    const agId = `ag${Date.now()}`;
    const appointment = {
      id: agId,
      pacienteId: filaItem.pacienteId,
      prioridadePerfil: filaItem.prioridade || 'normal',
      pacienteNome: filaItem.pacienteNome,
      unidadeId: slot.unidadeId,
      salaId: slot.salaId || '',
      setorId: '',
      profissionalId: slot.profissionalId,
      profissionalNome: slot.profissionalNome,
      data: slot.data,
      hora: slot.hora,
      status: 'confirmado' as const,
      tipo: slot.tipo || 'Consulta',
      observacoes: 'Encaixe automático da fila de espera',
      origem: 'recepcao' as const,
      criadoEm: new Date().toISOString(),
      criadoPor: user?.id || 'sistema',
    };
    try {
      if (carenessOverrideReason || absenceOverrideReason) {
        await addAgendamentoTransactionally(appointment, async normalized => {
          await createPolicyExceptionAppointment({
            id: normalized.id, paciente_id: normalized.pacienteId, paciente_nome: normalized.pacienteNome,
            profissional_id: normalized.profissionalId, profissional_nome: normalized.profissionalNome,
            unidade_id: normalized.unidadeId, sala_id: normalized.salaId, setor_id: normalized.setorId,
            data: normalized.data, hora: normalized.hora, tipo: normalized.tipo, status: normalized.status,
            observacoes: normalized.observacoes, origem: normalized.origem, criado_por: normalized.criadoPor,
            prioridade_perfil: filaItem.prioridade || 'normal',
          }, queueOverrideReason(absenceOverrideReason, carenessOverrideReason), !!carenessOverrideReason);
          return { appointment: normalized, created: true };
        });
      } else {
        await addAgendamento(appointment);
      }
    } catch (error) {
      toast.error((error as Error).message || 'Não foi possível confirmar o encaixe. O paciente permanece na fila.');
      return;
    }

    await updateFila(filaId, { status: 'encaixado' });

    // Ensure portal access for encaixe
    const encaixeUnidade = unidades.find(u => u.id === slot.unidadeId);
    ensurePortalAccess({
      pacienteId: filaItem.pacienteId,
      contexto: 'encaixe',
      data: slot.data,
      hora: slot.hora,
      unidade: encaixeUnidade?.nome || '',
      profissional: slot.profissionalNome,
      tipo: slot.tipo || 'Consulta',
    }).catch(() => {});

    // Remove reservation
    localStorage.removeItem(`fila_reserva_${filaId}`);

    await logAction({
      acao: 'fila_encaixe_confirmado',
      entidade: 'fila_espera',
      entidadeId: filaId,
      user,
      unidadeId: slot.unidadeId,
      detalhes: {
        pacienteNome: filaItem.pacienteNome,
        agendamentoId: agId,
        data: slot.data,
        hora: slot.hora,
        ...((carenessOverrideReason || absenceOverrideReason) ? { motivo_alteracao: queueOverrideReason(absenceOverrideReason, carenessOverrideReason) } : {}),
      },
    });

    const unidade = unidades.find(u => u.id === slot.unidadeId);
    await notify({
      evento: 'novo_agendamento',
      paciente_nome: filaItem.pacienteNome,
      telefone: contato.telefone,
      email: contato.email,
      data_consulta: slot.data,
      hora_consulta: slot.hora,
      unidade: unidade?.nome || '',
      profissional: slot.profissionalNome,
      tipo_atendimento: slot.tipo || 'Consulta',
      status_agendamento: 'confirmado',
      id_agendamento: agId,
      observacoes: 'Encaixe da fila de espera confirmado.',
    });

    toast.success(`${filaItem.pacienteNome} encaixado na agenda!`);
    await refreshAgendamentos();
    await refreshFila();
  }, [fila, authUser, funcionarios, consultarContato, unidades, addAgendamento, addAgendamentoTransactionally, updateFila, logAction, notify, refreshAgendamentos, refreshFila]);

  /**
   * Expire a reservation — return patient to "aguardando" and call next.
   */
  const expirarReserva = useCallback(async (filaId: string, slot: SlotInfo, user?: any) => {
    await updateFila(filaId, {
      status: 'aguardando',
      observacoes: 'Reserva expirada — não confirmou no prazo.',
    });

    localStorage.removeItem(`fila_reserva_${filaId}`);

    const filaItem = fila.find(f => f.id === filaId);
    await logAction({
      acao: 'fila_reserva_expirada',
      entidade: 'fila_espera',
      entidadeId: filaId,
      user,
      unidadeId: slot.unidadeId,
      detalhes: {
        pacienteNome: filaItem?.pacienteNome || '',
        data: slot.data,
        hora: slot.hora,
      },
    });

    toast.warning(`Reserva de ${filaItem?.pacienteNome} expirou. Chamando próximo...`);

    // Call next in queue
    await chamarProximoDaFila(slot, user);
  }, [fila, updateFila, logAction, chamarProximoDaFila]);

  /**
   * Handle slot freed by cancellation or no-show.
   * Called from Agenda when status changes to "cancelado" or "falta".
   */
  const handleVagaLiberada = useCallback(async (agendamento: {
    id: string;
    data: string;
    hora: string;
    profissionalId: string;
    profissionalNome: string;
    unidadeId: string;
    salaId?: string;
    tipo: string;
  }, motivo: 'cancelamento' | 'falta', user?: any) => {
    await logAction({
      acao: `vaga_liberada_${motivo}`,
      entidade: 'agendamento',
      entidadeId: agendamento.id,
      user,
      unidadeId: agendamento.unidadeId,
      detalhes: {
        data: agendamento.data,
        hora: agendamento.hora,
        profissionalNome: agendamento.profissionalNome,
      },
    });

    // MODO MANUAL (assistido): não avança a fila sozinho. Apenas informa a
    // recepção; a chamada acontece exclusivamente pelo clique humano na
    // tela de Fila de Espera.
    if (modoEncaixe !== 'automatico') {
      const candidatos = getNextInQueue(agendamento.profissionalId, agendamento.unidadeId);
      if (candidatos.length === 0) {
        toast.info('Nenhum paciente na fila de espera para esta vaga.');
        return false;
      }
      await logAction({
        acao: 'fila_vaga_disponivel_manual',
        entidade: 'agendamento',
        entidadeId: agendamento.id,
        user,
        unidadeId: agendamento.unidadeId,
        detalhes: {
          modo: 'manual/assistido',
          candidatos: candidatos.length,
          proximo: candidatos[0]?.pacienteNome || '',
          data: agendamento.data,
          hora: agendamento.hora,
        },
      });
      toast.info(
        `Vaga livre em ${agendamento.data} às ${agendamento.hora}. ${candidatos.length} paciente(s) na fila — chamada manual: use "Chamar" na Fila de Espera.`,
      );
      return false;
    }

    const called = await chamarProximoDaFila({
      data: agendamento.data,
      hora: agendamento.hora,
      profissionalId: agendamento.profissionalId,
      profissionalNome: agendamento.profissionalNome,
      unidadeId: agendamento.unidadeId,
      salaId: agendamento.salaId,
      tipo: agendamento.tipo,
      agendamentoOrigemId: agendamento.id,
    }, user);

    if (!called) {
      toast.info('Nenhum paciente na fila de espera para esta vaga.');
    }

    return called;
  }, [logAction, chamarProximoDaFila, modoEncaixe, getNextInQueue]);

  return {
    getNextInQueue,
    chamarProximoDaFila,
    confirmarEncaixe,
    expirarReserva,
    handleVagaLiberada,
  };
}
