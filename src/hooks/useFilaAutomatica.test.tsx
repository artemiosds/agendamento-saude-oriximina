import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFilaAutomatica } from './useFilaAutomatica';
import { toast } from 'sonner';

const fixture = vi.hoisted(() => ({
  role: 'recepcao', rpc: vi.fn(), bridge: vi.fn(), absenceBlocked: false, priority: 'normal',
  contact: { id: 'p1', telefone: '93999999999', email: 'paciente@example.com' } as Record<string, string> | null,
  reads: [] as Array<{ table: string; columns: string; id: string }>,
  notify: vi.fn(), updateFila: vi.fn(), addAgendamento: vi.fn(),
  logAction: vi.fn(), refreshFila: vi.fn(), refreshAgendamentos: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', unidadeId: 'unidade', usuario: 'recepcao', role: fixture.role } }) }));
vi.mock('@/services/queueAbsencePolicy', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/queueAbsencePolicy')>(),
  checkQueueAbsenceBlock: async () => fixture.absenceBlocked,
}));
vi.mock('@/contexts/FilaContext', () => ({ useFila: () => ({
  fila: [{ id: 'f1', pacienteId: 'p1', pacienteNome: 'Paciente', unidadeId: 'unidade',
    profissionalId: 'prof', status: 'aguardando', prioridade: fixture.priority, criadoEm: '2026-09-22T10:00:00' }],
  updateFila: fixture.updateFila, refreshFila: fixture.refreshFila,
}) }));
vi.mock('@/contexts/OperacionalContext', () => ({ useOperacional: () => ({
  funcionarios: [{ id: 'prof', nome: 'Profissional' }], unidades: [{ id: 'unidade', nome: 'Unidade' }],
  configuracoes: { filaEspera: { modoEncaixe: 'assistido' } }, logAction: fixture.logAction,
}) }));
vi.mock('@/contexts/AgendamentosContext', () => ({ useAgendamentos: () => ({
  addAgendamento: fixture.addAgendamento, addAgendamentoTransactionally: fixture.bridge, refreshAgendamentos: fixture.refreshAgendamentos,
}) }));
vi.mock('@/hooks/useWebhookNotify', () => ({ useWebhookNotify: () => ({ notify: fixture.notify }) }));
vi.mock('@/hooks/useEnsurePortalAccess', () => ({ useEnsurePortalAccess: () => ({ ensurePortalAccess: vi.fn().mockResolvedValue(undefined) }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: fixture.rpc, from: (table: string) => ({
  select: (columns: string) => ({
    eq: (_: string, id: string) => {
      fixture.reads.push({ table, columns, id });
      return { or: () => ({ maybeSingle: async () => ({ data: fixture.contact, error: null }) }) };
    },
  }),
}) } }));

const slot = { data: '2026-09-25', hora: '13:30', profissionalId: 'prof',
  profissionalNome: 'Profissional', unidadeId: 'unidade' };

beforeEach(() => {
  vi.clearAllMocks();
  fixture.reads = [];
  fixture.role = 'recepcao';
  fixture.absenceBlocked = false;
  fixture.priority = 'normal';
  fixture.rpc.mockImplementation(async (name, args) => name === 'check_patient_profession_careness' ? { data: { blocked: false }, error: null } : { data: { id: args.p_payload.id, created: true }, error: null });
  fixture.bridge.mockImplementation(async (appointment, persist) => persist(appointment));
  fixture.contact = { id: 'p1', telefone: '93999999999', email: 'paciente@example.com' };
});

describe('A1.2: contato pontual da fila', () => {
  it('avisa sobre vaga liberada usando o contato do paciente escolhido', async () => {
    const { result } = renderHook(() => useFilaAutomatica());
    let called = false;
    await act(async () => { called = await result.current.chamarProximoDaFila(slot); });
    expect(called).toBe(true);
    expect(fixture.reads).toEqual([{ table: 'pacientes', columns: 'id,telefone,email,unidade_id', id: 'p1' }]);
    expect(fixture.notify).toHaveBeenCalledWith(expect.objectContaining({
      evento: 'vaga_liberada', telefone: '93999999999', email: 'paciente@example.com',
    }));
  });

  it('confirma encaixe com o mesmo contato, sem varrer pacientes', async () => {
    const { result } = renderHook(() => useFilaAutomatica());
    await act(async () => { await result.current.confirmarEncaixe('f1', slot); });
    expect(fixture.reads).toEqual([{ table: 'pacientes', columns: 'id,telefone,email,unidade_id', id: 'p1' }]);
    expect(fixture.addAgendamento).toHaveBeenCalledWith(expect.objectContaining({ pacienteId: 'p1' }));
    expect(fixture.notify).toHaveBeenCalledWith(expect.objectContaining({
      evento: 'novo_agendamento', telefone: '93999999999', email: 'paciente@example.com',
    }));
  });

  it('para antes de alterar a fila ou criar agendamento se não houver contato', async () => {
    fixture.contact = null;
    const { result } = renderHook(() => useFilaAutomatica());
    await act(async () => {
      expect(await result.current.chamarProximoDaFila(slot)).toBe(false);
      await result.current.confirmarEncaixe('f1', slot);
    });
    expect(fixture.updateFila).not.toHaveBeenCalled();
    expect(fixture.addAgendamento).not.toHaveBeenCalled();
    expect(fixture.notify).not.toHaveBeenCalled();
  });
});

afterEach(() => vi.restoreAllMocks());

describe('bloqueio de faltas na fila', () => {
  it('impede recepção antes de criar agendamento ou alterar fila', async () => {
    fixture.absenceBlocked = true;
    const { result } = renderHook(() => useFilaAutomatica());
    await act(async () => { await result.current.confirmarEncaixe('f1', slot); });
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Paciente bloqueado por faltas'));
    expect(fixture.addAgendamento).not.toHaveBeenCalled();
    expect(fixture.updateFila).not.toHaveBeenCalled();
  });
  it('exige e audita justificativa do Master para exceção', async () => {
    fixture.role = 'master'; fixture.absenceBlocked = true; fixture.priority = 'idoso';
    vi.spyOn(window, 'confirm').mockReturnValue(true); vi.spyOn(window, 'prompt').mockReturnValue('Revisão autorizada');
    const { result } = renderHook(() => useFilaAutomatica());
    await act(async () => { await result.current.confirmarEncaixe('f1', slot); });
    expect(fixture.rpc).toHaveBeenCalledWith('create_internal_appointment_with_policy_override', expect.objectContaining({
      p_override_reason: 'Exceção por faltas: Revisão autorizada', p_bypass_careness: false,
      p_payload: expect.objectContaining({ prioridade_perfil: 'idoso' }),
    }));
    expect(fixture.logAction).toHaveBeenCalledWith(expect.objectContaining({ detalhes: expect.objectContaining({ motivo_alteracao: 'Exceção por faltas: Revisão autorizada' }) }));
  });
  it('rejeita justificativa curta do Master', async () => {
    fixture.role = 'master'; fixture.absenceBlocked = true;
    vi.spyOn(window, 'confirm').mockReturnValue(true); vi.spyOn(window, 'prompt').mockReturnValue('abc');
    const { result } = renderHook(() => useFilaAutomatica());
    await act(async () => { await result.current.confirmarEncaixe('f1', slot); });
    expect(fixture.addAgendamento).not.toHaveBeenCalled();
    expect(fixture.updateFila).not.toHaveBeenCalled();
  });
});

describe('carência antes de confirmar o encaixe', () => {
  const blocked = { data: { blocked: true, profession: 'Fonoaudiologia', release_date: '2027-01-10' }, error: null };
  it('mantém fila e reserva intactas para recepção, mesmo com argumento user forjado', async () => {
    fixture.rpc.mockResolvedValueOnce(blocked);
    localStorage.setItem('fila_reserva_f1', 'reserva');
    const { result } = renderHook(() => useFilaAutomatica());
    await act(async () => { await result.current.confirmarEncaixe('f1', slot, { role: 'master' }); });
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('10/01/2027'));
    expect(fixture.addAgendamento).not.toHaveBeenCalled(); expect(fixture.bridge).not.toHaveBeenCalled();
    expect(fixture.updateFila).not.toHaveBeenCalled(); expect(fixture.notify).not.toHaveBeenCalled();
    expect(localStorage.getItem('fila_reserva_f1')).toBe('reserva');
    localStorage.removeItem('fila_reserva_f1');
  });
  it('não altera a fila quando a verificação falha', async () => {
    fixture.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } });
    const { result } = renderHook(() => useFilaAutomatica());
    await act(async () => { await result.current.confirmarEncaixe('f1', slot); });
    expect(fixture.updateFila).not.toHaveBeenCalled(); expect(fixture.addAgendamento).not.toHaveBeenCalled();
  });
  it('exige justificativa Master de três caracteres antes de criar o agendamento', async () => {
    fixture.role = 'master'; fixture.rpc.mockResolvedValueOnce(blocked);
    vi.spyOn(window, 'confirm').mockReturnValue(true); vi.spyOn(window, 'prompt').mockReturnValue(' a ');
    const { result } = renderHook(() => useFilaAutomatica());
    await act(async () => { await result.current.confirmarEncaixe('f1', slot); });
    expect(fixture.rpc).toHaveBeenCalledTimes(1); expect(fixture.updateFila).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('3 caracteres'));
  });
  it('usa a exceção autorizada pelo servidor e registra motivo_alteracao no log', async () => {
    fixture.role = 'master'; fixture.rpc.mockResolvedValueOnce(blocked);
    vi.spyOn(window, 'confirm').mockReturnValue(true); vi.spyOn(window, 'prompt').mockReturnValue(' Nova prescrição conferida ');
    const { result } = renderHook(() => useFilaAutomatica());
    await act(async () => { await result.current.confirmarEncaixe('f1', slot); });
    expect(fixture.rpc).toHaveBeenCalledWith('create_internal_appointment_with_policy_override', expect.objectContaining({
      p_payload: expect.objectContaining({ paciente_id: 'p1', profissional_id: 'prof', unidade_id: 'unidade' }),
      p_override_reason: 'Nova prescrição conferida', p_bypass_careness: true, p_capacity_override: false,
    }));
    expect(fixture.logAction).toHaveBeenCalledWith(expect.objectContaining({ detalhes: expect.objectContaining({ motivo_alteracao: 'Nova prescrição conferida' }) }));
    expect(fixture.updateFila).toHaveBeenCalledWith('f1', { status: 'encaixado' });
    expect(fixture.addAgendamento).not.toHaveBeenCalled();
  });
  it('não confirma a fila quando a exceção é recusada pelo servidor', async () => {
    fixture.role = 'master'; fixture.rpc.mockResolvedValueOnce(blocked).mockResolvedValueOnce({ data: null, error: { code: '42501' } });
    vi.spyOn(window, 'confirm').mockReturnValue(true); vi.spyOn(window, 'prompt').mockReturnValue('Motivo conferido');
    const { result } = renderHook(() => useFilaAutomatica());
    await act(async () => { await result.current.confirmarEncaixe('f1', slot); });
    expect(fixture.updateFila).not.toHaveBeenCalled(); expect(fixture.logAction).not.toHaveBeenCalled();
    expect(fixture.notify).not.toHaveBeenCalled();
  });
});
