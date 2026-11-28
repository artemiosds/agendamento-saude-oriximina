import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), refresh: vi.fn(), log: vi.fn(), update: vi.fn(), apply: vi.fn(), callProps: [] as any[],
  ag: [{ id: 'ag1', pacienteId: 'p1', pacienteNome: 'PACIENTE TESTE', unidadeId: 'u1', profissionalId: 'prof1', profissionalNome: 'PROF TESTE', data: '2026-10-23', hora: '08:00', status: 'aguardando_triagem' }],
  queue: [{ id: 'ag1', pacienteId: 'p1', pacienteNome: 'PACIENTE TESTE', unidadeId: 'u1', profissionalId: 'prof1', status: 'aguardando_triagem', horaChegada: '08:00' }],
  patients: [{ id: 'p1', nome: 'PACIENTE TESTE' }], toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'tecnico1', nome: 'TECNICO', usuario: 'tecnico', role: 'triagem', unidadeId: 'u1' }, isGlobalAdmin: false }) }));
vi.mock('@/contexts/PacientesContext', () => ({ usePacientes: () => ({ pacientes: f.patients }) }));
vi.mock('@/contexts/AgendamentosContext', () => ({ useAgendamentos: () => ({ agendamentos: f.ag, updateAgendamento: f.update, applyCareFlowAgendamentoUpdate: f.apply, refreshAgendamentos: f.refresh }) }));
vi.mock('@/contexts/FilaContext', () => ({ useFila: () => ({ fila: f.queue, updateFila: f.update, refreshFila: f.refresh }) }));
vi.mock('@/contexts/OperacionalContext', () => ({ useOperacional: () => ({ logAction: f.log }) }));
vi.mock('@/hooks/useCustomFields', () => ({ useCustomFields: () => ({ resolved: { fields: [] } }) }));
vi.mock('@/components/TriageReconciliationPanel', () => ({ default: () => null }));
vi.mock('@/components/ui/slider', () => ({ Slider: () => null }));
vi.mock('@/components/ChamarPacienteButton', () => ({ default: (props: any) => {
  f.callProps.push(props);
  return <button type="button" data-testid="mock-chamar-paciente">{props.buttonLabel || 'Chamar'}</button>;
} }));
vi.mock('@/components/CondicaoBadges', () => ({ default: () => null }));
vi.mock('@/components/triagem/MedicamentoBusca', () => ({ default: () => null }));
vi.mock('@/components/triagem/AlergiaBusca', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (...args: any[]) => f.from(...args), rpc: (...args: any[]) => f.rpc(...args) } }));
vi.mock('sonner', () => ({ toast: f.toast }));
vi.mock("@/hooks/useQueueViewMetadata",()=>({useQueueViewMetadata:(targets:any[])=>({complete:true,map:new Map(targets.map(t=>[t.id,{patient:{dataNascimento:t.patientId==="p2"?"1930-01-01":"1990-01-01"},patientKnown:true,risk:t.patientId==="p3"?"vermelho":"",tea:false,known:true}]))})}));
import Triagem from './Triagem';
beforeEach(() => {
  vi.clearAllMocks(); f.callProps.length = 0;
  f.from.mockImplementation(() => { const q: any = { select: () => q, eq: () => q, not: () => q, limit: () => q, maybeSingle: async () => ({ data: null, error: null }) }; return q; });
  f.refresh.mockResolvedValue(undefined); f.rpc.mockResolvedValue({ data: { already_processed: false, status: 'aguardando_triagem', agendamento: { id: 'ag1', status: 'aguardando_triagem' }, fila: { id: 'ag1' } }, error: null });
});
afterEach(cleanup);
async function open() { render(<Triagem />); fireEvent.click(screen.getByRole('button', { name: 'Iniciar triagem' })); await screen.findByLabelText('Peso (kg)'); }
describe('Triagem: bloqueio de valores antes da requisição', () => {
  it.each(['63000', '9999'])('peso %s bloqueia confirmação e rascunho sem enviar ficha', async value => {
    await open(); const calls = f.from.mock.calls.length; const rpcCalls = f.rpc.mock.calls.length;
    fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value } });
    expect(screen.getByRole('alert')).toHaveTextContent('Peso inválido. Informe um valor entre 0,5 kg e 400 kg.');
    const confirm = screen.getByRole('button', { name: 'Finalizar Triagem' });
    expect(confirm).toBeDisabled(); expect(screen.getByRole('button', { name: 'Salvar Rascunho' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Concluir e preparar próximo' })).toBeDisabled();
    fireEvent.click(confirm); expect(f.rpc).toHaveBeenCalledTimes(rpcCalls); expect(f.from).toHaveBeenCalledTimes(calls);
  });
  it('aceita vírgula decimal e recupera o botão depois da correção', async () => {
    await open(); fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '63,0' } });
    fireEvent.change(screen.getByLabelText('Altura (cm ou m)'), { target: { value: '1,56' } });
    expect(screen.getByLabelText('Peso (kg)')).toHaveValue('63.0');
    expect(screen.getByLabelText('Altura (cm ou m)')).toHaveValue('1.56');
    expect(screen.getByRole('button', { name: 'Finalizar Triagem' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Triagem: conclusão atômica e erros recuperáveis', () => {
  it('envia uma única RPC com valores normalizados e fecha somente após sucesso', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '63,0' } });
    fireEvent.change(screen.getByLabelText('Altura (cm ou m)'), { target: { value: '1,56' } });
    f.rpc.mockResolvedValueOnce({ data: { already_processed: false, status: 'apto_atendimento', agendamento: { id: 'ag1', status: 'apto_atendimento' }, fila: { id: 'ag1' } }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar Triagem' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(f.rpc).toHaveBeenLastCalledWith('concluir_triagem_atendimento', expect.objectContaining({ p_tecnico_id: 'tecnico1', p_dados_triagem: expect.objectContaining({ peso: 63, altura: 156, imc: 25.89 }), p_encaminhar_enfermagem: false }));
    expect(f.update).not.toHaveBeenCalled(); expect(f.log).not.toHaveBeenCalled();
  });
  it('mantém os valores preenchidos e permite repetir depois do erro', async () => {
    await open(); fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '63' } });
    f.rpc.mockResolvedValueOnce({ data: null, error: { code: '23514', message: 'Confira a altura' } });
    // Failure audit remains a separate diagnostic write, never a clinical fallback.
    f.from.mockReturnValueOnce({ insert: async () => ({ error: null }) });
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar Triagem' }));
    await waitFor(() => expect(f.toast.error).toHaveBeenCalledWith('Confira a altura'));
    expect(screen.getByRole('dialog')).toBeInTheDocument(); expect(screen.getByLabelText('Peso (kg)')).toHaveValue('63');
    expect(screen.getByRole('button', { name: 'Finalizar Triagem' })).toBeEnabled();
    expect(f.update).not.toHaveBeenCalled();
  });
});


