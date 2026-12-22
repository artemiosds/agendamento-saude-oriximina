export const BRIDGE_PATH = '/integracao-pec';
export const BRIDGE_CHANNEL = 'oriximina-pec-chamadas-v1';
export const TOKEN_RE = /^[a-f0-9]{64}$/;
export function webPage(raw) {
  try {
    const u = new URL(raw);
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u : null;
  } catch { return null; }
}
export function validName(value) {
  return typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= 150 &&
    /^[\p{L}\p{M}][\p{L}\p{M} .’'\-]*$/u.test(value.trim()) &&
    /\p{L}/u.test(value.trim().slice(1));
}
export function samePage(raw, target) {
  const u = webPage(raw);
  return !!u && !!target && u.origin === target.origin && u.pathname === target.pathname;
}
export function validStatus(value) {
  return ['recebida','recebida_sem_audio','ocupado','nao_confirmada','erro','desconectado','bloqueado'].includes(value);
}
