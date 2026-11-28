import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PainelHistoricoChamadas } from './PainelHistoricoChamadas';
const call=(id:string, nome='PACIENTE '+id, local='TRIAGEM')=>({id,pacienteNome:nome,local,criadoEm:'2026-11-28T10:00:00Z',unidadeId:'u1'});
afterEach(cleanup);
describe('histórico visual do painel',()=>{
 it('preserva a ordem existente, limite de quatro e diferencia a mais recente durante o vídeo',()=>{
  const atual=call('5'), historico=[call('4'),call('3'),call('2'),call('1')];
  render(<PainelHistoricoChamadas atual={atual} historico={historico} mostrarVideo />);
  const rows=screen.getAllByRole('listitem');
  expect(rows).toHaveLength(4);
  expect(rows.map(r=>r.querySelector('.painel-historico__nome')?.textContent)).toEqual(['PACIENTE 5','PACIENTE 4','PACIENTE 3','PACIENTE 2']);
  expect(rows[0]).toHaveClass('painel-historico__card--recente');
  expect(within(rows[0]).getByText('Mais recente')).toBeInTheDocument();
  expect(rows.slice(1).every(r=>!r.classList.contains('painel-historico__card--recente'))).toBe(true);
  expect(historico.map(r=>r.id)).toEqual(['4','3','2','1']);
 });
 it('não repete a chamada principal durante a chamada ativa e preserva quatro anteriores',()=>{
  render(<PainelHistoricoChamadas atual={call('5')} historico={[call('4'),call('3'),call('2'),call('1')]} mostrarVideo={false}/>);
  expect(screen.queryByText('PACIENTE 5')).not.toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(4);
  expect(screen.getByText('Anterior mais recente')).toBeInTheDocument();
 });
 it('mantém o nome e destino completos, inclusive nomes longos e acentos',()=>{
  const name='PACIENTE DEMONSTRATIVO COM NOME MUITO LONGO DE OLIVEIRA E ALBUQUERQUE';
  render(<PainelHistoricoChamadas atual={call('1',name,'CONSULTÓRIO 2')} historico={[]} mostrarVideo />);
  const nome=screen.getByText(name);
  expect(nome).not.toHaveClass('truncate');
  expect(screen.getByText('CONSULTÓRIO 2')).toBeInTheDocument();
 });
 it('diferencia histórico vazio durante a chamada e espera sem chamadas',()=>{
  const v=render(<PainelHistoricoChamadas atual={null} historico={[]} mostrarVideo />);
  expect(screen.getByText('Aguardando chamadas...')).toBeInTheDocument();
  v.rerender(<PainelHistoricoChamadas atual={call('1')} historico={[]} mostrarVideo={false}/>);
  expect(screen.getByText('Nenhuma chamada anterior.')).toBeInTheDocument();
  expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
 });
});
