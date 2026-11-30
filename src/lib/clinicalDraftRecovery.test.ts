import { describe, it, expect } from 'vitest';
import { canCloseClinicalDraft, clinicalDraftKey, storeClinicalDraft, readClinicalDraft, clearClinicalDraft, CLINICAL_DRAFT_TTL, listClinicalDraftKeys, hasActiveClinicalDraft, findClinicalDraft, clinicalDraftContextId, attachClinicalDraftRecord } from './clinicalDraftRecovery';
function storage() {
  const entries = new Map<string, string>();
  return { get length() { return entries.size; }, key: (index: number) => [...entries.keys()][index] ?? null, getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); }, removeItem: (key: string) => { entries.delete(key); } };
}
describe('fallback de fechamento clínico', () => {
  it('não fecha com dados pendentes sem confirmação de gravação nem cópia na aba', () => {
    expect(canCloseClinicalDraft(false, false, false)).toBe(false);
    expect(canCloseClinicalDraft(true, false, false)).toBe(true);
    expect(canCloseClinicalDraft(false, true, false)).toBe(true);
    expect(canCloseClinicalDraft(false, false, true)).toBe(true);
  });
  it('preserva último texto, seletores, métricas, prescrições e procedimentos na retomada', () => {
    const db = storage(), key = clinicalDraftKey('professional', 'unit-a');
    const draft = { form: { paciente_id: 'isolated-test', soap_plano: 'Última letra: ç', custom_data: { clinical_metrics: { dor: 4 } } }, selectedProcIds: ['procedure'], listaPrescricao: [{ dosagem: 'dose digitada' }], especialidadeFields: { forca: '3' } };
    expect(storeClinicalDraft(db, key, draft, 100)).toBe(true);
    expect(readClinicalDraft(db, key, 101)).toEqual(draft);
  });
  it('isola profissional e unidade', () => {
    const db = storage();
    storeClinicalDraft(db, clinicalDraftKey('a', '1'), { text: 'pendente' });
    expect(readClinicalDraft(db, clinicalDraftKey('b', '1'))).toBeNull();
    expect(readClinicalDraft(db, clinicalDraftKey('a', '2'))).toBeNull();
  });
  it('não autoriza fechar quando armazenamento falha ou não confirma escrita', () => {
    const db = storage();
    expect(storeClinicalDraft({ ...db, setItem: () => { throw new Error('quota'); } }, 'key', { text: 'pendente' })).toBe(false);
    expect(storeClinicalDraft({ ...db, setItem: () => {} }, 'key', { text: 'pendente' })).toBe(false);
  });
  it('expira e remove o rascunho após oito horas', () => {
    const db = storage();
    storeClinicalDraft(db, 'key', { text: 'pendente' }, 100);
    expect(readClinicalDraft(db, 'key', 100 + CLINICAL_DRAFT_TTL - 1)).toEqual({ text: 'pendente' });
    expect(readClinicalDraft(db, 'key', 100 + CLINICAL_DRAFT_TTL)).toBeNull();
    expect(db.getItem('key')).toBeNull();
  });
  it('remove a cópia quando o salvamento foi confirmado', () => {
    const db = storage();
    storeClinicalDraft(db, 'key', { text: 'pendente' });
    clearClinicalDraft(db, 'key');
    expect(readClinicalDraft(db, 'key')).toBeNull();
  });
});

