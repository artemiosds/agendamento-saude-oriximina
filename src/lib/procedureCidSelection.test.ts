import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('./bpaSigtapCatalog', async (importOriginal) => ({
  ...await importOriginal<typeof import('./bpaSigtapCatalog')>(),
  loadBpaSigtapCatalog: vi.fn(), getCompetenciaReferenciaCatalogo: vi.fn(),
}));
vi.mock('@/services/procedureService', () => ({ procedureService: { getCidsForProcedure: vi.fn(), getCidByCode: vi.fn() } }));
import { loadBpaSigtapCatalog, getCompetenciaReferenciaCatalogo, parseBpaSigtapCatalog } from './bpaSigtapCatalog';
import { procedureService } from '@/services/procedureService';
import { loadProcedureCidOptions, partitionProcedureCids, resolveManualProcedureCid, copyPreviousProcedureCids, resolveClinicalProcedureCid } from './procedureCidSelection';

beforeEach(() => { vi.clearAllMocks(); vi.mocked(getCompetenciaReferenciaCatalogo).mockReturnValue('202610'); });
describe('Vínculo CID × procedimento por competência', () => {
  it('usa a lista da competência e não transforma um CID local extra em vínculo oficial', async () => {
    vi.mocked(loadBpaSigtapCatalog).mockResolvedValue(new Map([['0303190019', { cids: new Set(['G800', 'R262']) }]]) as any);
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([{ codigo: 'G800', descricao: 'Paralisia cerebral' }, { codigo: 'F840', descricao: 'Autismo' }]);
    expect(await loadProcedureCidOptions('0303190019', '202610')).toEqual([{ codigo: 'G800', descricao: 'Paralisia cerebral' }, { codigo: 'R262', descricao: '' }]);
  });
  it('usa o SIGTAP mais recente anterior quando a competência 202611 ainda não foi publicada', async () => {
    vi.mocked(loadBpaSigtapCatalog).mockResolvedValue(new Map([['0303190019', { cids: new Set(['G800']) }]]) as any);
    vi.mocked(getCompetenciaReferenciaCatalogo).mockReturnValue('202610');
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([]);
    expect(await loadProcedureCidOptions('0303190019', '202611')).toEqual([{ codigo: 'G800', descricao: '' }]);
  });
  it('não aceita catálogo de mês posterior à competência', async () => {
    vi.mocked(loadBpaSigtapCatalog).mockResolvedValue(new Map());
    vi.mocked(getCompetenciaReferenciaCatalogo).mockReturnValue('202612');
    await expect(loadProcedureCidOptions('0303190019', '202611')).rejects.toThrow('posterior');
    expect(procedureService.getCidsForProcedure).not.toHaveBeenCalled();
  });
  it('não inventa opções quando o procedimento não existe ou a rede falha', async () => {
    vi.mocked(loadBpaSigtapCatalog).mockResolvedValue(new Map());
    await expect(loadProcedureCidOptions('0303190019', '202610')).rejects.toThrow('não encontrado');
    vi.mocked(loadBpaSigtapCatalog).mockRejectedValue(new Error('Rede'));
    await expect(loadProcedureCidOptions('0303190019', '202610')).rejects.toThrow('Rede');
  });
  it('separa CIDs ao repetir sem modificar o registro de origem', () => {
    const source = ['F840', 'G80.0', 'G800'];
    expect(partitionProcedureCids(source, [{ codigo: 'G800', descricao: '' }])).toEqual({ accepted: ['G800'], rejected: ['F840'] });
    expect(source).toEqual(['F840', 'G80.0', 'G800']);
  });
  it('não trata ausência de lista restritiva como incompatibilidade', () => {
    expect(partitionProcedureCids(['F840'], [])).toEqual({ accepted: ['F840'], rejected: [] });
  });
});

