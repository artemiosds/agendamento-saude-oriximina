import {beforeEach,describe,it,expect,vi} from 'vitest';
const db=vi.hoisted(()=>({from:vi.fn(),select:vi.fn(),in:vi.fn(),not:vi.fn(),neq:vi.fn(),limit:vi.fn(),maybeSingle:vi.fn(),order:vi.fn(),range:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:db.from}}));
import {procedureService} from './procedureService';
beforeEach(()=>{vi.clearAllMocks();db.from.mockReturnValue(db);db.select.mockReturnValue(db);db.in.mockReturnValue(db);db.limit.mockReturnValue(db);db.not.mockReturnValue(db);db.neq.mockReturnValue(db);db.maybeSingle.mockReset();});
describe('leitura exata do CID informado',()=>{
 it('normaliza código e consulta apenas versões exata e pontuada sem escrita',async()=>{
  db.maybeSingle.mockResolvedValue({data:{codigo:'Z000',descricao:'Exame médico geral'},error:null});
  expect(await procedureService.getCidByCode(' z00.0 ')).toEqual({codigo:'Z000',descricao:'Exame médico geral'});
  expect(db.from).toHaveBeenCalledWith('cid10_codigos');
  expect(db.in).toHaveBeenCalledWith('codigo',['Z000','Z00.0']);
  expect(db.limit).toHaveBeenCalledWith(1);
 });
 it('usa os vínculos locais para obter a descrição de um CID ausente no dicionário', async () => {
  db.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: { cid_descricao: 'Descrição do vínculo' }, error: null });
  expect(await procedureService.getCidByCode('Z00.0')).toEqual({ codigo: 'Z000', descricao: 'Descrição do vínculo' });
  expect(db.from).toHaveBeenLastCalledWith('sigtap_procedimento_cids');
  expect(db.in).toHaveBeenLastCalledWith('cid_codigo', ['Z000', 'Z00.0']);
 });
 it('não consulta o banco para texto que não é um código CID',async()=>{
  expect(await procedureService.getCidByCode('Z000 OR 1=1')).toBeNull();
  expect(db.from).not.toHaveBeenCalled();
 });
 it('distingue ausência de código de falha de consulta',async()=>{
  db.maybeSingle.mockResolvedValue({data:null,error:null});
  expect(await procedureService.getCidByCode('Z999')).toBeNull();
  db.maybeSingle.mockResolvedValueOnce({data:null,error:new Error('Rede indisponível')});
  await expect(procedureService.getCidByCode('Z000')).rejects.toThrow('Rede indisponível');
 });
});

it('busca os dois formatos de procedimento e mantém CIDs de todas as páginas sem duplicar', async () => {
  db.order.mockReturnValue(db);
  db.range.mockResolvedValueOnce({ data: Array.from({ length: 500 }, () => ({ cid_codigo: 'Z00.0', cid_descricao: '' })), error: null })
    .mockResolvedValueOnce({ data: [{ cid_codigo: 'Z000', cid_descricao: 'Exame médico geral' }, { cid_codigo: 'Z001', cid_descricao: 'Exame de rotina' }, { cid_codigo: ' ', cid_descricao: '' }], error: null });
  expect(await procedureService.getCidsForProcedure('03.02.05.001-9')).toEqual([
    { codigo: 'Z000', descricao: 'Exame médico geral' }, { codigo: 'Z001', descricao: 'Exame de rotina' },
  ]);
  expect(db.in).toHaveBeenCalledWith('procedimento_codigo', ['0302050019', '03.02.05.001-9']);
  expect(db.range).toHaveBeenCalledWith(500, 999);
});
