import { describe, it, expect, vi } from 'vitest';
import { withPersistentClinicalDraft, withoutPersistentClinicalDraft, readPersistentClinicalDraft, loadClinicalAppointmentRecord, PERSISTENT_CLINICAL_DRAFT, selectClinicalAppointmentRecord, hasClinicalRecordContent, shouldRecoverLocalClinicalDraft } from './clinicalPersistentDraft';
const snapshot = (patient='A', appointment='agA') => ({
  editId: null, form: { paciente_id: patient, agendamento_id: appointment, profissional_id: 'prof', soap_plano: 'última letra: ç', custom_data: { clinical_metrics: { dor: 4 } } },
  selectedProcIds: ['procA'], procedimentos: [{ id: 'procA', uuid: 'uuidA' }],
  procDetails: { procA: { quantidade: 2, observacao: 'observação' } }, selectedCidsByProc: { procA: ['M54'] },
  listaPrescricao: [{ nome: 'medicamento' }], listaExames: [{ exame: 'exame' }],
  especialidadeFields: { forca: '3' }, customFields: { campo: 'valor' }, sigtapJustificationByProc: { procA: 'justificativa' }, soapEnabled: true, activeAtendimento: null,
});
function row(patient='A', appointment='agA') { return {
  id: 'record'+patient, status: 'rascunho', paciente_id: patient, agendamento_id: appointment, profissional_id: 'prof',
  unidade_id: 'unit', custom_data: withPersistentClinicalDraft({ clinical_metrics: { dor: 4 }, outro: 'preservar' }, snapshot(patient,appointment)),
}; }
describe('rascunho clínico permanente no prontuário existente', () => {
  it('sobrevive a outro navegador/dia sem depender do sessionStorage ou TTL', () => {
    const stored = JSON.stringify(row());
    const daysLater = JSON.parse(stored);
    const recovered = readPersistentClinicalDraft<ReturnType<typeof snapshot>>(daysLater);
    expect(recovered?.form.soap_plano).toBe('última letra: ç');
    expect(recovered?.editId).toBe('recordA');
    expect(recovered?.selectedProcIds).toEqual(['procA']);
    expect(recovered?.selectedCidsByProc).toEqual({ procA: ['M54'] });
    expect(recovered?.listaPrescricao).toEqual(snapshot().listaPrescricao);
    expect(recovered?.customFields).toEqual({ campo: 'valor' });
    expect(recovered?.form.custom_data).toEqual({ clinical_metrics: { dor: 4 }, outro: 'preservar' });
  });
  it('não mistura A/B nem dois agendamentos do mesmo paciente', () => {
    const a=row(), b=row('B','agB');
    const original=JSON.stringify(a);
    expect(readPersistentClinicalDraft<any>(b)?.form.paciente_id).toBe('B');
    expect(JSON.stringify(a)).toBe(original);
    a.custom_data=withPersistentClinicalDraft({},snapshot('A','agOutro'));
    expect(readPersistentClinicalDraft(a)).toBeNull();
  });
  it('rejeita paciente, autor ou registro divergentes no payload', () => {
    const value=row();
    for (const patch of [
      {form:{...snapshot().form,paciente_id:'B'}},
      {form:{...snapshot().form,profissional_id:'outro'}},
      {editId:'outro-registro'},
    ]) {
      value.custom_data=withPersistentClinicalDraft({}, {...snapshot(),...patch});
      expect(readPersistentClinicalDraft(value)).toBeNull();
    }
  });
  it('não restaura payload antigo depois da finalização explícita', () => {
    expect(readPersistentClinicalDraft({...row(),status:'finalizado'})).toBeNull();
    expect(readPersistentClinicalDraft({...row(),status:null})).toBeNull();
  });
  it('não expande recursivamente o payload ao salvar várias vezes', () => {
    let data:any={clinical_metrics:{dor:4}};
    const draft=snapshot();
    for(let i=0;i<100;i++) data=withPersistentClinicalDraft(data,{...draft,form:{...draft.form,custom_data:data}});
    expect(JSON.stringify(data).length).toBeLessThan(2000);
    expect(data[PERSISTENT_CLINICAL_DRAFT].draft.form.custom_data).toEqual({clinical_metrics:{dor:4}});
    expect(withoutPersistentClinicalDraft(data)).toEqual({clinical_metrics:{dor:4}});
  });
  it('preserva campos clínicos ao remover somente o marcador para o registro explícito', () => {
    expect(withoutPersistentClinicalDraft(row().custom_data)).toEqual({clinical_metrics:{dor:4},outro:'preservar'});
    expect(withoutPersistentClinicalDraft(null)).toEqual({});
    expect(readPersistentClinicalDraft({...row(),custom_data:{[PERSISTENT_CLINICAL_DRAFT]:{version:99,draft:snapshot()}}})).toBeNull();
  });
  it('recupera registros antigos fora da página corrente com o escopo exato', async () => {
    const result=row();const eq=vi.fn();const q:any={eq:(...args:any[])=>{eq(...args);return q},select:()=>q,order:()=>q,range:()=>q,then:(resolve:any)=>Promise.resolve({data:[result],error:null}).then(resolve)};
    expect(await loadClinicalAppointmentRecord({from:()=>q},{appointmentId:'agA',patientId:'A',professionalId:'prof',unitId:'unit'})).toBe(result);
    expect(eq.mock.calls).toEqual([['agendamento_id','agA'],['paciente_id','A'],['profissional_id','prof'],['unidade_id','unit']]);
  });
  it('erro na consulta não é tratado como ficha inexistente para inserir outra', async () => {
    const q:any={eq:()=>q,select:()=>q,order:()=>q,range:()=>q,then:(resolve:any)=>Promise.resolve({data:null,error:new Error('offline')}).then(resolve)};
    await expect(loadClinicalAppointmentRecord({from:()=>q},{appointmentId:'agA',patientId:'A'})).rejects.toThrow('offline');
  });
  it('verifica a identidade retornada mesmo que o backend entregue uma linha divergente', async () => {
    const q:any={eq:()=>q,select:()=>q,order:()=>q,range:()=>q,then:(resolve:any)=>Promise.resolve({data:[row('B','agB')],error:null}).then(resolve)};
    await expect(loadClinicalAppointmentRecord({from:()=>q},{appointmentId:'agA',patientId:'A'})).rejects.toThrow('diverge');
  });
});