describe('continuidade clínica sem liberar validação de faturamento',()=>{
 it('copia CIDs anteriores em 403 e mantém a seleção restritiva dos outros procedimentos',async()=>{
  vi.mocked(loadBpaSigtapCatalog).mockRejectedValueOnce(new Error('HTTP 403'))
   .mockResolvedValue(new Map([['0303190019',{cids:new Set(['G800'])}]]) as any);
  vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([]);
  const source=['F840','G80.0'];
  const result=await Promise.all([
   copyPreviousProcedureCids('0301010048',source,'202611'),
   copyPreviousProcedureCids('0303190019',source,'202611'),
  ]);
  expect(result[0]).toEqual({id:'0301010048',accepted:source,rejected:[],compatibilityPending:true});
  expect(result[0].accepted).not.toBe(source);
  expect(result[1]).toEqual({id:'0303190019',accepted:['G800'],rejected:['F840'],compatibilityPending:false});
  expect(source).toEqual(['F840','G80.0']);
 });
 it('aceita CID clínico normalizado sem afirmar vínculo oficial em falha de rede',async()=>{
  vi.mocked(loadBpaSigtapCatalog).mockRejectedValue(new Error('offline'));
  vi.mocked(procedureService.getCidByCode).mockRejectedValue(new Error('offline'));
  expect(await resolveClinicalProcedureCid('0301010048','202611','z00.0')).toEqual({codigo:'Z000',descricao:'',compatibilityPending:true});
  await expect(resolveClinicalProcedureCid('0301010048','202611','texto livre')).rejects.toThrow('código CID-10 válido');
  await expect(resolveManualProcedureCid('0301010048','202611','Z000')).rejects.toThrow('offline');
 });
 it('continua rejeitando CID fora da relação e procedimento ausente quando catálogo responde',async()=>{
  vi.mocked(loadBpaSigtapCatalog).mockResolvedValue(new Map([['0303190019',{cids:new Set(['G800'])}]]) as any);
  vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([]);
  await expect(resolveClinicalProcedureCid('0303190019','202611','F840')).rejects.toThrow('não relacionado');
  await expect(resolveClinicalProcedureCid('0301010048','202611','F840')).rejects.toThrow('não encontrado');
 });
 it('não perde a lista oficial quando somente as descrições locais falham',async()=>{
  vi.mocked(loadBpaSigtapCatalog).mockResolvedValue(new Map([['0303190019',{cids:new Set(['G800'])}]]) as any);
  vi.mocked(procedureService.getCidsForProcedure).mockRejectedValue(new Error('offline'));
  expect(await loadProcedureCidOptions('0303190019','202611')).toEqual([{codigo:'G800',descricao:''}]);
  await expect(resolveClinicalProcedureCid('0303190019','202611','F840')).rejects.toThrow('não relacionado');
 });
 it('limita a espera ao repetir e ignora o retorno tardio do catálogo',async()=>{
  vi.useFakeTimers();
  try {
   let resolve!:(value:any)=>void;
   vi.mocked(loadBpaSigtapCatalog).mockReturnValue(new Promise(done=>{resolve=done;}));
   const source=['F840'];const pending=copyPreviousProcedureCids('0303190019',source,'202611');
   await vi.advanceTimersByTimeAsync(2500);
   const result=await pending;expect(result.accepted).toEqual(source);expect(result.compatibilityPending).toBe(true);
   resolve(new Map([['0303190019',{cids:new Set(['G800'])}]]));await Promise.resolve();
   expect(result.accepted).toEqual(source);
  } finally {vi.useRealTimers();}
 });
});


describe('CID manual somente sem lista restritiva', () => {
 beforeEach(() => {
  vi.mocked(loadBpaSigtapCatalog).mockResolvedValue(parseBpaSigtapCatalog('202610', {
   procedimentos: '0301010048'.padEnd(330, ' ') + '202610', registros: '', ocupacoes: '',
   cidDefinitions: 'Z000' + 'Exame médico geral'.padEnd(100, ' '),
  }));
  vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([]);
  vi.mocked(procedureService.getCidByCode).mockResolvedValue({codigo:'Z000',descricao:'Exame médico geral'});
 });
 it('aceita Z00.0 somente após confirmar a ausência de lista e conferir o código exato', async () => {
  expect(await resolveManualProcedureCid('0301010048','202610',' z00.0 ')).toEqual({codigo:'Z000',descricao:'Exame médico geral'});
  expect(procedureService.getCidByCode).toHaveBeenCalledWith('Z000');
 });
 it('bloqueia a via manual se o procedimento tiver qualquer lista restritiva', async () => {
  vi.mocked(loadBpaSigtapCatalog).mockResolvedValue(new Map([['0303190019',{cids:new Set(['G800'])}]]) as any);
  await expect(resolveManualProcedureCid('0303190019','202610','F840')).rejects.toThrow('lista restritiva');
  expect(procedureService.getCidByCode).not.toHaveBeenCalled();
 });
 it('aceita Z000 do dicionário do SIGTAP quando a tabela local está incompleta', async () => {
  vi.mocked(procedureService.getCidByCode).mockResolvedValue(null);
  expect(await resolveManualProcedureCid('0301010048','202610','z00.0')).toEqual({codigo:'Z000',descricao:'Exame médico geral'});
 });
 it('não chama ausência de dicionário de código inexistente', async () => {
  vi.mocked(loadBpaSigtapCatalog).mockResolvedValue(new Map([['0301010048',{cids:new Set()}]]) as any);
  vi.mocked(procedureService.getCidByCode).mockResolvedValue(null);
  await expect(resolveManualProcedureCid('0301010048','202610','Z000')).rejects.toThrow('dicionário CID-10 do SIGTAP está indisponível');
 });
 it('não confunde falha na consulta com lista vazia', async () => {
  vi.mocked(loadBpaSigtapCatalog).mockRejectedValue(new Error('Catálogo indisponível'));
  await expect(resolveManualProcedureCid('0301010048','202610','Z000')).rejects.toThrow('indisponível');
  expect(procedureService.getCidByCode).not.toHaveBeenCalled();
 });
 it('rejeita código inexistente e texto livre sem criar diagnósticos', async () => {
  vi.mocked(procedureService.getCidByCode).mockResolvedValue(null);
  await expect(resolveManualProcedureCid('0301010048','202610','Z999')).rejects.toThrow('não encontrado');
  await expect(resolveManualProcedureCid('0301010048','202610','diagnóstico livre')).rejects.toThrow('código CID-10 válido');
 });
 it('propaga falha da leitura CID-10 para não dar confirmação falsa', async () => {
  vi.mocked(procedureService.getCidByCode).mockRejectedValue(new Error('Falha de rede'));
  await expect(resolveManualProcedureCid('0301010048','202610','Z000')).rejects.toThrow('Falha de rede');
 });
});
