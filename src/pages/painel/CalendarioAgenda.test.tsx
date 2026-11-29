import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CalendarioAgenda } from './CalendarioAgenda';
import { TooltipProvider } from '@/components/ui/tooltip';
vi.mock('@/contexts/AuthContext', () => ({useAuth: () => ({user: {id: 'master', role: 'master'}})}));
afterEach(cleanup);
const props = {
  selectedDate: '2026-11-15', onDateChange: vi.fn(), onVisibleRangeChange: vi.fn(),
  agendamentos: [{id: 'a', data: '2026-11-15', status: 'confirmado', profissionalId: 'p1', unidadeId: 'u1'},
    {id: 'b', data: '2026-11-15', status: 'confirmado', profissionalId: 'p2', unidadeId: 'u2'}],
  bloqueios: [], disponibilidades: [{profissionalId: 'p1', unidadeId: 'u1', dataInicio: '2026-11-01', dataFim: '2026-11-30', diasSemana: [0,1,2,3,4,5,6], vagasPorDia: 10}],
  profissionais: [{id: 'p1', unidadeId: 'u1'}, {id: 'p2', unidadeId: 'u2'}],
  filterProf: 'all', filterUnit: 'u1', unidades: [], getAvailableSlots: () => [], getAvailableDates: () => [],
};
const calendar = (p = props) => <TooltipProvider><CalendarioAgenda {...p}/></TooltipProvider>;
const day = (n: string) => screen.getByText(n, {selector: 'span.text-sm'}).closest('button')!;
describe('ocupação mensal independente da seleção', () => {
  it('selecionar outro dia não repete o cálculo por profissional nem consulta de intervalo', () => {
    const weekdays = [0,1,2,3,4,5,6];
    const checkDay = vi.spyOn(weekdays, 'includes');
    const p = {...props, disponibilidades: [{...props.disponibilidades[0], diasSemana: weekdays}]};
    const view = render(calendar(p));
    const calls = checkDay.mock.calls.length;
    const ranges = props.onVisibleRangeChange.mock.calls.length;
    expect(day('15')).toHaveTextContent('10%');
    view.rerender(calendar({...p, selectedDate: '2026-11-16'}));
    expect(checkDay).toHaveBeenCalledTimes(calls);
    expect(props.onVisibleRangeChange).toHaveBeenCalledTimes(ranges);
    expect(day('16').className).toContain('border-primary');
    expect(day('15').className).not.toContain('border-primary bg-primary/5');
  });
  it('atualiza status e bloqueios com a mesma quantidade de registros e respeita unidade', () => {
    const p = {...props, bloqueios: [{diaInteiro: true, dataInicio: '2026-11-10', dataFim: '2026-11-10', unidadeId: 'u1'}]};
    const view = render(calendar(p));
    expect(day('15')).toHaveTextContent('10%');
    expect(day('10')).toHaveTextContent('Blq');
    view.rerender(calendar({...p, agendamentos: p.agendamentos.map(a => a.id === 'a' ? {...a, status: 'cancelado'} : a),
      bloqueios: [{...p.bloqueios[0], dataInicio: '2026-11-15', dataFim: '2026-11-15'}]}));
    expect(day('15')).not.toHaveTextContent('10%');
    expect(day('15')).toHaveTextContent('Blq');
    expect(day('10')).not.toHaveTextContent('Blq');
  });
});
