import { describe, expect, it, vi } from 'vitest';
import { loadClinicalCycle, loadClinicalPts, loadClinicalPtsDetails } from './clinicalTreatmentQueries';
import type { ActiveCycle } from '@/lib/clinicalTreatmentTypes';

function client(tables: Record<string, { data: any; error?: Error }>) {
  const filters: unknown[][] = [];
  return { filters, from: vi.fn((table: string) => {
    const query: any = {};
    for (const method of ['select', 'eq', 'in', 'order']) query[method] = (...args: unknown[]) => { filters.push([table, method, ...args]); return query; };
    query.maybeSingle = () => query;
    query.then = (resolve: any, reject: any) => Promise.resolve(tables[table]).then(resolve, reject);
    return query;
  }) };
}
const context = { patientId: 'patient', professionalId: 'professional', specialty: 'Fisioterapia', date: '2026-11-30' };
describe('regras de seleção preservadas na leitura clínica', () => {
  it('mantém o único ciclo ativo do profissional mesmo fora da previsão ou especialidade', async () => {
    const cycle = { id: 'only', specialty: 'Outra', start_date: '2027-01-01' };
    const db = client({ treatment_cycles: { data: [cycle] } });
    expect(await loadClinicalCycle(db, context)).toBe(cycle);
    expect(db.filters).toContainEqual(['treatment_cycles', 'eq', 'patient_id', 'patient']);
    expect(db.filters).toContainEqual(['treatment_cycles', 'eq', 'professional_id', 'professional']);
    expect(db.filters).toContainEqual(['treatment_cycles', 'in', 'status', ['em_andamento', 'ativo']]);
  });

  it('usa especialidade e data somente para desempatar ciclos ativos', async () => {
    const matching = { id: 'matching', specialty: 'Fisioterapia', start_date: '2026-11-01', end_date_predicted: '2026-12-15' };
    const db = client({ treatment_cycles: { data: [{ id: 'other', specialty: 'Fonoaudiologia' }, { id: 'future', specialty: 'Fisioterapia', start_date: '2027-01-01' }, matching] } });
    expect(await loadClinicalCycle(db, context)).toBe(matching);
  });

  it('respeita o ciclo explícito com verificação do paciente', async () => {
    const cycle = { id: 'explicit' }; const db = client({ treatment_cycles: { data: cycle } });
    expect(await loadClinicalCycle(db, { ...context, explicitCycleId: 'explicit' })).toBe(cycle);
    expect(db.filters).toContainEqual(['treatment_cycles', 'eq', 'id', 'explicit']);
    expect(db.filters).toContainEqual(['treatment_cycles', 'eq', 'patient_id', 'patient']);
  });

  it('prioriza o PTS explícito, depois o do ciclo e depois a meta', async () => {
    const pts = { id: 'pts' }; const db = client({ pts: { data: pts }, pts_metas: { data: { pts_id: 'fromMeta' } } });
    await loadClinicalPts(db, { ...context, explicitPtsId: 'explicit', explicitPtsMetaId: 'meta' }, { pts_id: 'fromCycle' } as ActiveCycle);
    expect(db.filters).toContainEqual(['pts', 'eq', 'id', 'explicit']);
    expect(db.from).not.toHaveBeenCalledWith('pts_metas');
    db.filters.length = 0;
    await loadClinicalPts(db, { ...context, explicitPtsMetaId: 'meta' }, { pts_id: 'fromCycle' } as ActiveCycle);
    expect(db.filters).toContainEqual(['pts', 'eq', 'id', 'fromCycle']);
    db.filters.length = 0;
    await loadClinicalPts(db, { ...context, explicitPtsMetaId: 'meta' }, null);
    expect(db.filters).toContainEqual(['pts', 'eq', 'id', 'fromMeta']);
    expect(db.filters).toContainEqual(['pts', 'eq', 'patient_id', 'patient']);
  });

  it('mantém o único PTS ativo e usa especialidade para desempatar múltiplos', async () => {
    const only = { id: 'only', especialidades_envolvidas: ['Outra'] };
    expect(await loadClinicalPts(client({ pts: { data: [only] } }), context, null)).toBe(only);
    const matching = { id: 'matching', especialidades_envolvidas: ['Fisioterapia'] };
    expect(await loadClinicalPts(client({ pts: { data: [only, matching] } }), context, null)).toBe(matching);
  });

  it('propaga erros de leitura sem armazená-los como ausência de dados', async () => {
    const error = new Error('permission denied');
    await expect(loadClinicalCycle(client({ treatment_cycles: { data: null, error } }), context)).rejects.toBe(error);
    await expect(loadClinicalPtsDetails(client({ pts_sigtap: { data: [], error }, pts_cid: { data: [] } }), { id: 'pts' } as any)).rejects.toBe(error);
  });
});
