import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProfessionalPicker from './ProfessionalPicker';
import ProfissaoCboSelect, { buildProfissaoOptions } from './fila/ProfissaoCboSelect';

const fullName = 'PROFISSIONAL FICTÍCIO COM NOME COMPLETO EXTENSO';
const professionals = [
  { id: 'professional-original-id', nome: fullName, profissao: 'Médico', customData: { cbo_codigo: '225285', cbo_descricao: 'MÉDICO UROLOGISTA' } },
  { id: 'other-id', nome: 'OUTRO PROFISSIONAL FICTÍCIO', profissao: 'Médico', customData: { cbo_codigo: '225999', cbo_descricao: 'OUTRA OCUPAÇÃO DE TESTE' } },
];
const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
});
afterEach(() => {
  cleanup(); vi.unstubAllGlobals();
  if (originalScroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScroll);
  else delete (HTMLElement.prototype as any).scrollIntoView;
});

describe('seleção completa com os mesmos valores do sistema', () => {
  it('busca pela ocupação e seleciona o ID original sem cortar o nome ou gravar o rótulo', async () => {
    const change = vi.fn();
    function Form() {
      const [value, setValue] = useState('');
      return <ProfessionalPicker professionals={professionals} value={value}
        onValueChange={id => { change(id); setValue(id); }} />;
    }
    render(<Form />);
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.change(screen.getByPlaceholderText('Buscar nome, ocupação, CBO ou conselho…'), { target: { value: 'urologista' } });
    const option = await screen.findByRole('option', { name: /PROFISSIONAL FICTÍCIO COM NOME COMPLETO EXTENSO/ });
    await waitFor(() => expect(screen.queryByRole('option', { name: /OUTRO PROFISSIONAL FICTÍCIO/ })).toBeNull());
    fireEvent.click(option);
    expect(change).toHaveBeenCalledWith('professional-original-id');
    expect(screen.getByRole('combobox')).toHaveTextContent(fullName);
    expect(screen.getByRole('combobox')).toHaveTextContent('MÉDICO UROLOGISTA · CBO 225285');
  });
  it('preserva a opção de qualquer profissional e sua chave none', async () => {
    const change = vi.fn();
    render(<ProfessionalPicker professionals={professionals} value="" onValueChange={change} emptyValue="none" emptyLabel="Qualquer profissional" />);
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(await screen.findByRole('option', { name: 'Qualquer profissional' }));
    expect(change).toHaveBeenCalledWith('none');
  });
  it('na fila mostra a ocupação, mas devolve profissão e CBO separados como antes', async () => {
    const professionChange = vi.fn(), cboChange = vi.fn();
    render(<ProfissaoCboSelect profissionais={professionals} value="" onChange={professionChange} onCboChange={cboChange} />);
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.change(screen.getByPlaceholderText('Buscar profissão, ocupação ou CBO…'), { target: { value: '225285' } });
    fireEvent.click(await screen.findByRole('option', { name: 'MÉDICO UROLOGISTA • CBO 225285' }));
    expect(professionChange).toHaveBeenCalledWith('Médico');
    expect(cboChange).toHaveBeenCalledWith('225285');
    const options = buildProfissaoOptions(professionals);
    expect(options.map(option => option.value)).toEqual(['Médico', 'Médico']);
    expect(options.map(option => option.cboCodigo)).toEqual(['225285', '225999']);
  });
  it('não permite abrir um seletor bloqueado', async () => {
    render(<ProfessionalPicker professionals={professionals} value="" onValueChange={vi.fn()} disabled />);
    expect(screen.getByRole('combobox')).toBeDisabled();
    fireEvent.click(screen.getByRole('combobox'));
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
  });
});
