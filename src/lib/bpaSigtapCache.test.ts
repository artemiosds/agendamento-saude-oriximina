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
beforeEach(async()=>{vi.resetModules();localStorage.clear();db=indexedDbFixture();vi.stubGlobal('indexedDB',{open:db.open});await network();});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('SIGTAP: cache persistente por competência',()=>{
 it('consulta clínica reaproveita o cache persistente sem baixar catálogo em caso de ausência', async () => {
  const api = await import('./bpaSigtapCatalog');
  expect(await api.readCachedBpaSigtapCatalog('202611')).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  await api.loadBpaSigtapCatalog('202611');
  vi.resetModules(); fetchMock.mockClear();
  const reloaded = await import('./bpaSigtapCatalog');
  const catalog = await reloaded.readCachedBpaSigtapCatalog('202611');
  expect(catalog?.get('0301010048')?.cids.has('Z000')).toBe(true);
  expect(await reloaded.readCachedBpaSigtapCatalog('202610')).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it('baixa uma vez e restaura Map, Sets, CID, competência e exceção indígena depois de recarregar o módulo',async()=>{
  const first=await import('./bpaSigtapCatalog');
  const catalog=await first.loadBpaSigtapCatalog('202611');
  expect(fetchMock).toHaveBeenCalledTimes(2);expect(db.values.has('202611')).toBe(true);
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
  expect(fetchMock).toHaveBeenCalledTimes(3);
 });
 it('atualiza referência anterior após o prazo, sem congelar a competência futura no cache',async()=>{
  let api=await import('./bpaSigtapCatalog');await api.loadBpaSigtapCatalog('202612');
  db.values.get('202612').expires=Date.now()-1;
  const listing=JSON.parse(localStorage.getItem('sigtap_tables_listing_v1')!);listing.timestamp=1;
  localStorage.setItem('sigtap_tables_listing_v1',JSON.stringify(listing));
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
  expect(fetchMock).toHaveBeenCalledTimes(1);
 });
 it('continua sem IndexedDB e permite nova tentativa após falha de rede',async()=>{
  vi.stubGlobal('indexedDB',{open:()=>{throw new Error('SecurityError');}});
  const api=await import('./bpaSigtapCatalog');fetchMock.mockRejectedValue(new Error('offline'));
  await expect(api.loadBpaSigtapCatalog('202611')).rejects.toThrow('offline');
  await network();
  expect((await api.loadBpaSigtapCatalog('202611')).size).toBe(1);
 });
});

describe('Listagem SIGTAP resiliente ao HTTP 403',()=>{
 it('reutiliza a listagem persistente no worker sem localStorage',async()=>{
  let api=await import('./bpaSigtapCatalog');
  const listing=await api.fetchTablesListing();
  expect(db.values.has('sigtap_tables_listing_v1')).toBe(true);
  vi.stubGlobal('localStorage',undefined);vi.resetModules();fetchMock.mockClear();
  api=await import('./bpaSigtapCatalog');
  expect(await api.fetchTablesListing()).toEqual(listing);
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it.each(['403','network'])('tenta o endereço raw do mesmo ZIP quando o download inicial falha: %s',async failure=>{
  const bytes=await archive('202611');
  fetchMock.mockImplementation(async(url:unknown)=>{
   const address=String(url);
   if(address.includes('api.github.com')) return {ok:true,json:async()=>[{name:'TabelaUnificada_202611_v2611051737.zip',download_url:'https://example.test/unavailable.zip'}]};
   if(address.includes('example.test')) {
    if(failure==='network') throw new Error('network');
    return {ok:false,status:403};
   }
   return {ok:true,arrayBuffer:async()=>bytes};
  });
  const api=await import('./bpaSigtapCatalog');
  const catalog=await api.loadBpaSigtapCatalog('202611');
  expect(catalog.get('0301010048')?.cids.has('Z000')).toBe(true);
  expect(api.getCompetenciaReferenciaCatalogo(catalog)).toBe('202611');
  expect(fetchMock.mock.calls.map(call=>call[0])).toEqual([
   'https://api.github.com/repos/RenatoKR/SIGTAP/contents/tabelas',
   'https://example.test/unavailable.zip',
   'https://raw.githubusercontent.com/RenatoKR/SIGTAP/main/tabelas/TabelaUnificada_202611_v2611051737.zip',
  ]);
 });
 it('compartilha a listagem entre competências concorrentes e recarregamentos por 24h',async()=>{
  let api=await import('./bpaSigtapCatalog');
  const [a,b]=await Promise.all([api.fetchTablesListing(),api.fetchTablesListing()]);
  expect(a).toEqual(b);expect(fetchMock).toHaveBeenCalledTimes(1);
  vi.resetModules();api=await import('./bpaSigtapCatalog');
  expect(await api.fetchTablesListing()).toEqual(a);expect(fetchMock).toHaveBeenCalledTimes(1);
 });
 it('mantém listagem expirada e aplica cooldown persistente ao receber 403',async()=>{
  const previous=[{name:'TabelaUnificada_202612_v99.zip',download_url:'https://example.test/known.zip'}];
  localStorage.setItem('sigtap_tables_listing_v1',JSON.stringify({timestamp:Date.now()-25*60*60*1000,listing:previous}));
  fetchMock.mockResolvedValue({ok:false,status:403});
  let api=await import('./bpaSigtapCatalog');
  expect(await api.fetchTablesListing()).toEqual(expect.arrayContaining(previous));
  vi.resetModules();api=await import('./bpaSigtapCatalog');
  expect(await api.fetchTablesListing()).toEqual(expect.arrayContaining(previous));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const stored=JSON.parse(localStorage.getItem('sigtap_tables_listing_v1')!);
  stored.retryAfter=Date.now()-1;localStorage.setItem('sigtap_tables_listing_v1',JSON.stringify(stored));
  vi.resetModules();api=await import('./bpaSigtapCatalog');await api.fetchTablesListing();
  expect(fetchMock).toHaveBeenCalledTimes(2);
 });
 it('usa ZIP real em main após 403, sem aceitar competência futura como a pedida',async()=>{
  const bytes=await archive('202611');
  fetchMock.mockImplementation(async(url:unknown)=>String(url).includes('api.github.com')
   ? {ok:false,status:403} : {ok:true,arrayBuffer:async()=>bytes});
  const api=await import('./bpaSigtapCatalog');
  const catalog=await api.loadBpaSigtapCatalog('202612');
  expect(api.getCompetenciaReferenciaCatalogo(catalog)).toBe('202611');
  expect(fetchMock.mock.calls[1][0]).toBe('https://raw.githubusercontent.com/RenatoKR/SIGTAP/main/tabelas/TabelaUnificada_202611_v2611051737.zip');
  await expect(api.loadBpaSigtapCatalog('202605')).rejects.toThrow('Nenhuma tabela');
  expect(fetchMock).toHaveBeenCalledTimes(2);
 });
 it('ignora JSON corrompido e continua em memória quando storage é bloqueado',async()=>{
  localStorage.setItem('sigtap_tables_listing_v1','{bad');
  vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('quota');});
  const api=await import('./bpaSigtapCatalog');
  expect(await api.fetchTablesListing()).toHaveLength(1);
  await api.fetchTablesListing();expect(fetchMock).toHaveBeenCalledTimes(1);
 });
 it('limita espera por proxy travado e reaproveita downloads diretos no modo offline',async()=>{
  vi.useFakeTimers();
  try {
   fetchMock.mockImplementation(()=>new Promise(()=>{}));
   const api=await import('./bpaSigtapCatalog');const pending=api.fetchTablesListing();
   await vi.advanceTimersByTimeAsync(4000);
   expect(await pending).toEqual(expect.arrayContaining([{name:'TabelaUnificada_202611_v2611051737.zip',download_url:'https://raw.githubusercontent.com/RenatoKR/SIGTAP/main/tabelas/TabelaUnificada_202611_v2611051737.zip'}]));
   await api.fetchTablesListing();expect(fetchMock).toHaveBeenCalledTimes(1);
  } finally {vi.useRealTimers();}
 });
});
