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
 it('sinaliza bloqueio informado ao cartão',()=>{
  render(<FilaEsperaItemRow {...props({absenceBlocked:true})}/>);
  expect(screen.getByText(/Bloqueado por faltas/)).toBeInTheDocument();
 });
 it('identifica apenas as entradas marcadas como abandono de ciclo',()=>{
  render(<FilaEsperaItemRow {...props({f:{...props().f,customData:{origem_fluxo:'abandono_ciclo'}}})}/>);
  expect(screen.getByText('Origem: Abandono de Ciclo')).toBeInTheDocument();
 });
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
  expect(screen.queryByRole('button')).toBeNull();expect(screen.getByText('Urgente (Manchester)')).toBeInTheDocument();expect(screen.getByText('Idoso 80+')).toBeInTheDocument();expect(screen.getByText('TEA')).toBeInTheDocument();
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

describe('fila: leitura clínica e permanência',()=>{
 it('separa prioridade legal do risco e mantém destaque do profissional em atendimento',()=>{
  const p=props({f:{...props().f,status:'em_atendimento'},atendimentoProfissionalNome:'ANA TESTE',profissionalCboLabel:'Fisioterapia · CBO 223605',legalPriorityLabels:['Idoso 80+','TEA','Gestante','PNE'],manchesterRisco:{color:'#FACC15',subtitle:'Urgente'}});
  render(<FilaEsperaItemRow {...p}/>);
  expect(screen.getByText('Em atendimento com ANA TESTE')).toBeInTheDocument();
  expect(screen.getByText('Fisioterapia · CBO 223605')).toBeInTheDocument();
  const legal=screen.getByLabelText('Prioridades legais');
  expect(legal).toHaveTextContent('Idoso 80+');expect(legal).toHaveTextContent('TEA');expect(legal).not.toHaveTextContent('Manchester');
  expect(screen.getByText('Urgente (Manchester)')).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Encaixar / Agendar'})).not.toBeInTheDocument();
 });
 it('não inventa um profissional para paciente em atendimento com destino aberto',()=>{
  render(<FilaEsperaItemRow {...props({f:{...props().f,status:'em_atendimento'},profLabel:'Qualquer profissional'})}/>);
  expect(screen.getByText('Em atendimento · Profissional não informado')).toBeInTheDocument();
 });
 it.each([[0,'bg-success'],[15,'bg-success'],[16,'bg-warning'],[30,'bg-warning'],[31,'bg-destructive'],[180,'bg-destructive']] as const)('permanência %s min usa a faixa %s sem alterar prioridade ou acionar handlers',(waitMin,color)=>{
  const p=props({waitMin});render(<FilaEsperaItemRow {...p}/>);
  const meter=screen.getByRole('meter');expect(meter).toHaveAttribute('aria-valuenow',String(waitMin));
  expect(meter.firstElementChild).toHaveClass(color);expect(p.onChamar).not.toHaveBeenCalled();expect(p.onReagendar).not.toHaveBeenCalled();
  expect(screen.queryByText(/Manchester/)).toBeNull();
 });
 it('identifica o encaixe na grade sem habilitar agendamento duplicado',()=>{
  render(<FilaEsperaItemRow {...props({f:{...props().f,status:'encaixado'},isActive:false,profLabel:'ANA TESTE — Fisioterapia'})}/>);
  expect(screen.getByText('Encaixado na grade · ANA TESTE — Fisioterapia')).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Encaixar / Agendar'})).toBeNull();
 });
});
