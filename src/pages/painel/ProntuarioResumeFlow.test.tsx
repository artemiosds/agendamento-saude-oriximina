import React, { useRef, useState } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import ts from 'typescript';
import { QueryClient } from '@tanstack/react-query';
import { DebouncedTextarea } from '@/components/ui/debounced-textarea';
import { useBufferedClinicalText } from '@/hooks/useBufferedClinicalText';
import * as recovery from '@/lib/clinicalDraftRecovery';
import * as persistent from '@/lib/clinicalPersistentDraft';

// Exercise the actual URL initializer, editor loaders and buffered controls.
// Only network/context dependencies are replaced; no patient data is used.
const source = fs.readFileSync('src/pages/painel/Prontuario.tsx', 'utf8');
const ast = ts.createSourceFile('Prontuario.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function expression(name: string): ts.Expression {
  let found: ts.Expression | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) found = node.initializer;
    ts.forEachChild(node, visit);
  };
  visit(ast);
  if (!found) throw Error('Declaração ausente: ' + name);
  if (ts.isCallExpression(found) && found.expression.getText(ast) === 'useCallback') return found.arguments[0];
  return found;
}
const names = ['emptyForm', 'getObservacoesTexto', 'getCustomDataObject', 'loadFullProntuario',
  'beginEditorContext', 'findRecoveryDraft', 'openEdit', 'restoreClosedDraft'];
let initialize: ts.Expression | undefined;
const visit = (node: ts.Node) => {
  if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect'
    && node.arguments[0]?.getText(ast).includes('const openFromAgenda')) initialize = node.arguments[0];
  ts.forEachChild(node, visit);
};
visit(ast);
const declarations = names.map(name => `const ${name} = ${expression(name).getText(ast)};`).join('\n');
const executable = ts.transpileModule(`${declarations}\nconst initializeAgenda = ${initialize!.getText(ast)};\nreturn { ${names.join(', ')}, initializeAgenda };`, {
  compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2020 },
}).outputText;

function record(id = 'recordA', patch: Record<string, any> = {}) {
  return { id, paciente_id: 'A', paciente_nome: 'Paciente fictício A', agendamento_id: 'agA',
    profissional_id: 'prof', profissional_nome: 'Profissional fictício', unidade_id: 'unit', status: 'finalizado',
    data_atendimento: '2026-11-27', criado_em: '2026-11-27T12:00:00Z', atualizado_em: '2026-11-27T12:00:00Z',
    soap_subjetivo: '', soap_objetivo: '', soap_avaliacao: '', soap_plano: '',
    observacoes: '{"texto":"","especialidade_fields":{},"dynamic_fields":{}}', custom_data: {}, ...patch };
}
function harness(rows: ReturnType<typeof record>[], cached?: ReturnType<typeof record>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (cached) client.setQueryData(['prontuario', cached.id], cached);
  const env: any = { ...recovery, ...persistent, queryClient: client, sessionStorage, localStorage,
    user: { id: 'prof', unidadeId: 'unit', role: 'profissional', nome: 'Profissional fictício' },
    canEdit: true, isProfissional: true, pacientes: [], funcionarios: [], prontuarios: [],
    searchParams: new URLSearchParams({ pacienteId: 'A', pacienteNome: 'Paciente fictício A', agendamentoId: 'agA', data: '2026-11-27' }),
    todayLocalStr: () => '2026-11-30', mapAgendaTipoToRegistro: () => 'consulta',
    getTreatmentSpecialtyFromSource: () => '',
    closeEditor: vi.fn(async () => true), logAction: vi.fn(),
    toast: { info: vi.fn(), error: vi.fn() }, refreshRecoveryDrafts: vi.fn(),
  };
  for (const ref of ['editorOpeningRef', 'triagemRequestRef', 'procedureLoadRequestRef', 'episodeLoadRequestRef', 'treatmentLoadRequestRef']) env[ref] = { current: 0 };
  for (const ref of ['editIdRef', 'recordStatusRef', 'recordUpdatedAtRef', 'editorDraftKeyRef', 'autosaveTimerRef']) env[ref] = { current: null };
  env.initializedRef = { current: false }; env.initializedContextRef = { current: '' };
  env.dialogOpenRef = { current: false }; env.lastAutosaveHashRef = { current: '' };
  for (const setter of new Set(executable.match(/\bset[A-Z]\w*/g) || [])) {
    env[setter] = vi.fn((value: any) => {
      const key = setter[3].toLowerCase() + setter.slice(4);
      env[key] = typeof value === 'function' ? value(env[key]) : value;
    });
  }
  for (const loader of ['loadTriagem', 'loadEpisodios', 'loadProntuarioProcedimentos', 'loadSessaoData', 'loadCidsForProc']) env[loader] = vi.fn();
  const reads: Record<string, any>[] = [];
  const forbiddenWrite = vi.fn(() => { throw Error('A retomada não deve gravar pacientes.'); });
  env.supabase = { from: vi.fn(() => {
    const filters: Record<string, any> = {}; let from = 0, to = rows.length;
    const results = () => rows.filter(row => Object.entries(filters).every(([key, value]) => (row as any)[key] === value));
    const query: any = {
      select: () => query, eq: (key: string, value: any) => { filters[key] = value; return query; },
      order: () => query, range: (start: number, end: number) => { from = start; to = end + 1; return query; },
      maybeSingle: async () => { reads.push({ ...filters }); return { data: results()[0] || null, error: null }; },
      then: (resolve: any, reject: any) => { reads.push({ ...filters }); return Promise.resolve({ data: results().slice(from, to), error: null }).then(resolve, reject); },
      insert: forbiddenWrite, update: forbiddenWrite, delete: forbiddenWrite,
    };
    return query;
  }), rpc: forbiddenWrite };
  const handlers = new Function('env', `with(env){${executable}}`)(env);
  function Editor() {
    const [form, setForm] = useState(handlers.emptyForm);
    const formRef = useRef(form); formRef.current = form;
    const buffer = useBufferedClinicalText(formRef, setForm, () => {});
    Object.assign(env, buffer, { formRef, form, setForm });
    return <>{(['soap_subjetivo', 'soap_objetivo', 'soap_avaliacao', 'soap_plano'] as const).map(field => (
      <DebouncedTextarea key={field} aria-label={field} value={form[field]} buffered bufferedResetKey={buffer.textResetKey}
        onChange={event => buffer.bufferText(field, event.target.value)} />
    ))}</>;
  }
  render(<Editor />);
  return { env, ...handlers, reads, forbiddenWrite };
}
afterEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); });

