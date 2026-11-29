import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import OperationalTable from './OperationalTable';
afterEach(cleanup);
it('pagina os dados autorizados em memória e dispara a ação da linha correta',()=>{
 const action=vi.fn(),rows=Array.from({length:32},(_,i)=>({id:String(i),name:`Profissional ${i}`}));
 const columns=[{key:'name',label:'Nome',render:(row:typeof rows[number])=>row.name},{key:'action',label:'Ações',render:(row:typeof rows[number])=><button onClick={()=>action(row.id)}>Editar {row.name}</button>}];
 const view=render(<OperationalTable rows={rows} columns={columns} rowKey={row=>row.id} label="Equipe"/>);
 expect(screen.getAllByRole('row')).toHaveLength(16);
 expect(screen.queryByText('Profissional 15')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Próxima'}));
 fireEvent.click(screen.getByRole('button',{name:'Editar Profissional 16'}));
 expect(action).toHaveBeenCalledWith('16');
 expect(rows).toHaveLength(32);
 view.rerender(<OperationalTable rows={rows.slice(0,1)} columns={columns} rowKey={row=>row.id} label="Equipe"/>);
 expect(screen.getByText('Profissional 0')).toBeInTheDocument();
 expect(screen.getByRole('status')).toHaveTextContent('Página 1 de 1');
});
