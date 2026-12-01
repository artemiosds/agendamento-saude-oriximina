import { supabase } from '@/integrations/supabase/client';

export interface CareScope {
  patientId: string;
  professionalId: string;
  unitId: string;
}
export interface ProfessionCareness {
  blocked: boolean;
  profession?: string;
  release_date?: string;
  message?: string;
}

const CHECK_ERROR = 'Não foi possível verificar a carência pós-alta. Tente novamente antes de confirmar o agendamento.';

export async function checkPatientProfessionCareness(scope: CareScope): Promise<ProfessionCareness> {
  if (!scope.patientId || !scope.professionalId || !scope.unitId) {
    throw new Error('Confira o paciente, o profissional e a unidade antes de verificar a carência pós-alta.');
  }
  let response;
  try {
    response = await (supabase as any).rpc('check_patient_profession_careness', {
      p_patient_id: scope.patientId,
      p_professional_id: scope.professionalId,
      p_unit_id: scope.unitId,
    });
  } catch {
    throw new Error(CHECK_ERROR);
  }
  const { data, error } = response;
  if (error || !data || typeof data.blocked !== 'boolean') throw new Error(CHECK_ERROR);
  // The existing RPC decides eligibility. Do not recreate exemption or scope rules here.
  return data as ProfessionCareness;
}

export function carenessMessage(careness: ProfessionCareness): string {
  const value = careness.release_date || '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  return `Paciente em carência pós-alta para ${careness.profession || 'esta especialidade'}${date ? ` até ${date}` : ''}.`;
}

/** Same explicit, justified exception as Agenda; the server still authorizes it. */
export function requestCarenessException(careness: ProfessionCareness): string | null {
  if (!window.confirm(`${carenessMessage(careness)}\n\nComo Master, você pode autorizar uma exceção. Deseja continuar?`)) return null;
  const reason = window.prompt('Registre o motivo clínico/administrativo da exceção (mínimo de 3 caracteres):')?.trim() || '';
  if (reason.length < 3) throw new Error('A exceção Master exige um motivo de pelo menos 3 caracteres para auditoria.');
  return reason;
}

export async function createCarenessExceptionAppointment(payload: Record<string, unknown>, reason: string): Promise<void> {
  if (reason.trim().length < 3) throw new Error('A exceção Master exige um motivo de pelo menos 3 caracteres para auditoria.');
  return createPolicyExceptionAppointment(payload, reason, true);
}

/** A função existente confirma permissão, unidade, vaga e auditoria na mesma transação. */
export async function createPolicyExceptionAppointment(payload: Record<string, unknown>, reason: string, bypassCareness: boolean): Promise<void> {
  if (reason.trim().length < (bypassCareness ? 3 : 5)) throw new Error('Informe a justificativa para auditoria.');
  const { data, error } = await (supabase as any).rpc('create_internal_appointment_with_policy_override', {
    p_payload: payload,
    p_override_reason: reason.trim(),
    p_bypass_careness: bypassCareness,
    p_capacity_override: false,
  });
  if (error || !data?.created || data.id !== payload.id) {
    throw new Error('O banco não confirmou a exceção. Confira a autorização Master e a disponibilidade antes de tentar novamente.');
  }
}
