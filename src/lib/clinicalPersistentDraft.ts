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

function hasClinicalValue(value: unknown): boolean {
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return false;
    if (/^[{[]/.test(text)) {
      try { return hasClinicalValue(JSON.parse(text)); } catch { /* free clinical text */ }
    }
    return true;
  }
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'boolean') return value;
  return !!value && typeof value === 'object' && Object.values(value).some(hasClinicalValue);
}

/** Ignore empty JSON wrappers: their labels do not mean that a clinical form is filled. */
function clinicalContentLevel(record: unknown): number {
  if (!record || typeof record !== 'object') return 0;
  const row = record as Record<string, any>;
  const fields = ['soap_subjetivo', 'soap_objetivo', 'soap_avaliacao', 'soap_plano',
    'queixa_principal', 'anamnese', 'sinais_sintomas', 'exame_fisico', 'hipotese',
    'conduta', 'evolucao', 'resultado_exame',
    'prescricao', 'solicitacao_exames', 'observacoes'];
  if (fields.some(field => hasClinicalValue(row[field]))) return 2;
  const custom = withoutPersistentClinicalDraft(row.custom_data);
  if (Object.entries(custom).some(([key, value]) =>
    (key.startsWith('esp_') || ['clinical_metrics', 'visita_domiciliar', 'dynamic_fields'].includes(key)) && hasClinicalValue(value))) return 2;
  // Scheduled procedure labels can be prefilled on an otherwise empty duplicate.
  return ['procedimentos_texto', 'outro_procedimento'].some(field => hasClinicalValue(row[field])) ? 1 : 0;
}

export function hasClinicalRecordContent(record: unknown): boolean {
  return clinicalContentLevel(record) > 0;
}

/** An empty legacy tab backup without a record ID must not hide a filled server record. */
export function shouldRecoverLocalClinicalDraft<T extends ContextualClinicalDraft>(draft: T, record: {
  id: string; paciente_id: string; agendamento_id?: string | null; [key: string]: any;
}): boolean {
  if (!matchesClinicalDraftContext(draft, {
    patientId: record.paciente_id, appointmentId: record.agendamento_id || '', recordId: record.id,
  })) return false;
  if (draft.editId === record.id || clinicalContentLevel(draft.form) === 2) return true;
  const extra = draft as ContextualClinicalDraft & Record<string, any>;
  if (['listaExames', 'listaPrescricao', 'especialidadeFields', 'customFields'].some(key => hasClinicalValue(extra[key]))) return true;
  return clinicalContentLevel(record) < 2 && (hasClinicalRecordContent(draft.form)
    || hasClinicalValue(extra.selectedProcIds) || !hasClinicalRecordContent(record));
}

/** Only candidates of the SAME visit reach here. Never merge notes from historical visits. */
export function selectClinicalAppointmentRecord(records: any[]): any | null {
  const level = (row: any) => readPersistentClinicalDraft(row) ? 2 : clinicalContentLevel(row);
  const bestLevel = Math.max(0, ...records.map(level));
  const candidates = records.filter(row => level(row) === bestLevel);
  const time = (row: any) => Date.parse(row.atualizado_em || row.criado_em || '') || 0;
  return [...candidates].sort((a, b) => time(b) - time(a)
    || String(b.criado_em || '').localeCompare(String(a.criado_em || ''))
    || String(b.id).localeCompare(String(a.id)))[0] || null;
}

/** Resolve older populated duplicates without changing/deleting any historical row. */
export async function loadClinicalAppointmentRecord(client: any, scope: {
  appointmentId: string; patientId: string; professionalId?: string; unitId?: string;
}): Promise<any | null> {
  const records = new Map<string, any>();
  const batchSize = 50;
  for (let from = 0; ; from += batchSize) {
    let query = client.from('prontuarios').select('*')
      .eq('agendamento_id', scope.appointmentId).eq('paciente_id', scope.patientId);
    if (scope.professionalId) query = query.eq('profissional_id', scope.professionalId);
    if (scope.unitId) query = query.eq('unidade_id', scope.unitId);
    const { data, error } = await query.order('id', { ascending: true }).range(from, from + batchSize - 1);
    if (error) throw error;
    const rows = data || [];
    const before = records.size;
    for (const row of rows) {
      if (!row?.id || row.agendamento_id !== scope.appointmentId || row.paciente_id !== scope.patientId
        || (scope.professionalId && row.profissional_id !== scope.professionalId)
        || (scope.unitId && row.unidade_id !== scope.unitId)) throw new Error('O prontuário retornado diverge do atendimento solicitado.');
      records.set(row.id, row);
    }
    if (rows.length < batchSize) return selectClinicalAppointmentRecord([...records.values()]);
    if (records.size === before) throw new Error('A consulta dos registros do atendimento não avançou.');
  }
}
