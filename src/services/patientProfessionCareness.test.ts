import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { carenessMessage, checkPatientProfessionCareness, createCarenessExceptionAppointment, requestCarenessException } from './patientProfessionCareness';

const fixture = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: fixture.rpc } }));
const scope = { patientId: 'patient', professionalId: 'professional', unitId: 'unit' };
const blocked = { blocked: true, profession: 'Fisioterapia', release_date: '2027-01-10' };
beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('carência pós-alta: consulta e exceção existentes', () => {
  it('consulta exatamente paciente, profissional e unidade, sem recriar as regras do banco', async () => {
    fixture.rpc.mockResolvedValue({ data: { blocked: false, reason: 'mapping_confirmation_required' }, error: null });
    expect((await checkPatientProfessionCareness(scope)).blocked).toBe(false);
    expect(fixture.rpc).toHaveBeenCalledWith('check_patient_profession_careness', {
      p_patient_id: 'patient', p_professional_id: 'professional', p_unit_id: 'unit',
    });
  });
  it('não consulta um escopo incompleto', async () => {
    await expect(checkPatientProfessionCareness({ ...scope, unitId: '' })).rejects.toThrow(/unidade/);
    expect(fixture.rpc).not.toHaveBeenCalled();
  });
  it.each([
    { data: null, error: { message: 'permission denied' } },
    { data: null, error: null },
    { data: {}, error: null },
  ])('interrompe com mensagem amigável quando a resposta não comprova a consulta', async response => {
    fixture.rpc.mockResolvedValue(response);
    await expect(checkPatientProfessionCareness(scope)).rejects.toThrow('Não foi possível verificar a carência pós-alta.');
  });
  it('trata também uma conexão rejeitada sem expor o erro técnico', async () => {
    fixture.rpc.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(checkPatientProfessionCareness(scope)).rejects.toThrow('Não foi possível verificar a carência pós-alta.');
  });
  it('formata a liberação sem deslocamento de fuso horário', () => {
    expect(carenessMessage(blocked)).toBe('Paciente em carência pós-alta para Fisioterapia até 10/01/2027.');
    expect(carenessMessage({ blocked: true })).toContain('esta especialidade');
  });
  it('cancela a exceção sem pedir motivo nem gravar', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const prompt = vi.spyOn(window, 'prompt');
    expect(requestCarenessException(blocked)).toBeNull();
    expect(prompt).not.toHaveBeenCalled();
    expect(fixture.rpc).not.toHaveBeenCalled();
  });
  it('rejeita motivo curto e envia o motivo auditável somente à RPC existente', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(' a ');
    expect(() => requestCarenessException(blocked)).toThrow(/3 caracteres/);
    prompt.mockReturnValue('  Nova prescrição conferida  ');
    const reason = requestCarenessException(blocked)!;
    fixture.rpc.mockResolvedValue({ data: { id: 'ag1', created: true }, error: null });
    await createCarenessExceptionAppointment({ id: 'ag1', unidade_id: 'unit' }, reason);
    expect(fixture.rpc).toHaveBeenCalledWith('create_internal_appointment_with_policy_override', {
      p_payload: { id: 'ag1', unidade_id: 'unit' }, p_override_reason: 'Nova prescrição conferida',
      p_bypass_careness: true, p_capacity_override: false,
    });
  });
  it('não confirma uma exceção recusada pelo banco', async () => {
    fixture.rpc.mockResolvedValue({ data: null, error: { code: '42501' } });
    await expect(createCarenessExceptionAppointment({ id: 'ag1' }, 'Justificativa válida')).rejects.toThrow(/banco não confirmou/);
  });
});
