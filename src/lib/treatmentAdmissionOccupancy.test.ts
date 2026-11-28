import {describe,it,expect} from "vitest";
import {buildAdmissionOccupancy} from "./treatmentAdmissionOccupancy";
import {defaultAdmissionOptions,type AdmissionResult} from "./treatmentAdmissionPlanning";
const fixture:AdmissionResult={professional:{id:"p",unitId:"u",name:"Teste",profession:"Fisioterapia",appointmentDurationMinutes:30},options:defaultAdmissionOptions("Fisioterapia",30,[1,3]),start:"2026-11-30",admissionEnd:"2026-12-29",forecastEnd:"2026-12-29",cycles:[],patients:0,unresolved:0,pointSlots:0,potential:0,recommended:0,plans:[],days:[],currentBookings:{},currentDatedPending:{},state:"insuficiente",reasons:[],capped:false};
describe("projeção semanal de carga e saldo",()=>{
 it("mantém carga registrada separada da capacidade virtual e não duplica atendimentos",()=>{
  const r:AdmissionResult={...fixture,start:"2026-11-30",forecastEnd:"2026-12-13",recommended:1,plans:[],currentBookings:{"2026-11-30":3,"2026-12-07":1},currentDatedPending:{"2026-11-30":2},days:[{date:"2026-11-30",time:"08:00",shift:"Manhã",available:5,projected:2,backlogBuffer:1,margin:1,remaining:1}]};
  const v=buildAdmissionOccupancy(r);
  expect(v.weeks[0]).toMatchObject({current:5,scenario:7,reference:10,booked:3,pending:2,projected:2,reserved:2,remaining:1,consistent:true});
  expect(v.weeks[1]).toMatchObject({current:1,scenario:1,reference:1,consistent:true});
  expect(v.max).toBe(10);expect(v.conditional).toBe(false);
 });
 it("identifica cenário condicional e divergência de saldo sem inventar percentual",()=>{
  const r:AdmissionResult={...fixture,start:"2026-11-30",forecastEnd:"2026-11-30",recommended:null,plans:[],currentBookings:{},currentDatedPending:{},days:[{date:"2026-11-30",time:"08:00",shift:"Manhã",available:1,projected:2,backlogBuffer:0,margin:0,remaining:0}]};
  const v=buildAdmissionOccupancy(r);expect(v.conditional).toBe(true);expect(v.weeks[0].consistent).toBe(false);expect(v.max).toBe(2);
 });
});
