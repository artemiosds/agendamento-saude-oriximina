import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import TriagemQueueCard from './TriagemQueueCard';
const probe=vi.hoisted(()=>vi.fn());
vi.mock('@/components/CondicaoBadges',()=>({default:()=>{probe();return null;}}));
vi.mock('@/components/ChamarPacienteButton',()=>({default:()=>null}));
afterEach(()=>{cleanup();probe.mockClear();});
const noop=()=>{};
function props(id:string):React.ComponentProps<typeof TriagemQueueCard>{
 return {item:{id,filaId:id,filaStatus:'chegada_confirmada',pacienteId:id,pacienteNome:id,unidadeId:'u1',profissionalId:'prof1',profissionalNome:'Profissional',data:'2026-11-29',hora:'08:00',status:'confirmado_chegada',tipo:'Consulta'},pacienteNomeResolvido:id,especialidade:'Medicina',posicaoEspecialidade:1,posicaoGeral:1,filtroAtivo:false,onOpen:noop,onRelease:noop,onRemove:noop,isOpening:false,isActioning:false};
}
it('50 cartões preservam os itens inalterados e só redesenham o estado de abertura do escolhido',()=>{
 const onOpen=vi.fn();
 const rows=Array.from({length:50},(_,i)=>({...props(`Paciente ${i}`),onOpen}));
 const list=(items:typeof rows)=><>{items.map(p=><TriagemQueueCard key={p.item.id} {...p}/>)}</>;
 const view=render(list(rows));expect(probe).toHaveBeenCalledTimes(50);
 view.rerender(list(rows));expect(probe).toHaveBeenCalledTimes(50);
 fireEvent.click(screen.getAllByRole('button',{name:'Iniciar triagem'})[23]);
 expect(onOpen).toHaveBeenCalledWith(rows[23].item);
 view.rerender(list(rows.map((p,i)=>i===23?{...p,isOpening:true}:p)));
 expect(probe).toHaveBeenCalledTimes(51);
 expect(screen.getByRole('button',{name:'Abrindo...'})).toBeDisabled();
});
it('nome, procedimentos, posição e prioridade atualizados continuam visíveis com o mesmo id e status',()=>{
 const p=props('p1');const view=render(<TriagemQueueCard {...p}/>);
 view.rerender(<TriagemQueueCard {...p} pacienteNomeResolvido="NOME ATUALIZADO" posicaoGeral={7} item={{...p.item,procedimentosAgendados:[{codigo:'0205010040',nome:'EXAME NOVO'}]}} queueInfo={{waiting:true,patientKnown:true,known:true,patient:{dataNascimento:'1930-01-01'},risk:'vermelho'}}/>);
 expect(screen.getByText('NOME ATUALIZADO')).toBeInTheDocument();
 expect(screen.getByText('EXAME NOVO')).toBeInTheDocument();
 expect(screen.getByText('007')).toBeInTheDocument();
 expect(screen.getByText(/Emergência/)).toBeInTheDocument();
 expect(probe).toHaveBeenCalledTimes(2);
});
