import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Bloqueios from './Bloqueios';
const state=vi.hoisted(()=>({global:false,allowDelete:true,remove:vi.fn(),add:vi.fn(),query:vi.fn()}));
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santarem'}).format(new Date());
const base={titulo:'Reunião local',id:'local',tipo:'reuniao',dataInicio:today,dataFim:today,diaInteiro:true,horaInicio:'',horaFim:'',unidadeId:'u1',profissionalId:'',criadoPor:'master'};
const blocks=[base,{...base,id:'global',titulo:'Feriado geral',unidadeId:''},{...base,id:'foreign',titulo:'Evento outra unidade',unidadeId:'u2'}];
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>({user:{id:'master',nome:'Master',role:'master',unidadeId:'u1'},isGlobalAdmin:state.global})}));
vi.mock('@/contexts/PermissionsContext',()=>({usePermissions:()=>({loading:false,can:(module:string,action:string)=>module==='feriados_bloqueios'&&(action!=='can_delete'||state.allowDelete)})}));
vi.mock('@/contexts/OperacionalContext',()=>({useOperacional:()=>({bloqueios:blocks,funcionarios:[{id:'master',nome:'Master',role:'master',unidadeId:'u1',ativo:true}],unidades:[{id:'u1',nome:'Unidade 1',ativo:true},{id:'u2',nome:'Unidade 2',ativo:true}],addBloqueio:state.add,deleteBloqueio:state.remove,logAction:vi.fn(),refreshBloqueios:vi.fn().mockResolvedValue(undefined)})}));
vi.mock('@tanstack/react-query',()=>({useQueryClient:()=>({getQueryCache:()=>({subscribe:()=>()=>{}}),getQueryState:()=>({status:'success'}),invalidateQueries:vi.fn().mockResolvedValue(undefined)})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(...args:unknown[])=>{state.query(...args);throw Error('Consulta inesperada');}}}));
vi.mock('@/components/BlockPrint',()=>({default:()=>null}));
vi.mock('@/components/BlockAppointmentReview',()=>({default:()=>null}));
vi.mock('@/components/HolidayImportDialog',()=>({default:()=>null,fetchHolidayBlocks:vi.fn()}));
beforeEach(()=>{state.global=false;state.allowDelete=true;vi.clearAllMocks();});afterEach(cleanup);
const selectToday=()=>fireEvent.click(screen.getByRole('button',{name:new RegExp(today.split('-').reverse().join('/')+':')}));
describe('bloqueios: calendário e lista compartilham proteções',()=>{
 it('inicia no calendário, preserva isolamento e não grava ao trocar visualização',()=>{
  render(<Bloqueios/>);selectToday();
  const detail=within(screen.getByRole('region',{name:'Bloqueios de '+today.split('-').reverse().join('/')}));expect(detail.getByText('Reunião local')).toBeInTheDocument();expect(detail.getByText('Feriado geral')).toBeInTheDocument();expect(screen.queryByText('Evento outra unidade')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Lista e Histórico'}));
  expect(screen.getByRole('table',{name:'Lista e histórico de bloqueios'})).toBeInTheDocument();
  expect(screen.queryByText('Evento outra unidade')).toBeNull();expect(state.query).not.toHaveBeenCalled();expect(state.add).not.toHaveBeenCalled();expect(state.remove).not.toHaveBeenCalled();
 });
 it('usa confirmação para retirar apenas o bloqueio permitido da unidade',()=>{
  render(<Bloqueios/>);selectToday();expect(screen.getAllByRole('button',{name:'Remover bloqueio'})).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:'Remover bloqueio'}));expect(state.remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Remover'}));expect(state.remove).toHaveBeenCalledWith('local');
 });
 it('oculta exclusão sem permissão, mesmo no calendário; adicionar só prepara formulário',()=>{
  state.allowDelete=false;render(<Bloqueios/>);selectToday();
  expect(screen.queryByRole('button',{name:'Remover bloqueio'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Adicionar bloqueio'}));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(state.add).not.toHaveBeenCalled();expect(state.remove).not.toHaveBeenCalled();
 });
});
