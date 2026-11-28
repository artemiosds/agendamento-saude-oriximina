import React, { useEffect, useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({
  day: '2026-10-22', empty: [] as any[], rows: [] as any[], queue: [] as any[],
  complete: new Set(['2026-10-22']),
  patients: [{ id: 'p1', nome: 'PACIENTE TESTE', criadoEm: '', cpf: '', cns: '' }] as Array<Record<string, unknown>>,
  units: [{ id: 'u1', nome: 'UNIDADE TESTE' }],
  professionals: [{ id: 'prof1', nome: 'PROFISSIONAL TESTE', unidadeId: 'u1' }],
  user: { id: 'admin', usuario: 'admin.sms', role: 'master', unidadeId: 'u1', nome: 'TESTE' },
  triage: true, globalTriage: null as null | boolean, readStatus: 'confirmado', queryError: null as any,
  print: vi.fn(), update: vi.fn(), addQueue: vi.fn(), updateQueue: vi.fn(), refresh: vi.fn(), refreshQueue: vi.fn(),
  loadRange: vi.fn(), hydrate: vi.fn(), exceptions: vi.fn(), selected: vi.fn(),
  deleteRow: vi.fn(), log: vi.fn(), notify: vi.fn(), toastError: vi.fn(), toastInfo: vi.fn(), rpc: vi.fn(), apply: vi.fn(),
  createdPatient: vi.fn(), registrationMount: vi.fn(), savedPatient: vi.fn(), savePatient: vi.fn(),
  setter: null as null | React.Dispatch<React.SetStateAction<any[]>>,
  queueSetter: null as null | React.Dispatch<React.SetStateAction<any[]>>,
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: f.user }) }));
vi.mock('@/contexts/PacientesContext', () => ({ usePacientes: () => ({ pacientes: f.patients, hydrateAgendaPatients: f.hydrate, applyCreatedPaciente: f.createdPatient, applySavedPaciente: f.savedPatient }) }));
vi.mock('@/contexts/AgendamentosContext', () => ({ useAgendamentos: () => {
  const [agendamentos, set] = useState(f.rows); f.setter = set;
  return { agendamentos, updateAgendamento: f.update, refreshAgendamentos: f.refresh, applyCareFlowAgendamentoUpdate: f.apply,
    applyPlannedProceduresUpdate: (row:any)=>set(rows=>rows.map(a=>a.id===row.id?{...a,customData:row.custom_data,procedimentoSigtap:row.procedimento_sigtap,nomeProcedimento:row.nome_procedimento}:a)),
    loadAgendaRange: f.loadRange, completeAgendaDates: f.complete,
    loadAgendaExceptions: f.exceptions, setAgendaSelectedDate: f.selected };
} }));
vi.mock('@/contexts/FilaContext', () => ({ useFila: () => {
  const [fila, set] = useState(f.queue); f.queueSetter = set;
  return { fila, addToFila: f.addQueue, updateFila: f.updateQueue, refreshFila: f.refreshQueue };
} }));
vi.mock('@/contexts/OperacionalContext', () => ({ useOperacional: () => ({
  funcionarios: f.professionals, unidades: f.units, salas: f.empty, bloqueios: f.empty,
  disponibilidades: f.empty, configuracoes: { googleCalendar: {} }, logAction: f.log,
  getAvailableSlots: () => [], getAvailableDates: () => [], getTurnoInfo: () => [],
}) }));
vi.mock('@/contexts/PermissionsContext', () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock('@/hooks/useUnidadeFilter', () => ({ useUnidadeFilter: () => ({ isMaster: true,
  unidadesVisiveis: f.units, profissionaisVisiveis: f.professionals, salasVisiveis: f.empty, showUnitSelector: false }) }));
vi.mock('@/hooks/useGoogleCalendar', () => ({ useGoogleCalendar: () => ({}) }));
vi.mock('@/hooks/useWebhookNotify', () => ({ useWebhookNotify: () => ({ notify: f.notify }) }));
vi.mock('@/hooks/useFilaAutomatica', () => ({ useFilaAutomatica: () => ({ handleVagaLiberada: vi.fn() }) }));
vi.mock('@/hooks/useEnsurePortalAccess', () => ({ useEnsurePortalAccess: () => ({ ensurePortalAccess: vi.fn() }) }));
vi.mock('@/lib/utils', async original => ({ ...await original<typeof import('@/lib/utils')>(), todayLocalStr: () => f.day }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: f.toastError, info: f.toastInfo, warning: vi.fn() } }));
vi.mock('@/lib/printLayout', () => ({ openPrintDocument: f.print }));
vi.mock('@/components/TriageReconciliationPanel', () => ({ default: () => null }));
vi.mock('@/services/patientService', () => ({ patientService: { savePacienteCadastro: (...args: any[]) => f.savePatient(...args) } }));
vi.mock('@/components/BuscaPaciente', () => ({ BuscaPaciente: ({onCadastrarNovo,value}:any) => <><output data-testid="patient-selected">{value}</output>{onCadastrarNovo && <button onClick={()=>onCadastrarNovo('MARIA')}>Cadastrar paciente teste</button>}</> }));
vi.mock('@/components/agenda/CadastroPacienteNaAgenda',()=>({default:({termo,onSaved,onCancel}:any)=>{f.registrationMount();return <div><output>{termo}</output><button onClick={onCancel}>Voltar teste</button><button onClick={()=>onSaved({id:'new-patient',nome:'MARIA',unidade_id:'u1'})}>Salvar paciente teste</button></div>;}}));
vi.mock('@/components/RegistrarFaltaModal', () => ({ RegistrarFaltaModal: () => null }));
vi.mock('@/components/ConcluirAtendimentoModal', () => ({ ConcluirAtendimentoModal: () => null }));
vi.mock('@/components/AgendaNotificacoes', () => ({ AgendaNotificacaoIndividual: () => null, AgendaNotificacoesMassa: () => null }));
vi.mock('./CalendarioAgenda', () => ({ CalendarioAgenda: ({ onVisibleRangeChange }: any) => {
  useEffect(() => { onVisibleRangeChange(f.day, f.day); }, [onVisibleRangeChange]); return null;
} }));
vi.mock('./agenda/AgendaItemCard', () => ({ default: ({ ag, onStatusChange, onDeleteInit, onOpenEdit,queuePosition }: any) => <div>
  {queuePosition&&<output data-testid={"position-"+ag.id}>{queuePosition.present}/{queuePosition.presentTotal}:{queuePosition.ready??"-"}/{queuePosition.readyTotal}</output>}
  <button onClick={() => onDeleteInit(ag)}>Excluir teste</button>
  <button onClick={() => onOpenEdit(ag)}>Editar teste</button>
  <output data-testid="status">{ag.status}</output>
  <button onClick={() => onStatusChange(ag.id, 'confirmado_chegada')}>Chegada teste</button>
</div> }));
// Exercita o callback real da Agenda sem editar o cadastro de um paciente.
vi.mock('@/components/ConferirDadosPacienteModal', () => ({ ConferirDadosPacienteModal: ({ open, onConfirm, onOpenChange }: any) => {
  const [error, setError] = useState('');
  return open ? <div role="dialog"><button onClick={async () => {
    try { await onConfirm(); onOpenChange(false); } catch (e: any) { setError(e.message); }
  }}>Confirmar teste</button><output>{error}</output></div> : null;
} }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: (table: string) => {
    let professional = false;
    let deleting = false;
    const q: any = {
      select: () => q,
      delete: () => { deleting = true; f.deleteRow(table); return q; },
      eq: (key: string) => { if (key === 'profissional_id') professional = true; return q; },
      is: () => q, in: () => q, not: () => q, order: () => q, limit: () => q,
      single: async () => ({ data: { status: f.readStatus, paciente_id: 'p1', unidade_id: 'u1' }, error: f.queryError }),
      maybeSingle: async () => ({ data: deleting ? { id: 'ag1' } : table === 'triage_settings'
        ? (professional ? { enabled: f.triage } : f.globalTriage === null ? null : { enabled: f.globalTriage }) : null, error: f.queryError }),
      then: (resolve: any, reject: any) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
    };
    return q;
  },
  rpc: (...args: any[]) => f.rpc(...args),
  channel: () => { const channel: any = { on: () => channel, subscribe: () => channel }; return channel; },
  removeChannel: vi.fn(),
} }));
vi.mock("@/hooks/useQueueViewMetadata",()=>({useQueueViewMetadata:(targets:any[])=>({complete:true,map:new Map(targets.map(t=>[t.id,{patient:{dataNascimento:t.patientId==="p2"?"1930-01-01":"1990-01-01"},patientKnown:true,risk:t.patientId==="p3"?"laranja":"",tea:false,known:true}]))})}));
vi.mock('@/components/documents/SigtapProcedurePicker',()=>({default:({onChange}:any)=><button type="button" onClick={()=>onChange({codigo:'0205010040',nome:'EXAME TESTE'})}>Selecionar exame teste</button>}));
vi.mock('@/services/appointmentPlannedProcedures',()=>({saveAppointmentPlannedProcedures:vi.fn(async(target:any,_base:any,items:any[])=>({id:target.id,custom_data:{procedimentos_agendados:items},procedimento_sigtap:items[0]?.codigo||'',nome_procedimento:items[0]?.nome||''}))}));
import Agenda from './Agenda';

