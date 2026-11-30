import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DynamicProntuarioFields from './DynamicProntuarioFields';
import type { ProntuarioField } from '@/hooks/useProntuarioStructure';

const field = (key: string, obrigatorio = false): ProntuarioField => ({
  id: key, key, label: key, tipo: 'textarea', obrigatorio,
  habilitado: true, order: 1, tiposProntuario: ['retorno'], isBuiltin: false,
});

describe('dynamic clinical fields', () => {
  it('folds only known empty optional complements and preserves custom fields, allergies and required data', () => {
    render(<DynamicProntuarioFields
      fields={[field('evolucao_clinica'), field('anamnese', true), field('alergias'), field('custom_evolucao')]}
      values={{}} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /evolucao_clinica/ })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expect(screen.getAllByRole('textbox', { hidden: true })).toHaveLength(4);
  });

  it('keeps restored clinical content and validation errors visible', () => {
    render(<DynamicProntuarioFields fields={[field('evolucao_clinica'), field('anamnese')]}
      values={{ evolucao_clinica: 'Evolução salva do paciente' }}
      errors={{ anamnese: 'Revisar registro' }} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('Evolução salva do paciente')).toBeVisible();
    expect(screen.getByText('Revisar registro')).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
