import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FilaEspera from './FilaEspera';
const test=vi.hoisted(()=>({global:false,canManage:true,employees:[] as any[],update:vi.fn(),remove:vi.fn(),add:vi.fn(),read:vi.fn(),confirm:vi.fn(),expire:vi.fn()}));
const units=[{id:'u1',nome:'Unidade 1'},{id:'u2',nome:'Unidade 2'}];
const patients=[{id:'p1',nome:'Paciente da unidade',cpf:'12345678901',dataNascimento:'1990-01-01'},{id:'p2',nome:'Paciente externo',cpf:'98765432100',dataNascimento:'1990-01-01'}];
const rows=patients.map((p,i)=>({id:`f${i+1}`,pacienteId:p.id,pacienteNome:p.nome,unidadeId:`u${i+1}`,profissionalId:'',especialidadeDestino:'Fisioterapia',status:'aguardando',prioridade:'normal',horaChegada:'08:00',criadoEm:'2026-11-28T11:00:00Z',criadoPor:'master'}));
vi.mock('@/contexts/PacientesContext',()=>({usePacientes:()=>({pacientes:patients,addPaciente:vi.fn()})}));
vi.mock('@/contexts/FilaContext',()=>({useFila:()=>({fila:rows,addToFila:test.add,updateFila:test.update,removeFromFila:test.remove})}));
vi.mock('@/contexts/OperacionalContext',()=>({useOperacional:()=>({funcionarios:test.employees,unidades:units,logAction:vi.fn(),getAvailableDates:()=>[],getAvailableSlots:()=>[],getDayInfoMap:()=>({})})}));
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>({user:{id:'master',nome:'Master',role:'master',unidadeId:'u1',usuario:test.global?'admin.sms':'master.local'}})}));
vi.mock('@/contexts/PermissionsContext',()=>({usePermissions:()=>({can:()=>test.canManage})}));
vi.mock('@/hooks/useUnidadeFilter',()=>({useUnidadeFilter:()=>({unidadesVisiveis:test.global?units:units.slice(0,1),profissionaisVisiveis:test.employees})}));
vi.mock('@/hooks/useWebhookNotify',()=>({useWebhookNotify:()=>({notify:vi.fn()})}));
vi.mock('@/hooks/useEnsurePortalAccess',()=>({useEnsurePortalAccess:()=>({ensurePortalAccess:vi.fn()})}));
vi.mock('@/hooks/useFilaAutomatica',()=>({useFilaAutomatica:()=>({chamarProximoDaFila:vi.fn(),confirmarEncaixe:test.confirm,expirarReserva:test.expire,getNextInQueue:vi.fn()})}));
vi.mock('@/components/ContactActionButton',()=>({default:()=>null}));
vi.mock('@/components/prontuario/PassaporteClinico',()=>({default:()=>null}));
vi.mock('@/components/CalendarioDisponibilidade',()=>({CalendarioDisponibilidade:()=>null}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
 test.read(table);const builder:any={then:(resolve:(value:unknown)=>void)=>Promise.resolve(resolve({data:[],error:null}))};for(const key of ['select','eq','in','order','limit'])builder[key]=()=>builder;return builder;
},channel:()=>({on:()=>({subscribe:()=>({})})}),removeChannel:vi.fn()}}));
beforeEach(()=>{localStorage.clear();test.global=false;test.canManage=true;test.employees=[];vi.clearAllMocks();});afterEach(cleanup);
describe('fila compacta: filtros locais e isolamento preservados',()=>{
 it('recolhe os cinco filtros, mantém todos os contadores e não altera registros ao expandir',async()=>{
  render(<FilaEspera/>);await screen.findByText('Paciente da unidade');
  expect(screen.queryByText('Paciente externo')).toBeNull();
  const filters=screen.getByText('Filtros Avançados (0 ativos)').closest('details')!;expect(filters).not.toHaveAttribute('open');
  fireEvent.click(screen.getByText('Filtros Avançados (0 ativos)'));expect(filters).toHaveAttribute('open');
  expect(within(filters).getAllByRole('combobox')).toHaveLength(5);
  expect(within(screen.getByRole('region',{name:'Indicadores da fila'})).getAllByRole('button')).toHaveLength(4);
  expect(test.update).not.toHaveBeenCalled();expect(test.add).not.toHaveBeenCalled();expect(test.remove).not.toHaveBeenCalled();
 });
 it('pesquisa CPF com pontuação sem exibir paciente de outra unidade',async()=>{
  test.global=true;const view=render(<FilaEspera/>);fireEvent.change(screen.getByRole('textbox',{name:'Pesquisar paciente por nome ou CPF'}),{target:{value:'123.456.789-01'}});
  await waitFor(()=>expect(screen.getByText(/1 registro\(s\) no recorte/)).toBeInTheDocument());
  expect(screen.getByText('Paciente da unidade')).toBeInTheDocument();
  expect(screen.queryByText('Paciente externo')).toBeNull();test.global=false;view.rerender(<FilaEspera/>);
  fireEvent.change(screen.getByRole('textbox',{name:'Pesquisar paciente por nome ou CPF'}),{target:{value:'987.654.321-00'}});
  await screen.findByText('Nenhum registro encontrado com os filtros selecionados.');expect(screen.queryByText('Paciente externo')).toBeNull();
 });
 it('preserva o acesso global e o filtro de situação dos indicadores sem gravar',async()=>{
  test.global=true;render(<FilaEspera/>);await screen.findByText('Paciente externo');
  fireEvent.click(screen.getByRole('button',{name:'Chamados: 0'}));expect(screen.getByText('Nenhum registro encontrado com os filtros selecionados.')).toBeInTheDocument();
  expect(screen.getByText('Filtros Avançados (1 ativos)')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Todos: 2'}));expect(screen.getByText('Paciente externo')).toBeInTheDocument();expect(test.update).not.toHaveBeenCalled();
 });
});

it('leva nome e CBO efetivos do profissional ao banner sem executar ações',async()=>{
 const original=rows[0];
 try{
  rows[0]={...original,status:'em_atendimento',profissionalId:'prof1'};
  test.employees=[{id:'prof1',nome:'ANA TESTE',profissao:'Fisioterapia',unidadeId:'u1',customData:{cbo_codigo:'223605'}}];
  render(<FilaEspera/>);
  expect(await screen.findByText('Em atendimento com ANA TESTE')).toBeInTheDocument();
  expect(screen.getByText('Fisioterapia · CBO 223605')).toBeInTheDocument();
  expect(test.update).not.toHaveBeenCalled();
 }finally{rows[0]=original;}
});
