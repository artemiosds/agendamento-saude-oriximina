import {cleanup,render,screen} from '@testing-library/react';
import {afterEach,expect,it} from 'vitest';
import PortalQueueStatusCard from './PortalQueueStatusCard';
import type {PortalQueueEntry} from '@/lib/portalPatientSecurity';
afterEach(cleanup);
const entry:PortalQueueEntry={id:'own',paciente_id:'p1',status:'aguardando',posicao:13004,posicao_real:4,total_aguardando:29,hora_chegada:'08:00',setor:'Recepção',profissional_id:'prof1'};
it('mostra a posição 4 de 29 e jamais apresenta a sequência histórica',()=>{
 render(<PortalQueueStatusCard entry={entry} unitName="UNIDADE TESTE"/>);
 expect(screen.getByText('#04º na fila')).toBeInTheDocument();
 expect(screen.getByText('3 pessoas aguardando à sua frente · Total de 29 na unidade')).toBeInTheDocument();
 expect(screen.queryByText(/13004/)).toBeNull();
});
it('não trata atendimento iniciado como paciente aguardando posição',()=>{
 render(<PortalQueueStatusCard entry={{...entry,status:'em_atendimento',posicao_real:null}}/>);
 expect(screen.getByText('O seu atendimento já começou.')).toBeInTheDocument();
 expect(screen.queryByText(/à sua frente/)).toBeNull();expect(screen.queryByText(/13004/)).toBeNull();
});
it('distingue chamado e atualização pendente sem inventar posição',()=>{
 const view=render(<PortalQueueStatusCard entry={{...entry,status:'chamado'}}/>);
 expect(screen.getByText('Você foi chamado para a sala')).toBeInTheDocument();
 view.rerender(<PortalQueueStatusCard entry={{...entry,posicao_real:null,total_aguardando:null}}/>);
 expect(screen.getByText('Posição em atualização')).toBeInTheDocument();expect(screen.queryByText(/13004/)).toBeNull();
});
