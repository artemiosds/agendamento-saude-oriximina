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
  return ['recebida','recebida_sem_audio','ocupado','nao_confirmada','erro','desconectado','bloqueado','sem_destino'].includes(value);
}


// Return only the authorized unit's bounded room list; no credentials or unrelated data.
export function roomState(value) {
  if(value?.status!=='ready'||typeof value.unitName!=='string'||!Array.isArray(value.rooms)||value.rooms.length>2000||
    typeof value.roomId!=='string')return null;
  const ids=new Set();
  const rooms=[];
  for(const room of value.rooms){
    if(!room||typeof room.id!=='string'||!room.id||room.id.length>100||ids.has(room.id)||
      typeof room.nome!=='string'||!room.nome.trim()||room.nome.length>250)return null;
    ids.add(room.id);rooms.push({id:room.id,nome:room.nome});
  }
  if(value.roomId&&!ids.has(value.roomId))return null;
  return {status:'ready',unitName:value.unitName.slice(0,250),roomId:value.roomId,rooms};
}
