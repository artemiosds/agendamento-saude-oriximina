import {describe,it,expect} from "vitest";
import {render,screen,fireEvent,within} from "@testing-library/react";
import AdmissionTimeline from "./AdmissionTimeline";
import type {AdmissionResult} from "@/lib/treatmentAdmissionPlanning";
const result={start:"2026-11-30",admissionEnd:"2026-12-29",forecastEnd:"2027-03-01",recommended:null,cycles:[{cycleId:"secret-cycle",patientId:"secret-patient",total:2,done:1,remaining:1,status:"em_andamento",frequency:"1x_semana",start:"2026-11-20",predictedEnd:"2026-12-02",lastKnownDate:"2026-12-02",booked:1,datedPending:0,unresolved:0,review:false,sessions:[{number:1,date:"2026-11-20",time:null,status:"realizada"},{number:2,date:"2026-12-02",time:"08:00",status:"agendada",verified:true}]}],plans:[{number:1,evaluation:{date:"2026-12-01",time:"10:00",shift:"Manhã"},start:"2026-12-02",end:"2027-01-06",sessions:[{date:"2026-12-02",time:"10:00",shift:"Manhã"},{date:"2027-01-06",time:"10:00",shift:"Manhã"}],skippedDates:0}]} as AdmissionResult;
describe("linha do tempo na interface",()=>{
 it("mostra ambos os grupos, navega e abre sessões históricas e futuras",()=>{
  render(<AdmissionTimeline result={result}/>);
  const grid=screen.getByRole("table");
  expect(within(grid).getByRole("button",{name:"Paciente 01 · ciclo 01"})).toBeTruthy();
  expect(within(grid).getByRole("button",{name:"Novo 01"})).toBeTruthy();
  fireEvent.click(within(grid).getByRole("button",{name:"Paciente 01 · ciclo 01"}));
  expect(screen.getByText(/20\/11\/2026 · Sessão 1 · Realizada/)).toBeTruthy();
  expect(screen.getByText(/02\/12\/2026 às 08:00 · Sessão 2 · Agendada/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Escala"),{target:{value:"1"}});
  fireEvent.click(screen.getByRole("button",{name:"Próximo período da linha do tempo"}));
  expect(screen.getByText("14/12/2026 a 27/12/2026")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Exibir"),{target:{value:"new"}});
  expect(screen.queryByRole("button",{name:"Paciente 01 · ciclo 01"})).toBeNull();
  expect(screen.getByRole("button",{name:"Novo 01"})).toBeTruthy();
 });
 it("retira nomes imediatamente quando o mapa nominal é removido",()=>{
  const view=render(<AdmissionTimeline result={result} names={new Map([["secret-patient","Paciente Autorizado"]])}/>);
  expect(screen.getByRole("button",{name:"Paciente Autorizado · ciclo 01"})).toBeTruthy();
  view.rerender(<AdmissionTimeline result={result}/>);
  expect(screen.queryByText(/Paciente Autorizado/)).toBeNull();
  expect(screen.getByRole("button",{name:"Paciente 01 · ciclo 01"})).toBeTruthy();
 });
});
