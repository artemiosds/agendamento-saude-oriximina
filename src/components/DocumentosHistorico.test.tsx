import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DocumentosHistorico from './DocumentosHistorico';

const db = vi.hoisted(() => ({ docs: [] as any[], update: vi.fn(), read: vi.fn(), print: vi.fn(), signature: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { nome: 'Profissional fictício' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({
  select: () => ({ eq: () => ({ order: async () => { db.read(); return { data: db.docs, error: null }; } }) }),
  update: (payload: any) => ({ eq: async (key: string, id: string) => { db.update(payload, key, id); return { error: null }; } }),
}) } }));
vi.mock('@/lib/printLayout', () => ({ openPrintDocument: db.print }));
vi.mock('@/services/autentiqueService', () => ({ autentiqueService: { statusDocumento: db.signature } }));
const document = (patch: Record<string, any> = {}) => ({
  id: 'doc-1', tipo_documento: 'Laudo Clínico', profissional_nome: 'Profissional fictício com nome completo extenso',
  status: 'rascunho', created_at: '2026-11-30T12:00:00Z', paciente_nome: 'Paciente fictício',
  conteudo_html: '<p>Conteúdo do documento</p><script>window.untrusted = true</script>', campos_formulario: {}, ...patch,
});
beforeEach(() => {
  db.docs = [document()]; db.update.mockReset(); db.read.mockReset(); db.print.mockReset();
  db.signature.mockReset().mockResolvedValue({ data: { success: true } });
});
afterEach(cleanup);
describe('documentos na lateral do prontuário', () => {
  it('usa cartões com nome completo, data, status e ações; mantém a tabela como padrão nas outras páginas', async () => {
    const view = render(<DocumentosHistorico pacienteId="patient" pacienteNome="Paciente fictício" layout="cards" />);
    const list = await screen.findByRole('list', { name: 'Documentos gerados' });
    const card = within(list).getByRole('listitem');
    expect(screen.queryByRole('table')).toBeNull();
    expect(within(card).getByText(db.docs[0].profissional_nome)).toBeInTheDocument();
    expect(within(card).getByText('30/11/2026')).toBeInTheDocument();
    expect(within(card).getByText('rascunho')).toBeInTheDocument();
    for (const name of ['Visualizar', 'Imprimir', 'Cancelar']) expect(within(card).getByRole('button', { name })).toBeEnabled();
    view.rerender(<DocumentosHistorico pacienteId="patient" pacienteNome="Paciente fictício" />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Ações' })).toBeInTheDocument();
    expect(db.read).toHaveBeenCalledTimes(1);
  });

  it('preserva a visualização sanitizada e a impressão sem gravar o documento', async () => {
    render(<DocumentosHistorico pacienteId="patient" pacienteNome="Paciente fictício" layout="cards" />);
    const list = await screen.findByRole('list', { name: 'Documentos gerados' });
    fireEvent.click(within(list).getByRole('button', { name: 'Visualizar' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Conteúdo do documento')).toBeInTheDocument();
    expect(dialog.querySelector('script')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Imprimir' }));
    expect(db.print).toHaveBeenCalledWith('Laudo Clínico', db.docs[0].conteudo_html, { Paciente: 'Paciente fictício', Status: 'rascunho' });
    expect(db.update).not.toHaveBeenCalled();
  });

  it('mantém o motivo e a confirmação obrigatórios para cancelar', async () => {
    render(<DocumentosHistorico pacienteId="patient" pacienteNome="Paciente fictício" layout="cards" />);
    const list = await screen.findByRole('list', { name: 'Documentos gerados' });
    fireEvent.click(within(list).getByRole('button', { name: 'Cancelar' }));
    const dialog = screen.getByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Confirmar cancelamento' });
    expect(confirm).toBeDisabled(); expect(db.update).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByPlaceholderText('Informe o motivo...'), { target: { value: 'Revisão do documento fictício' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(db.update).toHaveBeenCalledTimes(1));
    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelado', motivo_cancelamento: 'Revisão do documento fictício', cancelado_por: 'Profissional fictício' }), 'id', 'doc-1');
  });

  it('mantém a assinatura externa e o PDF assinado acessíveis no cartão', async () => {
    db.docs = [document({ status: 'assinado', campos_formulario: { autentique: { document_id: 'external', status: 'signed', signed_url: 'https://example.com/document.pdf' } } })];
    render(<DocumentosHistorico pacienteId="patient" pacienteNome="Paciente fictício" layout="cards" />);
    const list = await screen.findByRole('list', { name: 'Documentos gerados' });
    expect(within(list).getByText('Assinado (Autentique)')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: 'PDF assinado' })).toHaveAttribute('href', 'https://example.com/document.pdf');
    fireEvent.click(within(list).getByRole('button', { name: 'Atualizar assinatura' }));
    await waitFor(() => expect(db.signature).toHaveBeenCalledWith('external', 'doc-1'));
    expect(db.update).not.toHaveBeenCalled();
  });

  it('não oferece novo cancelamento para documentos já cancelados', async () => {
    db.docs = [document({ status: 'cancelado' })];
    render(<DocumentosHistorico pacienteId="patient" pacienteNome="Paciente fictício" layout="cards" />);
    const list = await screen.findByRole('list', { name: 'Documentos gerados' });
    expect(within(list).queryByRole('button', { name: 'Cancelar' })).toBeNull();
    expect(within(list).getByRole('button', { name: 'Visualizar' })).toBeEnabled();
    expect(within(list).getByRole('button', { name: 'Imprimir' })).toBeEnabled();
  });
});
