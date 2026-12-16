import { describe, expect, it } from 'vitest';
import { nextPendingTreatmentSession } from './treatmentNextSession';
const pending = (number: number) => ({ session_number: number, status: 'pendente_agendamento', appointment_id: null });
describe('atalho da próxima sessão após conclusão do atendimento', () => {
  it('seleciona a próxima pendente pela identidade da sessão, sem reordenar o histórico', () => {
    const sessions = [pending(8), { ...pending(5), status: 'realizada' }, pending(6)];
    expect(nextPendingTreatmentSession('em_andamento', sessions)?.session_number).toBe(6);
    expect(sessions[0].session_number).toBe(8);
  });
  it('não reabre sessão vinculada', () => {
    expect(nextPendingTreatmentSession('em_andamento', [{ ...pending(4), appointment_id: 'appointment' }, pending(7)])?.session_number).toBe(7);
  });
  it.each(['concluido', 'finalizado', 'cancelado'])('não agenda automaticamente após alta: %s', status => {
    expect(nextPendingTreatmentSession(status, [pending(6)])).toBeNull();
  });
});
