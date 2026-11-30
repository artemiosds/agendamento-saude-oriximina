import { describe, expect, it } from 'vitest';
import { canManagePortalPatient, portalEmail, portalAccountExclusive, portalCanInvite, portalFirstAccessIdentity, portalCredentialRedirect, PORTAL_DEFAULT_CREDENTIAL_REDIRECT, portalCreationFailure } from '../../supabase/functions/_shared/portal-credentials';
describe('falhas na criação de acesso', () => {
  it('reserva conflito 409 para códigos de conta existente', () => {
    for (const code of ['email_exists', 'user_already_exists']) {
      expect(portalCreationFailure({ code, status: 422 })).toMatchObject({ status: 409, code: 'portal_email_conflict' });
    }
  });
  it('não confunde falha de serviço ou resposta ausente com conta duplicada', () => {
    for (const error of [null, { code: 'unexpected_failure', status: 500 }, { status: 422 }]) {
      expect(portalCreationFailure(error)).toMatchObject({ status: 503, code: 'portal_creation_unavailable' });
    }
  });
  it('distingue senha fraca de conflito de titularidade', () => {
    expect(portalCreationFailure({ code: 'weak_password' })).toMatchObject({ status: 400, code: 'portal_weak_password' });
  });
  it('distingue e-mail inválido de conta existente', () => {
    expect(portalCreationFailure({ code: 'email_address_invalid' })).toMatchObject({ status: 400, code: 'portal_invalid_email' });
  });
});
describe('credenciais do portal', () => {
  const master = { role: 'master', usuario: 'master.local', unidade_id: 'u1', ativo: true };
  it('restringe Master local à unidade e nega vínculos ausentes', () => {
    expect(canManagePortalPatient(master, { unidade_id: 'u1' })).toBe(true);
    for (const unidade_id of ['u2', '', null, undefined]) expect(canManagePortalPatient(master, { unidade_id })).toBe(false);
    expect(canManagePortalPatient({ ...master, unidade_id: null }, { unidade_id: 'u1' })).toBe(false);
  });
  it('só permite Master Global ativo em toda a rede', () => {
    const global = { ...master, usuario: 'admin.sms', unidade_id: null };
    expect(canManagePortalPatient(global, { unidade_id: null })).toBe(true);
    expect(canManagePortalPatient({ ...global, ativo: false }, { unidade_id: 'u1' })).toBe(false);
    expect(canManagePortalPatient({ ...global, role: 'recepcao' }, { unidade_id: 'u1' })).toBe(false);
  });
  it('rejeita contas compartilhadas e vínculos de profissionais', () => {
    expect(portalAccountExclusive(['p1'], 'p1', 0, 0)).toBe(true);
    expect(portalAccountExclusive(['p1','p2'], 'p1', 0, 0)).toBe(false);
    expect(portalAccountExclusive(['p2'], 'p1', 0, 0)).toBe(false);
    expect(portalAccountExclusive([], 'p1', 0, 0)).toBe(false);
    expect(portalAccountExclusive(['p1'], 'p1', 1, 0)).toBe(false);
    expect(portalAccountExclusive(['p1'], 'p1', 0, 1)).toBe(false);
  });
  it('normaliza somente e-mail válido', () => {
    expect(portalEmail('  TESTE@exemplo.com ')).toBe('teste@exemplo.com');
    for (const value of ['',null,123,'sem-email','a@b','a b@exemplo.com']) expect(portalEmail(value)).toBeNull();
  });
  it('respeita bloqueios, configuração inválida e padrão legado', () => {
    expect(portalCanInvite(null, 'p1')).toBe(true);
    expect(portalCanInvite({}, 'p1')).toBe(true);
    expect(portalCanInvite({ permitirPortal: false }, 'p1')).toBe(false);
    expect(portalCanInvite({ permitirPortal: 'true' }, 'p1')).toBe(false);
    expect(portalCanInvite({ pacientesBloqueados: ['p1'] }, 'p1')).toBe(false);
    expect(portalCanInvite({ pacientesBloqueados: ['p2'] }, 'p1')).toBe(true);
    expect(portalCanInvite({ pacientesBloqueados: 'p1' }, 'p1')).toBe(false);
    expect(portalCanInvite([], 'p1')).toBe(false);
  });
});

