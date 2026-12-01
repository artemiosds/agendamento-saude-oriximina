import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FilaEspera from './FilaEspera';
import { toast } from 'sonner';
vi.mock('sonner',()=>({toast:{error:vi.fn(),success:vi.fn(),info:vi.fn(),warning:vi.fn()}}));
const test=vi.hoisted(()=>({global:false,canManage:true,role:"master",absenceBlocked:false,rpc:vi.fn(),insert:vi.fn(),log:vi.fn(),employees:[] as any[],update:vi.fn(),remove:vi.fn(),add:vi.fn(),read:vi.fn(),confirm:vi.fn(),expire:vi.fn()}));
const units=[{id:'u1',nome:'Unidade 1'},{id:'u2',nome:'Unidade 2'}];
const patients=[{id:'p1',nome:'Paciente da unidade',cpf:'12345678901',dataNascimento:'1990-01-01'},{id:'p2',nome:'Paciente externo',cpf:'98765432100',dataNascimento:'1990-01-01'}];
const rows=patients.map((p,i)=>({id:`f${i+1}`,pacienteId:p.id,pacienteNome:p.nome,unidadeId:`u${i+1}`,profissionalId:'',especialidadeDestino:'Fisioterapia',status:'aguardando',prioridade:'normal',horaChegada:'08:00',criadoEm:'2026-11-28T11:00:00Z',criadoPor:'master'}));
vi.mock('@/contexts/PacientesContext',()=>({usePacientes:()=>({pacientes:patients,addPaciente:vi.fn()})}));
vi.mock('@/contexts/FilaContext',()=>({useFila:()=>({fila:rows,addToFila:test.add,updateFila:test.update,removeFromFila:test.remove})}));
vi.mock('@/contexts/OperacionalContext',()=>({useOperacional:()=>({funcionarios:test.employees,unidades:units,logAction:test.log,getAvailableDates:()=>["2099-10-09"],getAvailableSlots:()=>["09:00"],getDayInfoMap:()=>({})})}));
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>({user:{id:'master',nome:'Master',role:test.role,unidadeId:'u1',usuario:test.global?'admin.sms':'master.local'}})}));
vi.mock('@/contexts/PermissionsContext',()=>({usePermissions:()=>({can:()=>test.canManage})}));
vi.mock('@/hooks/useUnidadeFilter',()=>({useUnidadeFilter:()=>({unidadesVisiveis:test.global?units:units.slice(0,1),profissionaisVisiveis:test.employees})}));
vi.mock('@/hooks/useWebhookNotify',()=>({useWebhookNotify:()=>({notify:vi.fn()})}));
vi.mock('@/hooks/useEnsurePortalAccess',()=>({useEnsurePortalAccess:()=>({ensurePortalAccess:vi.fn()})}));
vi.mock('@/hooks/useFilaAutomatica',()=>({useFilaAutomatica:()=>({chamarProximoDaFila:vi.fn(),confirmarEncaixe:test.confirm,expirarReserva:test.expire,getNextInQueue:vi.fn()})}));
vi.mock('@/services/queueAbsencePolicy',async(importOriginal)=>({...await importOriginal<typeof import('@/services/queueAbsencePolicy')>(),checkQueueAbsenceBlock:async()=>test.absenceBlocked}));
vi.mock('@/components/ContactActionButton',()=>({default:()=>null}));
vi.mock('@/components/prontuario/PassaporteClinico',()=>({default:()=>null}));
vi.mock('@/components/CalendarioDisponibilidade',()=>({CalendarioDisponibilidade:({onSelectDate}:any)=><button onClick={()=>onSelectDate('2099-10-09')}>Data disponível de teste</button>}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:test.rpc,from:(table:string)=>{
 test.read(table);const builder:any={insert:test.insert,then:(resolve:(value:unknown)=>void)=>Promise.resolve(resolve({data:[],error:null}))};for(const key of ['select','eq','in','order','limit'])builder[key]=()=>builder;return builder;
},channel:()=>({on:()=>({subscribe:()=>({})})}),removeChannel:vi.fn()}}));
beforeEach(()=>{localStorage.clear();test.global=false;test.canManage=true;test.absenceBlocked=false;test.role="master";test.rpc.mockImplementation(async(name,args)=>name==="check_patient_profession_careness"?{data:{blocked:false},error:null}:name==="create_internal_appointment_with_policy_override"?{data:{id:args.p_payload.id,created:true},error:null}:{data:{available:true},error:null});test.insert.mockResolvedValue({error:null});test.employees=[];vi.clearAllMocks();});afterEach(cleanup);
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


async function confirmRescheduleForCareness() {
 test.employees=[{id:'prof1',nome:'Profissional teste',profissao:'Fisioterapia',unidadeId:'u1',role:'profissional',ativo:true}];
 const original=rows[0];rows[0]={...original,profissionalId:'prof1'};
 try {
  render(<FilaEspera/>);
  fireEvent.click(await screen.findByRole('button',{name:'Encaixar / Agendar'}));
  fireEvent.click(await screen.findByRole('button',{name:'Data disponível de teste'}));
  fireEvent.click(await screen.findByRole('button',{name:'09:00'}));
  fireEvent.click(screen.getByRole('button',{name:'Confirmar Reagendamento'}));
 }finally{rows[0]=original;}
}

it('mantém o paciente na fila quando a recepção confirma horário durante carência',async()=>{
 test.role='recepcao';
 test.rpc.mockResolvedValue({data:{blocked:true,profession:'Fisioterapia',release_date:'2027-01-10'},error:null});
 await confirmRescheduleForCareness();
 await waitFor(()=>expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('10/01/2027')));
 expect(test.rpc).toHaveBeenCalledWith('check_patient_profession_careness',{p_patient_id:'p1',p_professional_id:'prof1',p_unit_id:'u1'});
 expect(test.insert).not.toHaveBeenCalled();expect(test.update).not.toHaveBeenCalled();expect(test.log).not.toHaveBeenCalled();
 expect(screen.getByRole('dialog')).toBeInTheDocument();
});

it('barra recepção por faltas antes de criar agendamento ou modificar fila',async()=>{
 test.role='recepcao';test.absenceBlocked=true;
 await confirmRescheduleForCareness();
 await waitFor(()=>expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Paciente bloqueado por faltas')));
 expect(test.insert).not.toHaveBeenCalled();expect(test.update).not.toHaveBeenCalled();
});

it('registra a justificativa Master e só confirma a fila após a exceção no banco',async()=>{
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(true), prompt=vi.spyOn(window,'prompt').mockReturnValue(' Prescrição médica conferida ');
 test.rpc.mockImplementation(async(name,args)=>name==='check_patient_profession_careness'?{data:{blocked:true,profession:'Fisioterapia',release_date:'2027-01-10'},error:null}:name==='create_internal_appointment_with_policy_override'?{data:{id:args.p_payload.id,created:true},error:null}:{data:{available:true},error:null});
 try {
  await confirmRescheduleForCareness();
  await waitFor(()=>expect(test.update).toHaveBeenCalledWith('f1',{status:'encaixado'}));
  expect(test.rpc).toHaveBeenCalledWith('create_internal_appointment_with_policy_override',expect.objectContaining({p_override_reason:'Prescrição médica conferida',p_bypass_careness:true,p_capacity_override:false}));
  expect(test.log).toHaveBeenCalledWith(expect.objectContaining({detalhes:expect.objectContaining({motivo_alteracao:'Prescrição médica conferida'})}));
  expect(test.insert).not.toHaveBeenCalled();
 }finally{confirm.mockRestore();prompt.mockRestore();}
});
