import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import ts from 'typescript';

// Exercise the actual handler without accessing or writing real patient data.
const source = fs.readFileSync('src/pages/painel/Prontuario.tsx', 'utf8');
const ast = ts.createSourceFile('Prontuario.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let handler: ts.Expression | undefined;
function visit(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'repetirProcedimentosAnteriores') handler = node.initializer;
  ts.forEachChild(node, visit);
}
visit(ast);
if (!handler) throw Error('Repeat handler not found');
const executable = ts.transpileModule('return (' + handler.getText(ast) + ')();', {
  compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2020 },
}).outputText;

function harness(pending?: Promise<unknown>) {
  const original = { data: '01/12/2026', itens: [{ id: '0301010048', cids: ['Z00.0'], quantidade: 2 }] };
  const state = { ids: ['existing'], cids: { existing: ['F840'] } as Record<string, string[]>, details: { existing: { quantidade: 1, observacao: 'Manter' } } as Record<string, { quantidade: number; observacao: string }> };
  const env: any = {
    ultimoAtendProcs: original, selectedProcIds: state.ids, selectedProcIdsRef: { current: state.ids },
    cidSelectionEpochRef: { current: 0 }, cidCompetencia: '202612',
    copyPreviousProcedureCids: vi.fn(() => pending || Promise.resolve({ id: '0301010048', accepted: ['Z00.0'], rejected: [], compatibilityPending: true })),
    setSelectedProcIds: vi.fn(fn => { state.ids = fn(state.ids); }),
    setSelectedCidsByProc: vi.fn(fn => { state.cids = fn(state.cids); }),
    setProcDetails: vi.fn(fn => { state.details = fn(state.details); }),
    loadCidsForProc: vi.fn(), toast: { info: vi.fn(), success: vi.fn(), warning: vi.fn(), error: vi.fn() },
  };
  const run = () => new Function('env', 'with(env){' + executable + '}')(env);
  return { env, state, original, run };
}

describe('repetir procedimentos no prontuário durante indisponibilidade SIGTAP', () => {
  it('copia quantidade e CIDs, preserva seleção e registro de origem e avisa compatibilidade pendente', async () => {
    const h = harness(); const snapshot = structuredClone(h.original);
    await h.run();
    expect(h.state.ids).toEqual(['existing', '0301010048']);
    expect(h.state.cids).toEqual({ existing: ['F840'], '0301010048': ['Z00.0'] });
    expect(h.state.details['0301010048']).toEqual({ quantidade: 2, observacao: '' });
    expect(h.state.details.existing.observacao).toBe('Manter');
    expect(h.original).toEqual(snapshot);
    expect(h.env.toast.success).toHaveBeenCalledWith(expect.stringContaining('1 procedimento(s)'));
    expect(h.env.toast.warning).toHaveBeenCalledWith(expect.stringContaining('Compatibilidade SIGTAP pendente'));
    expect(h.env.toast.error).not.toHaveBeenCalled();
  });
  it('ignora a resposta depois de mudar paciente, data ou editor', async () => {
    let resolve!: (value: unknown) => void;
    const h = harness(new Promise(done => { resolve = done; }));
    const completion = h.run(); h.env.cidSelectionEpochRef.current += 1;
    resolve({ id: '0301010048', accepted: ['Z00.0'], rejected: [], compatibilityPending: true });
    await completion;
    expect(h.env.setSelectedProcIds).not.toHaveBeenCalled();
    expect(h.env.setSelectedCidsByProc).not.toHaveBeenCalled();
    expect(h.env.setProcDetails).not.toHaveBeenCalled();
    expect(h.env.toast.success).not.toHaveBeenCalled();
  });
  it('evita duplicar inclusões e confirmações em dois cliques simultâneos', async () => {
    const h = harness();
    await Promise.all([h.run(), h.run()]);
    expect(h.state.ids).toEqual(['existing', '0301010048']);
    expect(h.env.setSelectedCidsByProc).toHaveBeenCalledTimes(1);
    expect(h.env.toast.success).toHaveBeenCalledTimes(1);
  });
});