describe('primeiro acesso público', () => {
  it('normaliza CPF formatado e preserva a compatibilidade com fichas legadas', () => {
    expect(portalFirstAccessIdentity('123.456.789-01','2000-02-29')).toEqual({cpf:'12345678901',birth:'2000-02-29'});
    expect(portalFirstAccessIdentity('12345678901','1990-01-01')).not.toBeNull();
  });
  it('rejeita CPF malformado e datas inválidas ou futuras', () => {
    for (const cpf of ['123','abc12345678901',null,12345678901]) expect(portalFirstAccessIdentity(cpf,'1990-01-01')).toBeNull();
    for (const birth of ['2001-02-29','2020-13-01','9999-01-01','01/01/1990',null]) expect(portalFirstAccessIdentity('12345678901',birth)).toBeNull();
  });
  it('usa domínio público oficial e aceita somente redirect HTTPS de credencial configurado', () => {
    expect(portalCredentialRedirect()).toBe(PORTAL_DEFAULT_CREDENTIAL_REDIRECT);
    expect(portalCredentialRedirect('https://example.com/portal?credencial=1')).toBe('https://example.com/portal?credencial=1');
    for (const url of ['http://example.com/portal?credencial=1','https://example.com/other?credencial=1','https://example.com/portal','https://example.com/portal?credencial=1&next=x','https://example.com/portal?credencial=1#x','https://user@example.com/portal?credencial=1','invalid']) expect(portalCredentialRedirect(url)).toBeNull();
  });
});

import { portalCpfLoginEmail, portalPasswordValid, portalCpfLocked } from '../../supabase/functions/_shared/portal-credentials';
describe('CPF + data de nascimento no primeiro acesso', () => {
  it('gera identidade de login só para CPF de 11 dígitos', () => {
    expect(portalCpfLoginEmail('12345678901')).toBe('cpf12345678901@portal-cpf.sms-oriximina.invalid');
    expect(portalCpfLoginEmail('123.456.789-01')).toBeNull();
  });
  it('exige senha com 8+ caracteres, letras e números', () => {
    expect(portalPasswordValid('abc12345')).toBe(true);
    expect(portalPasswordValid('abcdefgh')).toBe(false);
    expect(portalPasswordValid('1234567')).toBe(false);
  });
  it('bloqueia após 5 tentativas falhas', () => {
    expect(portalCpfLocked(4)).toBe(false);
    expect(portalCpfLocked(5)).toBe(true);
  });
});

import { isPortalPatientId, portalCpfDigits, portalCpfIdentityEmail, portalAccountEmailMatches } from '../../supabase/functions/_shared/portal-credentials';
describe('gestão assistida por CPF', () => {
  it('aceita ID textual legado sem permitir expressões de filtro', () => {
    expect(isPortalPatientId('p1770000000000')).toBe(true);
    expect(isPortalPatientId('legacy-patient_123456')).toBe(true);
    for (const value of ['', 'a,b', 'a)', 'a b', 'a"', null, 'x'.repeat(81)]) expect(isPortalPatientId(value)).toBe(false);
  });
  it('reconhece CPF válido e rejeita CPF incompleto ou inválido', () => {
    expect(portalCpfDigits('529.982.247-25')).toBe('52998224725');
    expect(portalCpfIdentityEmail('52998224725')).toBe(portalCpfLoginEmail('52998224725'));
    for (const value of ['52998224724','00000000000','123',null]) expect(portalCpfDigits(value)).toBeNull();
  });
  it('confere identidade CPF sem alterar e-mail do cadastro', () => {
    const patient = {cpf:'52998224725',email:null};
    expect(portalAccountEmailMatches(patient,portalCpfLoginEmail('52998224725'))).toBe(true);
    expect(portalAccountEmailMatches(patient,portalCpfLoginEmail('12345678901'))).toBe(false);
    expect(portalAccountEmailMatches(patient,'contato@exemplo.com')).toBe(false);
  });
});
