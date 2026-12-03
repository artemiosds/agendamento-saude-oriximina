import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PtsOverview, { PtsGoalSummary } from './PtsOverview';
import type { OverviewPts } from '@/lib/ptsOverview';

const fixture=vi.hoisted(()=>({queries:[] as string[][], fail:false, deferred:null as null | Promise<any>}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
  if(table!=='pts_metas') throw Error('unexpected table');
  return {select:()=>({in:(_column:string,ids:string[])=>{fixture.queries.push(ids);return {order:()=>({range:async()=>{
    if(fixture.deferred)return fixture.deferred;
    return {data:fixture.fail?null:ids.filter(id=>id==='p0').map(pts_id=>({pts_id,status:'Em andamento',prazo_estimado:'2026-12-01'})),error:fixture.fail?Error('network'):null};
  }})};}})};
}}}));
const patients=[{id:'a',nome:'Ágata'},{id:'b',nome:'Beatriz'}];
const professionals=[{id:'f1',nome:'Profissional Um'},{id:'f2',nome:'Profissional Dois'}];
const records:OverviewPts[]=Array.from({length:23},(_,i)=>({id:`p${i}`,patient_id:i===0?'a':'b',professional_id:i===0?'f1':'f2',status:i===1?'encerrado':'ativo',diagnostico_funcional:'Motor',created_at:`2026-11-${String(28-i).padStart(2,'0')}`,especialidades_envolvidas:[i===0?'Fisioterapia':'Fonoaudiologia'],data_proxima_revisao:i===0?'2026-12-02':'2027-01-01',metas_curto_prazo:'Meta antiga'}));
const mount=(rows=records)=>render(<PtsOverview records={rows} patients={patients} professionals={professionals} loading={false}>{(list,summaries)=><ul>{list.map(p=><li key={p.id} data-testid={p.id}>{p.id}<PtsGoalSummary pts={p} summary={summaries?.get(p.id)} ready={!!summaries}/></li>)}</ul>}</PtsOverview>);
beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-12-03T12:00:00'));fixture.queries=[];fixture.fail=false;fixture.deferred=null;});
afterEach(()=>{cleanup();vi.useRealTimers();});
it('combina busca, especialidade, profissional e revisão sem repetir consultas durante a digitação',async()=>{
  mount();await screen.findByText('1 meta(s) com prazo vencido');
  expect(fixture.queries).toHaveLength(1);
  fireEvent.change(screen.getByRole('textbox',{name:'Buscar paciente ou diagnóstico'}),{target:{value:'agata'}});
  fireEvent.change(screen.getByRole('combobox',{name:'Profissional'}),{target:{value:'f1'}});
  fireEvent.change(screen.getByRole('combobox',{name:'Especialidade'}),{target:{value:'Fisioterapia'}});
  fireEvent.click(screen.getByRole('button',{name:/Revisões vencidas/}));
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(screen.getByTestId('p0')).toBeInTheDocument();
  expect(fixture.queries).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:'Limpar filtros'}));
  expect(screen.getAllByRole('listitem')).toHaveLength(20);
  fireEvent.click(screen.getByRole('button',{name:'Próxima'}));
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(fixture.queries).toHaveLength(1);
});
it('filtra metas vencidas e não atribui progresso a metas antigas em texto livre',async()=>{
  mount();await screen.findByText('1 meta(s) com prazo vencido');
  expect(screen.getAllByText('Metas em texto livre').length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button',{name:/Metas com prazo vencido/}));
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax','1');
  fireEvent.change(screen.getByRole('combobox',{name:'Situação do PTS'}),{target:{value:'encerrado'}});
  expect(screen.queryAllByRole('listitem')).toHaveLength(0);
});
it('mantém PTS disponíveis e informa falha das metas em vez de inventar total zero',async()=>{
  fixture.fail=true;mount();await screen.findByRole('alert');
  expect(screen.getByRole('button',{name:/Metas com prazo vencido/})).toBeDisabled();
  expect(screen.getAllByRole('listitem')).toHaveLength(20);
  expect(screen.queryByText('Metas em texto livre')).not.toBeInTheDocument();
  fixture.fail=false;fireEvent.click(screen.getByRole('button',{name:'Tentar novamente'}));
  await screen.findByText('1 meta(s) com prazo vencido');
});
it('descarta resposta de metas do escopo anterior ao trocar os PTS visíveis',async()=>{
  let resolve!:(data:any)=>void;fixture.deferred=new Promise(r=>{resolve=r;});
  const view=mount();fixture.deferred=null;
  view.rerender(<PtsOverview records={[]} patients={patients} professionals={professionals} loading={false}>{list=><span>{list.length} visíveis</span>}</PtsOverview>);
  await waitFor(()=>expect(screen.getByRole('button',{name:/Metas com prazo vencido/})).toBeEnabled());
  resolve({data:[{pts_id:'p0',status:'Não iniciada',prazo_estimado:'2026-01-01'}],error:null});
  await waitFor(()=>expect(screen.getByText('0 visíveis')).toBeInTheDocument());
  expect(screen.getByRole('button',{name:/Metas com prazo vencido/})).toHaveTextContent('0');
});