describe('Triagem: chamada do paciente dentro do modal', () => {
  it('mantém o modal e os campos preenchidos e reutiliza os dados da triagem', async () => {
    await open();
    const dialog = screen.getByRole('dialog');
    const rpcCallsBeforeCallingPatient = f.rpc.mock.calls.length;
    const chamar = within(dialog).getByRole('button', { name: 'Chamar Paciente' });
    expect(chamar).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('Peso (kg)'), { target: { value: '63' } });
    fireEvent.click(chamar);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Peso (kg)')).toHaveValue('63');
    expect(f.rpc).toHaveBeenCalledTimes(rpcCallsBeforeCallingPatient);
    expect(f.update).not.toHaveBeenCalled();
    expect(screen.getAllByTestId('mock-chamar-paciente')).toHaveLength(2);
    expect(f.callProps).toContainEqual(expect.objectContaining({
      unidadeId: 'u1',
      pacienteNome: 'PACIENTE TESTE',
      profissionalNome: 'PROF TESTE',
      defaultLocal: 'Sala de Triagem',
      buttonLabel: 'Chamar Paciente',
    }));
  });
});

describe('Triagem: finalização normal e preparação opcional do próximo', () => {
  it('finaliza liberando para o profissional sem preparar nem chamar o próximo', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '63' } });
    f.rpc.mockResolvedValueOnce({ data: { already_processed: false, status: 'apto_atendimento',
      agendamento: { id: 'ag1', status: 'apto_atendimento' }, fila: { id: 'ag1' } }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar Triagem' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(f.rpc).toHaveBeenLastCalledWith('concluir_triagem_atendimento', expect.objectContaining({
      p_encaminhar_enfermagem: false, p_dados_triagem: expect.objectContaining({ peso: 63 }),
    }));
    expect(f.apply).toHaveBeenCalledWith(expect.objectContaining({ status: 'apto_atendimento' }));
    expect(screen.queryByText('Próximo paciente na fila de triagem')).not.toBeInTheDocument();
    expect(f.update).not.toHaveBeenCalled();
    expect(f.toast.success).toHaveBeenCalledWith('Encaminhado diretamente!');
  });

  it('mantém o botão opcional de preparar próximo e o encaminhamento direto existente', async () => {
    await open();
    f.rpc.mockResolvedValueOnce({ data: { already_processed: false, status: 'apto_atendimento',
      agendamento: { id: 'ag1', status: 'apto_atendimento' }, fila: { id: 'ag1' } }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Concluir e preparar próximo' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(f.rpc).toHaveBeenLastCalledWith('concluir_triagem_atendimento', expect.objectContaining({
      p_encaminhar_enfermagem: false,
    }));
    expect(f.toast.info).toHaveBeenCalledWith('Triagem concluída. Não há outro paciente aguardando na fila.');
  });

  it('preserva a ficha e permite tentar a finalização normal novamente após falha', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '63' } });
    f.rpc.mockResolvedValueOnce({ data: null, error: { code: '40001', message: 'Atualize e tente novamente' } });
    f.from.mockReturnValueOnce({ insert: async () => ({ error: null }) });
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar Triagem' }));
    await waitFor(() => expect(f.toast.error).toHaveBeenCalledWith('Atualize e tente novamente'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Peso (kg)')).toHaveValue('63');
    expect(screen.getByRole('button', { name: 'Finalizar Triagem' })).toBeEnabled();
    expect(f.update).not.toHaveBeenCalled();
  });
});

