import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AvailabilityWeekSummary from './AvailabilityWeekSummary';
afterEach(cleanup);
it('preserva fim de semana, capacidade nominal e edita somente o dia escolhido',()=>{
 const onEdit=vi.fn();const days=Array.from({length:7},(_,day)=>({day,active:day!==0,blocks:day?[{inicio:'08:00',fim:'12:00',vagas:16,nome:'Manhã'}]:[]}));
 render(<AvailabilityWeekSummary days={days} disabled={false} onEdit={onEdit}/>);
 expect(screen.getAllByText('16 vagas nominais')).toHaveLength(6);
 fireEvent.click(screen.getByRole('button',{name:'Editar Quarta'}));
 expect(onEdit).toHaveBeenCalledWith(3);
 fireEvent.click(screen.getByRole('button',{name:'Editar Sábado'}));
 expect(onEdit).toHaveBeenLastCalledWith(6);
 expect(days[0].active).toBe(false);
});
