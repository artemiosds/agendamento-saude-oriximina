import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PTS from './PTS';

const f=vi.hoisted(()=>({
  user:{id:'f1',usuario:'prof.local',role:'profissional',unidadeId:'u1'},
  queries:[] as {table:string;filters:[string,unknown][];range?:number[]}[],
  writes:vi.fn(),fail:false,
  records:[{id:'pts1',patient_id:'pac1',professional_id:'f1',unit_id:'u1',status:'ativo',diagnostico_funcional:'Motor',objetivos_terapeuticos:'Recuperação',created_at:'2026-11-01',updated_at:'2026-11-01',especialidades_envolvidas:['Fisioterapia'],data_proxima_revisao:'2026-11-15',metas_curto_prazo:'Meta antiga'},
    {id:'pts2',patient_id:'pac2',professional_id:'f2',unit_id:'u2',status:'ativo',diagnostico_funcional:'Motor',objetivos_terapeuticos:'Objetivo',created_at:'2026-11-01',updated_at:'2026-11-01',especialidades_envolvidas:['Fisioterapia']}],
}));
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>({user:f.user})}));
vi.mock('@/contexts/PermissionsContext',()=>({usePermissions:()=>({can:()=>true})}));
vi.mock('@/contexts/PacientesContext',()=>({usePacientes:()=>({pacientes:[{id:'pac1',nome:'Paciente Autorizado'},{id:'pac2',nome:'Paciente Outra Unidade'}]})}));
vi.mock('@/contexts/OperacionalContext',()=>({useOperacional:()=>({funcionarios:[{id:'f1',nome:'Profissional Um'},{id:'f2',nome:'Profissional Dois'}],unidades:[],logAction:f.writes})}));
vi.mock('@/components/GerarDocumentoModal',()=>({default:()=>null}));
vi.mock('@/components/BuscaPaciente',()=>({BuscaPaciente:()=>null}));
vi.mock('@/components/prontuario/ProcedureCidPicker',()=>({default:()=>null}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
  const entry:{table:string;filters:[string,unknown][];range?:number[]}={table,filters:[]}; f.queries.push(entry);
  const result=()=>({data:f.fail?null:table==='pts'?f.records.filter(row=>entry.filters.every(([key,value])=>row[key as keyof typeof row]===value)):[],error:f.fail?Error('network'):null});
  const chain:any={select:()=>chain,order:()=>chain,eq:(key:string,value:unknown)=>{entry.filters.push([key,value]);return chain;},in:(key:string,value:unknown)=>{entry.filters.push([key,value]);return chain;},range:(from:number,to:number)=>{entry.range=[from,to];return Promise.resolve(result());},then:(resolve:any,reject:any)=>Promise.resolve(result()).then(resolve,reject),insert:f.writes,update:f.writes,delete:f.writes};return chain;
},rpc:f.writes}}));
beforeEach(()=>{f.user={id:'f1',usuario:'prof.local',role:'profissional',unidadeId:'u1'};f.queries=[];f.fail=false;f.writes.mockClear();});
afterEach(cleanup);
it('preserva o escopo por unidade/profissional e todos os botões existentes sem gravar',async()=>{
  render(<PTS/>);
  await screen.findByText('Paciente Autorizado');
  expect(screen.queryByText('Paciente Outra Unidade')).not.toBeInTheDocument();
  const query=f.queries.find(q=>q.table==='pts')!;
  expect(query.filters).toEqual([['unit_id','u1'],['professional_id','f1']]);expect(query.range).toEqual([0,999]);
  await waitFor(()=>expect(f.queries.some(q=>q.table==='pts_metas')).toBe(true));
  expect(f.queries.find(q=>q.table==='pts_metas')!.filters).toEqual([['pts_id',['pts1']]]);
  for(const title of ['Editar PTS','Registrar Revisão','Alta/Encerrar','Excluir PTS','Visualizar']) expect(screen.getByTitle(title)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:/Revisões vencidas/}));
  expect(screen.getByText('Paciente Autorizado')).toBeInTheDocument();
  expect(f.writes).not.toHaveBeenCalled();
});
it('mantém a visão global do admin.sms e a edição limitada ao dono para profissional comum',async()=>{
  f.user={id:'master',usuario:'admin.sms',role:'master',unidadeId:'u1'};
  render(<PTS/>);await screen.findByText('Paciente Outra Unidade');
  expect(f.queries.find(q=>q.table==='pts')!.filters).toEqual([]);
  expect(screen.getAllByTitle('Editar PTS')).toHaveLength(2);
  expect(f.writes).not.toHaveBeenCalled();
});
it('não informa zero projetos quando há falha de leitura e permite tentar novamente',async()=>{
  f.fail=true;render(<PTS/>);await screen.findByRole('alert');
  expect(screen.queryByRole('button',{name:/PTS ativos/})).not.toBeInTheDocument();
  f.fail=false;fireEvent.click(screen.getByRole('button',{name:'Tentar novamente'}));
  await screen.findByText('Paciente Autorizado');expect(f.writes).not.toHaveBeenCalled();
});