beforeEach(() => {
  f.user.role = 'master'; f.user.usuario = 'admin.sms';
  vi.clearAllMocks(); f.triage = true; f.globalTriage = null; f.readStatus = 'confirmado'; f.queryError = null;
  f.patients = [{ id: 'p1', nome: 'PACIENTE TESTE', criadoEm: '', cpf: '', cns: '', isPne: false, isGestante: false, isAutista: false }];
  f.savePatient.mockResolvedValue({ id: 'p1', nome: 'PACIENTE TESTE', is_pne: true }); f.savedPatient.mockReset();
  f.rows = [{ id: 'ag1', pacienteId: 'p1', pacienteNome: 'PACIENTE TESTE', profissionalId: 'prof1',
    profissionalNome: 'PROFISSIONAL TESTE', unidadeId: 'u1', data: f.day, hora: '08:00',
    status: 'confirmado', tipo: 'Consulta', origem: 'recepcao', observacoes: '', criadoEm: '' }];
  f.queue = []; f.hydrate.mockResolvedValue(f.patients); f.exceptions.mockResolvedValue([]);
  f.loadRange.mockResolvedValue(undefined); f.refresh.mockResolvedValue(undefined); f.refreshQueue.mockResolvedValue(undefined);
  f.apply.mockImplementation(row => f.setter?.(rows => rows.map(a => a.id === row.id ? { ...a, status: row.status } : a)));
  f.rpc.mockImplementation(async () => ({ data: { already_processed: false, status: f.triage ? 'confirmado_chegada' : 'apto_atendimento', agendamento: { id: 'ag1', status: f.triage ? 'confirmado_chegada' : 'apto_atendimento' }, fila: { hora_chegada: '08:00' } }, error: null })); f.log.mockResolvedValue(undefined); f.notify.mockResolvedValue(undefined);
  f.update.mockImplementation(async (id, patch) => { f.setter?.(rows => rows.map(a => a.id === id ? { ...a, ...patch } : a)); });
  f.addQueue.mockReset().mockImplementation(async row => { f.queueSetter?.(rows => [...rows, row]); });
  f.updateQueue.mockReset().mockImplementation(async (id, patch) => { f.queueSetter?.(rows => rows.map(a => a.id === id ? { ...a, ...patch } : a)); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function renderAgenda() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><MemoryRouter><Agenda /></MemoryRouter></QueryClientProvider>);
}
async function confirmArrival() {
  renderAgenda();
  fireEvent.click(await screen.findByRole('button', { name: 'Chegada teste' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar teste' }));
}
describe('confirmação atômica de chegada na Agenda', () => {
  it.each([true, false])('aplica o resultado confirmado pelo banco com triagem=%s sem recarregar o período', async enabled => {
    f.triage = enabled;
    await confirmArrival();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByTestId('status')).toHaveTextContent(enabled ? 'confirmado_chegada' : 'apto_atendimento');
    expect(f.rpc).toHaveBeenCalledTimes(1);
    expect(f.rpc).toHaveBeenCalledWith('confirmar_chegada_atendimento', expect.objectContaining({ p_agendamento_id: 'ag1', p_usuario_id: 'admin', p_unidade_id: 'u1', p_paciente_id_esperado: 'p1', p_reconciliar: false }));
    expect(f.update).not.toHaveBeenCalled(); expect(f.addQueue).not.toHaveBeenCalled(); expect(f.updateQueue).not.toHaveBeenCalled();
    expect(f.refresh).not.toHaveBeenCalled(); expect(f.refreshQueue).toHaveBeenCalledTimes(1);
    expect(f.loadRange).toHaveBeenCalledTimes(1);
    expect(f.log).not.toHaveBeenCalled();
  });
  it('fecha o modal e informa chegada já processada sem repetir auditoria ou notificações', async () => {
    f.rpc.mockResolvedValueOnce({ data: { already_processed: true, status: 'em_atendimento', agendamento: { id: 'ag1', status: 'em_atendimento' }, fila: null }, error: null });
    await confirmArrival();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(f.toastInfo).toHaveBeenCalledWith('A chegada deste paciente já foi confirmada por outro terminal.');
    expect(screen.getByTestId('status')).toHaveTextContent('em_atendimento');
    expect(f.log).not.toHaveBeenCalled(); expect(f.notify).not.toHaveBeenCalled();
  });
  it('mantém o formulário aberto e o cartão anterior quando a transação falha', async () => {
    f.rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'Falha na fila' } });
    await confirmArrival(); expect(await screen.findByText('Falha na fila')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument(); expect(screen.getByTestId('status')).toHaveTextContent('confirmado');
    expect(f.apply).not.toHaveBeenCalled(); expect(f.addQueue).not.toHaveBeenCalled();
  });
  it('RPC indisponível não dispara o antigo fluxo parcial', async () => {
    f.rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } });
    await confirmArrival(); expect(await screen.findByText(/operação segura ainda não está disponível/)).toBeInTheDocument();
    expect(f.update).not.toHaveBeenCalled(); expect(f.addQueue).not.toHaveBeenCalled();
  });
});


