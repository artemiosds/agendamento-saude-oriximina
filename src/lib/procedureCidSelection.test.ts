import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/services/procedureService', () => ({
  procedureService: { getCidsForProcedure: vi.fn(), getCidByCode: vi.fn() },
}));
import { procedureService } from '@/services/procedureService';
import { loadProcedureCidOptions, partitionProcedureCids, resolveManualProcedureCid, copyPreviousProcedureCids, resolveClinicalProcedureCid } from './procedureCidSelection';

beforeEach(() => vi.clearAllMocks());

describe('CID clínico database-first', () => {
  it('retorna imediatamente os vínculos SIGTAP importados no banco', async () => {
    const rows = [{ codigo: 'G800', descricao: 'Paralisia cerebral' }, { codigo: 'F840', descricao: 'Autismo' }];
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue(rows);
    expect(await loadProcedureCidOptions('03.03.19.001-9', '202612')).toEqual(rows);
    expect(procedureService.getCidsForProcedure).toHaveBeenCalledWith('03.03.19.001-9');
  });

  it('representa ausência de vínculo local por lista vazia sem acionar catálogo externo', async () => {
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([]);
    expect(await loadProcedureCidOptions('0301010048', '202612')).toEqual([]);
    expect(procedureService.getCidByCode).not.toHaveBeenCalled();
  });

  it('propaga falha inesperada da consulta local para tratamento silencioso na tela', async () => {
    vi.mocked(procedureService.getCidsForProcedure).mockRejectedValue(new Error('offline'));
    await expect(loadProcedureCidOptions('0301010048', '202612')).rejects.toThrow('offline');
  });

  it('separa CIDs ao repetir sem modificar o registro de origem', () => {
    const source = ['F840', 'G80.0', 'G800'];
    expect(partitionProcedureCids(source, [{ codigo: 'G800', descricao: '' }])).toEqual({ accepted: ['G800'], rejected: ['F840'] });
    expect(source).toEqual(['F840', 'G80.0', 'G800']);
  });

  it('não trata ausência de lista restritiva como incompatibilidade', () => {
    expect(partitionProcedureCids(['F840'], [])).toEqual({ accepted: ['F840'], rejected: [] });
  });

  it('aceita CID clínico sintaticamente válido quando não há restrição local', async () => {
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([]);
    vi.mocked(procedureService.getCidByCode).mockResolvedValue({ codigo: 'Z000', descricao: 'Exame médico geral' });
    expect(await resolveClinicalProcedureCid('0301010048', '202612', 'z00.0')).toEqual({ codigo: 'Z000', descricao: 'Exame médico geral' });
  });

  it('não bloqueia inclusão clínica quando o CID não consta no dicionário local', async () => {
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([]);
    vi.mocked(procedureService.getCidByCode).mockResolvedValue(null);
    expect(await resolveClinicalProcedureCid('0301010048', '202612', 'Z999')).toEqual({ codigo: 'Z999', descricao: '' });
  });

  it('rejeita CID fora da lista quando existem vínculos restritivos locais', async () => {
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([{ codigo: 'G800', descricao: 'Paralisia cerebral' }]);
    await expect(resolveClinicalProcedureCid('0303190019', '202612', 'F840')).rejects.toThrow('CID F840 não relacionado a este procedimento. Selecione um dos CIDs vinculados.');
  });

  it('aceita CID com máscara quando corresponde a vínculo sem máscara', async () => {
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([{ codigo: 'G800', descricao: 'Paralisia cerebral' }]);
    expect(await resolveClinicalProcedureCid('0303190019', '202612', 'G80.0')).toEqual({ codigo: 'G800', descricao: 'Paralisia cerebral' });
  });

  it('permite entrada manual somente quando não existem vínculos locais', async () => {
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([]);
    vi.mocked(procedureService.getCidByCode).mockResolvedValue({ codigo: 'Z000', descricao: 'Exame médico geral' });
    expect(await resolveManualProcedureCid('0301010048', '202612', 'Z00.0')).toEqual({ codigo: 'Z000', descricao: 'Exame médico geral' });
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([{ codigo: 'G800', descricao: 'Paralisia cerebral' }]);
    await expect(resolveManualProcedureCid('0303190019', '202612', 'F840')).rejects.toThrow('lista restritiva');
  });

  it('preserva CIDs anteriores se a leitura local falhar', async () => {
    vi.mocked(procedureService.getCidsForProcedure).mockRejectedValue(new Error('offline'));
    const source = ['F840'];
    const result = await copyPreviousProcedureCids('0303190019', source, '202612');
    expect(result).toEqual({ id: '0303190019', accepted: source, rejected: [], compatibilityPending: true });
    expect(result.accepted).not.toBe(source);
  });

  it('rejeita texto que não respeita a sintaxe CID-10', async () => {
    await expect(resolveClinicalProcedureCid('0301010048', '202612', 'diagnóstico livre')).rejects.toThrow('código CID-10 válido');
  });
});
