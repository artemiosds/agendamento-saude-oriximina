import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const { row, selects } = vi.hoisted(() => ({
  row: { id: 'registro-teste', paciente_id: 'paciente-teste', data_atendimento: '2026-12-15', profissional_nome: 'Profissional do teste', profissional_id: 'prof-teste', unidade_id: 'unidade-teste', queixa_principal: '', evolucao: '', soap_subjetivo: 'Conteúdo S', soap_objetivo: 'Conteúdo O', soap_avaliacao: 'Conteúdo A', soap_plano: 'Conteúdo P' },
  selects: [] as string[],
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => {
  const result = { data: table === 'prontuarios' ? [row] : table === 'pacientes' ? { nome: 'Paciente do teste' } : [], error: null };
  const query: any = { then: (resolve: any) => Promise.resolve(result).then(resolve) };
  for (const method of ['select', 'eq', 'neq', 'in', 'order', 'range', 'abortSignal', 'single', 'gte', 'lte']) query[method] = (...args: any[]) => { if (method === 'select' && table === 'prontuarios') selects.push(args[0]); return query; };
  return query;
} } }));
vi.mock('@/components/GerarDocumentoModal', () => ({ default: () => null }));
vi.mock('@/components/DocumentosHistorico', () => ({ default: () => null }));
vi.mock('@/components/PatientAttachmentManager', () => ({ default: () => null }));
vi.mock('@/components/Pacientes/PatientReferralHistory', () => ({ default: () => null }));
vi.mock('@/components/prontuario/TriagensPacienteTab', () => ({ default: () => null }));
vi.mock('@/components/prontuario/TeamEvaluationPanel', () => ({ default: () => null }));
vi.mock('@/lib/printLayout', () => ({ buildInstitutionalCSS: () => '', docHeader: () => '', docMeta: () => '', docFooter: () => '', loadDocumentConfig: async () => ({}) }));
import HistoricoClinico from './HistoricoClinico';
import HistoricoClinicoTimeline from './HistoricoClinicoTimeline';
import HistoricoPacientePanel from './prontuario/HistoricoPacientePanel';
afterEach(() => { cleanup(); vi.restoreAllMocks(); selects.length = 0; });
describe('Históricos de registros preenchidos somente em SOAP', () => {
 it('permite expandir, visualizar e imprimir o SOAP sem queixa principal', async () => {
  render(<HistoricoClinico pacienteId={row.paciente_id} pacienteNome="Paciente do teste" unidades={[]} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Expandir atendimento' }));
  for (const value of ['Conteúdo S', 'Conteúdo O', 'Conteúdo A', 'Conteúdo P']) expect(screen.getByText(value)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /^Visualizar$/ }));
  const viewer = screen.getByRole('dialog');
  for (const value of ['Conteúdo S', 'Conteúdo O', 'Conteúdo A', 'Conteúdo P']) expect(within(viewer).getByText(value)).toBeVisible();
  const write = vi.fn();
  vi.spyOn(window, 'open').mockReturnValue({ document: { write, close: vi.fn() }, focus: vi.fn(), print: vi.fn() } as any);
  fireEvent.click(within(viewer).getByRole('button', { name: /^Imprimir$/ }));
  await vi.waitFor(() => expect(write).toHaveBeenCalled());
  for (const value of ['Conteúdo S', 'Conteúdo O', 'Conteúdo A', 'Conteúdo P']) expect(write.mock.calls[0][0]).toContain(value);
  expect(selects[0]).toContain('soap_plano');
 });
 it('mostra os quatro campos na linha do tempo', async () => {
  render(<HistoricoClinicoTimeline pacienteId={row.paciente_id} unidades={[]} />);
  fireEvent.click(await screen.findByRole('button', { name: /^Expandir$/ }));
  for (const value of ['Conteúdo S', 'Conteúdo O', 'Conteúdo A', 'Conteúdo P']) expect(screen.getByText(value)).toBeVisible();
  expect(selects[0]).toContain('soap_subjetivo');
 });
 it('mostra resumo SOAP no painel lateral antes de abrir detalhes', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><HistoricoPacientePanel pacienteId={row.paciente_id} paciente={{ nome: 'Paciente do teste' }} unidadeId={row.unidade_id} /></QueryClientProvider>);
  expect(await screen.findByText(/S — Subjetivo:/)).toHaveTextContent('Conteúdo P');
  expect(screen.queryByText('Sem queixa registrada')).not.toBeInTheDocument();
  expect(selects[0]).toContain('soap_plano');
  client.clear();
 });
});
