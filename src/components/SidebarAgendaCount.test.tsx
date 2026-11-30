import {describe,it,expect,vi} from 'vitest';
vi.mock('@/contexts/AgendamentosContext',()=>({useAgendamentos:()=>({})}));
import {sidebarReadyCount} from './SidebarAgendaCount';
const day='2026-11-29',scope='p|profissional|u';
const row={id:'a',data:day,unidadeId:'u',profissionalId:'p',status:'apto_atendimento'};
describe('contador do recorte carregado',()=>{
 it('conta somente aptos únicos do profissional, unidade e dia',()=>{const rows=[row,row,{...row,id:'b',status:'aguardando_profissional'},{...row,id:'c',status:'em_atendimento'},{...row,id:'d',profissionalId:'other'},{...row,id:'e',unidadeId:'other'},{...row,id:'f',data:'2026-11-30'}];expect(sidebarReadyCount(rows,new Set([day]),scope,scope,day,'p','u')).toBe(2);});
 it('não mostra zero falso quando data ou escopo não estiver completo',()=>{expect(sidebarReadyCount([],new Set(),scope,scope,day,'p','u')).toBeNull();expect(sidebarReadyCount([row],new Set([day]),'other',scope,day,'p','u')).toBeNull();expect(sidebarReadyCount([],new Set([day]),scope,scope,day,'p','u')).toBe(0);});
});
