/** Pure authorization and validation helpers for portal account operations. */
/** Classify Auth failures by stable codes, never by messages containing account details. */
export function portalCreationFailure(error: { code?: string; status?: number } | null | undefined) {
  if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
    return { status: 409, code: 'portal_email_conflict', error: 'Este e-mail já pertence a uma conta existente. Nenhuma senha foi alterada. Confira a titularidade do e-mail antes de criar o acesso.' };
  }
  if (error?.code === 'weak_password') {
    return { status: 400, code: 'portal_weak_password', error: 'A senha não atende aos requisitos de segurança. Gere outra senha e tente novamente.' };
  }
  if (error?.code === 'email_address_invalid') {
    return { status: 400, code: 'portal_invalid_email', error: 'O e-mail foi recusado pelo serviço de acesso. Confira o cadastro antes de tentar novamente.' };
  }
  return { status: 503, code: 'portal_creation_unavailable', error: 'Não foi possível confirmar a criação do acesso. Atualize e confira o cadastro antes de tentar novamente.' };
}
export function canManagePortalPatient(actor: { role?: string | null; usuario?: string | null; unidade_id?: string | null; ativo?: boolean | null }, patient: { unidade_id?: string | null }): boolean {
  return actor.ativo === true && String(actor.role || '').trim().toLowerCase() === 'master' &&
    (actor.usuario === 'admin.sms' || (!!actor.unidade_id && actor.unidade_id === patient.unidade_id));
}
export function portalEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}
export function portalAccountExclusive(patientIds: readonly string[], patientId: string, staffCount: number, externalCount: number): boolean {
  return patientIds.length === 1 && patientIds[0] === patientId && staffCount === 0 && externalCount === 0;
}
export function portalCanInvite(config: unknown, patientId: string): boolean {
  if (config == null) return true; // existing legacy default
  if (typeof config !== 'object' || Array.isArray(config)) return false;
  const c = config as Record<string, unknown>;
  if ('permitirPortal' in c && c.permitirPortal !== true) return false;
  if ('pacientesBloqueados' in c && (!Array.isArray(c.pacientesBloqueados) || c.pacientesBloqueados.includes(patientId))) return false;
  return true;
}
export const PORTAL_INVITE_RESPONSE = { success: true, message: 'Se o cadastro estiver apto, enviaremos um link ao e-mail registrado. Se já possui acesso, recupere a senha. Se não possui e-mail ou não recebeu o link, procure a unidade.' };

/** Public invitation lookup: accepts legacy CPF formatting without changing stored identity. */
export function portalFirstAccessIdentity(cpf: unknown, birth: unknown): { cpf: string; birth: string } | null {
  if (typeof cpf !== 'string' || typeof birth !== 'string') return null;
  const raw = cpf.trim();
  const date = birth.trim();
  if (!/^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(raw) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || parsed > new Date()) return null;
  return { cpf: raw.replace(/\D/g, ''), birth: date };
}
export const PORTAL_DEFAULT_CREDENTIAL_REDIRECT = 'https://agendamento-saude-sms-oriximina.site/portal?credencial=1';
/** Deployment-owned URL only; never accept a caller-supplied redirect. */
export function portalCredentialRedirect(configured?: string | null): string | null {
  try {
    const url = new URL(configured || PORTAL_DEFAULT_CREDENTIAL_REDIRECT);
    if (url.protocol !== 'https:' || url.pathname !== '/portal' || url.search !== '?credencial=1' || url.hash || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

/** Login identity created on CPF + birth-date first access; never an inbox, never collides with real e-mails. */
export const PORTAL_CPF_LOGIN_DOMAIN = 'portal-cpf.sms-oriximina.invalid';
export function portalCpfLoginEmail(cpfDigits: string): string | null {
  return /^\d{11}$/.test(cpfDigits) ? `cpf${cpfDigits}@${PORTAL_CPF_LOGIN_DOMAIN}` : null;
}
/** Minimum portal password: 8+ chars with letters and numbers. */
export function portalPasswordValid(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && value.length <= 72 && /[A-Za-z]/.test(value) && /\d/.test(value);
}
/** Failed CPF attempts allowed per window before the first access/login is temporarily locked. */
export const PORTAL_CPF_MAX_FAILURES = 5;
export function portalCpfLocked(recentFailures: number): boolean {
  return recentFailures >= PORTAL_CPF_MAX_FAILURES;
}

/** IDs textuais reais da tabela pacientes; seguros também em filtros PostgREST. */
export const isPortalPatientId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);
export function portalCpfDigits(value: unknown): string | null {
  if (typeof value !== 'string' || !/^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(value.trim())) return null;
  const digits = value.replace(/\D/g, '');
  if (/^(\d)\1{10}$/.test(digits)) return null;
  const check = (size: number) => { let sum = 0; for (let i = 0; i < size; i++) sum += Number(digits[i]) * (size + 1 - i); const v = (sum * 10) % 11; return (v === 10 ? 0 : v) === Number(digits[size]); };
  return check(9) && check(10) ? digits : null;
}
export function portalCpfIdentityEmail(cpf: unknown): string | null {
  const digits = portalCpfDigits(cpf);
  return digits ? portalCpfLoginEmail(digits) : null;
}
export function portalAccountEmailMatches(patient: {email?: unknown; cpf?: unknown}, accountEmail: unknown): boolean {
  const actual = portalEmail(accountEmail);
  if (!actual) return false;
  if (actual.endsWith('@' + PORTAL_CPF_LOGIN_DOMAIN)) return actual === portalCpfIdentityEmail(patient.cpf);
  return actual === portalEmail(patient.email);
}
