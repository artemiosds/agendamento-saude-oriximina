import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requeueConcludedCycle } from './treatmentAbandonmentQueue';
const fixture = vi.hoisted(() => ({
  rpc: vi.fn(), insert: vi.fn(), active: [] as any[], existing: null as any, auditError: null as any,
  stored: { id: 'cycle', patient_id: 'patient', professional_id: 'prof', unit_id: 'unit', status: 'finalizado' },
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  rpc: fixture.rpc,
  from: (table: string) => ({
    select: (columns: string) => {
      const query = { eq: () => query, in: () => query, order: () => query,
        limit: async () => ({ data: columns === 'posicao' ? [{ posicao: 10 }] : fixture.active, error: null }),
        maybeSingle: async () => ({ data: table === 'treatment_cycles' ? fixture.stored : table === 'pacientes' ? { id: 'patient', nome: 'Paciente' } : table === 'funcionarios' ? { id: 'prof', profissao: 'Fisioterapeuta', custom_data: { cbo_codigo: '223605' } } : fixture.existing, error: null }),
      }; return query;
    },
    insert: async (row: unknown) => { fixture.insert(table, row); return { error: table === 'action_logs' ? fixture.auditError : null }; },
  }),
} }));
const cycle = { id: 'cycle', patient_id: 'patient', professional_id: 'prof', unit_id: 'unit', treatment_type: 'Fisioterapia' };
beforeEach(() => { vi.clearAllMocks(); fixture.active = []; fixture.existing = null; fixture.auditError = null; fixture.stored.status = 'finalizado'; fixture.rpc.mockResolvedValue({ data: { id: 'prof', role: 'profissional', nome: 'Profissional' }, error: null }); });
describe('continuidade pós-alta', () => {
  it('mantém especialidade, CBO e fim da fila, sem alterar carência nem criar novo ciclo', async () => {
    await requeueConcludedCycle(cycle, 'Novo ciclo indicado');
    expect(fixture.insert).toHaveBeenCalledWith('fila_espera', expect.objectContaining({ id: 'continuidade_cycle', especialidade_destino: 'Fisioterapia', unidade_id: 'unit', posicao: 11, custom_data: expect.objectContaining({ cbo_destino: '223605', origem_fluxo: 'continuidade_pos_alta' }) }));
    expect(fixture.insert).toHaveBeenCalledWith('action_logs', expect.objectContaining({ detalhes: expect.objectContaining({ motivo_alteracao: 'Novo ciclo indicado' }) }));
    expect(fixture.insert.mock.calls.every(([table]) => ['fila_espera', 'action_logs'].includes(table))).toBe(true);
    expect(fixture.rpc).toHaveBeenCalledTimes(1);
  });
  it('exige justificativa antes de consultar ou alterar dados', async () => {
    await expect(requeueConcludedCycle(cycle, '  ')).rejects.toThrow('justificativa');
    expect(fixture.rpc).not.toHaveBeenCalled(); expect(fixture.insert).not.toHaveBeenCalled();
  });
  it('não permite outro profissional encaminhar o ciclo', async () => {
    fixture.rpc.mockResolvedValue({ data: { id: 'other', role: 'profissional' }, error: null });
    await expect(requeueConcludedCycle(cycle, 'Indicação')).rejects.toThrow('titular');
    expect(fixture.insert).not.toHaveBeenCalled();
  });
  it('não encaminha um ciclo ainda ativo', async () => {
    fixture.stored.status = 'em_andamento';
    await expect(requeueConcludedCycle(cycle, 'Indicação')).rejects.toThrow('conclusão');
    expect(fixture.insert).not.toHaveBeenCalled();
  });
  it('não duplica paciente já aguardando na mesma especialidade', async () => {
    fixture.active = [{ id: 'another' }];
    await expect(requeueConcludedCycle(cycle, 'Indicação')).rejects.toThrow('já está na fila');
    expect(fixture.insert).not.toHaveBeenCalled();
  });
  it('repetir encaminhamento confirmado não cria outra entrada', async () => {
    fixture.existing = { id: 'continuidade_cycle', paciente_id: 'patient', unidade_id: 'unit', custom_data: { ciclo_id: 'cycle' } };
    await requeueConcludedCycle(cycle, 'Indicação');
    expect(fixture.insert).not.toHaveBeenCalled();
  });
  it('não inclui na fila se a auditoria da justificativa falhar', async () => {
    fixture.auditError = { code: 'denied' };
    await expect(requeueConcludedCycle(cycle, 'Indicação')).rejects.toThrow('justificativa');
    expect(fixture.insert).not.toHaveBeenCalledWith('fila_espera', expect.anything());
  });
});
