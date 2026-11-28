import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent,render,screen,waitFor } from "@testing-library/react";
import TreatmentAdmissionPanel from "./TreatmentAdmissionPanel";
import type { CapacityPlanningInput } from "@/lib/treatmentCapacityPlanning";
import { addDaysToDateStr } from "@/lib/utils";

const mock=vi.hoisted(()=>({tables:[] as string[],filters:[] as Array<unknown[]>,print:vi.fn(async (_title:string,_html:string,_meta:Record<string,string>,_config?:unknown,_guard?:()=>boolean)=>{})}));
vi.mock("@/lib/utils",async(importOriginal)=>{const actual=await importOriginal<typeof import("@/lib/utils")>();return {...actual,todayLocalStr:()=>"2026-11-30",nowMinutesInBrazil:()=>0};});
vi.mock("@/lib/printLayout",()=>({openPrintDocument:mock.print}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:(table:string)=>{
  mock.tables.push(table);
  const query:any={};
  for(const method of ["select","eq","in","order"])query[method]=(...args:unknown[])=>{mock.filters.push([table,method,...args]);return query;};
  query.range=async()=>({error:null,data:table==="treatment_cycles"?[{id:"c1",patient_id:"patient1",professional_id:"p1",unit_id:"u1",status:"em_andamento",total_sessions:1,sessions_done:0,frequency:"2x_semana",start_date:"2026-11-30",end_date_predicted:"2026-11-30"}]:table==="treatment_sessions"?[{cycle_id:"c1",patient_id:"patient1",professional_id:"p1",session_number:1,status:"pendente_agendamento",scheduled_date:"2026-11-30",appointment_id:null}]:table==="pacientes"?[{id:"patient1",nome:"Nome autorizado de teste"}]:[]});
  return query;
}}}));
const p={id:"p1",unitId:"u1",unitName:"CER II",name:"Profissional teste",profession:"Fisioterapeuta",appointmentDurationMinutes:30};
const input:CapacityPlanningInput={today:"2026-11-30",endDate:"2027-04-01",periodDates:Array.from({length:123},(_,i)=>addDaysToDateStr("2026-11-30",i)),professionals:[p],availabilities:[{professionalId:p.id,unitId:p.unitId,startDate:"2026-11-30",endDate:"2027-04-01",weekdays:[1,3],vacanciesPerDay:2,vacanciesPerHour:0,startTime:"08:00",endTime:"11:00"}],appointments:[],blocks:[],externalQuotas:[],pendingSessions:[],queueDemand:[]};
function setup(maySeeNames:boolean){
 const props={input,professionals:[p],periodDays:30,loadedAt:Date.now(),maySeeNames,scopeKey:"scope1",onExtendForecast:vi.fn()};
 const view=render(<TreatmentAdmissionPanel {...props}/>);
 fireEvent.click(screen.getByRole("button",{name:"Abrir planejamento"}));
 fireEvent.change(screen.getByLabelText("Profissional e unidade"),{target:{value:"p1|u1"}});
 return {view,props};
}
beforeEach(()=>{mock.tables=[];mock.filters=[];mock.print.mockClear();});
describe("planejamento de admissões integrado",()=>{
 it("consulta os ciclos somente ao simular, respeita escopo e imprime sem nomes",async()=>{
  setup(false);expect(mock.tables).toHaveLength(0);
  expect(screen.queryByText(/Consultar nomes dos pacientes/)).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Simular novas admissões"}));
  await screen.findByText("Admissões recomendadas");
  expect(mock.tables).toEqual(["treatment_cycles","treatment_sessions"]);
  expect(mock.filters).toContainEqual(["treatment_cycles","eq","professional_id","p1"]);
  expect(mock.filters).toContainEqual(["treatment_cycles","eq","unit_id","u1"]);
  fireEvent.click(screen.getByRole("button",{name:"Imprimir planejamento assistencial"}));
  await waitFor(()=>expect(mock.print).toHaveBeenCalledOnce());
  expect(mock.print.mock.calls[0][1]).toContain("Paciente 01");
  expect(mock.print.mock.calls[0][1]).toContain("Linha do tempo assistencial integrada");
  expect(mock.print.mock.calls[0][1]).toContain("Comparação de cenários de admissão");
  expect(mock.print.mock.calls[0][1]).toContain("Demanda da fila e capacidade de absorção");
  expect(mock.print.mock.calls[0][1]).toContain("Fila não consultada ou sem permissão de leitura");
  expect(mock.print.mock.calls[0][1]).toContain("Distribuição de vagas por dia e turno");
  expect(mock.print.mock.calls[0][1]).not.toContain("patient1");
 });
 it("busca nomes somente após opção explícita e os oculta quando a permissão muda",async()=>{
  const {view,props}=setup(true);
  fireEvent.click(screen.getByRole("checkbox",{name:/Consultar nomes dos pacientes/}));
  fireEvent.click(screen.getByRole("button",{name:"Simular novas admissões"}));
  await screen.findByRole("button",{name:/Nome autorizado de teste/});
  expect(mock.filters).toContainEqual(["pacientes","eq","unidade_id","u1"]);
  expect(mock.filters).toContainEqual(["pacientes","in","id",["patient1"]]);
  view.rerender(<TreatmentAdmissionPanel {...props} maySeeNames={false}/>);
  await waitFor(()=>expect(screen.queryByText(/Nome autorizado de teste/)).toBeNull());
 });
 it("não reutiliza a simulação após mudança do período",async()=>{
  const {view,props}=setup(false);
  fireEvent.click(screen.getByRole("button",{name:"Simular novas admissões"}));
  await screen.findByText("Admissões recomendadas");
  view.rerender(<TreatmentAdmissionPanel {...props} periodDays={15}/>);
  expect(screen.queryByRole("button",{name:"Imprimir planejamento assistencial"})).toBeNull();
 });
});

