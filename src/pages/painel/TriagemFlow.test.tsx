import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ customFields: [] as any[], rootRender: vi.fn(), cardRender: vi.fn(), from: vi.fn(), rpc: vi.fn(), refresh: vi.fn(), log: vi.fn(), update: vi.fn(), apply: vi.fn(), callProps: [] as any[],
  ag: [{ id: 'ag1', pacienteId: 'p1', pacienteNome: 'PACIENTE TESTE', unidadeId: 'u1', profissionalId: 'prof1', profissionalNome: 'PROF TESTE', data: '2026-10-23', hora: '08:00', status: 'aguardando_triagem' }],
  queue: [{ id: 'ag1', pacienteId: 'p1', pacienteNome: 'PACIENTE TESTE', unidadeId: 'u1', profissionalId: 'prof1', status: 'aguardando_triagem', horaChegada: '08:00' }],
  patients: [{ id: 'p1', nome: 'PACIENTE TESTE' }], toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'tecnico1', nome: 'TECNICO', usuario: 'tecnico', role: 'triagem', unidadeId: 'u1' }, isGlobalAdmin: false }) }));
vi.mock('@/contexts/PacientesContext', () => ({ usePacientes: () => ({ pacientes: f.patients }) }));
vi.mock('@/contexts/AgendamentosContext', () => ({ useAgendamentos: () => ({ agendamentos: f.ag, updateAgendamento: f.update, applyCareFlowAgendamentoUpdate: f.apply, refreshAgendamentos: f.refresh }) }));
vi.mock('@/contexts/FilaContext', () => ({ useFila: () => ({ fila: f.queue, updateFila: f.update, refreshFila: f.refresh }) }));
vi.mock('@/contexts/OperacionalContext', () => ({ useOperacional: () => ({ logAction: f.log }) }));
vi.mock('@/hooks/useCustomFields', () => ({ useCustomFields: () => ({ resolved: { fields: f.customFields } }) }));
vi.mock('@/components/TriageReconciliationPanel', () => ({ default: () => { f.rootRender(); return null; } }));
vi.mock('@/components/ui/slider', () => ({ Slider: () => null }));
vi.mock('@/components/ChamarPacienteButton', () => ({ default: (props: any) => {
  f.callProps.push(props);
  return <button type="button" data-testid="mock-chamar-paciente">{props.buttonLabel || 'Chamar'}</button>;
} }));
vi.mock('@/components/CondicaoBadges', () => ({ default: () => { f.cardRender(); return null; } }));
vi.mock('@/components/triagem/MedicamentoBusca', () => ({ default: () => null }));
vi.mock('@/components/triagem/AlergiaBusca', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (...args: any[]) => f.from(...args), rpc: (...args: any[]) => f.rpc(...args) } }));
vi.mock('sonner', () => ({ toast: f.toast }));
vi.mock("@/hooks/useQueueViewMetadata",()=>({useQueueViewMetadata:(targets:any[])=>({complete:true,map:new Map(targets.map(t=>[t.id,{patient:{dataNascimento:t.patientId==="p2"?"1930-01-01":"1990-01-01"},patientKnown:true,risk:t.patientId==="p3"?"vermelho":"",tea:false,known:true}]))})}));
import Triagem from './Triagem';
beforeEach(() => {
  vi.clearAllMocks(); f.callProps.length = 0; f.customFields=[];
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


describe('Triagem: isolamento de renderização e dados do editor', () => {
  it('50 cartões e a página não renderizam ao digitar vitais, textos ou selecionar risco e comorbidade', async () => {
    const original = { ag: f.ag, queue: f.queue, patients: f.patients };
    try {
      f.ag = Array.from({length:50},(_,i)=>({...original.ag[0],id:`ag${i}`,pacienteId:`p${i}`,pacienteNome:`PACIENTE ${i}`}));
      f.queue = f.ag.map(ag=>({...original.queue[0],id:ag.id,pacienteId:ag.pacienteId,pacienteNome:ag.pacienteNome}));
      f.patients = f.ag.map(ag=>({id:ag.pacienteId,nome:ag.pacienteNome}));
      render(<Triagem/>);
      expect(f.cardRender).toHaveBeenCalledTimes(50);
      fireEvent.click(screen.getAllByRole('button',{name:'Iniciar triagem'})[0]);
      const peso = await screen.findByLabelText('Peso (kg)');
      await waitFor(()=>expect(screen.getByRole('button',{name:'Puxar dados anteriores'})).toBeEnabled());
      const parentRenders=f.rootRender.mock.calls.length, cardRenders=f.cardRender.mock.calls.length;
      for(const value of ['6','63','63.5'])fireEvent.change(peso,{target:{value}});
      for(const [label,value] of [['Altura (cm ou m)','170'],['Pressão Arterial','120/80'],['Temperatura (°C)','36.5'],['FC (bpm)','72'],['SatO2 (%)','98'],['Glicemia (mg/dL)','90']]){
        fireEvent.change(screen.getByLabelText(label),{target:{value}});
        expect(screen.getByLabelText(label)).toHaveValue(label.includes('Altura')||label.includes('Pressão')?value:Number(value));
      }
      fireEvent.change(screen.getByPlaceholderText('Queixa principal do paciente...'),{target:{value:'Queixa sem perda da última letra'}});
      fireEvent.change(screen.getByPlaceholderText(/Detalhe a evolução/),{target:{value:'Histórico preenchido'}});
      fireEvent.change(screen.getByPlaceholderText('Observações relevantes da triagem...'),{target:{value:'Observação preenchida'}});
      fireEvent.click(screen.getByRole('checkbox',{name:'Hipertensão'}));
      fireEvent.click(screen.getByRole('button',{name:/VERDE/i}));
      expect(peso).toHaveValue('63.5');
      expect(f.rootRender).toHaveBeenCalledTimes(parentRenders);
      expect(f.cardRender).toHaveBeenCalledTimes(cardRenders);
      expect(f.rpc).toHaveBeenCalledTimes(1); // only the authorized start
      expect(screen.getByRole('dialog')).toHaveClass('backdrop-blur-none');
    } finally { f.ag=original.ag;f.queue=original.queue;f.patients=original.patients; }
  });

  it('salva o último texto digitado sem aguardar timer ou blur e preserva o formulário no rascunho', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Peso (kg)'),{target:{value:'63,5'}});
    fireEvent.change(screen.getByLabelText('Altura (cm ou m)'),{target:{value:'170'}});
    fireEvent.change(screen.getByPlaceholderText('Queixa principal do paciente...'),{target:{value:'Última letra Z'}});
    fireEvent.change(screen.getByPlaceholderText(/Detalhe a evolução/),{target:{value:'HDA completa Z'}});
    fireEvent.change(screen.getByPlaceholderText('Observações relevantes da triagem...'),{target:{value:'Observação Z'}});
    fireEvent.click(screen.getByRole('button',{name:'Salvar Rascunho'}));
    await waitFor(()=>expect(f.toast.success).toHaveBeenCalledWith('Rascunho da triagem salvo!'));
    expect(f.rpc).toHaveBeenLastCalledWith('salvar_rascunho_triagem_atendimento',expect.objectContaining({p_dados_triagem:expect.objectContaining({peso:63.5,altura:170,queixa:'Última letra Z',observacoes:'Observação Z',custom_data:expect.objectContaining({historico_queixa:'HDA completa Z'})})}));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(f.apply).toHaveBeenCalledTimes(1); // start only; draft doesn't release
  });

  it('mantém o editor aberto durante a confirmação e impede duas finalizações concorrentes', async () => {
    await open();
    let finish!: (value: any) => void;
    f.rpc.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    fireEvent.click(screen.getByRole('button',{name:'Finalizar Triagem'}));
    fireEvent.click(screen.getByRole('button',{name:'Finalizar Triagem'}));
    fireEvent.keyDown(screen.getByRole('dialog'),{key:'Escape'});
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(f.rpc).toHaveBeenCalledTimes(2); // start + one completion
    finish({data:{already_processed:false,status:'apto_atendimento',agendamento:{id:'ag1',status:'apto_atendimento'},fila:{id:'ag1'}},error:null});
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

it('preserva campos personalizados, Manchester e histórico importado apenas em campos vazios',async()=>{
 f.customFields=[{id:'campo1',nome:'avaliacao_especifica',rotulo:'Avaliação específica',tipo:'checkbox',opcoes:[],obrigatorio:false,ativo:true,ordem:1,valorPadrao:'',mostrarListagem:false}];
 f.from.mockImplementation((table:string)=>{
   const data=table==='agendamentos'?[{id:'anterior'}]:null;
   const q:any={select:()=>q,eq:()=>q,not:()=>q,in:()=>q,order:()=>q,limit:()=>q,
     then:(resolve:any,reject:any)=>Promise.resolve({data,error:null}).then(resolve,reject),
     maybeSingle:async()=>({data:table==='triage_records'?{alergias:['Alergia histórica'],medicamentos:['Medicamento histórico'],custom_data:{comorbidades:['Diabetes']},confirmado_em:'2026-10-20T08:00:00Z'}:null,error:null})};return q;
 });
 await open();
 await screen.findByText('Alergia histórica');
 expect(screen.getByText('Medicamento histórico')).toBeInTheDocument();
 expect(screen.getByRole('checkbox',{name:'Diabetes'})).toBeChecked();
 fireEvent.click(screen.getByRole('checkbox',{name:'Hipertensão'}));
 fireEvent.click(screen.getByRole('checkbox',{name:'Avaliação específica'}));
 fireEvent.click(screen.getByRole('button',{name:/LARANJA/i}));
 fireEvent.click(screen.getByRole('button',{name:'Puxar dados anteriores'}));
 await waitFor(()=>expect(f.toast.success).toHaveBeenCalledWith('Dados anteriores carregados nos campos vazios. Confira e confirme com o paciente.'));
 expect(screen.getByRole('checkbox',{name:'Hipertensão'})).toBeChecked();
 fireEvent.click(screen.getByRole('button',{name:'Salvar Rascunho'}));
 await waitFor(()=>expect(f.rpc).toHaveBeenLastCalledWith('salvar_rascunho_triagem_atendimento',expect.objectContaining({p_dados_triagem:expect.objectContaining({classificacao_risco:'laranja',alergias:['Alergia histórica'],medicamentos:['Medicamento histórico'],custom_data:expect.objectContaining({avaliacao_especifica:true,comorbidades:['Diabetes','Hipertensão']})})})));
});

it('fechar e reabrir inicia uma ficha isolada, sem reaplicar respostas atrasadas de histórico',async()=>{
 let returnHistory!: (value:any)=>void;
 f.from.mockImplementation((table:string)=>{
  const q:any={select:()=>q,eq:()=>q,not:()=>q,in:()=>q,order:()=>q,limit:()=>q,
   then:(resolve:any,reject:any)=>Promise.resolve({data:table==='agendamentos'?[{id:'anterior'}]:null,error:null}).then(resolve,reject),
   maybeSingle:()=>new Promise(resolve=>{returnHistory=resolve;})};return q;
 });
 await open();
 await waitFor(()=>expect(returnHistory).toBeTypeOf('function'));
 const stale=returnHistory;
 fireEvent.change(screen.getByLabelText('Peso (kg)'),{target:{value:'65'}});
 fireEvent.click(screen.getByRole('button',{name:'Close'}));
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Iniciar triagem'}));
 await screen.findByLabelText('Peso (kg)');
 expect(screen.getByLabelText('Peso (kg)')).toHaveValue('');
 stale({data:{alergias:['DADO ATRASADO'],medicamentos:[],custom_data:{},confirmado_em:'2026-10-20'},error:null});
 await waitFor(()=>expect(screen.queryByText('DADO ATRASADO')).not.toBeInTheDocument());
});

describe('Triagem: chamada órfã não herda outro atendimento', () => {
  async function action(name: string) {
    render(<Triagem />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Mais ações da triagem' }), { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('menuitem', { name }));
    fireEvent.click(screen.getByRole('button', { name: name === 'Excluir da triagem' ? 'Excluir' : 'Liberar' }));
  }
  function queries(confirmed = false, changed = false) {
    const reads: Array<[string, string, any]> = [];
    const writes = vi.fn();
    f.from.mockImplementation((table: string) => {
      let updating = false;
      const q: any = {
        select: () => q, eq: (key: string, value: any) => { reads.push([table, key, value]); return q; },
        in: () => q, not: () => q, limit: () => q,
        update: (value: any) => { updating = true; writes(table, value); return q; },
        maybeSingle: async () => ({ error: null, data: table === 'fila_espera'
          ? (updating ? { id: 'ag1' } : { id: 'ag1', paciente_id: 'p1', unidade_id: 'u1', status: changed ? 'apto_atendimento' : 'aguardando_triagem' })
          : table === 'triage_records' && confirmed ? { id: 'confirmed' } : null }),
      };
      return q;
    });
    return { reads, writes };
  }
  it('remove apenas a chamada órfã e não consulta a triagem do outro agendamento', async () => {
    const original = f.ag;
    try {
      f.ag = [{ ...original[0], id: 'outro-agendamento', status: 'apto_atendimento' }];
      const { reads, writes } = queries();
      await action('Excluir da triagem');
      await waitFor(() => expect(f.toast.success).toHaveBeenCalledWith('Paciente removido da fila de triagem.'));
      expect(reads).toContainEqual(['triage_records', 'agendamento_id', 'ag1']);
      expect(reads.some(([, , value]) => value === 'outro-agendamento')).toBe(false);
      expect(writes).toHaveBeenCalledExactlyOnceWith('fila_espera', { status: 'excluido_da_fila_triagem' });
      expect(f.log).toHaveBeenCalledWith(expect.objectContaining({ entidadeId: 'ag1', detalhes: expect.objectContaining({ motivo_alteracao: expect.any(String) }) }));
    } finally { f.ag = original; }
  });
  it('não libera outro agendamento quando a chamada não tem vínculo existente', async () => {
    const original = f.ag;
    try {
      f.ag = [{ ...original[0], id: 'outro-agendamento', status: 'apto_atendimento' }];
      const { reads, writes } = queries();
      await action('Liberar sem triagem');
      await waitFor(() => expect(f.toast.error).toHaveBeenCalledWith('O agendamento desta chamada não existe mais. Remova esta chamada da triagem e atualize a fila.'));
      expect(reads).toContainEqual(['agendamentos', 'id', 'ag1']);
      expect(writes).not.toHaveBeenCalled();
    } finally { f.ag = original; }
  });
  it('preserva chamada com triagem confirmada no vínculo exato', async () => {
    const { writes } = queries(true);
    await action('Excluir da triagem');
    await waitFor(() => expect(f.toast.error).toHaveBeenCalledWith('A triagem deste agendamento já foi concluída. Não é possível removê-lo da triagem.'));
    expect(writes).not.toHaveBeenCalled();
  });
  it('não remove chamada que já avançou para atendimento', async () => {
    const { writes } = queries(false, true);
    await action('Excluir da triagem');
    await waitFor(() => expect(f.toast.error).toHaveBeenCalledWith(expect.stringContaining('não está mais na fila de triagem')));
    expect(writes).not.toHaveBeenCalled();
  });
});