// Models duplicate rows for one attendance without modifying historical data.
function appointmentClient(records: any[]) {
  const filters: Record<string, unknown> = {};
  let from = 0, to = records.length - 1;
  const query: any = {
    select: () => query, eq: (key: string, value: unknown) => { filters[key] = value; return query; },
    order: () => query, limit: () => query,
    range: (start: number, end: number) => { from = start; to = end; return query; },
    maybeSingle: async () => ({ data: records[0] || null, error: null }),
    then: (resolve: any, reject: any) => Promise.resolve({ data: records.slice(from, to + 1), error: null }).then(resolve, reject),
  };
  return { from: () => query, filters };
}
const legacyRow = (id: string, date: string, soap = '') => ({
  id, paciente_id: 'A', agendamento_id: 'agA', profissional_id: 'prof', unidade_id: 'unit',
  status: 'finalizado', criado_em: date, atualizado_em: date, soap_plano: soap,
  observacoes: JSON.stringify({ especialidade_fields: {}, texto: '', dynamic_fields: {} }),
  prescricao: JSON.stringify({ medicamentos: [] }), solicitacao_exames: JSON.stringify({ exames: [] }),
});
describe('Continuar recupera o preenchimento do próprio atendimento', () => {
  it('não escolhe a duplicata recente vazia quando o mesmo atendimento já tem dados', async () => {
    const filled = legacyRow('filled', '2026-11-25T12:00:00Z', 'Plano já digitado');
    const blank = legacyRow('blank', '2026-11-27T12:00:00Z');
    const result = await loadClinicalAppointmentRecord(appointmentClient([blank, filled]), {
      appointmentId: 'agA', patientId: 'A', professionalId: 'prof', unitId: 'unit',
    });
    expect(result?.id).toBe('filled');
    expect(result?.soap_plano).toBe('Plano já digitado');
  });
});

