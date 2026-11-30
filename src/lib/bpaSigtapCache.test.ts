import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import JSZip from 'jszip';

// The adapter exercises the browser API boundary with structured clones, errors
// and reloads; it does not replace the production serializer/parser.
function indexedDbFixture() {
 const values=new Map<string,any>();
 const open=vi.fn(()=>{
  const request:any={};
  queueMicrotask(()=>{
   request.result={objectStoreNames:{contains:()=>true},close:vi.fn(),transaction:()=>{
    const transaction:any={abort:()=>transaction.onabort?.()};
    transaction.objectStore=()=>({
     get:(key:string)=>operation(()=>values.has(key)?structuredClone(values.get(key)):undefined),
     put:(value:any,key:string)=>operation(()=>{values.set(key,structuredClone(value));return key;}),
    });
    function operation(action:()=>unknown){const r:any={};queueMicrotask(()=>{r.result=action();r.onsuccess?.();queueMicrotask(()=>transaction.oncomplete?.());});return r;}
    return transaction;
   }};
   request.onsuccess?.();
  });return request;
 });
 return {values,open};
}
async function archive(comp:string) {
 const zip=new JSZip();const code='0301010048';
 zip.file('tb_procedimento.txt',code.padEnd(261)+'I'+''.padEnd(68)+comp);
 zip.file('tb_procedimento_layout.txt','Coluna,Tamanho,Inicio,Fim,Tipo\nCO_PROCEDIMENTO,10,1,10,TEXT\nTP_SEXO,1,262,262,TEXT\nDT_COMPETENCIA,6,331,336,TEXT');
 zip.file('rl_procedimento_registro.txt',`${code}02${comp}`);
 zip.file('rl_procedimento_ocupacao.txt',`${code}223605${comp}`);
 zip.file('rl_procedimento_servico.txt',`${code}123456${comp}`);
 zip.file('rl_procedimento_cid.txt',`${code}Z0001${comp}`);
 zip.file('rl_procedimento_detalhe.txt',`${code}058${comp}`);
 zip.file('tb_descricao_detalhe.txt','058'+'Excetuam-se a este regramento a populacao indigena, identificada por meio do Cartao Nacional de Saude (CNS).'.padEnd(4000)+comp);
 zip.file('tb_cid.txt','Z000'+'Exame medico geral'.padEnd(100));
 return zip.generateAsync({type:'arraybuffer'});
}
let db:ReturnType<typeof indexedDbFixture>;
let fetchMock:ReturnType<typeof vi.fn>;
async function network(comp='202611') {
 const bytes=await archive(comp);
 fetchMock=vi.fn(async(url:unknown)=>String(url).includes('api.github.com')
  ? {ok:true,json:async()=>[{name:`TabelaUnificada_${comp}_v1.zip`,download_url:'https://example.test/catalog.zip'}]}
  : {ok:true,arrayBuffer:async()=>bytes});
 vi.stubGlobal('fetch',fetchMock);
}
beforeEach(async()=>{vi.resetModules();db=indexedDbFixture();vi.stubGlobal('indexedDB',{open:db.open});await network();});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('SIGTAP: cache persistente por competência',()=>{
 it('baixa uma vez e restaura Map, Sets, CID, competência e exceção indígena depois de recarregar o módulo',async()=>{
  const first=await import('./bpaSigtapCatalog');
  const catalog=await first.loadBpaSigtapCatalog('202611');
  expect(fetchMock).toHaveBeenCalledTimes(2);expect(db.values.size).toBe(1);
  expect(await first.loadBpaSigtapCatalog('202611')).toBe(catalog);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  vi.resetModules();fetchMock.mockClear();
  const reloaded=await import('./bpaSigtapCatalog');
  const restored=await reloaded.loadBpaSigtapCatalog('202611');
  expect(fetchMock).not.toHaveBeenCalled();
  expect([...restored]).toEqual([...catalog]);
  expect(restored.get('0301010048')?.cbos.has('223605')).toBe(true);
  expect(restored.get('0301010048')?.servicosClassificacoes.has('123|456')).toBe(true);
  expect(reloaded.getCompetenciaReferenciaCatalogo(restored)).toBe('202611');
  expect(reloaded.getCidFromBpaCatalog(restored,'Z000')?.descricao).toBe('Exame medico geral');
  expect(reloaded.allowsBpaIndigenousCnsIdentification(restored)).toBe(true);
 });
 it('compartilha o download em chamadas concorrentes e não confunde competências',async()=>{
  const api=await import('./bpaSigtapCatalog');
  const [a,b]=await Promise.all([api.loadBpaSigtapCatalog('202611'),api.loadBpaSigtapCatalog('202611')]);
  expect(a).toBe(b);expect(fetchMock).toHaveBeenCalledTimes(2);
  await api.loadBpaSigtapCatalog('202612');
  expect(db.values.get('202612').reference).toBe('202611');
  expect(fetchMock).toHaveBeenCalledTimes(4);
 });
 it('atualiza referência anterior após o prazo, sem congelar a competência futura no cache',async()=>{
  let api=await import('./bpaSigtapCatalog');await api.loadBpaSigtapCatalog('202612');
  db.values.get('202612').expires=Date.now()-1;
  vi.resetModules();await network('202612');api=await import('./bpaSigtapCatalog');
  const catalog=await api.loadBpaSigtapCatalog('202612');
  expect(api.getCompetenciaReferenciaCatalogo(catalog)).toBe('202612');
  expect(fetchMock).toHaveBeenCalledTimes(2);
 });
 it.each(['version','catalog','reference'])('ignora cache corrompido ou incompatível em %s',async field=>{
  let api=await import('./bpaSigtapCatalog');await api.loadBpaSigtapCatalog('202611');
  db.values.get('202611')[field]=field==='version'?999:field==='catalog'?{}:'202612';
  vi.resetModules();fetchMock.mockClear();api=await import('./bpaSigtapCatalog');
  expect((await api.loadBpaSigtapCatalog('202611')).size).toBe(1);
  expect(fetchMock).toHaveBeenCalledTimes(2);
 });
 it('continua sem IndexedDB e permite nova tentativa após falha de rede',async()=>{
  vi.stubGlobal('indexedDB',{open:()=>{throw new Error('SecurityError');}});
  const api=await import('./bpaSigtapCatalog');fetchMock.mockRejectedValueOnce(new Error('offline'));
  await expect(api.loadBpaSigtapCatalog('202611')).rejects.toThrow('offline');
  expect((await api.loadBpaSigtapCatalog('202611')).size).toBe(1);
 });
});
