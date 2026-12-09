import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/services/procedureService', () => ({
  procedureService: { getCidsForProcedure: vi.fn(), getCidByCode: vi.fn() },
}));
import { procedureService } from '@/services/procedureService';
import {
  loadProcedureCidOptions, partitionProcedureCids, copyPreviousProcedureCids, resolveClinicalProcedureCid,
} from './procedureCidSelection';

const linked = [{ codigo: 'G800', descricao: 'Paralisia cerebral' }, { codigo: 'R262', descricao: 'Dificuldade para andar' }];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue([]);
  vi.mocked(procedureService.getCidByCode).mockResolvedValue(null);
});

describe('seleção clínica de CID na base importada', () => {
  it('retorna todos os vínculos locais e carrega procedimento sem vínculos sem consultar a internet externa', async () => {
    const external = vi.fn().mockRejectedValue(new Error('HTTP 403'));
    vi.stubGlobal('fetch', external);
    try {
      vi.mocked(procedureService.getCidsForProcedure).mockResolvedValueOnce(linked);
      expect(await loadProcedureCidOptions('03.03.19.001-9', '202612')).toEqual(linked);
      expect(await loadProcedureCidOptions('0301010048', '202612')).toEqual([]);
      expect(external).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  it('aceita código da lista restritiva e rejeita código de fora com mensagem clínica', async () => {
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue(linked);
    expect(await resolveClinicalProcedureCid('0303190019', '202612', 'G80.0')).toEqual(linked[0]);
    await expect(resolveClinicalProcedureCid('0303190019', '202612', 'F840'))
      .rejects.toThrow('CID F840 não relacionado a este procedimento. Selecione um dos CIDs vinculados.');
    expect(procedureService.getCidByCode).not.toHaveBeenCalled();
  });

  it('permite CID manual sem lista e busca a descrição na base local', async () => {
    vi.mocked(procedureService.getCidByCode).mockResolvedValueOnce({ codigo: 'Z000', descricao: 'Exame médico geral' });
    expect(await resolveClinicalProcedureCid('0301010048', '202612', ' z00.0 '))
      .toEqual({ codigo: 'Z000', descricao: 'Exame médico geral' });
    expect(procedureService.getCidByCode).toHaveBeenCalledWith('Z000');
    expect(await resolveClinicalProcedureCid('0301010048', '202612', 'Z001'))
      .toEqual({ codigo: 'Z001', descricao: '' });
  });

  it('valida o formato antes de consultar a base', async () => {
    await expect(resolveClinicalProcedureCid('0301010048', '202612', 'texto livre')).rejects.toThrow('código CID-10 válido');
    expect(procedureService.getCidsForProcedure).not.toHaveBeenCalled();
  });

  it('preserva o atendimento se a base local estiver indisponível', async () => {
    vi.mocked(procedureService.getCidsForProcedure).mockRejectedValue(new Error('Falha de rede'));
    vi.mocked(procedureService.getCidByCode).mockRejectedValue(new Error('Falha de rede'));
    expect(await resolveClinicalProcedureCid('0301010048', '202612', 'Z00.0'))
      .toEqual({ codigo: 'Z000', descricao: '' });
    const original = ['Z00.0'];
    expect(await copyPreviousProcedureCids('0301010048', original, '202612'))
      .toEqual({ id: '0301010048', accepted: original, rejected: [], compatibilityPending: true });
  });

  it('reutiliza a lista local ao repetir, sem alterar CIDs da origem', async () => {
    const source = ['F840', 'G80.0', 'G800'];
    vi.mocked(procedureService.getCidsForProcedure).mockResolvedValue(linked);
    expect(await copyPreviousProcedureCids('03.03.19.001-9', source, '202612'))
      .toMatchObject({ accepted: ['G800'], rejected: ['F840'], compatibilityPending: false });
    expect(source).toEqual(['F840', 'G80.0', 'G800']);
    expect(partitionProcedureCids(source, []).accepted).toEqual(['F840', 'G800']);
  });
});
