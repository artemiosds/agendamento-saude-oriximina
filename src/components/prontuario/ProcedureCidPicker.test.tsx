import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ProcedureCidPicker from './ProcedureCidPicker';

const options = [{ codigo: 'G800', descricao: 'Paralisia cerebral quadriplágica espástica' }, { codigo: 'R262', descricao: 'Dificuldade para andar' }];
afterEach(cleanup);
describe('Busca restrita de CID no procedimento', () => {
  it('não oferece F84 na busca nem mistura catálogo geral com os sugeridos', () => {
    const change = vi.fn();
    render(<ProcedureCidPicker options={options} selected={[]} onChange={change} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'F84' } });
    expect(screen.getByText('Nenhum CID relacionado a este procedimento corresponde à busca.')).toBeInTheDocument();
    expect(screen.queryByText('Outros resultados')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
  });
  it('filtra por descrição e código pontuado, seleciona somente o vínculo e usa contraste explícito', () => {
    const change = vi.fn();
    render(<ProcedureCidPicker options={options} selected={[]} onChange={change} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'G80.0' } });
    const button = screen.getByRole('button', { name: /G800/ });
    expect(button.className).toContain('text-slate-900');
    fireEvent.click(button);
    expect(change).toHaveBeenCalledWith(['G800']);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'andar' } });
    expect(screen.getByRole('button', { name: /R262/ })).toBeInTheDocument();
  });
  it('preserva o CID antigo incompatível e só o retira após clique explícito', () => {
    const selected = ['F840', 'G800']; const change = vi.fn();
    render(<ProcedureCidPicker options={options} selected={selected} onChange={change} />);
    expect(screen.getByRole('note')).toHaveTextContent('F840');
    expect(change).not.toHaveBeenCalled();
    expect(selected).toEqual(['F840', 'G800']);
    fireEvent.click(screen.getByRole('button', { name: 'Retirar CID F840 da seleção' }));
    expect(change).toHaveBeenCalledWith(['G800']);
  });
  it('não apaga seleção quando a consulta falha ou não há lista restritiva', () => {
    const change = vi.fn();
    const { rerender } = render(<ProcedureCidPicker lookupUnavailable selected={['F840']} onChange={change} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/CIDs registrados/)).toHaveTextContent('F840');
    rerender(<ProcedureCidPicker options={[]} selected={['F840']} onChange={change} />);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(screen.getByText(/CIDs registrados/)).toHaveTextContent('F840');
    expect(change).not.toHaveBeenCalled();
  });
});


describe('campo manual condicionado ao catálogo', () => {
 it('permite inclusão manual na indisponibilidade, mantendo a lista restritiva quando disponível', () => {
  const manual=vi.fn();const props={selected:[],onChange:vi.fn(),onAddManual:manual};
  const {rerender}=render(<ProcedureCidPicker {...props} options={options} />);
  expect(screen.queryByText('Adicionar CID informado')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'Z000'}});
  expect(screen.queryByText('Adicionar CID informado')).not.toBeInTheDocument();
  rerender(<ProcedureCidPicker {...props} lookupUnavailable />);
  expect(screen.getByText('Adicionar CID informado')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  rerender(<ProcedureCidPicker {...props} options={[]} />);
  expect(screen.getByText('Adicionar CID informado')).toBeInTheDocument();
 });
 it('aceita digitação se a consulta local falhar, preserva seleção e não envia formulário', async () => {
  const manual=vi.fn().mockResolvedValue(undefined),change=vi.fn(),submit=vi.fn(e=>e.preventDefault());
  render(<form onSubmit={submit}><ProcedureCidPicker lookupUnavailable selected={['F840']} onChange={change} onAddManual={manual}/></form>);
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'Z00.0'}});
  fireEvent.keyDown(screen.getByRole('textbox'),{key:'Enter'});
  await waitFor(()=>expect(manual).toHaveBeenCalledWith('Z00.0'));
  expect(screen.getByText(/CIDs registrados/)).toHaveTextContent('F840');
  expect(change).not.toHaveBeenCalled();expect(submit).not.toHaveBeenCalled();
 });
 it('confirma o código digitado e não submete o formulário com Enter', async () => {
  const manual=vi.fn().mockResolvedValue(undefined),submit=vi.fn(e=>e.preventDefault());
  render(<form onSubmit={submit}><ProcedureCidPicker options={[]} selected={[]} onChange={vi.fn()} onAddManual={manual}/></form>);
  expect(screen.getByRole('textbox', { name: 'Digitar CID manualmente' })).toHaveFocus();
  expect(screen.getByText('Este procedimento não possui lista restritiva cadastrada. Digite o código CID-10 desejado.')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'Z000'}});
  fireEvent.keyDown(screen.getByRole('textbox'),{key:'Enter'});
  await waitFor(()=>expect(manual).toHaveBeenCalledWith('Z000'));
  expect(submit).not.toHaveBeenCalled();
  await waitFor(()=>expect(screen.getByRole('textbox')).toHaveValue(''));
 });
 it('mantém o código digitado e informa erro quando ele não existe', async () => {
  const manual=vi.fn().mockRejectedValue(new Error('CID não encontrado'));
  render(<ProcedureCidPicker options={[]} selected={[]} onChange={vi.fn()} onAddManual={manual}/>);
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'Z999'}});
  fireEvent.click(screen.getByText('Adicionar CID informado'));
  expect(await screen.findByRole('alert')).toHaveTextContent('CID não encontrado');
  expect(screen.getByRole('textbox')).toHaveValue('Z999');
 });
});

it('monta 15 CIDs por lote, permite os demais e preserva seleções fora do lote', () => {
  const many = Array.from({length: 40}, (_, i) => ({codigo: `A${String(i).padStart(3, '0')}`, descricao: `Diagnóstico ${i}`}));
  const change = vi.fn();
  const view = render(<ProcedureCidPicker options={many} selected={['A039']} onChange={change} />);
  expect(screen.getAllByRole('button', {pressed: false})).toHaveLength(15);
  expect(screen.getByText(/CIDs registrados:/)).toHaveTextContent('A039');
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', {name: /Ver mais CIDs/}));
  expect(screen.getAllByRole('button', {pressed: false})).toHaveLength(30);
  fireEvent.change(screen.getByRole('textbox'), {target: {value: 'A039'}});
  fireEvent.click(screen.getByRole('button', {name: /A039/, pressed: true}));
  expect(change).toHaveBeenCalledWith([]);
  fireEvent.change(screen.getByRole('textbox'), {target: {value: ''}});
  expect(screen.getAllByRole('button', {pressed: false})).toHaveLength(15);
  view.rerender(<ProcedureCidPicker options={many.slice(0, 20)} selected={['A039']} onChange={change} />);
  expect(screen.getAllByRole('button', {pressed: false})).toHaveLength(15);
  expect(screen.getByRole('note')).toHaveTextContent('A039');
});
