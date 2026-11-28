import {describe,it,expect} from "vitest";
import {buildAdmissionTimeline,timelineColumns,timelineCell,timelineOutside,timelineEventText} from "./treatmentAdmissionTimeline";
import {renderAdmissionTimeline} from "./treatmentAdmissionTimelinePrint";
import type {AdmissionResult,ActiveCycleReview} from "./treatmentAdmissionPlanning";
const cycle:ActiveCycleReview={cycleId:"private-cycle",patientId:"private-patient",total:6,done:1,remaining:5,status:"em_andamento",frequency:"2x_semana",start:"2026-11-20",predictedEnd:"2027-01-30",lastKnownDate:"2027-01-30",booked:1,datedPending:1,unresolved:3,review:true,sessions:[
 {number:1,date:"2026-11-20",time:null,status:"realizada"},
 {number:2,date:"2026-12-02",time:"08:00",status:"agendada",verified:true},
 {number:3,date:"2026-12-03",time:null,status:"pendente_agendamento"},
 {number:4,date:"2026-12-04",time:"09:00",status:"agendada",verified:false},
 {number:5,date:null,time:null,status:"pendente_agendamento"},
 {number:6,date:"2027-01-30",time:null,status:"agendada"},
]};
export const timelineFixture=()=>({start:"2026-11-30",admissionEnd:"2026-12-29",forecastEnd:"2027-01-15",recommended:null,cycles:[cycle],plans:[{number:1,evaluation:{date:"2026-12-01",time:"08:00",shift:"Manhã"},start:"2026-12-02",end:"2027-01-06",sessions:[{date:"2026-12-02",time:"09:00",shift:"Manhã"},{date:"2027-01-06",time:"09:00",shift:"Manhã"}],skippedDates:0}]} as AdmissionResult);
describe("linha do tempo assistencial",()=>{
 it("distingue vínculos verificados, pendências, histórico, avaliação e proposta sem inventar datas",()=>{
  const r=timelineFixture(),t=buildAdmissionTimeline(r),[current,proposed]=t.rows;
  expect(current.events.map(e=>e.kind)).toEqual(["done","booked","pending","review","review","review"]);
  expect(current.events[3].time).toBeNull();expect(current.events[4].date).toBeNull();
  expect(timelineOutside(current,t)).toEqual({prior:1,undated:1,beyond:1});
  expect(proposed.events.map(e=>e.kind)).toEqual(["evaluation","proposed","proposed"]);
  expect(proposed.review).toBe(true);expect(t.conditional).toBe(true);
  expect(timelineEventText(current.events[1])).toContain("02/12/2026 às 08:00");
  const columns=timelineColumns(t,7);
  expect(columns[0]).toMatchObject({start:"2026-11-30",end:"2026-12-06"});
  expect(timelineCell(current,columns[0]).counts).toEqual([{kind:"booked",count:1},{kind:"pending",count:1},{kind:"review",count:1}]);
  expect(timelineCell(proposed,columns[0]).counts).toEqual([{kind:"evaluation",count:1},{kind:"proposed",count:1}]);
  expect(columns.at(-1)?.end).toBe(r.forecastEnd);
  expect(columns.some(c=>c.crossesAdmissionEnd)).toBe(true);
  expect(columns.some(c=>c.afterAdmission)).toBe(true);
 });
 it("não transforma a faixa cadastrada em ocupação nem datas além da grade em disponibilidade",()=>{
  const t=buildAdmissionTimeline(timelineFixture());
  const col=timelineColumns(t,1).find(c=>c.start==="2026-12-10")!;
  expect(timelineCell(t.rows[0],col)).toMatchObject({interval:true,counts:[],events:[]});
  const history=timelineColumns(t,7,t.historyStart);
  expect(history[0].start).toBe("2026-11-02");
  expect(history.some(c=>timelineCell(t.rows[0],c).counts.some(x=>x.kind==="done"))).toBe(true);
  expect(timelineColumns(t,1).every(c=>c.end<=t.forecastEnd)).toBe(true);
 });
 it("preserva pseudônimos e escapa nomes autorizados; operacional não inclui ciclos atuais",()=>{
  const r=timelineFixture(),names=new Map([["private-patient","Nome <img>"]]);
  const anonymous=renderAdmissionTimeline(r);
  expect(anonymous).toContain("Paciente 01");expect(anonymous).toContain("Novo 01");
  expect(anonymous).toContain("Propostas condicionais");expect(anonymous).toContain("Calendário semanal");
  expect(anonymous).not.toContain("private-");
  const nominal=renderAdmissionTimeline(r,names);
  expect(nominal).toContain("Nome &lt;img&gt;");expect(nominal).not.toContain("<img>");
  const op=renderAdmissionTimeline(r,names,{current:false,proposed:true});
  expect(op).not.toContain("Nome");expect(op).not.toContain("Paciente 01");expect(op).toContain("Novo 01");
 });
 it("mantém ciclo sem datas no resumo e não cria marcador para sessão inválida",()=>{
  const r=timelineFixture();r.cycles=[{...cycle,start:null,predictedEnd:null,sessions:[{number:1,date:"2026-02-30",time:null,status:"realizada"}]}];
  const t=buildAdmissionTimeline(r);
  expect(t.rows[0].events[0]).toMatchObject({date:null,kind:"review"});
  expect(timelineOutside(t.rows[0],t).undated).toBe(1);
  expect(renderAdmissionTimeline(r)).toContain("Não informada");
 });
});