describe('rascunhos clínicos por atendimento', () => {
  const draft = (patient: string, appointment = '', text = 'último caractere: ç') => ({ form: { paciente_id: patient, agendamento_id: appointment, soap_plano: text }, editId: null as string | null });
  it('isola A/B e dois atendimentos do mesmo paciente sem sobrescrever os textos', () => {
    const db = storage();
    const a = clinicalDraftKey('u', 'unit', 'ag1'), b = clinicalDraftKey('u', 'unit', 'ag2');
    storeClinicalDraft(db, a, draft('a', 'ag1'));
    const original = db.getItem(a);
    storeClinicalDraft(db, b, draft('b', 'ag2', 'Evolução B'));
    expect(db.getItem(a)).toBe(original);
    expect(findClinicalDraft(db, 'u', 'unit', { patientId: 'b', appointmentId: 'ag2' })?.draft.form).toEqual(draft('b', 'ag2', 'Evolução B').form);
    expect(findClinicalDraft(db, 'u', 'unit', { patientId: 'a', appointmentId: 'ag2' })).toBeNull();
    storeClinicalDraft(db, b, draft('a', 'ag2', 'Outro atendimento de A'));
    expect(findClinicalDraft(db, 'u', 'unit', { patientId: 'a', appointmentId: 'ag1' })?.draft.form).toEqual(draft('a', 'ag1').form);
    expect(findClinicalDraft(db, 'u', 'unit', { patientId: 'a' })).toBeNull();
    clearClinicalDraft(db, a);
    expect(readClinicalDraft(db, a)).toBeNull();
    expect(readClinicalDraft(db, b)).toEqual(draft('a', 'ag2', 'Outro atendimento de A'));
  });
  it('lista apenas o usuário e a unidade exatos, incluindo identificadores com separadores', () => {
    const db = storage(), key = clinicalDraftKey('a:b', 'u:1', 'ag:1');
    storeClinicalDraft(db, key, draft('p', 'ag:1'));
    storeClinicalDraft(db, clinicalDraftKey('a:b', 'u:10', 'ag2'), draft('p2', 'ag2'));
    storeClinicalDraft(db, clinicalDraftKey('a', 'b:u:1', 'ag3'), draft('p3', 'ag3'));
    expect(listClinicalDraftKeys(db, 'a:b', 'u:1')).toEqual([key]);
    expect(hasActiveClinicalDraft(db, 'a:b', 'u:1', 'ag:1')).toBe(true);
    expect(hasActiveClinicalDraft(db, 'a:b', 'u:1', 'ag2')).toBe(false);
  });
  it('lê v1 sem restaurar o legado em outro paciente ou atendimento e sem renovar o prazo', () => {
    const db = storage(), key = 'clinical-close-draft:v1:u:unit';
    db.setItem(key, JSON.stringify({ version: 1, expires: 100 + CLINICAL_DRAFT_TTL, draft: draft('a', 'ag1') }));
    expect(readClinicalDraft(db, clinicalDraftKey('u', 'unit'), 101)).toEqual(draft('a', 'ag1'));
    expect(readClinicalDraft(db, clinicalDraftKey('u', 'unit', 'ag2'), 101)).toBeNull();
    expect(findClinicalDraft(db, 'u', 'unit', { patientId: 'b', appointmentId: 'ag2' }, 101)).toBeNull();
    expect(findClinicalDraft(db, 'u', 'unit', { patientId: 'a', appointmentId: 'ag1' }, 101)?.key).toBe(key);
    expect(listClinicalDraftKeys(db, 'u', 'unit', 100 + CLINICAL_DRAFT_TTL)).toEqual([]);
  });
  it('prefere o atendimento v2 específico a um legado do mesmo atendimento', () => {
    const db = storage(), key = clinicalDraftKey('u', 'unit', 'ag1');
    storeClinicalDraft(db, 'clinical-close-draft:v1:u:unit', draft('a', 'ag1', 'antigo'));
    storeClinicalDraft(db, key, draft('a', 'ag1', 'novo'));
    expect(findClinicalDraft(db, 'u', 'unit', { patientId: 'a', appointmentId: 'ag1' })?.draft.form).toEqual(draft('a', 'ag1', 'novo').form);
  });
  it('expira A e mantém B dentro de suas próprias oito horas', () => {
    const db = storage(), a = clinicalDraftKey('u', 'unit', 'ag1'), b = clinicalDraftKey('u', 'unit', 'ag2');
    storeClinicalDraft(db, a, draft('a', 'ag1'), 100);
    storeClinicalDraft(db, b, draft('b', 'ag2'), 200);
    expect(listClinicalDraftKeys(db, 'u', 'unit', 100 + CLINICAL_DRAFT_TTL)).toEqual([b]);
    expect(readClinicalDraft(db, b, 100 + CLINICAL_DRAFT_TTL)).toEqual(draft('b', 'ag2'));
  });
  it('distingue registros sem agendamento e não confunde uma edição com uma ficha nova', () => {
    const db = storage(), value = { ...draft('a'), editId: 'record1' };
    const key = clinicalDraftKey('u', 'unit', clinicalDraftContextId(value.form, value.editId));
    storeClinicalDraft(db, key, value);
    expect(findClinicalDraft(db, 'u', 'unit', { patientId: 'a', recordId: 'record1' })?.key).toBe(key);
    expect(findClinicalDraft(db, 'u', 'unit', { patientId: 'a', recordId: 'record2' })).toBeNull();
    expect(findClinicalDraft(db, 'u', 'unit', { patientId: 'a' })).toBeNull();
    expect(clinicalDraftContextId(draft('a', 'ag1').form, 'record1')).toBe('ag1');
    expect(clinicalDraftContextId(draft('').form)).toBe('unlinked');
  });
  it('vincula uma inserção atrasada somente ao rascunho original sem perder texto nem renovar o TTL', () => {
    const db = storage(), a = clinicalDraftKey('u', 'unit', 'ag1'), b = clinicalDraftKey('u', 'unit', 'ag2');
    storeClinicalDraft(db, a, draft('a', 'ag1', 'texto novo não gravado'), 100);
    storeClinicalDraft(db, b, draft('b', 'ag2'), 100);
    const originalB = db.getItem(b);
    attachClinicalDraftRecord(db, 'u', 'unit', { patientId: 'a', appointmentId: 'ag1' }, 'record1', 200);
    expect(readClinicalDraft(db, a, 201)).toEqual({ ...draft('a', 'ag1', 'texto novo não gravado'), editId: 'record1' });
    expect(db.getItem(b)).toBe(originalB);
    expect(readClinicalDraft(db, a, 100 + CLINICAL_DRAFT_TTL)).toBeNull();
  });
  it('limpa expirados sem pular chaves e tolera conteúdo inválido e storage indisponível', () => {
    const db = storage();
    for (const id of ['ag1', 'ag2', 'ag3']) storeClinicalDraft(db, clinicalDraftKey('u', 'unit', id), draft('a', id), 100);
    db.setItem(clinicalDraftKey('u', 'unit', 'invalid'), '{');
    expect(listClinicalDraftKeys(db, 'u', 'unit', 100 + CLINICAL_DRAFT_TTL)).toEqual([]);
    expect(listClinicalDraftKeys({ ...db, getItem: () => { throw Error('blocked'); } }, 'u', 'unit')).toEqual([]);
  });
});
