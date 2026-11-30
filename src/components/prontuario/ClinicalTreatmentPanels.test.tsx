import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClinicalCyclePanel, ClinicalPtsPanel } from './ClinicalTreatmentPanels';
import { todayLocalStr } from '@/lib/utils';
import type { ActiveCycle, ActivePTS, CycleSession } from '@/lib/clinicalTreatmentTypes';

afterEach(cleanup);
describe('blocos de tratamento isolados do formulário SOAP', () => {
  it('não reconstrói as sessões quando o pai muda e mantém as ações de cada sessão', () => {
    const sessions = [{ id: 's1', session_number: 1, total_sessions: 12, status: 'agendada', scheduled_date: todayLocalStr() }] as CycleSession[];
    const map = vi.spyOn(sessions, 'map'); const onAction = vi.fn();
    const props = { sessaoCycle: { id: 'cycle', status: 'em_andamento', total_sessions: 12, sessions_done: 0, start_date: '2026-11-01' } as ActiveCycle,
      sessaoCycleSessions: sessions, hasPts: true, canDischargeCycle: true, editId: 'record', confirmingSessionId: null,
      clearingCompletedSession: false, unidades: [], funcionarios: [], onAction, loading: false };
    const parent = (text: string) => <MemoryRouter><textarea aria-label="SOAP" value={text} readOnly /><ClinicalCyclePanel {...props} /></MemoryRouter>;
    const view = render(parent('Texto inicial'));
    expect(map).toHaveBeenCalledTimes(1);
    view.rerender(parent('Texto atualizado')); expect(map).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })); expect(onAction).toHaveBeenCalledWith('confirm', sessions[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Remarcar' })); expect(onAction).toHaveBeenCalledWith('reschedule', sessions[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Desmarcar' })); expect(onAction).toHaveBeenCalledWith('unschedule', sessions[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Registrar sessão' })); expect(onAction).toHaveBeenCalledWith('register');
    fireEvent.click(screen.getByRole('button', { name: 'Dar Alta' })); expect(onAction).toHaveBeenCalledWith('discharge');
  });

  it('mantém resumo e ações do PTS, com carregamento independente', () => {
    const onAction = vi.fn();
    const props = { sessaoPts: { id: 'pts', status: 'ativo', especialidades_envolvidas: ['Fisioterapia'],
      diagnostico_funcional: 'Diagnóstico fictício', objetivos_terapeuticos: 'Objetivos', created_at: '2026-11-30' } as ActivePTS,
      cycleId: 'cycle', cyclePtsId: null, funcionarios: [], onAction, loading: false };
    const view = render(<MemoryRouter><ClinicalPtsPanel {...props} /></MemoryRouter>);
    expect(screen.getByText('Diagnóstico fictício')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver PTS' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Editar' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Vincular ao Ciclo' })); expect(onAction).toHaveBeenCalledWith('linkPts');
    view.rerender(<MemoryRouter><ClinicalPtsPanel {...props} loading /></MemoryRouter>);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
