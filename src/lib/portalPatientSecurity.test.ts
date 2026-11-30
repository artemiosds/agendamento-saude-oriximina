import { describe, expect, it } from 'vitest';
import { parsePortalAccess, mergePortalQueue, type PortalQueueEntry } from './portalPatientSecurity';
import { PORTAL_PERMISSOES_PADRAO } from '@/types';

const status = { allowed: true, portal_ativo: true, paciente_bloqueado: false, paciente_id: 'p1', permissoes: PORTAL_PERMISSOES_PADRAO };
const row: PortalQueueEntry = { id: 'f1', paciente_id: 'p1', posicao: 1, status: 'aguardando', hora_chegada: '08:00', setor: 'Recepção', profissional_id: '' };

describe('autorização do portal', () => {
  it('nega respostas ausentes, incompletas ou contraditórias', () => {
    for (const value of [null, {}, { allowed: true }, { ...status, paciente_id: null }, { ...status, permissoes: {} }, { ...status, portal_ativo: false }, { ...status, paciente_bloqueado: true }]) expect(parsePortalAccess(value).allowed).toBe(false);
  });
  it('respeita as permissões e não propaga chaves extras', () => {
    const result = parsePortalAccess({ ...status, permissoes: { ...status.permissoes, cancelar: false, token: 'ignored' } });
    expect(result.allowed).toBe(true);
    expect(result.permissoes.cancelar).toBe(false);
    expect(result.permissoes).not.toHaveProperty('token');
  });
});
describe('fila do paciente', () => {
  it('notifica somente na transição para chamado', () => {
    const first = mergePortalQueue([row], { ...row, status: 'chamado' }, 'p1');
    expect(first.called).toBe(true);
    expect(mergePortalQueue(first.queue, { ...row, status: 'chamado' }, 'p1').called).toBe(false);
  });
  it('ignora outros pacientes e remove registros encerrados', () => {
    expect(mergePortalQueue([row], { ...row, paciente_id: 'p2', status: 'chamado' }, 'p1')).toEqual({ queue: [row], called: false });
    expect(mergePortalQueue([row], { ...row, status: 'atendido' }, 'p1').queue).toEqual([]);
  });
});

import {parsePortalQueueStatus} from './portalPatientSecurity';
it('aceita somente o paciente atual e descarta campos extras e sequência histórica da RPC',()=>{
 const rows=parsePortalQueueStatus([{...row,posicao:13000,posicao_real:4,total_aguardando:29,cpf:'não propagar'},{...row,id:'other',paciente_id:'p2',posicao_real:1,total_aguardando:29}],'p1');
 expect(rows).toHaveLength(1);expect(rows[0].posicao_real).toBe(4);expect(rows[0]).not.toHaveProperty('posicao');expect(rows[0]).not.toHaveProperty('cpf');
});
it.each([0,-1,30,NaN,Infinity,'4'] as const)('não apresenta posição inválida %s como ordinal',posicao_real=>{
 expect(parsePortalQueueStatus([{...row,posicao_real,total_aguardando:29}],'p1')[0].posicao_real).toBeNull();
});
it('mantém a entrada em atendimento sem um ordinal de espera',()=>{
 const current={...row,status:'em_atendimento',posicao_real:null,total_aguardando:28};
 expect(mergePortalQueue([row],current,'p1').queue).toHaveLength(1);
 expect(parsePortalQueueStatus([current],'p1')[0].posicao_real).toBeNull();
});
