import { matchesClinicalDraftContext, type ContextualClinicalDraft } from './clinicalDraftRecovery';

/** Stored in existing prontuarios.custom_data; only the tab fallback has an eight-hour TTL. */
export const PERSISTENT_CLINICAL_DRAFT = 'clinical_editor_draft_v1';

export function withoutPersistentClinicalDraft(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const { [PERSISTENT_CLINICAL_DRAFT]: _draft, ...rest } = value as Record<string, any>;
  return rest;
}

export function withPersistentClinicalDraft<T extends ContextualClinicalDraft>(
  customData: unknown, draft: T,
): Record<string, any> {
  const clean = withoutPersistentClinicalDraft(customData);
  return { ...clean, [PERSISTENT_CLINICAL_DRAFT]: {
    version: 1,
    draft: { ...draft, form: { ...draft.form, custom_data: clean } },
  } };
}

export function readPersistentClinicalDraft<T extends ContextualClinicalDraft>(record: {
  id: string; status?: string | null; paciente_id: string; agendamento_id?: string | null;
  profissional_id?: string; custom_data?: unknown;
}): T | null {
  if (record.status !== 'rascunho') return null;
  const envelope = (record.custom_data as Record<string, any> | null)?.[PERSISTENT_CLINICAL_DRAFT];
  if (envelope?.version !== 1 || !envelope.draft?.form) return null;
  const draft = envelope.draft;
  // The row's identity and owner are authoritative, never trust a different patient's payload.
  if (draft.editId && draft.editId !== record.id) return null;
  const candidate = { ...draft, editId: record.id };
  if (!matchesClinicalDraftContext(candidate, {
    patientId: record.paciente_id, appointmentId: record.agendamento_id || '', recordId: record.id,
  })) return null;
  if (draft.form.profissional_id && draft.form.profissional_id !== record.profissional_id) return null;
  return { ...candidate, form: {
    ...draft.form, profissional_id: record.profissional_id || '',
    custom_data: withoutPersistentClinicalDraft(record.custom_data),
  } } as T;
}

/** A paginated history may omit an older open visit. Resolve its exact identity before creating. */
export async function loadClinicalAppointmentRecord(client: any, scope: {
  appointmentId: string; patientId: string; professionalId?: string; unitId?: string;
}): Promise<any | null> {
  let query = client.from('prontuarios').select('*')
    .eq('agendamento_id', scope.appointmentId).eq('paciente_id', scope.patientId);
  if (scope.professionalId) query = query.eq('profissional_id', scope.professionalId);
  if (scope.unitId) query = query.eq('unidade_id', scope.unitId);
  const { data, error } = await query.order('criado_em', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (data && (data.agendamento_id !== scope.appointmentId || data.paciente_id !== scope.patientId
    || (scope.professionalId && data.profissional_id !== scope.professionalId)
    || (scope.unitId && data.unidade_id !== scope.unitId))) throw new Error('O prontuário retornado diverge do atendimento solicitado.');
  return data || null;
}