describe('seleção segura entre registros do atendimento', () => {
  it('ignora JSON de formulários vazios, mas reconhece conteúdo clínico estruturado', () => {
    expect(hasClinicalRecordContent(legacyRow('blank', '2026-11-27T12:00:00Z'))).toBe(false);
    expect(hasClinicalRecordContent({ observacoes: '{"texto":"evolução","dynamic_fields":{}}' })).toBe(true);
    expect(hasClinicalRecordContent({ prescricao: '{"medicamentos":[{"nome":"prescrição"}]}' })).toBe(true);
    expect(hasClinicalRecordContent({ custom_data: { clinical_metrics: { dor: 0 } } })).toBe(true);
    expect(hasClinicalRecordContent({ custom_data: { treatment_cycle_id: 'metadata-only' } })).toBe(false);
  });
  it('usa a última atualização preenchida sem juntar ou modificar registros', () => {
    const older = legacyRow('older', '2026-11-24T12:00:00Z', 'Versão antiga');
    const edited = { ...older, id: 'edited', atualizado_em: '2026-11-30T12:00:00Z', soap_plano: 'Versão atual' };
    const newer = legacyRow('newer', '2026-11-27T12:00:00Z', 'Outro registro');
    const records = [newer, edited, older], before = JSON.stringify(records);
    expect(selectClinicalAppointmentRecord(records)).toBe(edited);
    expect(JSON.stringify(records)).toBe(before);
  });
  it('respeita um rascunho moderno que guardou intencionalmente os campos apagados', () => {
    const previous = legacyRow('previous', '2026-11-24T12:00:00Z', 'Texto anterior');
    const empty = { ...legacyRow('current', '2026-11-30T12:00:00Z'), status: 'rascunho',
      custom_data: withPersistentClinicalDraft({}, { editId: 'current', form: { paciente_id: 'A', agendamento_id: 'agA', profissional_id: 'prof', soap_plano: '' } }) };
    expect(selectClinicalAppointmentRecord([previous, empty])).toBe(empty);
  });
  it('não deixa cópia antiga vazia sem vínculo esconder o preenchimento do servidor', () => {
    const record = legacyRow('filled', '2026-11-24T12:00:00Z', 'Texto no servidor');
    const empty = { editId: null, form: { paciente_id: 'A', agendamento_id: 'agA', soap_plano: '' }, selectedProcIds: [] };
    expect(shouldRecoverLocalClinicalDraft(empty, record)).toBe(false);
    expect(shouldRecoverLocalClinicalDraft({ ...empty, editId: 'filled' }, record)).toBe(true);
    expect(shouldRecoverLocalClinicalDraft({ ...empty, form: { ...empty.form, soap_plano: 'Texto ainda não gravado' } }, record)).toBe(true);
    expect(shouldRecoverLocalClinicalDraft({ ...empty, form: { ...empty.form, paciente_id: 'B' } }, record)).toBe(false);
  });
  it('procura dados em todas as páginas do mesmo atendimento', async () => {
    const blanks = Array.from({ length: 53 }, (_, index) => legacyRow('blank'+index, '2026-11-30T12:00:00Z'));
    const filled = legacyRow('filled', '2026-11-24T12:00:00Z', 'Texto na próxima página');
    expect(await loadClinicalAppointmentRecord(appointmentClient([...blanks, filled]), { patientId: 'A', appointmentId: 'agA' })).toBe(filled);
  });
  it('mantém a ficha vazia quando nenhum registro existe, sem copiar outra consulta', async () => {
    expect(await loadClinicalAppointmentRecord(appointmentClient([]), { patientId: 'A', appointmentId: 'agA' })).toBeNull();
  });
});

it('não confunde procedimentos pré-preenchidos com evolução já digitada no mesmo atendimento', async () => {
  const filled = legacyRow('filled', '2026-11-25T12:00:00Z', 'Evolução clínica digitada');
  const prefilled = { ...legacyRow('empty', '2026-11-27T12:00:00Z'), procedimentos_texto: 'Consulta / procedimento agendado' };
  expect(await loadClinicalAppointmentRecord(appointmentClient([prefilled, filled]), { appointmentId: 'agA', patientId: 'A' })).toBe(filled);
  expect(shouldRecoverLocalClinicalDraft({ form: { paciente_id: 'A', agendamento_id: 'agA', procedimentos_texto: prefilled.procedimentos_texto } as any, editId: null }, filled)).toBe(false);
});