it("filtra a fila da Triagem sem renumerar sua posição oficial nem executar ações de atendimento",()=>{
 const original={ag:f.ag,queue:f.queue,patients:f.patients};
 try{
  f.ag=[...original.ag,{...original.ag[0],id:"ag2",pacienteId:"p2",pacienteNome:"IDOSO TESTE"},{...original.ag[0],id:"ag3",pacienteId:"p3",pacienteNome:"RISCO TESTE"}];
  f.queue=[...original.queue,{...original.queue[0],id:"ag2",pacienteId:"p2",pacienteNome:"IDOSO TESTE",horaChegada:"08:20"},{...original.queue[0],id:"ag3",pacienteId:"p3",pacienteNome:"RISCO TESTE",horaChegada:"08:30"}];
  f.patients=[...original.patients,{id:"p2",nome:"IDOSO TESTE"},{id:"p3",nome:"RISCO TESTE"}];
  render(<Triagem/>);
  expect(screen.getAllByRole("button",{name:"Iniciar triagem"})).toHaveLength(3);
  fireEvent.click(screen.getByRole("button",{name:/Normal \/ Chegada/}));
  expect(screen.getAllByRole("button",{name:"Iniciar triagem"})).toHaveLength(1);
  expect(screen.queryByText("RISCO TESTE")).toBeNull();
  expect(screen.getByText(/risco vermelho\/laranja/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/Prioridade/}));
  expect(screen.getAllByRole("button",{name:"Iniciar triagem"})).toHaveLength(2);
  expect(screen.getByText("1º nesta visão")).toBeTruthy();
  expect(screen.getByText("2º nesta visão")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/Prioridade/}));
  expect(screen.getAllByRole("button",{name:"Iniciar triagem"})).toHaveLength(3);
  expect(f.rpc).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled();
 }finally{f.ag=original.ag;f.queue=original.queue;f.patients=original.patients;}
});

it("exibe procedimento agendado somente do vínculo exato da triagem",()=>{const original=f.ag;try{f.ag=[{...original[0],customData:{procedimentos_agendados:[{codigo:"0205010040",nome:"EXAME TESTE"}]}} as any];render(<Triagem/>);expect(screen.getByText("EXAME TESTE")).toBeTruthy();expect(screen.getByText("Procedimentos agendados")).toBeTruthy();expect(f.rpc).not.toHaveBeenCalled();}finally{f.ag=original;}});
