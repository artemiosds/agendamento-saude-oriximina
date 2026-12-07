import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ProfissionaisExternos from './ProfissionaisExternos';

const f = vi.hoisted(() => ({
  canManage: true, rpc: vi.fn(), reads: [] as { table: string; filters: [string, unknown][] }[],
  quotas: [] as any[], appointments: [] as any[], toast: { error: vi.fn(), success: vi.fn() },
  units: [{ id: 'unit-1', nome: 'Unidade Um' }],
  professionals: [{ id: 'prof-1', nome: 'Médico Teste', profissao: 'Médico', role: 'profissional', ativo: true }],
  availabilities: [{ id: 'disp-1', profissionalId: 'prof-1', unidadeId: 'unit-1', dataInicio: '2026-11-01', dataFim: '2026-12-31', diasSemana: [3], horaInicio: '10:00', horaFim: '11:00', vagasPorDia: 10 }],
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'master', role: 'master', unidadeId: 'unit-1' } }) }));
vi.mock('@/contexts/PermissionsContext', () => ({ usePermissions: () => ({ can: () => f.canManage }) }));
vi.mock('@/contexts/OperacionalContext', () => ({ useOperacional: () => ({ unidades: f.units, funcionarios: f.professionals, disponibilidades: f.availabilities }) }));
vi.mock('@/hooks/useUnidadeFilter', () => ({ useUnidadeFilter: () => ({ unidadesVisiveis: f.units, profissionaisVisiveis: f.professionals, isGlobalAdmin: false, userUnidadeId: 'unit-1' }) }));
vi.mock('@/lib/utils', async original => ({ ...await original<typeof import('@/lib/utils')>(), todayLocalStr: () => '2026-12-07' }));
vi.mock('sonner', () => ({ toast: f.toast }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  functions: { invoke: async () => ({ data: { profissionais: [{ id: 'ext-1', nome: 'Parceiro Teste', email: 'externo@example.test', unidade_id: 'unit-1', ativo: true }] }, error: null }) },
  rpc: f.rpc,
  from: (table: string) => {
    const read = { table, filters: [] as [string, unknown][] }; f.reads.push(read);
    const result = () => ({ data: table === 'quotas_externas' ? f.quotas : table === 'agendamentos_externos' ? f.appointments : table === 'pacientes' ? f.appointments.map(a => ({ id: a.paciente_id, nome: `Paciente ${a.paciente_id}` })) : [], error: null });
    const query: any = { select: () => query, order: () => query, eq: (key: string, value: unknown) => { read.filters.push([key, value]); return query; }, in: () => query, then: (resolve: any, reject: any) => Promise.resolve(result()).then(resolve, reject) };
    return query;
  },
} }));

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  f.canManage = true; f.reads = []; f.toast.error.mockClear(); f.toast.success.mockClear(); f.rpc.mockReset();
  f.quotas = [{ id: 'old-quota', profissional_externo_id: 'ext-1', profissional_interno_id: 'prof-1', unidade_id: 'unit-1', vagas_total: 5, vagas_usadas: 5, periodo_inicio: '2026-11-18', periodo_fim: '2026-11-18', turno: 'manha', horario_inicio: '10:00', horario_fim: '11:00', especialidade: 'Médico', ativo: true }];
  f.appointments = Array.from({ length: 5 }, (_, i) => ({ id: `appt-${i}`, paciente_id: `p${i}`, data: '2026-11-18', horario: '10:00', status: 'agendado' }));
  f.rpc.mockImplementation(async (name, args) => {
    if (name === 'manage_external_quota' && args.p_action === 'create') f.quotas = [...f.quotas, { ...args.p_payload, id: 'new-quota', vagas_usadas: 0 }];
    return { data: { id: 'new-quota' }, error: null };
  });
});
afterEach(() => { cleanup(); Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView'); });
async function list() {
  render(<ProfissionaisExternos />);
  fireEvent.click(await screen.findByTitle('Consultar cotas e agendamentos por cota'));
}
async function renew() {
  await list(); fireEvent.click(screen.getByTitle('Renovar / Nova Cota'));
  return within(screen.getByRole('dialog', { name: 'Renovar / Nova Cota' }));
}
async function fillRenewal(dialog: ReturnType<typeof within>, date = '2026-12-16') {
  fireEvent.change(dialog.getByLabelText('Nova data *'), { target: { value: date } });
  if (date === '2026-12-16') {
    fireEvent.click(dialog.getByRole('combobox', { name: 'Disponibilidade nesta data' }));
    fireEvent.click(await screen.findByRole('option', { name: /10:00–11:00/ }));
  }
  fireEvent.change(dialog.getByLabelText('Justificativa da renovação *'), { target: { value: 'Nova oferta de dezembro' } });
}

it('cria cota limpa pela ação create, audita o motivo e mantém cinco agendamentos da cota antiga', async () => {
  const old = structuredClone(f.quotas[0]), history = structuredClone(f.appointments);
  const dialog = await renew(); await fillRenewal(dialog);
  fireEvent.click(dialog.getByRole('button', { name: 'Criar Nova Cota' }));
  await waitFor(() => expect(f.rpc).toHaveBeenCalledTimes(1));
  expect(f.rpc).toHaveBeenCalledWith('manage_external_quota', {
    p_action: 'create', p_quota_id: null, p_motivo_alteracao: 'Nova oferta de dezembro',
    p_payload: { profissional_externo_id: 'ext-1', profissional_interno_id: 'prof-1', unidade_id: 'unit-1', especialidade: 'Médico', vagas_total: 5, vagas_usadas: 0, turno: 'manha', horario_inicio: '10:00', horario_fim: '11:00', periodo_inicio: '2026-12-16', periodo_fim: '2026-12-16', ativo: true },
  });
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Criar Nova Cota' })).not.toBeInTheDocument());
  expect(f.quotas[0]).toEqual(old); expect(f.appointments).toEqual(history);
  expect(f.quotas[1]).toMatchObject({ id: 'new-quota', vagas_total: 5, vagas_usadas: 0 });
  expect(screen.getByText('PROGRAMADA')).toBeInTheDocument(); expect(screen.queryByText('Configuração inválida')).not.toBeInTheDocument();
  fireEvent.click(screen.getAllByTitle('Ver Agenda')[0]);
  for (let i = 0; i < 5; i++) expect(await screen.findByText(`Paciente p${i}`)).toBeInTheDocument();
  expect(f.reads.find(r => r.table === 'agendamentos_externos')?.filters).toContainEqual(['cota_id', 'old-quota']);
  expect(f.reads.filter(r => r.table === 'quotas_externas').every(r => r.filters.some(([key, value]) => key === 'unidade_id' && value === 'unit-1'))).toBe(true);
});

it('permite adicionar profissional com cota esgotada no histórico pelo botão +', async () => {
  render(<ProfissionaisExternos />); fireEvent.click(await screen.findByTitle('Adicionar Cotas'));
  const checkbox = screen.getByRole('checkbox', { name: 'Selecionar Médico Teste' });
  expect(checkbox).toBeEnabled(); fireEvent.click(checkbox); expect(checkbox).toBeChecked();
  expect(screen.queryByText('Quota já cadastrada')).not.toBeInTheDocument(); expect(f.rpc).not.toHaveBeenCalled();
});

it('permite criar pelo + uma cota em nova data usando a criação em lote existente', async () => {
  render(<ProfissionaisExternos />); fireEvent.click(await screen.findByTitle('Adicionar Cotas'));
  const dialog = within(screen.getByRole('dialog', { name: 'Adicionar Quotas' }));
  fireEvent.click(dialog.getByRole('checkbox', { name: 'Selecionar Médico Teste' }));
  for (const label of ['Início da nova cota', 'Fim da nova cota']) fireEvent.change(dialog.getByLabelText(label), { target: { value: '2026-12-16' } });
  fireEvent.click(dialog.getByRole('combobox', { name: 'Disponibilidade de Médico Teste' }));
  fireEvent.click(await screen.findByRole('option', { name: '10:00–11:00' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Adicionar 1 Quota(s)' }));
  await waitFor(() => expect(f.rpc).toHaveBeenCalledTimes(1));
  expect(f.rpc).toHaveBeenCalledWith('manage_external_quotas', { p_payloads: [expect.objectContaining({ profissional_externo_id: 'ext-1', profissional_interno_id: 'prof-1', unidade_id: 'unit-1', periodo_inicio: '2026-12-16', periodo_fim: '2026-12-16', vagas_total: 5, vagas_usadas: 0, horario_inicio: '10:00', horario_fim: '11:00' })] });
  expect(f.quotas[0].vagas_usadas).toBe(5);
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Adicionar Quotas' })).not.toBeInTheDocument());
});

it('permite menos vagas na nova cota, preservando o contador da antiga', async () => {
  const dialog = await renew(); await fillRenewal(dialog);
  fireEvent.change(dialog.getByLabelText('Vagas Totais'), { target: { value: '3' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Criar Nova Cota' }));
  await waitFor(() => expect(f.rpc).toHaveBeenCalled());
  expect(f.rpc.mock.calls[0][1].p_payload).toMatchObject({ vagas_total: 3, vagas_usadas: 0 }); expect(f.quotas[0].vagas_usadas).toBe(5);
});

it('bloqueia renovação sem disponibilidade para a data e sem justificativa', async () => {
  const dialog = await renew();
  fireEvent.click(dialog.getByRole('button', { name: 'Criar Nova Cota' }));
  expect(f.toast.error).toHaveBeenCalledWith('Informe o motivo da alteração.');
  await fillRenewal(dialog, '2026-12-17');
  fireEvent.click(dialog.getByRole('button', { name: 'Criar Nova Cota' }));
  expect(f.toast.error).toHaveBeenCalledWith('Não há disponibilidade do profissional para esta unidade e data.'); expect(f.rpc).not.toHaveBeenCalled();
});

it('renova por período com justificativa, sem atualizar ou desativar a cota antiga', async () => {
  const dialog = await renew();
  fireEvent.click(dialog.getByRole('combobox', { name: 'Validade da nova cota' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Período' }));
  for (const [label, value] of [['Início Período', '2026-12-16'], ['Fim Período', '2026-12-31'], ['Horário Início', '10:00'], ['Horário Fim', '11:00'], ['Justificativa da renovação *', 'Renovação mensal']]) fireEvent.change(dialog.getByLabelText(label), { target: { value } });
  fireEvent.click(dialog.getByRole('button', { name: 'Criar Nova Cota' }));
  await waitFor(() => expect(f.rpc).toHaveBeenCalledTimes(1));
  expect(f.rpc.mock.calls[0][1]).toMatchObject({ p_action: 'create', p_quota_id: null, p_motivo_alteracao: 'Renovação mensal', p_payload: { periodo_inicio: '2026-12-16', periodo_fim: '2026-12-31' } });
  expect(f.quotas[0].ativo).toBe(true);
});

it('mantém a trava de vagas usadas na edição e não oferece renovação sem permissão', async () => {
  await list(); fireEvent.click(screen.getByTitle('Editar'));
  const dialog = within(screen.getByRole('dialog', { name: 'Editar Cota' }));
  fireEvent.change(dialog.getByLabelText('Vagas Totais'), { target: { value: '3' } });
  fireEvent.change(dialog.getByLabelText('Motivo da alteração *'), { target: { value: 'Ajustar total' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Salvar Alterações' }));
  expect(f.rpc).not.toHaveBeenCalled(); expect(f.toast.error).toHaveBeenCalledWith(expect.stringContaining('já existem 5 agendamentos'));
  cleanup(); f.canManage = false; await list();
  expect(screen.queryByTitle('Renovar / Nova Cota')).not.toBeInTheDocument(); expect(screen.queryByTitle('Editar')).not.toBeInTheDocument();
});

it('não duplica a nova cota quando o botão é acionado duas vezes durante a gravação', async () => {
  const dialog = await renew(); await fillRenewal(dialog);
  let finish!: (value: unknown) => void;
  f.rpc.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const save = dialog.getByRole('button', { name: 'Criar Nova Cota' });
  fireEvent.click(save); fireEvent.click(save);
  expect(f.rpc).toHaveBeenCalledTimes(1);
  finish({ data: { id: 'new-quota' }, error: null });
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Criar Nova Cota' })).not.toBeInTheDocument());
  expect(f.quotas[0]).toMatchObject({ id: 'old-quota', vagas_usadas: 5, ativo: true });
});
