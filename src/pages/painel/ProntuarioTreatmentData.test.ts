import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, isCancelledError } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react';
import fs from 'node:fs';
import ts from 'typescript';
import { clinicalTreatmentContextKey } from '@/services/clinicalTreatmentQueries';

// Execute the actual editor loaders with a real QueryClient and deferred reads.
// No clinical database is contacted by these tests.
const source = fs.readFileSync('src/pages/painel/Prontuario.tsx', 'utf8');
const ast = ts.createSourceFile('Prontuario.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = ['clinicalTreatmentQueryPrefix', 'loadSessaoData', 'refreshSessaoData'];
const declarations: string[] = [];
function visit(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && names.includes(node.name.getText(ast))) {
    declarations.push(`const ${node.name.getText(ast)} = ${node.initializer!.getText(ast)};`);
  }
  ts.forEachChild(node, visit);
}
visit(ast);
const executable = ts.transpileModule(declarations.join('\n') + `\nreturn {${names.join(',')}};`, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None },
}).outputText;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const clients: QueryClient[] = [];
afterEach(() => { clients.splice(0).forEach(client => client.clear()); });
function harness() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(queryClient);
  const context = { patientId: 'A', professionalId: 'prof', specialty: 'Fisioterapia', date: '2026-11-30' };
  const cycle = { id: 'cycleA', patient_id: 'A', pts_id: 'ptsA', sessions_done: 0 };
  const pts = { id: 'ptsA', patient_id: 'A', objetivos_terapeuticos: 'Objetivo inicial' };
  const env: any = {
    queryClient, clinicalTreatmentContextKey, isCancelledError, supabase: {},
    user: { id: 'prof', unidadeId: 'unit' }, treatmentCacheScope: 'mountA', editorOpeningRef: { current: 1 },
    treatmentLoadRequestRef: { current: 0 }, cycleDataRequestRef: { current: 0 }, ptsDataRequestRef: { current: 0 },
    treatmentDisplayKeyRef: { current: '' }, formRef: { current: context },
    treatmentScopeRef: { current: JSON.stringify(['prof', 'unit']) },
    buildTreatmentContext: (value: any = env.formRef.current) => value,
    console: { error: vi.fn() }, toast: { error: vi.fn() },
    loadClinicalCycle: vi.fn(async () => cycle),
    loadClinicalSessions: vi.fn(async () => [{ id: 'sessionA', status: 'agendada' }]),
    loadClinicalPts: vi.fn(async () => pts),
    loadClinicalPtsDetails: vi.fn(async () => ({ sigtap: [{ procedimento_codigo: '123' }], cids: [] })),
  };
  for (const setter of new Set(executable.match(/\bset[A-Z]\w*/g) || [])) {
    env[setter] = vi.fn((value: any) => { env[setter[3].toLowerCase() + setter.slice(4)] = value; });
  }
  const handlers = new Function('env', `with(env){${executable}}`)(env);
  return { ...handlers, env, context, cycle, pts };
}