describe('Check-in Expresso: recepção e teclado', () => {
  async function openQuickCheckin() {
    renderAgenda();
    fireEvent.click(await screen.findByRole('button', { name: /Check-in Expresso/ }));
    return screen.getByRole('textbox', { name: 'Buscar paciente agendado para hoje' });
  }

  it('permite confirmar com cadastro incompleto e limpa a busca após a RPC', async () => {
    const input = await openQuickCheckin();
    fireEvent.change(input, { target: { value: 'PACIENTE' } });
    expect(await screen.findByText(/Pendências Cadastrais Básicas/)).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: /Confirmar Chegada Agora/ });
    expect(confirm).toBeEnabled();
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(f.rpc).toHaveBeenCalledWith('confirmar_chegada_atendimento', expect.objectContaining({ p_agendamento_id: 'ag1' })));
    await waitFor(() => expect(input).toHaveValue(''));
  });

  it("check-in com procedimento pendente não confirma chegada até salvar; depois usa a mesma RPC",async()=>{
    const input=await openQuickCheckin();fireEvent.change(input,{target:{value:"PACIENTE"}});
    await screen.findByRole("button",{name:/Confirmar Chegada Agora/});
    fireEvent.click(screen.getByRole("button",{name:"Adicionar exame ou procedimento"}));
    fireEvent.click(screen.getByRole("button",{name:"Selecionar exame teste"}));
    expect(screen.getByRole("button",{name:/Confirmar Chegada Agora/})).toBeDisabled();
    fireEvent.keyDown(input,{key:"Enter"});expect(f.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Salvar procedimentos"}));
    await waitFor(()=>expect(screen.getByRole("button",{name:/Confirmar Chegada Agora/})).toBeEnabled());
    expect(screen.getByRole("button",{name:"Remover EXAME TESTE"})).toBeTruthy();
    expect(f.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:/Confirmar Chegada Agora/}));
    await waitFor(()=>expect(f.rpc).toHaveBeenCalledWith("confirmar_chegada_atendimento",expect.objectContaining({p_agendamento_id:"ag1"})));
    expect(f.rpc).toHaveBeenCalledTimes(1);
  });

  it('navega por ArrowDown e Enter para selecionar; Enter seguinte confirma', async () => {
    f.patients = [
      { id: 'p1', nome: 'PACIENTE TESTE', criadoEm: '', cpf: '', cns: '' },
      { id: 'p2', nome: 'PACIENTE TESTE DOIS', criadoEm: '', cpf: '', cns: '' },
    ];
    f.rows = [
      { id: 'ag1', pacienteId: 'p1', pacienteNome: 'PACIENTE TESTE', profissionalId: 'prof1', profissionalNome: 'PROFISSIONAL TESTE', unidadeId: 'u1', data: f.day, hora: '08:00', status: 'confirmado', tipo: 'Consulta', origem: 'recepcao', observacoes: '', criadoEm: '' },
      { id: 'ag2', pacienteId: 'p2', pacienteNome: 'PACIENTE TESTE DOIS', profissionalId: 'prof1', profissionalNome: 'PROFISSIONAL TESTE', unidadeId: 'u1', data: f.day, hora: '08:30', status: 'confirmado', tipo: 'Consulta', origem: 'recepcao', observacoes: '', criadoEm: '' },
    ];
    const input = await openQuickCheckin();
    fireEvent.change(input, { target: { value: 'PACIENTE' } });
    await screen.findByText('PACIENTE TESTE DOIS');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByRole('button', { name: /Confirmar Chegada Agora/ })).toBeInTheDocument();
    expect(screen.getByText('PACIENTE TESTE')).toBeInTheDocument();
    expect(f.rpc).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(f.rpc).toHaveBeenCalledTimes(1));
  });

  it('Escape limpa busca e desfaz o cartão selecionado', async () => {
    const input = await openQuickCheckin();
    fireEvent.change(input, { target: { value: 'PACIENTE' } });
    expect(await screen.findByRole('button', { name: /Confirmar Chegada Agora/ })).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => expect(input).toHaveValue(''));
    expect(screen.queryByRole('button', { name: /Confirmar Chegada Agora/ })).not.toBeInTheDocument();
  });

  it('grava atalho PNE sem apagar flags já existentes e mantém a RPC atômica', async () => {
    const input = await openQuickCheckin();
    fireEvent.change(input, { target: { value: 'PACIENTE' } });
    const pne = await screen.findByRole('button', { name: /Cadeirante \/ PNE/ });
    fireEvent.click(pne);
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(f.rpc).toHaveBeenCalledTimes(1));
    expect(f.savePatient).toHaveBeenCalledWith('p1', { is_pne: true, is_gestante: false, is_autista: false }, 'Check-in Expresso');
  });

  it('mantém PNE, gestante e TEA já cadastrados sem permitir desmarcação no balcão', async () => {
    f.patients = [{ id: 'p1', nome: 'PACIENTE TESTE', criadoEm: '', cpf: '', cns: '', isPne: true, isGestante: true, isAutista: true }];
    const input = await openQuickCheckin();
    fireEvent.change(input, { target: { value: 'PACIENTE' } });
    const pne = await screen.findByRole('button', { name: /Cadeirante \/ PNE/ });
    const gestante = screen.getByRole('button', { name: /Gestante/ });
    const tea = screen.getByRole('button', { name: /TEA \/ Autista/ });
    expect(pne).toBeDisabled();
    expect(gestante).toBeDisabled();
    expect(tea).toBeDisabled();
    expect(pne).toHaveAttribute('aria-pressed', 'true');
    expect(gestante).toHaveAttribute('aria-pressed', 'true');
    expect(tea).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(f.rpc).toHaveBeenCalledTimes(1));
    expect(f.savePatient).not.toHaveBeenCalled();
  });

  it('converte prioridade histórica de custom_data para os campos nativos consumidos pela Triagem', async () => {
    f.patients = [{
      id: 'p1', nome: 'PACIENTE TESTE', criadoEm: '', cpf: '', cns: '',
      isPne: false, is_pne: false, isGestante: false, is_gestante: false,
      isAutista: false, is_autista: false,
      custom_data: { is_pne: true },
    }];
    const input = await openQuickCheckin();
    fireEvent.change(input, { target: { value: 'PACIENTE' } });
    const pne = await screen.findByRole('button', { name: /Cadeirante \/ PNE/ });
    expect(pne).toHaveAttribute('aria-pressed', 'true');
    expect(pne).toBeDisabled();
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(f.rpc).toHaveBeenCalledTimes(1));
    expect(f.savePatient).toHaveBeenCalledWith('p1', {
      is_pne: true, is_gestante: false, is_autista: false,
    }, 'Check-in Expresso');
  });

  it('impede duas confirmações concorrentes do mesmo cartão', async () => {
    let release: ((value: any) => void) | undefined;
    f.rpc.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const input = await openQuickCheckin();
    fireEvent.change(input, { target: { value: 'PACIENTE' } });
    await screen.findByRole('button', { name: /Confirmar Chegada Agora/ });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(f.rpc).toHaveBeenCalledTimes(1));
    release?.({ data: { already_processed: false, status: 'confirmado_chegada', agendamento: { id: 'ag1', status: 'confirmado_chegada' }, fila: { hora_chegada: '08:00' } }, error: null });
    await waitFor(() => expect(input).toHaveValue(''));
    expect(f.rpc).toHaveBeenCalledTimes(1);
  });
});

