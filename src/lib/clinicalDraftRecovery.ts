/** Tab-scoped fallback only: never claims that a clinical record was saved remotely. */
export const CLINICAL_DRAFT_TTL = 8 * 60 * 60 * 1000;
export interface DraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?(index: number): string | null;
}
export function canCloseClinicalDraft(remoteSaved: boolean, tabBackupConfirmed: boolean, emptyUnlinked: boolean): boolean {
  return remoteSaved || tabBackupConfirmed || emptyUnlinked;
}
export function clinicalDraftKey(userId: string, unitId: string, contextId?: string): string {
  return `clinical-close-draft:v2:${encodeURIComponent(userId)}:${encodeURIComponent(unitId)}:${contextId ? encodeURIComponent(contextId) : 'global'}`;
}
const legacyKey = (userId: string, unitId: string) => `clinical-close-draft:v1:${encodeURIComponent(userId)}:${encodeURIComponent(unitId)}`;
const legacyAlias = (key: string) => key.match(/^clinical-close-draft:v2:([^:]+):([^:]*):global$/)?.slice(1).join(':');
function readEnvelope(storage: DraftStorage, key: string, now: number) {
  const raw = storage.getItem(key);
  if (!raw) return null;
  const value = JSON.parse(raw);
  if (![1,2].includes(value.version) || !Number.isFinite(value.expires) || value.expires <= now) {
    storage.removeItem(key);
    return null;
  }
  return value;
}
export function storeClinicalDraft<T>(storage: DraftStorage, key: string, draft: T, now = Date.now()): boolean {
  try {
    const value = JSON.stringify({ version: 2, expires: now + CLINICAL_DRAFT_TTL, draft });
    storage.setItem(key, value);
    return storage.getItem(key) === value;
  } catch { return false; }
}
export function readClinicalDraft<T>(storage: DraftStorage, key: string, now = Date.now()): T | null {
  try {
    const value = readEnvelope(storage,key,now);
    if (value) return value.draft ?? null;
    // Only an explicit global read aliases v1. A scoped read must never return
    // a different patient's old professional-wide draft.
    const legacy = legacyAlias(key);
    return legacy ? readEnvelope(storage,`clinical-close-draft:v1:${legacy}`,now)?.draft ?? null : null;
  } catch { return null; }
}
export function listClinicalDraftKeys(storage: DraftStorage, userId: string, unitId: string, now = Date.now()): string[] {
  try {
    const prefix=clinicalDraftKey(userId,unitId).slice(0,-'global'.length);
    const old=legacyKey(userId,unitId);
    const keys=new Set<string>();
    // Snapshot names before expiry cleanup mutates Storage.length/key(index).
    for(let index=0;index<(storage.length || 0);index++) {
      const key=storage.key?.(index);
      if(key && (key.startsWith(prefix) || key===old)) keys.add(key);
    }
    for(const key of [old,clinicalDraftKey(userId,unitId)]) if(storage.getItem(key)!==null) keys.add(key);
    return [...keys].filter(key=>{ try { return !!readEnvelope(storage,key,now)?.draft; } catch { return false; } })
      .sort((a,b)=>Number(a===old)-Number(b===old));
  } catch { return []; }
}
export interface ClinicalDraftContext {
  patientId?: string;
  appointmentId?: string;
  recordId?: string | null;
}
export interface ContextualClinicalDraft {
  form: {paciente_id?: string;agendamento_id?: string;profissional_id?: string};
  editId?: string | null;
}
export function clinicalDraftContextId(form: ContextualClinicalDraft['form'], recordId?: string | null): string {
  return form.agendamento_id || (recordId ? `record:${recordId}` : form.paciente_id) || 'unlinked';
}
export function matchesClinicalDraftContext(draft: unknown, target: ClinicalDraftContext): draft is ContextualClinicalDraft {
  if (!draft || typeof draft!=='object') return false;
  const value=draft as ContextualClinicalDraft;
  if(!value.form || typeof value.form!=='object' || String(value.form.paciente_id || '')!==String(target.patientId || '')) return false;
  if(target.appointmentId) {
    if(value.form.agendamento_id!==target.appointmentId) return false;
    return !target.recordId || !value.editId || value.editId===target.recordId;
  }
  if(value.form.agendamento_id) return false;
  return target.recordId ? value.editId===target.recordId : !value.editId;
}
export function findClinicalDraft<T extends ContextualClinicalDraft>(storage: DraftStorage,userId:string,unitId:string,target:ClinicalDraftContext,now=Date.now()):{key:string;draft:T}|null {
  const preferred=clinicalDraftKey(userId,unitId,clinicalDraftContextId({paciente_id:target.patientId,agendamento_id:target.appointmentId},target.recordId));
  const keys=listClinicalDraftKeys(storage,userId,unitId,now);
  keys.sort((a,b)=>Number(b===preferred)-Number(a===preferred));
  for(const key of keys) {
    const draft=readClinicalDraft<T>(storage,key,now);
    if(matchesClinicalDraftContext(draft,target)) return {key,draft:draft as T};
  }
  return null;
}
export function hasActiveClinicalDraft(storage: DraftStorage,userId:string,unitId:string,contextId?:string):boolean {
  if(readClinicalDraft(storage,clinicalDraftKey(userId,unitId,contextId))!==null) return true;
  if(!contextId)return false;
  const old=readClinicalDraft<ContextualClinicalDraft>(storage,legacyKey(userId,unitId));
  return !!old?.form && clinicalDraftContextId(old.form,old.editId)===contextId;
}
/** A late insert may assign an ID after the editor closed; preserve its original TTL and text. */
export function attachClinicalDraftRecord(storage: DraftStorage, userId: string, unitId: string, target: ClinicalDraftContext, recordId: string, now = Date.now()): void {
  for (const key of listClinicalDraftKeys(storage, userId, unitId, now)) {
    try {
      const envelope = readEnvelope(storage, key, now);
      if (!envelope || !matchesClinicalDraftContext(envelope.draft, target) || envelope.draft.editId) continue;
      envelope.draft.editId = recordId;
      const serialized = JSON.stringify(envelope);
      storage.setItem(key, serialized);
      // Failure leaves recovery available; database confirmation is never inferred from storage.
    } catch { /* unavailable storage must not affect the confirmed remote insert */ }
  }
}
/** Successful saves may only remove the fallback of the same editor. */
export function clearClinicalDraft(storage: DraftStorage, key: string) {
  try { storage.removeItem(key); } catch { /* unavailable storage must not break the editor */ }
}
