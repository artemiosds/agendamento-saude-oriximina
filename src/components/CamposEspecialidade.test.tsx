import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import CamposEspecialidade from './CamposEspecialidade';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: () => ({ select: () => ({ eq: () => ({
    limit: async () => ({ data: [] }),
    maybeSingle: async () => ({ data: { configuracoes: {} } }),
  }) }) }),
  channel: () => ({ on() { return this; }, subscribe() { return this; } }),
  removeChannel: vi.fn(),
} }));

describe('specialty complement groups', () => {
  beforeAll(() => vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }));
  afterAll(() => vi.unstubAllGlobals());
  it('opens the three nursing complements with one click and reveals restored notes automatically', () => {
    const props = { profissao: 'Enfermagem', tipoProntuario: 'avaliacao' as const, onChange: vi.fn() };
    const { rerender } = render(<CamposEspecialidade {...props} values={{}} />);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /Avaliação complementar/ }));
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    rerender(<CamposEspecialidade {...props} values={{ esp_avaliacao_enf: 'Avaliação recuperada' }} />);
    fireEvent.click(screen.getByRole('button', { name: /Avaliação complementar/ }));
    expect(screen.getByDisplayValue('Avaliação recuperada')).toBeVisible();
  });

  it.each(['fisioterapia', 'fonoaudiologia', 'psicologia', 'nutricao', 'terapia_ocupacional', 'medicina', 'odontologia', 'enfermagem', 'servico_social', 'cirurgia_geral', 'infectologia'])(
    'groups complements of %s for initial assessment, return and session', profissao => {
      const { rerender } = render(<CamposEspecialidade profissao={profissao} tipoProntuario="avaliacao" values={{}} onChange={vi.fn()} />);
      expect(screen.getByRole('button', { name: /Avaliação complementar/ })).toHaveAttribute('aria-expanded', 'false');
      for (const type of ['retorno', 'sessao'] as const) {
        rerender(<CamposEspecialidade profissao={profissao} tipoProntuario={type} values={{}} onChange={vi.fn()} />);
        expect(screen.getByRole('button', { name: /Avaliação complementar/ })).toHaveAttribute('aria-expanded', 'false');
      }
    });

  it.each(['urgencia', 'procedimento'] as const)('keeps existing specialty fields open for %s', type => {
    render(<CamposEspecialidade profissao="Enfermagem" tipoProntuario={type} values={{}} onChange={vi.fn()} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /Avaliação complementar/ })).not.toBeInTheDocument();
  });
});
