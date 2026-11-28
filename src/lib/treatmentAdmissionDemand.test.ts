import {describe,it,expect} from "vitest";
import {summarizeAdmissionDemand,consolidateAdmissionDemand,NO_ADMISSION_QUEUE,type AdmissionQueueRead} from "./treatmentAdmissionDemand";
import type {AdmissionResult} from "./treatmentAdmissionPlanning";
import type {QueueDemandInput} from "./treatmentCapacityAnalytics";
const p={id:"p",unitId:"u",unitName:"CER",name:"Fisio A",profession:"Fisioterapeuta",cboCode:"223605"};
const q={...p,id:"q",name:"Fisio B"};
const today="2026-11-30";
const row=(id:string,extra:Partial<QueueDemandInput>={}):QueueDemandInput=>({id,patientId:id,patientName:"Paciente privado",unitId:"u",destinationProfession:"Fisioterapia",cboCode:"2236-05",status:"apto_atendimento",linkedToAppointment:false,inTreatment:false,requestDate:"2026-11-20",...extra});
const read=(rows:QueueDemandInput[]):AdmissionQueueRead=>({available:true,rows,note:"Recorte autorizado"});
const capacity=(n:number|null,potential=0)=>({recommended:n,potential} as AdmissionResult);
describe("demanda da fila e capacidade",()=>{
 it("distingue capacidade, demanda apta e espera válida, sem contar paciente repetido",()=>{
  const r=summarizeAdmissionDemand(read([row("a"),row("dup",{patientId:"a"}),row("b",{requestDate:"2026-02-30"}),row("c",{cboCode:null}),row("d",{linkedToAppointment:true}),row("e",{inTreatment:true}),row("f",{professionalId:"q"}),row("g",{unitId:"other"}),row("h",{status:"aguardando_agendamento_interno"})]),p,today,capacity(1));
  expect(r.eligible).toBe(2);expect(r.absorbable).toBe(1);expect(r.remainingDemand).toBe(1);expect(r.missingCbo).toBe(1);expect(r.alreadyCovered).toBe(2);expect(r.otherProfessional).toBe(1);expect(r.wait).toEqual({dated:1,undated:1,oldest:10,average:10});
 });
 it("não converte falta de acesso, especialidade não homologada, CBO ou capacidade condicional em zero",()=>{
  expect(summarizeAdmissionDemand(NO_ADMISSION_QUEUE,p,today,capacity(6)).eligible).toBeNull();
  expect(summarizeAdmissionDemand(read([]),{...p,profession:"Psicologia"},today,capacity(6)).state).toBe("unsupported");
  expect(summarizeAdmissionDemand(read([row("a")]),{...p,cboCode:null},today,capacity(6)).state).toBe("review");
  const r=summarizeAdmissionDemand(read([row("a")]),p,today,capacity(null,6));expect(r.absorbable).toBeNull();expect(r.conditional).toBe(6);
  expect(summarizeAdmissionDemand(read([]),p,today,capacity(6)).capacityWithoutMatchedDemand).toBe(6);
 });
 it("consolidado não duplica paciente apto entre profissionais e respeita direcionamento",()=>{
  const rows=[row("a"),row("b",{professionalId:"p"}),row("c",{professionalId:"p"})];
  const r=consolidateAdmissionDemand(read(rows),[{professional:p,result:capacity(1)},{professional:q,result:capacity(2)}],today,[p,q]);
  expect(r.eligibleCases).toBe(3);expect(r.coveredCases).toBe(2);expect(r.remainingCases).toBe(1);expect(r.rows.reduce((n,s)=>n+(s.coverage||0),0)).toBe(2);
 });
 it("não soma grade compartilhada ou cenário condicional; diferencia pessoa de demanda",()=>{
  const other={...q,unitId:"u2"};
  const r=consolidateAdmissionDemand(read([row("a"),row("b",{patientId:"a",unitId:"u2"})]),[{professional:p,result:capacity(null,3)},{professional:other,result:capacity(3)}],today,[p,other,q]);
  expect(r.eligibleCases).toBe(2);expect(r.distinctPeople).toBe(1);expect(r.coveredCases).toBeNull();
 });
});
