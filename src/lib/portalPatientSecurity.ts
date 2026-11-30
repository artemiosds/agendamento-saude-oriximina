import { PORTAL_PERMISSOES_PADRAO, type PortalPermissoes } from '@/types';

export function parsePortalAccess(value: unknown): { allowed: boolean; message: string; permissoes: PortalPermissoes } {
  const denied = Object.fromEntries(Object.keys(PORTAL_PERMISSOES_PADRAO).map(k => [k, false])) as unknown as PortalPermissoes;
  const invalid = { allowed: false, message: 'Não foi possível verificar seu acesso ao portal. Procure a unidade de saúde.', permissoes: denied };
  if (!value || typeof value !== 'object') return invalid;
  const s = value as Record<string, unknown>;
  if (s.portal_ativo === false) return { ...invalid, message: 'O portal do paciente está temporariamente desativado. Procure a unidade de saúde.' };
  if (s.paciente_bloqueado === true) return { ...invalid, message: 'Seu acesso ao portal está temporariamente desativado. Procure a unidade de saúde.' };
  if (s.allowed !== true || s.portal_ativo !== true || s.paciente_bloqueado !== false || typeof s.paciente_id !== 'string' || !s.paciente_id) return invalid;
  if (!s.permissoes || typeof s.permissoes !== 'object') return invalid;
  const flags = s.permissoes as Record<string, unknown>;
  const keys = Object.keys(PORTAL_PERMISSOES_PADRAO) as (keyof PortalPermissoes)[];
  if (keys.some(k => typeof flags[k] !== 'boolean')) return invalid;
  return { allowed: true, message: '', permissoes: Object.fromEntries(keys.map(k => [k, flags[k]])) as unknown as PortalPermissoes };
}

export interface PortalQueueEntry {
  id: string;
  paciente_id: string;
  /** Legacy sequence is not an ordinal; never display it as a queue position. */
  posicao?: number;
  posicao_real?: number | null;
  total_aguardando?: number | null;
  status_detalhado?: string;
  unidade_id?: string;
  criado_em?: string;
  status: string;
  hora_chegada: string;
  setor: string;
  profissional_id: string;
}

export function mergePortalQueue(queue: PortalQueueEntry[], item: PortalQueueEntry, patientId: string) {
  if (!item?.id || item.paciente_id !== patientId) return { queue, called: false };
  const previous = queue.find(row => row.id === item.id);
  const remaining = queue.filter(row => row.id !== item.id);
  const visible = ['aguardando','chamado','em_atendimento'].includes(item.status);
  return {
    queue: visible ? [...remaining, item].sort((a, b) => (a.posicao_real ?? a.posicao ?? Infinity) - (b.posicao_real ?? b.posicao ?? Infinity)) : remaining,
    called: item.status === 'chamado' && previous?.status !== 'chamado',
  };
}

/** Whitelist RPC fields and discard foreign/malformed entries. Historic position
 * is deliberately not copied even if an older backend happens to return it. */
export function parsePortalQueueStatus(value: unknown, patientId: string): PortalQueueEntry[] {
  if (!Array.isArray(value)) throw new Error('Resposta de fila inválida');
  return value.flatMap(raw => {
    if (!raw || typeof raw !== 'object') return [];
    const row=raw as Record<string,unknown>;
    if (row.paciente_id !== patientId || typeof row.id !== 'string' || !row.id ||
        typeof row.status !== 'string' || !['aguardando','chamado','em_atendimento'].includes(row.status)) return [];
    const total=typeof row.total_aguardando === 'number' && Number.isSafeInteger(row.total_aguardando) && row.total_aguardando >= 0 ? row.total_aguardando : null;
    const position=row.status !== 'em_atendimento' && typeof row.posicao_real === 'number' && Number.isSafeInteger(row.posicao_real) && row.posicao_real > 0 && total !== null && row.posicao_real <= total ? row.posicao_real : null;
    return [{id:row.id,paciente_id:patientId,status:row.status,
      posicao_real:position,total_aguardando:total,status_detalhado:typeof row.status_detalhado==='string'?row.status_detalhado:undefined,
      hora_chegada:typeof row.hora_chegada==='string'?row.hora_chegada:'',setor:typeof row.setor==='string'?row.setor:'',
      profissional_id:typeof row.profissional_id==='string'?row.profissional_id:'',unidade_id:typeof row.unidade_id==='string'?row.unidade_id:undefined}];
  });
}
