import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FilaEsperaItemRow, { type FilaEsperaItemRowProps } from './FilaEsperaItemRow';
vi.mock('@/components/ContactActionButton',()=>({default:()=> <span>Contato</span>}));
vi.mock('@/components/prontuario/PassaporteClinico',()=>({default:({patientId}:{patientId:string})=><span>Passaporte {patientId}</span>}));
afterEach(cleanup);
function props(overrides:Partial<FilaEsperaItemRowProps>={}):FilaEsperaItemRowProps {
 return {f:{id:'f1',pacienteId:'p1',pacienteNome:'Paciente teste',status:'aguardando',horaChegada:'08:00'},numero:1,pacienteNomeResolved:'Paciente teste',profLabel:'Fisioterapia',unidadeNome:'Unidade 1',isChamado:false,isActive:true,waitMin:35,waitBgClass:'bg-warning',waitTextClass:'text-warning-foreground',waitLabel:'35min',reservaTime:null,manchesterRisco:null,prioridadeBadgeClass:'bg-muted text-muted-foreground',prioridadeLabelText:'Normal',statusLabelText:'Aguardando',statusLabelClass:'text-warning',canManage:true,onConfirmarEncaixe:vi.fn(),onExpirarReserva:vi.fn(),onChamar:vi.fn(),onIniciar:vi.fn(),onFinalizar:vi.fn(),onMarcarFalta:vi.fn(),onReagendar:vi.fn(),onDetalhes:vi.fn(),onEditar:vi.fn(),onRemover:vi.fn(),...overrides};
}
async function action(name:string){fireEvent.keyDown(screen.getByRole('button',{name:'Mais ações do paciente'}),{key:'ArrowDown'});fireEvent.click(await screen.findByRole('menuitem',{name}));}
describe('cartão compacto da fila preserva ações e contexto',()=>{
 it('destaca agendamento e chamada sem executar nenhuma ação durante renderização',()=>{
  const p=props();render(<FilaEsperaItemRow {...p}/>);
  expect(screen.getByLabelText('Posição 1')).toHaveTextContent('#1');
  expect(screen.getByLabelText('Aguardando há 35min')).toBeInTheDocument();
  expect(p.onReagendar).not.toHaveBeenCalled();expect(p.onChamar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Encaixar / Agendar'}));expect(p.onReagendar).toHaveBeenCalledWith(p.f);
  fireEvent.click(screen.getByRole('button',{name:'Chamar'}));expect(p.onChamar).toHaveBeenCalledWith(p.f);
 });
 it('mantém a reserva, seu cronômetro e o slot original nas duas ações',()=>{
  const slot={hora:'09:30',profissionalNome:'Profissional',profissionalId:'prof'};
  const p=props({isChamado:true,reservaTime:{minutes:4,seconds:7,slot}});render(<FilaEsperaItemRow {...p}/>);
  expect(screen.getByText('Reserva: 04:07')).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Encaixar / Agendar'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Confirmar Encaixe'}));expect(p.onConfirmarEncaixe).toHaveBeenCalledWith(p.f,slot);
  fireEvent.click(screen.getByRole('button',{name:'Próximo'}));expect(p.onExpirarReserva).toHaveBeenCalledWith(p.f,slot);
 });
 it('não oferece confirmação de uma reserva expirada',()=>{
  const p=props({isChamado:true,reservaTime:{minutes:0,seconds:0,expired:true,slot:{hora:'09:30'}}});render(<FilaEsperaItemRow {...p}/>);
  expect(screen.getByText('Reserva expirada')).toBeInTheDocument();expect(screen.getByRole('button',{name:'Confirmar Encaixe'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Confirmar Encaixe'}));expect(p.onConfirmarEncaixe).not.toHaveBeenCalled();
 });
 it('não mostra ações de gestão quando canManage é falso, preservando o contexto clínico',()=>{
  const p=props({canManage:false,passportProfessionalId:'prof',f:{...props().f,origemCadastro:'demanda_reprimida',descricaoClinica:'Avaliação clínica',cid:'Z000'},legalPriorityLabels:['Idoso 80+','TEA'],manchesterRisco:{color:'hsl(var(--warning))',subtitle:'Urgente'},absenceInfo:{date:'2026-11-01',reason:'Transporte'}});render(<FilaEsperaItemRow {...p}/>);
  expect(screen.queryByRole('button')).toBeNull();expect(screen.getByText('Urgente (Manchester) · Idoso 80+ · TEA')).toBeInTheDocument();
  expect(screen.queryByText('Normal')).toBeNull();expect(screen.getByText('Passaporte p1')).toBeInTheDocument();expect(screen.getByText('Demanda reprimida')).toBeInTheDocument();
  expect(screen.getByText(/Observações e histórico/)).toHaveTextContent('Falta anterior');
 });
 it.each([['Iniciar na fila','onIniciar'],['Finalizar fila','onFinalizar'],['Marcar falta','onMarcarFalta'],['Ver detalhes da ficha','onDetalhes'],['Editar registro','onEditar']] as const)('mantém %s no menu com o mesmo paciente',async(label,handler)=>{
  const p=props();render(<FilaEsperaItemRow {...p}/>);await action(label);expect(p[handler]).toHaveBeenCalledWith(p.f);
 });
 it('mantém reagendamento dos outros estados e proteção de remoção',async()=>{
  const p=props({f:{...props().f,status:'falta'},isActive:false});render(<FilaEsperaItemRow {...p}/>);
  await action('Agendar / reagendar');expect(p.onReagendar).toHaveBeenCalledWith(p.f);
  await action('Remover da fila');expect(p.onRemover).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Remover'}));expect(p.onRemover).toHaveBeenCalledWith(p.f);
 });
});
