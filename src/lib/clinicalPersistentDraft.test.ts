import { describe, it, expect, vi } from 'vitest';
import { withPersistentClinicalDraft, withoutPersistentClinicalDraft, readPersistentClinicalDraft, loadClinicalAppointmentRecord, PERSISTENT_CLINICAL_DRAFT } from './clinicalPersistentDraft';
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
    const result=row();const eq=vi.fn();const q:any={eq:(...args:any[])=>{eq(...args);return q},select:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>({data:result,error:null})};
    expect(await loadClinicalAppointmentRecord({from:()=>q},{appointmentId:'agA',patientId:'A',professionalId:'prof',unitId:'unit'})).toBe(result);
    expect(eq.mock.calls).toEqual([['agendamento_id','agA'],['paciente_id','A'],['profissional_id','prof'],['unidade_id','unit']]);
  });
  it('erro na consulta não é tratado como ficha inexistente para inserir outra', async () => {
    const q:any={eq:()=>q,select:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>({data:null,error:new Error('offline')})};
    await expect(loadClinicalAppointmentRecord({from:()=>q},{appointmentId:'agA',patientId:'A'})).rejects.toThrow('offline');
  });
  it('verifica a identidade retornada mesmo que o backend entregue uma linha divergente', async () => {
    const q:any={eq:()=>q,select:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>({data:row('B','agB'),error:null})};
    await expect(loadClinicalAppointmentRecord({from:()=>q},{appointmentId:'agA',patientId:'A'})).rejects.toThrow('diverge');
  });
});
