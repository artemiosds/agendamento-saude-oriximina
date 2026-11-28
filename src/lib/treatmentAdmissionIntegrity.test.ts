import {describe,it,expect,vi} from "vitest";
import {admissionSnapshotFresh,assertAdmissionLedger,readAdmissionPages} from "./treatmentAdmissionIntegrity";
import type {AdmissionDay,AdmissionOptions,NewAdmission} from "./treatmentAdmissionPlanning";
const date="2026-11-30",end="2026-12-02";
const opts:AdmissionOptions={sessions:1,weekdays:[1,3],frequency:"weekly",admissionDays:30,marginPercent:0,shift:"Manhã",includeEvaluation:true};
const slot={date,time:"08:00",shift:"Manhã" as const},session={...slot,date:end};
const days:AdmissionDay[]=[slot,session].map(s=>({...s,available:1,projected:1,backlogBuffer:0,margin:0,remaining:0}));
const plan:NewAdmission={number:1,evaluation:slot,start:end,end,sessions:[session],skippedDates:0,weekdays:[1,3]};
const check=(d=days,p=[plan],o=opts)=>assertAdmissionLedger(d,p,o,date,end,end,2);
describe("blindagem da capacidade",()=>{
 it("reconcilia cada vaga e rejeita consumo duplicado, sessão incompleta ou turno divergente",()=>{
  expect(()=>check()).not.toThrow();
  expect(()=>check(days,[plan,{...plan,number:2}])).toThrow();
  expect(()=>check([{...days[0],remaining:1},days[1]])).toThrow();
  expect(()=>check([days[0],days[0]])).toThrow();
  expect(()=>check(days,[{...plan,sessions:[]}])).toThrow();
  expect(()=>check(days,[{...plan,evaluation:{...slot,shift:"Tarde"}}])).toThrow();
  expect(()=>check(days,[{...plan,start:date}])).toThrow();
  expect(()=>check(days,[plan],{...opts,weekdays:[2]})).not.toThrow(); // optimized plans carry their own weekday pattern
 });
 it("verifica validade da consulta inclusive virada de data e relógio inconsistente",()=>{
  expect(admissionSnapshotFresh(date,date,1000,121000,2000)).toBe(true);
  expect(admissionSnapshotFresh(date,date,1000,121001,2000)).toBe(false);
  expect(admissionSnapshotFresh(date,end,1000,2000)).toBe(false);
  expect(admissionSnapshotFresh(date,date,1000,500)).toBe(false);
  expect(admissionSnapshotFresh(date,date,1000,2000,3000)).toBe(false);
 });
 it("pagina sem perder linhas, interrompe cancelamento e não aceita respostas parciais",async()=>{
  const q=vi.fn(async (from:number)=>({data:[1,2,3,4,5].slice(from,from+2),error:null}));
  expect(await readAdmissionPages(q,()=>true,2,10)).toEqual([1,2,3,4,5]);expect(q).toHaveBeenCalledTimes(3);
  let active=true;const cancelled=vi.fn(async()=>{active=false;return {data:[1,2],error:null};});
  await expect(readAdmissionPages(cancelled,()=>active,2,10)).rejects.toThrow("cancelada");expect(cancelled).toHaveBeenCalledTimes(1);
  await expect(readAdmissionPages(async()=>({data:null,error:null}))).rejects.toThrow();
  await expect(readAdmissionPages(async()=>({data:[1,2],error:null}),()=>true,2,2)).rejects.toThrow("Limite");
 });
});
