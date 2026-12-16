import React from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ModalAgendarSessao } from './ModalAgendarSessao';
import { maybeReloadOnce } from '@/lib/chunkLoadRecovery';
import { toast } from 'sonner';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/chunkLoadRecovery', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/chunkLoadRecovery')>(),
  maybeReloadOnce: vi.fn(() => true),
}));

const fixture = vi.hoisted(() => ({
  rpc: vi.fn(),
  appointments: [] as Array<{ id: string; data: string; profissional_id: string; profissional_nome: string; hora: string }>,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: fixture.rpc,
    from: () => ({
      select: () => ({
        eq: () => ({ not: async () => ({ data: fixture.appointments }) }),
      }),
    }),
  },
}));

const cycle = {
  id: 'cycle-1',
  patient_id: 'patient-1',
  professional_id: 'professional-1',
  unit_id: 'unit-1',
  treatment_type: 'Tratamento',
};

const baseProps = {
  open: true,
  onClose: vi.fn(),
  cycle,
  pacienteNome: 'Paciente',
  profissionalNome: 'Profissional',
  salas: [],
  availableDates: ['2099-10-09'],
  getAvailableSlots: () => ['07:30'],
  getTurnoInfo: () => [{ horaInicio: '07:30', horaFim: '11:00', vagasLivresInternas: 2 }],
  onConfirm: vi.fn(async () => {}),
};

