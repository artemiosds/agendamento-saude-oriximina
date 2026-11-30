import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ClinicalOptionalField, { hasClinicalValue } from './ClinicalOptionalField';

describe('clinical optional field presentation', () => {
  it('preserves mounted local input text when collapsed and reopened', () => {
    render(<ClinicalOptionalField label="Voz" value=""><textarea aria-label="Registro de voz" defaultValue="" /></ClinicalOptionalField>);
    const input = screen.getByLabelText('Registro de voz');
    const toggle = screen.getByRole('button', { name: /Voz/ });
    expect(input).not.toBeVisible();
    fireEvent.click(toggle);
    fireEvent.change(input, { target: { value: 'Anotação ainda no buffer' } });
    fireEvent.click(toggle);
    expect(input).not.toBeVisible();
    fireEvent.click(toggle);
    expect(screen.getByLabelText('Registro de voz')).toBe(input);
    expect(input).toHaveValue('Anotação ainda no buffer');
  });

  it.each([
    { value: 'Dado recuperado' }, { value: 0 }, { value: false },
    { value: '', required: true }, { value: '', favorite: true },
    { value: '', error: 'Preencha o campo' }, { value: '', optional: false },
  ])('always exposes protected clinical fields: %j', props => {
    render(<ClinicalOptionalField label="Avaliação" {...props}><input aria-label="Campo clínico" /></ClinicalOptionalField>);
    expect(screen.getByLabelText('Campo clínico')).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('exposes a field when asynchronously restored data arrives without remounting', () => {
    const { rerender } = render(<ClinicalOptionalField label="ADM" value=""><input aria-label="ADM" /></ClinicalOptionalField>);
    const input = screen.getByLabelText('ADM');
    rerender(<ClinicalOptionalField label="ADM" value="90 graus"><input aria-label="ADM" /></ClinicalOptionalField>);
    expect(input).toBeVisible();
    expect(screen.getByLabelText('ADM')).toBe(input);
  });

  it('recognizes empty and explicitly recorded values', () => {
    expect(hasClinicalValue({ a: '', b: [] })).toBe(false);
    expect(hasClinicalValue({ a: [0] })).toBe(true);
    expect(hasClinicalValue('  ')).toBe(false);
  });
});
