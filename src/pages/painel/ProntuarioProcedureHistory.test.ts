import { describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import fs from 'node:fs';
import ts from 'typescript';

// Run the real optional-history effect without opening or writing real patients.
const source = fs.readFileSync('src/pages/painel/Prontuario.tsx', 'utf8');
const ast = ts.createSourceFile('Prontuario.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let effect: ts.Expression | undefined;
function visit(node: ts.Node) {
  if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect'
    && node.arguments[0]?.getText(ast).includes('setProcedureHistoryResultScope')
    && node.arguments[0]?.getText(ast).includes('procedureService.getSpecific')) effect = node.arguments[0];
  ts.forEachChild(node, visit);
}
visit(ast);
if (!effect) throw Error('Optional-history effect not found');
const executable = ts.transpileModule('return (' + effect.getText(ast) + ')();', {
  compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2020 },
}).outputText;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function harness(open = true, pending?: Promise<any>, hydration?: Promise<any>) {
  const writes = vi.fn(() => { throw Error('Read-only history'); });
  const reads: any[] = [];
  const hydrated = [{ uuid: 'uuid-1', id: '0301010072', nome: 'Procedimento fictício' }];
  const env: any = {
    procedureHistoryOpen: open, procedureHistoryScope: 'patient-A:appointment-A',
    form: { paciente_id: 'patient-A' },
    mergeProcedimentos: vi.fn(),
    procedureService: { getSpecific: vi.fn(() => hydration || Promise.resolve(hydrated)) },
    supabase: { from: vi.fn((table: string) => {
      const read: any = { table };
      reads.push(read);
      const q: any = {
        select: () => q, eq: (key: string, value: any) => { read[key] = value; return q; },
        order: () => q,
        limit: (count: number) => {
          read.limit = count;
          return pending || Promise.resolve({ data: [{ procedimento_id: 'uuid-1', data_atendimento: '2026-11-30' }], error: null });
        },
        insert: writes, update: writes, delete: writes,
      };
      return q;
    }) },
  };
  for (const name of ['setProcedureHistoryLoading', 'setProcedureHistoryError', 'setProcedureHistoryResultScope', 'setPacienteProcHistory']) env[name] = vi.fn();
  const run = () => new Function('env', 'with(env){' + executable + '}')(env);
  return { env, reads, writes, run };
}
describe('optional procedure history', () => {
  it('does not query, hydrate or render rows when closed', () => {
    const h = harness(false);
    h.run();
    expect(h.reads).toHaveLength(0);
    expect(h.env.procedureService.getSpecific).not.toHaveBeenCalled();
    expect(h.env.setPacienteProcHistory).not.toHaveBeenCalled();
  });
  it('loads scoped bounded suggestions on demand, deduplicates and keeps selection untouched', async () => {
    const h = harness();
    h.run();
    await waitFor(() => expect(h.env.setProcedureHistoryResultScope).toHaveBeenCalledWith('patient-A:appointment-A'));
    expect(h.reads).toEqual([
      { table: 'prontuario_procedimentos', 'prontuarios.paciente_id': 'patient-A', limit: 25 },
      { table: 'procedimentos_realizados', paciente_id: 'patient-A', limit: 25 },
    ]);
    expect(h.env.setPacienteProcHistory.mock.calls[0][0]).toHaveLength(1);
    expect(h.env.mergeProcedimentos).toHaveBeenCalledTimes(1);
    expect(h.writes).not.toHaveBeenCalled();
  });
  it('ignores a late database response after collapsing or switching patient', async () => {
    const pending = deferred<any>();
    const h = harness(true, pending.promise);
    const cleanup = h.run();
    cleanup();
    pending.resolve({ data: [], error: null });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(h.env.procedureService.getSpecific).not.toHaveBeenCalled();
    expect(h.env.setPacienteProcHistory).not.toHaveBeenCalled();
  });
  it('ignores late catalog hydration after collapsing or switching patient', async () => {
    const hydration = deferred<any>();
    const h = harness(true, undefined, hydration.promise);
    const cleanup = h.run();
    await waitFor(() => expect(h.env.procedureService.getSpecific).toHaveBeenCalled());
    cleanup();
    hydration.resolve([]);
    await Promise.resolve(); await Promise.resolve();
    expect(h.env.mergeProcedimentos).not.toHaveBeenCalled();
    expect(h.env.setPacienteProcHistory).not.toHaveBeenCalled();
  });
  it('reports read failures without publishing data or writing records', async () => {
    const h = harness(true, Promise.resolve({ data: null, error: { code: '42501' } }));
    h.run();
    await waitFor(() => expect(h.env.setProcedureHistoryError).toHaveBeenCalledWith(true));
    expect(h.env.setPacienteProcHistory).not.toHaveBeenCalled();
    expect(h.env.setProcedureHistoryLoading).toHaveBeenLastCalledWith(false);
    expect(h.writes).not.toHaveBeenCalled();
  });
});