describe('ModalAgendarSessao', () => {
  beforeEach(() => { fixture.rpc.mockResolvedValue({ data: { blocked: false }, error: null }); });
  afterEach(() => {
    cleanup();
    fixture.appointments = [];
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.mocked(maybeReloadOnce).mockReturnValue(true);
  });

  it('permite outra hora em uma data com agendamento do mesmo paciente e profissional', async () => {
    fixture.appointments = [{ id: 'other-1', data: '2099-10-09', profissional_id: 'professional-1', profissional_nome: 'Profissional', hora: '08:00' }];
    render(<ModalAgendarSessao {...baseProps} session={{ id: 'session-1', session_number: 8, total_sessions: 12, scheduled_date: '2099-10-08', status: 'pendente_agendamento', appointment_id: null }} />);

    fireEvent.click(screen.getByRole('button', { name: '9' }));
    await waitFor(() => expect(screen.getByText(/já possui agendamento com este profissional/i)).toBeInTheDocument());
    const timeInput = screen.getByRole('dialog').querySelector('input[type="time"]')!;
    fireEvent.change(timeInput, { target: { value: '09:00' } });

    const reason = screen.queryByLabelText('Motivo do encaixe ou alteração (opcional)');
    if (reason) fireEvent.change(reason, { target: { value: 'Nova data conferida com o paciente' } });
    expect(screen.getByRole('button', { name: 'Confirmar Agendamento' })).toBeEnabled();
    fireEvent.change(timeInput, { target: { value: '08:00' } });
    expect(screen.getByRole('button', { name: 'Confirmar Agendamento' })).toBeDisabled();
  });

  it('permite remarcar no próprio turno cheio sem exigir motivo', async () => {
    const onRemarcar = vi.fn(async () => {});
    fixture.appointments = [{ id: 'appointment-1', data: '2099-10-08', profissional_id: 'professional-1', profissional_nome: 'Profissional', hora: '07:30' }];
    render(<ModalAgendarSessao {...baseProps} mode="remarcar" onRemarcar={onRemarcar} availableDates={[]} getAvailableSlots={() => []} getTurnoInfo={() => [{ horaInicio: '07:30', horaFim: '11:00', vagasLivresInternas: 0 }]} currentAppointment={{ id: 'appointment-1', data: '2099-10-08', hora: '07:30' }} session={{ id: 'session-1', session_number: 8, total_sessions: 12, scheduled_date: '2099-10-08', status: 'agendada', appointment_id: 'appointment-1' }} />);

    await waitFor(() => expect(screen.getByRole('dialog').querySelector('input[type="time"]')).not.toBeNull());
    fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '09:00' } });
    expect(screen.getByLabelText('Motivo do encaixe ou alteração (opcional)')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Confirmar Remarcação' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Remarcação' }));
    await waitFor(() => expect(onRemarcar).toHaveBeenCalledWith('2099-10-08', '09:00', expect.any(String), ''));
  });

  it('permite digitar horário livre mesmo com turno cheio (capacidade conferida no servidor)', async () => {
    render(<ModalAgendarSessao {...baseProps} availableDates={[]} getAvailableSlots={() => []} getTurnoInfo={() => [{ horaInicio: '07:30', horaFim: '11:00', vagasLivresInternas: 0 }]} session={{ id: 'session-1', session_number: 8, total_sessions: 12, scheduled_date: '2099-10-08', status: 'pendente_agendamento', appointment_id: null }} />);

    await waitFor(() => expect(screen.getByRole('dialog').querySelector('input[type="time"]')).not.toBeNull());
  });

  it('permite encaixe manual no turno cheio sem exigir motivo quando autorizado', async () => {
    const onConfirm = vi.fn(async () => {});
    render(<ModalAgendarSessao {...baseProps} onConfirm={onConfirm} allowCapacityOverride
      availableDates={['2099-10-08']} getAvailableSlots={() => []}
      getTurnoInfo={() => [{ horaInicio: '07:30', horaFim: '11:00', vagasLivresInternas: 0 }]}
      getConfiguredWindows={() => [{ horaInicio: '07:30', horaFim: '11:00', vagasPorHora: 0 }]}
      session={{ id: 'session-1', session_number: 8, total_sessions: 12, scheduled_date: '2099-10-08', status: 'pendente_agendamento', appointment_id: null }} />);

    await waitFor(() => expect(screen.getByRole('dialog').querySelector('input[type="time"]')).not.toBeNull());
    fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '08:00' } });
    expect(screen.getByText(/Encaixe manual fora da disponibilidade regular/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Motivo do encaixe ou alteração (opcional)')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Confirmar Agendamento' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Agendamento' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('2099-10-08', '08:00', '', ''));
  });

  it('permite ao perfil autorizado usar hora fora de qualquer turno sem motivo digitado', async () => {
    const onConfirm = vi.fn(async () => {});
    render(<ModalAgendarSessao {...baseProps} onConfirm={onConfirm} allowCapacityOverride
      availableDates={[]} getAvailableSlots={() => []} getTurnoInfo={() => []} getConfiguredWindows={() => []}
      session={{ id: 'session-1', session_number: 8, total_sessions: 12, scheduled_date: '2099-10-08', status: 'pendente_agendamento', appointment_id: null }} />);

    fireEvent.click(screen.getByRole('button', { name: '9' }));
    const timeInput = screen.getByRole('dialog').querySelector('input[type="time"]')!;
    fireEvent.change(timeInput, { target: { value: '17:00' } });
    expect(screen.getByLabelText('Motivo do encaixe ou alteração (opcional)')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Confirmar Agendamento' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Agendamento' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('2099-10-09', '17:00', '', ''));
  });

  it.each(['Failed to fetch dynamically imported module: /assets/faltasUtils-old.js', 'Failed to fetch'])(
    'informa atualização e solicita recarga protegida sem fechar ou repetir o agendamento: %s', async message => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const onConfirm = vi.fn().mockRejectedValue(new Error(message));
      const onClose = vi.fn();
      render(<ModalAgendarSessao {...baseProps} onConfirm={onConfirm} onClose={onClose}
        session={{ id: 'session-1', session_number: 1, total_sessions: 12, scheduled_date: '2099-10-09', status: 'pendente_agendamento', appointment_id: null }} />);
      fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '09:00' } });
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar Agendamento' }));
      await waitFor(() => expect(maybeReloadOnce).toHaveBeenCalledWith(1200));
      expect(toast.info).toHaveBeenCalledWith('O sistema foi atualizado. Recarregando a página para aplicar a versão mais recente...');
      expect(toast.error).not.toHaveBeenCalled();
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  it('orienta atualização manual quando a proteção impede outra recarga automática', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(maybeReloadOnce).mockReturnValue(false);
    render(<ModalAgendarSessao {...baseProps} onConfirm={vi.fn().mockRejectedValue(new Error('Importing a module script failed.'))}
      session={{ id: 'session-1', session_number: 1, total_sessions: 12, scheduled_date: '2099-10-09', status: 'pendente_agendamento', appointment_id: null }} />);
    fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Agendamento' }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('Ctrl + F5')));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('mantém a mensagem de bloqueio por faltas e o modal aberto sem recarregar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const message = 'Paciente bloqueado por faltas injustificadas. Regularize com o responsável da unidade.';
    const onClose = vi.fn();
    render(<ModalAgendarSessao {...baseProps} onClose={onClose} onConfirm={vi.fn().mockRejectedValue(new Error(message))}
      session={{ id: 'session-1', session_number: 1, total_sessions: 12, scheduled_date: '2099-10-09', status: 'pendente_agendamento', appointment_id: null }} />);
    fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Agendamento' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(maybeReloadOnce).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(['agendar', 'remarcar'] as const)('antecipa a carência ao %s sem chamar a operação de gravação', async mode => {
    fixture.rpc.mockResolvedValue({ data: { blocked: true, profession: 'Fisioterapia', release_date: '2027-01-10' }, error: null });
    const onConfirm = vi.fn(); const onRemarcar = vi.fn(); const onClose = vi.fn();
    render(<ModalAgendarSessao {...baseProps} mode={mode} onConfirm={onConfirm} onRemarcar={onRemarcar} onClose={onClose}
      session={{ id: 'session-1', session_number: 1, total_sessions: 12, scheduled_date: '2099-10-09', status: 'pendente_agendamento', appointment_id: null }} />);
    fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: mode === 'agendar' ? 'Confirmar Agendamento' : 'Confirmar Remarcação' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('10/01/2027'));
    expect(fixture.rpc).toHaveBeenCalledWith('check_patient_profession_careness', { p_patient_id: 'patient-1', p_professional_id: 'professional-1', p_unit_id: 'unit-1' });
    expect(onConfirm).not.toHaveBeenCalled(); expect(onRemarcar).not.toHaveBeenCalled(); expect(onClose).not.toHaveBeenCalled();
  });

  it('mantém a operação atômica e orienta o Master para a exceção auditada já existente', async () => {
    fixture.rpc.mockResolvedValue({ data: { blocked: true, release_date: '2027-01-10' }, error: null });
    const onConfirm = vi.fn();
    render(<ModalAgendarSessao {...baseProps} onConfirm={onConfirm} isMaster isCarenessMaster
      session={{ id: 'session-1', session_number: 1, total_sessions: 12, scheduled_date: '2099-10-09', status: 'pendente_agendamento', appointment_id: null }} />);
    fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Agendamento' }));
    expect(await screen.findByRole('link', { name: 'Consultar exceção na Agenda' })).toHaveAttribute('href', '/painel/agenda');
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('não interpreta o sinalizador antigo de capacidade como permissão Master de carência', async () => {
    fixture.rpc.mockResolvedValue({ data: { blocked: true }, error: null });
    render(<ModalAgendarSessao {...baseProps} isMaster
      session={{ id: 'session-1', session_number: 1, total_sessions: 12, scheduled_date: '2099-10-09', status: 'pendente_agendamento', appointment_id: null }} />);
    fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Agendamento' }));
    await screen.findByRole('alert');
    expect(screen.queryByRole('link', { name: 'Consultar exceção na Agenda' })).not.toBeInTheDocument();
  });

  it('não permite confirmar uma data com feriado/bloqueio mesmo quando já veio sugerida', async () => {
    const onConfirm = vi.fn();
    render(<ModalAgendarSessao {...baseProps} onConfirm={onConfirm} allowCapacityOverride
      getDateBlockReason={date => date === '2099-10-09' ? 'Feriado da unidade' : null}
      session={{ id: 'session-1', session_number: 1, total_sessions: 12, scheduled_date: '2099-10-09', status: 'pendente_agendamento', appointment_id: null }} />);
    fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '09:00' } });
    expect(screen.getByRole('button', { name: /^9$/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Confirmar Agendamento' })).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it('encaixe autorizado não ignora conflito do próprio paciente no mesmo horário', async () => {
    fixture.appointments = [{ id: 'other-1', data: '2099-10-09', profissional_id: 'other-prof', profissional_nome: 'Outro profissional', hora: '09:00' }];
    const onConfirm = vi.fn();
    render(<ModalAgendarSessao {...baseProps} onConfirm={onConfirm} allowCapacityOverride
      session={{ id: 'session-1', session_number: 1, total_sessions: 12, scheduled_date: '2099-10-09', status: 'pendente_agendamento', appointment_id: null }} />);
    await screen.findByText(/com Outro profissional/);
    fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '09:00' } });
    expect(screen.getByRole('button', { name: 'Confirmar Agendamento' })).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it('descarta a consulta pendente se o modal foi fechado antes da resposta', async () => {
    let resolve!: (response: unknown) => void;
    fixture.rpc.mockReturnValue(new Promise(done => { resolve = done; }));
    const onConfirm = vi.fn(); const onClose = vi.fn();
    const session = { id: 'session-1', session_number: 1, total_sessions: 12, scheduled_date: '2099-10-09', status: 'pendente_agendamento', appointment_id: null };
    const view = render(<ModalAgendarSessao {...baseProps} session={session} onConfirm={onConfirm} onClose={onClose} />);
    fireEvent.change(screen.getByRole('dialog').querySelector('input[type="time"]')!, { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Agendamento' }));
    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
    view.rerender(<ModalAgendarSessao {...baseProps} open={false} session={session} onConfirm={onConfirm} onClose={onClose} />);
    await act(async () => { resolve({ data: { blocked: false }, error: null }); });
    expect(onConfirm).not.toHaveBeenCalled(); expect(onClose).not.toHaveBeenCalled();
  });
});
