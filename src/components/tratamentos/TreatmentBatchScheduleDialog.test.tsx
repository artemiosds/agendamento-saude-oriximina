import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TreatmentBatchScheduleDialog } from './TreatmentBatchScheduleDialog';
afterEach(cleanup);
const sessions = [{ id: 's1', session_number: 1, scheduled_date: '2027-01-05' }, { id: 's2', session_number: 2, scheduled_date: '2027-01-12' }];
describe('escolha prévia do horário do lote', () => {
  it('não grava ao abrir ou cancelar e exige escolha explícita do horário', () => {
    const onConfirm = vi.fn(); const onClose = vi.fn();
    render(<TreatmentBatchScheduleDialog open sessions={sessions} salas={[]} busy={false} pacienteNome="Paciente" onConfirm={onConfirm} onClose={onClose} />);
    expect(screen.getByRole('button', { name: 'Confirmar 2 sessões' })).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Cancelar$/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it('encaminha exatamente o horário escolhido, sem escolher o primeiro disponível', async () => {
    const onConfirm = vi.fn(async () => {});
    render(<TreatmentBatchScheduleDialog open sessions={sessions} salas={[]} busy={false} pacienteNome="Paciente" onConfirm={onConfirm} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Horário das sessões *'), { target: { value: '14:35' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar 2 sessões' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('14:35', '', ''));
  });
});