describe('Continuar da Agenda: dados visíveis do atendimento', () => {
  it('recupera o registro preenchido quando uma duplicata vazia foi criada depois', async () => {
    const filled = record('filled', { criado_em: '2026-11-25T12:00:00Z', atualizado_em: '2026-11-25T12:00:00Z',
      soap_subjetivo: 'Relato A', soap_objetivo: 'Exame A', soap_avaliacao: 'Avaliação A', soap_plano: 'Plano A ç' });
    const h = harness([record('empty'), filled]);
    await act(async () => { h.initializeAgenda(); });
    await waitFor(() => expect(screen.getByLabelText('soap_plano')).toHaveValue('Plano A ç'));
    expect(screen.getByLabelText('soap_subjetivo')).toHaveValue('Relato A');
    expect(screen.getByLabelText('soap_objetivo')).toHaveValue('Exame A');
    expect(screen.getByLabelText('soap_avaliacao')).toHaveValue('Avaliação A');
    expect(h.env.editIdRef.current).toBe('filled');
    expect(h.env.closeEditor).not.toHaveBeenCalled(); expect(h.forbiddenWrite).not.toHaveBeenCalled();
  });
  it('descarta o cache vazio ao abrir para edição e usa o preenchimento atual do banco', async () => {
    const fresh = record('A', { soap_plano: 'Texto atual salvo ç' });
    const h = harness([fresh], record('A'));
    await act(async () => { h.initializeAgenda(); });
    await waitFor(() => expect(screen.getByLabelText('soap_plano')).toHaveValue('Texto atual salvo ç'));
    expect(h.reads).toContainEqual({ id: 'A' });
    expect(h.env.queryClient.getQueryData(['prontuario', 'A']).soap_plano).toBe('Texto atual salvo ç');
  });
  it('não permite que uma cópia antiga vazia sem ID esconda os dados do banco', async () => {
    const h = harness([record('A', { soap_plano: 'Evolução preservada' })]);
    recovery.storeClinicalDraft(sessionStorage, recovery.clinicalDraftKey('prof', 'unit', 'agA'), {
      form: { ...h.emptyForm, paciente_id: 'A', agendamento_id: 'agA' }, editId: null,
      selectedProcIds: [], procedimentos: [], procDetails: {}, selectedCidsByProc: {}, listaExames: [], listaPrescricao: [],
      especialidadeFields: {}, customFields: {}, sigtapJustificationByProc: {}, soapEnabled: true, activeAtendimento: null,
    });
    await act(async () => { h.initializeAgenda(); });
    await waitFor(() => expect(screen.getByLabelText('soap_plano')).toHaveValue('Evolução preservada'));
  });
  it('reabre o rascunho permanente completo sem sobrescrever suas seleções com vínculos vazios', async () => {
    const base = record('draft', { status: 'rascunho', soap_plano: 'Plano aguardando conclusão' });
    base.custom_data = persistent.withPersistentClinicalDraft({}, {
      form: { ...base, tipo_registro: 'sessao', soap_plano: base.soap_plano }, editId: 'draft',
      selectedProcIds: ['procA'], procedimentos: [{ id: 'procA' }], procDetails: { procA: { quantidade: 2 } },
      selectedCidsByProc: { procA: ['M54'] }, listaExames: [{ exame: 'A' }], listaPrescricao: [{ medicamento: 'A' }],
      especialidadeFields: { forca: '3' }, customFields: { campo: 'A' }, sigtapJustificationByProc: {}, soapEnabled: true, activeAtendimento: null,
    });
    const h = harness([base]);
    await act(async () => { h.initializeAgenda(); });
    await waitFor(() => expect(screen.getByLabelText('soap_plano')).toHaveValue(base.soap_plano));
    expect(h.env.selectedProcIds).toEqual(['procA']); expect(h.env.selectedCidsByProc).toEqual({ procA: ['M54'] });
    expect(h.env.listaPrescricao).toEqual([{ medicamento: 'A' }]);
    expect(h.env.loadProntuarioProcedimentos).not.toHaveBeenCalled(); expect(h.forbiddenWrite).not.toHaveBeenCalled();
  });
  it('não reabre o editor por atualização do histórico depois de fechar e conserva permissões', async () => {
    const h = harness([record('A', { soap_plano: 'Texto A' })]);
    await act(async () => { h.initializeAgenda(); });
    await waitFor(() => expect(screen.getByLabelText('soap_plano')).toHaveValue('Texto A'));
    h.env.dialogOpenRef.current = false;
    const count = h.reads.length;
    await act(async () => { h.initializeAgenda(); });
    expect(h.reads).toHaveLength(count); expect(h.env.dialogOpenRef.current).toBe(false);
    h.env.canEdit = false;
    await act(async () => { await h.openEdit(record('B', { profissional_id: 'other' })); });
    expect(h.env.dialogOpenRef.current).toBe(false); expect(h.reads).toHaveLength(count);
  });
});
