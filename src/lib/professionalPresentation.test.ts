import { describe, expect, it } from 'vitest';
import { professionalCbo, professionalDescription, professionalLabel, professionalOccupation, professionalSearchText, professionalCommandFilter } from './professionalPresentation';

describe('identificação profissional sem alterar regras ou cadastro', () => {
  const source = Object.freeze({
    id: 'opaque-id', nome: 'PROFISSIONAL FICTÍCIO COM NOME COMPLETO',
    profissao: 'Médico', tipoConselho: 'CRM', numeroConselho: '123', ufConselho: 'PA',
    customData: Object.freeze({ cbo_codigo: '225285', cbo_descricao: 'MÉDICO UROLOGISTA', cns: 'privado', observacoes_internas: 'privado' }),
  });
  it('usa descrição e código cadastrados com o conselho, mantendo profissão e ID originais', () => {
    expect(professionalDescription(source)).toBe('MÉDICO UROLOGISTA · CBO 225285 · CRM 123/PA');
    expect(professionalLabel(source)).toContain(source.nome);
    expect(source.profissao).toBe('Médico'); expect(source.id).toBe('opaque-id');
    expect(professionalLabel(source)).not.toContain('privado');
  });
  it('aceita dados do contexto, linha do banco e resposta pública sem consultas extras', () => {
    const raw = { nome: source.nome, profissao: 'Médico', custom_data: source.customData };
    const publicData = { nome: source.nome, profissao: 'Médico', cbo_codigo: '225285', cbo_descricao: 'MÉDICO UROLOGISTA' };
    expect(professionalCbo(raw)).toEqual(professionalCbo(publicData));
    expect(professionalDescription(raw)).toBe(professionalDescription(publicData));
  });
  it('mantém a profissão/cargo disponíveis quando não há descrição de CBO', () => {
    expect(professionalDescription({ profissao: 'Fisioterapia', customData: { cbo_codigo: '223605' } })).toBe('Fisioterapia · CBO 223605');
    expect(professionalOccupation({ cargo: 'Enfermeiro' })).toBe('Enfermeiro');
    expect(professionalDescription({ nome: 'Fictício' })).toBe('');
  });
  it('não inventa ocupações a partir de um código isolado ou de metadados inválidos', () => {
    expect(professionalDescription({ profissao: 'Médico', cbo_codigo: '225285' })).toBe('Médico · CBO 225285');
    expect(professionalCbo({ customData: { cbo_codigo: {}, cbo_descricao: [] } })).toEqual({ code: '', description: '' });
  });
  it('busca por nome, ocupação, profissão, código e conselho com ou sem acentos', () => {
    const keywords = [professionalSearchText(source)];
    for (const search of ['ficticio', 'urologista', 'medico', '225285', 'CRM 123']) {
      expect(professionalCommandFilter('opaque-id', search, keywords)).toBe(1);
    }
    expect(professionalCommandFilter('opaque-id', 'ocupação inexistente', keywords)).toBe(0);
  });
  it('permite apresentação pública sem identificação do conselho', () => {
    expect(professionalDescription(source, false)).toBe('MÉDICO UROLOGISTA · CBO 225285');
  });
});