it("sugere frequência histórica e amplia automaticamente o horizonte, sem consultar nomes ou sessões",async()=>{
 const extend=vi.fn();
 render(<TreatmentAdmissionPanel input={input} professionals={[p]} periodDays={30} loadedAt={Date.now()} maySeeNames={false} scopeKey="scope1" onExtendForecast={extend} frequencyHistory={[{professional_id:"p1",unit_id:"u1",status:"em_andamento",frequency:"mensal"}]}/>);
 fireEvent.click(screen.getByRole("button",{name:"Abrir planejamento"}));
 fireEvent.change(screen.getByLabelText("Profissional e unidade"),{target:{value:"p1|u1"}});
 expect(screen.getByText(/Frequência predominante nos ciclos ativos: mensal/)).toBeTruthy();
 await waitFor(()=>expect(extend).toHaveBeenCalledWith(365));
 expect((screen.getByRole("button",{name:"Simular novas admissões"}) as HTMLButtonElement).disabled).toBe(true);
 expect(mock.tables).toHaveLength(0);
});

it("oculta a análise de demanda e impede impressão de snapshot anterior ao perder acesso à fila",async()=>{
 const props={input,professionals:[p],periodDays:30,loadedAt:Date.now(),maySeeNames:false,scopeKey:"scope1",onExtendForecast:vi.fn(),queueAvailable:true};
 const view=render(<TreatmentAdmissionPanel {...props}/>);
 fireEvent.click(screen.getByRole("button",{name:"Abrir planejamento"}));
 fireEvent.change(screen.getByLabelText("Profissional e unidade"),{target:{value:"p1|u1"}});
 fireEvent.click(screen.getByRole("button",{name:"Simular novas admissões"}));
 await screen.findByRole("region",{name:"Demanda da fila e capacidade de absorção"});
 view.rerender(<TreatmentAdmissionPanel {...props} queueAvailable={false}/>);
 expect(screen.queryByRole("region",{name:"Demanda da fila e capacidade de absorção"})).toBeNull();
 expect(screen.queryByRole("button",{name:"Imprimir planejamento assistencial"})).toBeNull();
});

it("abre o planejamento pelo atalho e aplica o profissional selecionado no filtro geral",async()=>{
 const props={input,professionals:[p],periodDays:30,loadedAt:Date.now(),maySeeNames:false,scopeKey:"scope1",onExtendForecast:vi.fn()};
 const view=render(<TreatmentAdmissionPanel {...props}/>);
 view.rerender(<TreatmentAdmissionPanel {...props} openRequest={1} preferredProfessionalKey="p1|u1"/>);
 await waitFor(()=>expect((screen.getByLabelText("Profissional e unidade") as HTMLSelectElement).value).toBe("p1|u1"));
 expect((screen.getByLabelText("Profissional e unidade") as HTMLSelectElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole("button",{name:"Simular novas admissões"}));
 await screen.findByText("Ocupação atual e futura · projeção semanal");
 expect(screen.getByText(/Barras em quantidade de atendimentos/)).toBeTruthy();
});

it("revoga autorização de impressão pendente ao mudar de escopo",async()=>{
 const {view,props}=setup(true);
 fireEvent.click(screen.getByRole("checkbox",{name:/Consultar nomes dos pacientes/}));
 fireEvent.click(screen.getByRole("button",{name:"Simular novas admissões"}));
 await screen.findByRole("button",{name:/Nome autorizado de teste/});
 fireEvent.click(screen.getByRole("button",{name:"Imprimir planejamento assistencial"}));
 await waitFor(()=>expect(mock.print).toHaveBeenCalledOnce());
 const guard=mock.print.mock.calls[0][4]!;
 expect(guard()).toBe(true);
 view.rerender(<TreatmentAdmissionPanel {...props} maySeeNames={false}/>);
 expect(guard()).toBe(false);
});
it("impede simulação com base vencida e disponibiliza atualização",()=>{
 const refresh=vi.fn();
 render(<TreatmentAdmissionPanel input={input} professionals={[p]} periodDays={30} loadedAt={Date.now()-121000} maySeeNames={false} scopeKey="scope1" onExtendForecast={vi.fn()} onRefreshCapacity={refresh}/>);
 fireEvent.click(screen.getByRole("button",{name:"Abrir planejamento"}));
 fireEvent.change(screen.getByLabelText("Profissional e unidade"),{target:{value:"p1|u1"}});
 expect((screen.getByRole("button",{name:"Simular novas admissões"}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole("button",{name:"Atualizar disponibilidade"}));
 expect(refresh).toHaveBeenCalledOnce();expect(mock.tables).toHaveLength(0);
});