describe('carregamento do Ciclo e PTS no prontuário', () => {
  it('libera as sessões enquanto o PTS ainda está lento', async () => {
    const h = harness(); const slowPts = deferred<any>();
    h.env.loadClinicalPts.mockReturnValue(slowPts.promise);
    const load = h.loadSessaoData(h.context);
    await waitFor(() => expect(h.env.sessaoCycleSessions).toEqual([{ id: 'sessionA', status: 'agendada' }]));
    expect(h.env.sessaoDataLoading).toBe(false);
    expect(h.env.sessaoPtsLoading).toBe(true);
    slowPts.resolve(h.pts); await load;
    expect(h.env.sessaoPts).toEqual(h.pts); expect(h.env.sessaoPtsLoading).toBe(false);
  });

  it('compartilha consultas concorrentes e reutiliza o mesmo contexto', async () => {
    const h = harness(); const slowCycle = deferred<any>();
    h.env.loadClinicalCycle.mockReturnValue(slowCycle.promise);
    const first = h.loadSessaoData(h.context); const second = h.loadSessaoData(h.context);
    slowCycle.resolve(h.cycle); await Promise.all([first, second]);
    await h.loadSessaoData({ ...h.context, prontuarioId: 'novo-id' });
    for (const fn of ['loadClinicalCycle', 'loadClinicalSessions', 'loadClinicalPts', 'loadClinicalPtsDetails']) {
      expect(h.env[fn]).toHaveBeenCalledTimes(1);
    }
  });

  it('revalida ciclo e sessões após uma ação sem consultar o PTS novamente', async () => {
    const h = harness(); await h.loadSessaoData(h.context);
    h.env.loadClinicalCycle.mockResolvedValue({ ...h.cycle, sessions_done: 1 });
    h.env.loadClinicalSessions.mockResolvedValue([{ id: 'sessionA', status: 'realizada' }]);
    await h.refreshSessaoData(h.context, 'cycle');
    expect(h.env.sessaoCycle.sessions_done).toBe(1);
    expect(h.env.sessaoCycleSessions[0].status).toBe('realizada');
    expect(h.env.loadClinicalCycle).toHaveBeenCalledTimes(2);
    expect(h.env.loadClinicalSessions).toHaveBeenCalledTimes(2);
    expect(h.env.loadClinicalPts).toHaveBeenCalledTimes(1);
    expect(h.env.loadClinicalPtsDetails).toHaveBeenCalledTimes(1);
  });

  it('atualiza o PTS recém-criado/editado sem recarregar sessões ou ciclo', async () => {
    const h = harness(); await h.loadSessaoData(h.context);
    h.env.loadClinicalPts.mockResolvedValue({ ...h.pts, objetivos_terapeuticos: 'Objetivo atualizado' });
    await h.refreshSessaoData(h.context, 'pts');
    expect(h.env.sessaoPts.objetivos_terapeuticos).toBe('Objetivo atualizado');
    expect(h.env.loadClinicalPts).toHaveBeenCalledTimes(2);
    expect(h.env.loadClinicalCycle).toHaveBeenCalledTimes(1);
    expect(h.env.loadClinicalSessions).toHaveBeenCalledTimes(1);
  });

  it('não reaplica respostas ou ações de outro paciente', async () => {
    const h = harness(); const slowPts = deferred<any>();
    h.env.loadClinicalPts.mockImplementation((_client: any, context: any) => context.patientId === 'A' ? slowPts.promise : Promise.resolve({ id: 'ptsB' }));
    const first = h.loadSessaoData(h.context);
    await waitFor(() => expect(h.env.loadClinicalPts).toHaveBeenCalledTimes(1));
    const next = { ...h.context, patientId: 'B' }; h.env.formRef.current = next;
    h.env.loadClinicalCycle.mockResolvedValue({ id: 'cycleB', patient_id: 'B' });
    h.env.loadClinicalSessions.mockResolvedValue([{ id: 'sessionB' }]);
    await h.loadSessaoData(next);
    slowPts.resolve(h.pts); await first; await h.refreshSessaoData(h.context, 'pts');
    expect(h.env.sessaoPts.id).toBe('ptsB');
    expect(h.env.sessaoCycleSessions).toEqual([{ id: 'sessionB' }]);
    expect(h.env.loadClinicalPts).toHaveBeenCalledTimes(2);
  });

  it('descarta respostas de um editor fechado e limpa os indicadores após falha', async () => {
    const h = harness(); const slowCycle = deferred<any>();
    h.env.loadClinicalCycle.mockReturnValue(slowCycle.promise);
    const load = h.loadSessaoData(h.context);
    h.env.treatmentLoadRequestRef.current += 1;
    slowCycle.resolve(h.cycle); await load;
    expect(h.env.sessaoCycle).toBeNull();
    h.env.loadClinicalPts.mockRejectedValue(new Error('offline'));
    await h.loadSessaoData(h.context);
    expect(h.env.sessaoDataLoading).toBe(false); expect(h.env.sessaoPtsLoading).toBe(false);
    expect(h.env.sessaoCycleSessions).toEqual([{ id: 'sessionA', status: 'agendada' }]);
    expect(h.env.toast.error).toHaveBeenCalledTimes(1);
  });

  it('uma atualização durante a abertura não perde o PTS nem publica a leitura antiga', async () => {
    const h = harness(); const slowCycle = deferred<any>();
    h.env.loadClinicalCycle.mockReturnValueOnce(slowCycle.promise);
    const first = h.loadSessaoData(h.context);
    const refresh = h.refreshSessaoData(h.context, 'cycle');
    await refresh; slowCycle.resolve({ ...h.cycle, sessions_done: 99 }); await first;
    expect(h.env.sessaoCycle.sessions_done).toBe(0);
    expect(h.env.sessaoPts.id).toBe('ptsA');
    expect(h.env.sessaoDataLoading).toBe(false); expect(h.env.sessaoPtsLoading).toBe(false);
    expect(h.env.toast.error).not.toHaveBeenCalled();
  });

  it('não compartilha cache entre unidades ou aberturas do editor', async () => {
    const h = harness(); await h.loadSessaoData(h.context);
    h.env.user.unidadeId = 'unitB'; h.env.treatmentScopeRef.current = JSON.stringify(['prof', 'unitB']);
    await h.loadSessaoData(h.context);
    h.env.editorOpeningRef.current += 1; await h.loadSessaoData(h.context);
    h.env.treatmentCacheScope = 'mountB'; await h.loadSessaoData(h.context);
    expect(h.env.loadClinicalCycle).toHaveBeenCalledTimes(4);
    expect(h.env.loadClinicalPts).toHaveBeenCalledTimes(4);
  });

  it('descarta uma resposta em trânsito depois da troca de usuário ou unidade', async () => {
    const h = harness(); const slowCycle = deferred<any>();
    h.env.loadClinicalCycle.mockReturnValue(slowCycle.promise);
    const load = h.loadSessaoData(h.context);
    h.env.treatmentScopeRef.current = JSON.stringify(['other-user', 'other-unit']);
    slowCycle.resolve(h.cycle); await load;
    expect(h.env.sessaoCycle).toBeNull();
    expect(h.env.loadClinicalSessions).not.toHaveBeenCalled();
    expect(h.env.loadClinicalPts).not.toHaveBeenCalled();
  });
});
