/** Only pending, unlinked sessions of an active cycle are offered; never reopen history. */
export function nextPendingTreatmentSession<T extends { session_number: number; status: string; appointment_id: string | null }>(status: string, sessions: T[]): T | null {
  if (!['em_andamento', 'ativo'].includes(status)) return null;
  return [...sessions].filter(session => session.status === 'pendente_agendamento' && !session.appointment_id)
    .sort((a, b) => a.session_number - b.session_number)[0] || null;
}