describe('Agenda: diálogo único de exclusão', () => {
  it('abre com nome e horário corretos, cancela sem gravação e confirma pelo handler auditado existente', async () => {
    renderAgenda();
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir teste' }));
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('PACIENTE TESTE às 08:00');
    fireEvent.click(screen.getByRole('button', { name: /^Cancelar$/ }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(f.deleteRow).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir teste' }));
    fireEvent.click(screen.getByRole('button', { name: /^Excluir$/ }));
    await waitFor(() => expect(f.log).toHaveBeenCalledWith(expect.objectContaining({ acao: 'excluir_agendamento', entidadeId: 'ag1', agendamentoId: 'ag1' })));
    expect(f.deleteRow).toHaveBeenCalledWith('agendamentos');
    expect(f.refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});


describe('cadastro dentro do mesmo diálogo da Agenda',()=>{
 it('monta sob demanda, preserva profissional e horário e seleciona o paciente salvo sem recarregar',async()=>{
   f.user.id='admin';f.user.role='master';f.user.usuario='admin.sms';
   vi.stubGlobal('ResizeObserver',class {observe(){} unobserve(){} disconnect(){}});
   const originalScroll=HTMLElement.prototype.scrollIntoView;HTMLElement.prototype.scrollIntoView=vi.fn();
   try {
    renderAgenda();
    expect(f.registrationMount).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button',{name:'Novo Agendamento'})[0]);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('combobox')[0]);
    fireEvent.click((await screen.findAllByRole('option'))[0]);
    await waitFor(()=>expect(within(screen.getByRole('dialog')).getAllByRole('combobox')[0]).toHaveTextContent('PROFISSIONAL TESTE'));
    const time=screen.getByRole('dialog').querySelector('input[type="time"]')!;
    fireEvent.change(time,{target:{value:'09:30'}});
    fireEvent.click(screen.getByText('Cadastrar paciente teste'));
    await screen.findByText('Voltar teste');expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByText('Voltar teste'));
    expect(screen.getByRole('dialog').querySelector('input[type="time"]')).toHaveValue('09:30');
    expect(screen.getByRole('dialog')).toHaveTextContent('PROFISSIONAL TESTE');
    fireEvent.click(screen.getByText('Cadastrar paciente teste'));
    fireEvent.click(await screen.findByText('Salvar paciente teste'));
    await waitFor(()=>expect(screen.getByTestId('patient-selected')).toHaveTextContent('new-patient'));
    expect(screen.getByText('✓ Dados conferidos')).toBeInTheDocument();
    expect(f.createdPatient).toHaveBeenCalledWith(expect.objectContaining({id:'new-patient'}));
    expect(screen.getByRole('dialog').querySelector('input[type="time"]')).toHaveValue('09:30');
    expect(f.refresh).not.toHaveBeenCalled();
   }finally{f.user.id='admin';f.user.role='master';f.user.usuario='admin.sms';HTMLElement.prototype.scrollIntoView=originalScroll;vi.unstubAllGlobals();}
 });
});

it('imprime somente a lista filtrada, com o profissional selecionado e a unidade efetiva', async () => {
  const oldUser = f.user;
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  const scrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  f.user = { ...oldUser, usuario: 'master.unidade' };
  f.patients[0] = { ...f.patients[0], cpf: '12345678901', cns: '123456789012345', telefone: '5593999991234' };
  f.rows[0] = { ...f.rows[0], nomeProcedimento: 'Procedimento & teste' };
  f.rows.push({ ...f.rows[0], id: 'outra-unidade', unidadeId: 'u2', hora: '09:11' });
  try {
    renderAgenda();
    const professional = screen.getByRole('combobox', { name: /Profissional · Todos os profissionais/ });
    fireEvent.click(professional);
    const searchProfessional = await screen.findByPlaceholderText(/Buscar profissional, profissão ou conselho/);
    fireEvent.change(searchProfessional, { target: { value: 'profissional teste' } });
    await waitFor(() => expect(screen.queryByRole('option', { name: /Todos os profissionais/ })).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('option', { name: /PROFISSIONAL TESTE/ }));
    expect(screen.getByRole('combobox', { name: /Profissional · PROFISSIONAL TESTE/ })).toHaveAttribute('aria-expanded', 'false');
    const search = screen.getByPlaceholderText('Buscar paciente, CPF, CNS...');
    fireEvent.change(search, { target: { value: 'PACIENTE' } });
    fireEvent.blur(search);
    const print = await screen.findByRole('button', { name: /Imprimir Lista/i });
    await waitFor(() => expect(print).toBeEnabled());
    fireEvent.click(print);
    expect(f.print).toHaveBeenCalledOnce();
    const [title, html, meta] = f.print.mock.calls[0];
    expect(title).toBe('Lista de Agendamentos');
    expect(meta).toMatchObject({
      Data: '22/10/2026', Unidade: 'UNIDADE TESTE', Profissional: 'PROFISSIONAL TESTE',
      Turno: 'Todos os turnos', Tipo: 'Todos os tipos', Status: 'Todos', Busca: 'PACIENTE', Total: '1',
    });
    expect(html).toContain('CPF/CNS');
    expect(html).toContain('123.456.789-01');
    expect(html).toContain('(93) 99999-1234');
    expect(html).toContain('Procedimento &amp; teste');
    expect(html).not.toContain('09:11');
  } finally {
    cleanup();
    vi.unstubAllGlobals();
    if (scrollIntoView) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scrollIntoView);
    else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    f.user = oldUser;
  }
});

describe('encaixe Master na edição da Agenda', () => {
  async function editTime(reason: string) {
    f.rpc.mockResolvedValue({ data: { available: false, reason }, error: null });
    const view = renderAgenda();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar teste' }));
    const time = view.container.ownerDocument.querySelector('input[type="time"]');
    expect(time).not.toBeNull();
    fireEvent.change(time!, { target: { value: '13:15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar Alterações' }));
  }

  it.each(['no_availability', 'outside_grid', 'availability_conflict'])(
    'aceita %s para Master com justificativa e registra auditoria', async reason => {
      const prompt = vi.spyOn(window, 'prompt').mockReturnValue('Continuidade do cuidado');
      await editTime(reason);
      await waitFor(() => expect(f.update).toHaveBeenCalledWith('ag1', expect.objectContaining({ hora: '13:15' })));
      expect(prompt).toHaveBeenCalledWith(expect.stringContaining('Informe o motivo do agendamento livre como MASTER:'));
      expect(f.rpc).toHaveBeenCalledWith('check_internal_slot_availability', expect.objectContaining({ p_unidade_id: 'u1' }));
      await waitFor(() => expect(f.log).toHaveBeenCalledWith(expect.objectContaining({
        acao: 'editar_agendamento',
        detalhes: expect.objectContaining({ motivo_alteracao: 'Continuidade do cuidado' }),
      })));
    },
  );

  it.each([null, '', 'ab'])('cancela a edição com justificativa insuficiente %s', async reason => {
    vi.spyOn(window, 'prompt').mockReturnValue(reason);
    await editTime('no_availability');
    await waitFor(() => expect(f.toastError).toHaveBeenCalledWith('O encaixe Master exige motivo para auditoria.'));
    expect(f.update).not.toHaveBeenCalled();
  });

  it('preserva bloqueio oficial inclusive para Master', async () => {
    const prompt = vi.spyOn(window, 'prompt');
    await editTime('date_blocked');
    await waitFor(() => expect(f.toastError).toHaveBeenCalledWith('Não é possível reagendar: Data bloqueada.'));
    expect(prompt).not.toHaveBeenCalled();
    expect(f.update).not.toHaveBeenCalled();
  });

  it('mantém a recepção bloqueada quando não existe grade', async () => {
    f.user.role = 'recepcao'; f.user.usuario = 'recepcao';
    const prompt = vi.spyOn(window, 'prompt');
    await editTime('no_availability');
    await waitFor(() => expect(f.toastError).toHaveBeenCalledWith('Não é possível reagendar: Sem disponibilidade cadastrada.'));
    expect(prompt).not.toHaveBeenCalled();
    expect(f.update).not.toHaveBeenCalled();
  });
});

it("Agenda mantém todos os agendamentos no padrão, filtra apenas espera e preserva impressão original",async()=>{
 const base=f.rows[0];
 f.rows=[{...base,status:"apto_atendimento"},{...base,id:"ag2",pacienteId:"p2",pacienteNome:"IDOSO TESTE",status:"apto_atendimento"},{...base,id:"ag3",pacienteId:"p3",pacienteNome:"RISCO TESTE",status:"aguardando_triagem"},{...base,id:"ag4",pacienteId:"p4",pacienteNome:"AGENDADO TESTE",status:"confirmado"}];
 f.patients=[...f.patients,...["p2","p3","p4"].map((id,i)=>({id,nome:["IDOSO TESTE","RISCO TESTE","AGENDADO TESTE"][i],criadoEm:"",cpf:"",cns:""}))];f.hydrate.mockResolvedValue(f.patients);
 renderAgenda();await waitFor(()=>expect(screen.getAllByTestId("status")).toHaveLength(4));
 fireEvent.click(screen.getByRole("button",{name:/Normal \/ Chegada/}));
 expect(screen.getAllByTestId("status")).toHaveLength(1);
 expect(screen.getByText(/risco vermelho\/laranja/)).toBeTruthy();
 const print=screen.getByRole("button",{name:/Imprimir Lista/i});await waitFor(()=>expect(print).toBeEnabled());fireEvent.click(print);
 expect(f.print.mock.calls[0][1]).toContain("AGENDADO TESTE");
 fireEvent.click(screen.getByRole("button",{name:/Prioridade/}));
 expect(screen.getAllByTestId("status")).toHaveLength(2);
 fireEvent.click(screen.getByRole("button",{name:/Prioridade/}));
 expect(screen.getAllByTestId("status")).toHaveLength(4);
 expect(f.rpc).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled();expect(f.updateQueue).not.toHaveBeenCalled();
});

it("profissional abre em Aptos, mantém seleção manual, e posições não mudam ao filtrar",async()=>{
 const oldUser=f.user;
 try{
  f.user={...oldUser,id:"prof1",role:"profissional",usuario:"profissional"};
  const base=f.rows[0];
  f.rows=[{...base,status:"apto_atendimento"},{...base,id:"ag2",pacienteId:"p2",pacienteNome:"IDOSO TESTE",status:"apto_atendimento"},{...base,id:"ag3",pacienteId:"p3",pacienteNome:"RISCO TESTE",status:"aguardando_triagem"},{...base,id:"ag4",pacienteId:"p4",pacienteNome:"EM ANDAMENTO",status:"em_atendimento"}];
  f.patients=[...f.patients,...["p2","p3","p4"].map((id,i)=>({id,nome:["IDOSO TESTE","RISCO TESTE","EM ANDAMENTO"][i],criadoEm:"",cpf:"",cns:""}))];
  f.hydrate.mockResolvedValue(f.patients);
  renderAgenda();
  await waitFor(()=>expect(screen.getAllByTestId("status")).toHaveLength(2));
  const chip=screen.getByRole("button",{name:/^Aptos \(/});expect(chip).toHaveAttribute("aria-pressed","true");
  const position=await screen.findByTestId("position-ag1");const original=position.textContent;
  fireEvent.click(screen.getByRole("button",{name:/Normal \/ Chegada/}));
  expect(screen.getByTestId("position-ag1").textContent).toBe(original);
  fireEvent.click(screen.getByRole("button",{name:"Ver em andamento"}));
  expect(screen.getByTestId("status")).toHaveTextContent("em_atendimento");
  fireEvent.click(screen.getByRole("button",{name:/^Aptos \(/}));
  expect(screen.getByTestId("position-ag1").textContent).toBe(original);
  expect(f.rpc).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled();
 }finally{f.user=oldUser;}
});

it("permite vincular procedimento na edição sem executar remarcação nem chegada",async()=>{
 renderAgenda();fireEvent.click(await screen.findByRole("button",{name:"Editar teste"}));
 const dialog=screen.getByRole("dialog");
 fireEvent.click(within(dialog).getByRole("button",{name:"Adicionar exame ou procedimento"}));
 fireEvent.click(within(dialog).getByRole("button",{name:"Selecionar exame teste"}));
 expect(within(dialog).getByRole("button",{name:"Salvar Alterações"})).toBeDisabled();
 fireEvent.click(within(dialog).getByRole("button",{name:"Salvar procedimentos"}));
 await waitFor(()=>expect(within(dialog).queryByRole("button",{name:"Salvar procedimentos"})).toBeNull());
 expect(f.rpc).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled();
});
