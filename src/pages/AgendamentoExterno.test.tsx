import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AgendamentoExterno from './AgendamentoExterno';

const f = vi.hoisted(() => ({ quotas: [] as any[], rpc: vi.fn(), toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('sonner', () => ({ toast: f.toast }));
vi.mock('@/lib/utils', async original => ({ ...await original<typeof import('@/lib/utils')>(), todayLocalStr: () => '2026-12-07' }));
vi.mock('@/components/CalendarioDisponibilidade', () => ({ CalendarioDisponibilidade: ({ availableDates, onSelectDate }: any) => <div role="group" aria-label="Datas da cota">{availableDates.map((date: string) => <button key={date} onClick={() => onSelectDate(date)}>{date}</button>)}</div> }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  rpc: f.rpc,
  from: (table: string) => {
    const data = () => table === 'quotas_externas' ? f.quotas : table === 'unidades' ? [{ id: 'unit-1', nome: 'Unidade Um' }]
      : table === 'funcionarios' ? [{ id: 'prof-1', nome: 'Médico Teste', profissao: 'Médico', tempo_atendimento: 30 }]
      : table === 'disponibilidades' ? [
        { profissional_id: 'prof-1', unidade_id: 'unit-1', data_inicio: '2026-12-01', data_fim: '2026-12-31', dias_semana: [3], hora_inicio: '10:00', hora_fim: '11:00', vagas_por_hora: 2, duracao_consulta: 30 },
        { profissional_id: 'prof-1', unidade_id: 'unit-1', data_inicio: '2026-12-01', data_fim: '2026-12-31', dias_semana: [3], hora_inicio: '13:00', hora_fim: '14:00', vagas_por_hora: 2, duracao_consulta: 30 },
      ] : [];
    const query: any = { select: () => query, eq: () => query, order: () => query, then: (resolve: any, reject: any) => Promise.resolve({ data: data(), error: null }).then(resolve, reject) };
    return query;
  },
} }));
const base = { profissional_externo_id: 'ext-1', profissional_interno_id: 'prof-1', unidade_id: 'unit-1', vagas_total: 5, vagas_usadas: 0, turno: 'manha', horario_inicio: '10:00', horario_fim: '11:00', ativo: true };
beforeEach(() => {
  sessionStorage.setItem('external_professional', JSON.stringify({ id: 'ext-1', nome: 'Parceiro Teste', unidade_id: 'unit-1' }));
  f.toast.error.mockClear(); f.toast.success.mockClear(); f.rpc.mockReset();
  f.quotas = [
    { ...base, id: 'old-quota', periodo_inicio: '2026-11-18', periodo_fim: '2026-11-18', vagas_usadas: 5 },
    { ...base, id: 'renewed-quota', periodo_inicio: '2026-12-16', periodo_fim: '2026-12-16' },
    { ...base, id: 'another-quota', periodo_inicio: '2026-12-23', periodo_fim: '2026-12-23', vagas_total: 3, vagas_usadas: 1 },
    { ...base, id: 'expired-with-balance', periodo_inicio: '2026-11-25', periodo_fim: '2026-11-25' },
  ];
  f.rpc.mockImplementation(async (name: string) => ({ data: name === 'external_patient_search' ? [{ id: 'patient-1', nome: 'Paciente Teste', cpf: '', cns: '', can_edit: false }] : {}, error: null }));
});
afterEach(() => { cleanup(); sessionStorage.clear(); });
async function open() { render(<MemoryRouter><AgendamentoExterno /></MemoryRouter>); await screen.findByRole('button', { name: /Vagas para 16\/12\/2026/ }); }

it('exibe cotas separadas por data e saldo, sem oferecer cotas vencidas ou esgotadas', async () => {
  await open();
  expect(screen.getByRole('button', { name: /Vagas para 16\/12\/2026/ })).toHaveTextContent('5 vagas');
  expect(screen.getByRole('button', { name: /Vagas para 23\/12\/2026/ })).toHaveTextContent('2 vagas');
  expect(screen.queryByRole('button', { name: /Vagas para 18\/11\/2026/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Vagas para 25\/11\/2026/ })).not.toBeInTheDocument();
});

it.each(['renewed-quota', 'period-quota'])('restringe datas e horários e consome a cota escolhida, inclusive com ofertas sobrepostas: %s', async quotaId => {
  const isPeriod = quotaId === 'period-quota';
  if (isPeriod) f.quotas.push({ ...base, id: quotaId, periodo_inicio: '2026-12-16', periodo_fim: '2026-12-17' });
  const old = structuredClone(f.quotas[0]); await open();
  fireEvent.click(screen.getByRole('button', { name: isPeriod ? /Período de 16\/12\/2026 a 17\/12\/2026/ : /Vagas para 16\/12\/2026/ }));
  expect(screen.getByRole('group', { name: 'Datas da cota' })).toHaveTextContent('2026-12-16');
  expect(screen.queryByRole('button', { name: '2026-12-23' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '2026-12-16' }));
  expect(screen.getByRole('button', { name: '10:30' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '13:00' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '10:00' }));
  const search = screen.getByPlaceholderText('Buscar por nome, CPF ou CNS...');
  fireEvent.change(search, { target: { value: 'Paciente' } }); fireEvent.keyDown(search, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('button', { name: /Paciente Teste/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Agendar' }));
  await waitFor(() => expect(f.rpc).toHaveBeenCalledWith('create_external_appointment', { p_cota_id: quotaId, p_paciente_id: 'patient-1', p_data: '2026-12-16', p_hora: '10:00' }));
  expect(f.quotas[0]).toEqual(old); expect(f.toast.error).not.toHaveBeenCalled();
});

it('limpa data e horário quando o agendador troca entre duas cotas do mesmo médico', async () => {
  await open(); fireEvent.click(screen.getByRole('button', { name: /Vagas para 16\/12\/2026/ }));
  fireEvent.click(screen.getByRole('button', { name: '2026-12-16' })); fireEvent.click(screen.getByRole('button', { name: '10:00' }));
  fireEvent.click(screen.getByRole('button', { name: /Vagas para 23\/12\/2026/ }));
  expect(screen.queryByRole('button', { name: '2026-12-16' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '2026-12-23' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '10:00' })).not.toBeInTheDocument(); expect(f.rpc).not.toHaveBeenCalled();
});

it('exibe o período e oferece somente datas cobertas pela cota escolhida', async () => {
  f.quotas = [...f.quotas, { ...base, id: 'period-quota', periodo_inicio: '2026-12-16', periodo_fim: '2026-12-30' }];
  await open(); fireEvent.click(screen.getByRole('button', { name: /Período de 16\/12\/2026 a 30\/12\/2026/ }));
  const dates = screen.getByRole('group', { name: 'Datas da cota' });
  expect(dates).toHaveTextContent('2026-12-16'); expect(dates).toHaveTextContent('2026-12-23'); expect(dates).toHaveTextContent('2026-12-30');
  expect(dates).not.toHaveTextContent('2026-12-09');
});
