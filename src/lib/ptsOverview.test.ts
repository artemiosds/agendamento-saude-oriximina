import { describe, expect, it, vi } from 'vitest';
import { readAllPtsPages, readScopedPtsMetas, reviewState, summarizePtsMetas, type OverviewPts } from './ptsOverview';

const pts = (date?: string, status = 'ativo') => ({ data_proxima_revisao: date, status } as OverviewPts);
describe('PTS: classificação sem alterar dados clínicos', () => {
  it('separa revisão vencida, hoje, próximos sete dias e planos inativos', () => {
    expect(reviewState(pts('2026-12-02'), '2026-12-03')).toBe('overdue');
    expect(reviewState(pts('2026-12-03'), '2026-12-03')).toBe('today');
    expect(reviewState(pts('2026-12-10'), '2026-12-03')).toBe('week');
    expect(reviewState(pts('2026-12-11'), '2026-12-03')).toBe('later');
    expect(reviewState(pts('2027-01-03'), '2026-12-28')).toBe('week');
    expect(reviewState(pts(), '2026-12-03')).toBe('missing');
    for (const status of ['encerrado', 'alta', 'suspenso']) expect(reviewState(pts('2026-01-01', status), '2026-12-03')).toBe('inactive');
  });
  it('não marca como vencidas metas atingidas, suspensas, canceladas ou com prazo hoje', () => {
    const data = [
      ['Atingida','2026-01-01'], ['Suspensa','2026-01-01'], ['Cancelada','2026-01-01'],
      ['Em andamento','2026-12-02'], ['Parcialmente atingida','2026-12-03'], ['Não iniciada',null],
    ].map(([status,prazo_estimado])=>({pts_id:'p1',status,prazo_estimado}));
    expect(summarizePtsMetas(data,'2026-12-03').get('p1')).toEqual({total:4,achieved:1,ongoing:3,overdue:1});
    expect(summarizePtsMetas(data,'2026-12-03').has('legacy')).toBe(false);
  });
  it('carrega além de 1000 linhas e não retorna resultado parcial em caso de erro', async () => {
    const query = vi.fn(async (from:number) => ({data:Array.from({length:from===0?1000:47},(_,i)=>({id:from+i})),error:null}));
    expect(await readAllPtsPages(query)).toHaveLength(1047);
    expect(query.mock.calls).toEqual([[0,999],[1000,1999]]);
    await expect(readAllPtsPages(async from=>({data:from===0?Array(1000).fill({}):null,error:from?new Error('rede'):null}))).rejects.toThrow('rede');
  });
  it('consulta metas somente dos IDs autorizados, em lotes e com paginação interna', async () => {
    const ids=Array.from({length:101},(_,i)=>`pts-${i}`);
    const query=vi.fn(async (batch:string[],from:number,_to:number)=>({data:Array.from({length:batch.length===100?(from===0?1000:2):1},()=>({pts_id:batch[0],status:'Atingida',prazo_estimado:null})),error:null}));
    expect(await readScopedPtsMetas(ids,query)).toHaveLength(1003);
    expect(query.mock.calls.map(([batch,from,to])=>[batch.length,from,to])).toEqual([[100,0,999],[100,1000,1999],[1,0,999]]);
    expect(query.mock.calls[2][0]).toEqual(['pts-100']);
    query.mockClear(); await readScopedPtsMetas([],query);expect(query).not.toHaveBeenCalled();
  });
});
