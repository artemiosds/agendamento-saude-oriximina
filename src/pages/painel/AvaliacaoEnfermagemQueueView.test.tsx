import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {describe,it,expect,vi,afterEach,beforeEach} from "vitest";
const f=vi.hoisted(()=>({unit:"u1",allowed:true,refresh:vi.fn(),log:vi.fn(),from:vi.fn(),rows:[
 {id:"a",pacienteId:"p1",pacienteNome:"NORMAL TESTE",unidadeId:"u1",status:"aguardando_enfermagem",criadoEm:"2026-11-28T08:00:00",horaChegada:"08:00"},
 {id:"b",pacienteId:"p2",pacienteNome:"IDOSO TESTE",unidadeId:"u1",status:"aguardando_enfermagem",criadoEm:"2026-11-28T08:10:00",horaChegada:"08:10"},
 {id:"c",pacienteId:"p3",pacienteNome:"URGENTE TESTE",unidadeId:"u1",status:"aguardando_enfermagem",criadoEm:"2026-11-28T08:20:00",horaChegada:"08:20"},
 {id:"d",pacienteId:"p4",pacienteNome:"OUTRA UNIDADE",unidadeId:"u2",status:"aguardando_enfermagem",criadoEm:"2026-11-28T08:00:00",horaChegada:"08:00"},
 {id:"e",pacienteId:"p5",pacienteNome:"FINALIZADO TESTE",unidadeId:"u1",status:"apto_atendimento",criadoEm:"2026-11-28T08:00:00",horaChegada:"08:00"}
]}));
vi.mock("@/contexts/AuthContext",()=>({useAuth:()=>({user:{id:"n",usuario:"enfermeiro",role:"enfermagem",unidadeId:f.unit}})}));
vi.mock("@/contexts/PermissionsContext",()=>({usePermissions:()=>({can:()=>f.allowed})}));
vi.mock("@/contexts/OperacionalContext",()=>({useOperacional:()=>({logAction:f.log})}));
vi.mock("@/contexts/FilaContext",()=>({useFila:()=>({fila:f.rows,refreshFila:f.refresh})}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:f.from}}));
vi.mock("@/hooks/useQueueViewMetadata",()=>({useQueueViewMetadata:(targets:any[],_scope:string,enabled:boolean)=>({complete:enabled,map:new Map(enabled?targets.map(t=>[t.id,{patient:{dataNascimento:t.patientId==="p2"?"1930-01-01":"1990-01-01"},patientKnown:true,risk:t.patientId==="p3"?"amarelo":"",tea:false,known:true}]):[])})}));
import AvaliacaoEnfermagem from "./AvaliacaoEnfermagem";
beforeEach(()=>{f.unit="u1";f.allowed=true;vi.clearAllMocks();});
afterEach(cleanup);
describe("avaliação de enfermagem: filtros somente visuais",()=>{
 it("preserva Todos, alerta amarelo e escopo da unidade",()=>{
  render(<AvaliacaoEnfermagem/>);
  expect(screen.getAllByRole("button",{name:"Avaliar"})).toHaveLength(3);
  expect(screen.queryByText("OUTRA UNIDADE")).toBeNull();expect(screen.queryByText("FINALIZADO TESTE")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Normal \/ Chegada/}));
  expect(screen.getAllByRole("button",{name:"Avaliar"})).toHaveLength(1);
  expect(screen.getByText(/risco amarelo \(urgente\)/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/Prioridade/}));
  expect(screen.getAllByRole("button",{name:"Avaliar"})).toHaveLength(2);
  fireEvent.click(screen.getByRole("button",{name:/Prioridade/}));
  expect(screen.getAllByRole("button",{name:"Avaliar"})).toHaveLength(3);
  expect(f.from).not.toHaveBeenCalled();expect(f.log).not.toHaveBeenCalled();expect(f.refresh).not.toHaveBeenCalled();
 });
 it("não exibe filas de outras unidades quando falta unidade ou permissão",()=>{
  const v=render(<AvaliacaoEnfermagem/>);f.unit="";v.rerender(<AvaliacaoEnfermagem/>);
  expect(screen.queryByRole("button",{name:"Avaliar"})).toBeNull();
  f.allowed=false;v.rerender(<AvaliacaoEnfermagem/>);
  expect(screen.getByText(/Sem permissão/)).toBeTruthy();
 });
});
