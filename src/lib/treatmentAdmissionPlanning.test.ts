import { describe, expect, it } from "vitest";
import { buildAdmissionPlan, defaultAdmissionOptions, reviewAdmissionCycles, summarizeAdmissionWeeks, summarizeAdmissionDays, suggestAdmissionFrequency, requiredAdmissionForecast, type ExistingAdmissionCycle, type ExistingAdmissionSession } from "./treatmentAdmissionPlanning";
import type { CapacityPlanningInput } from "./treatmentCapacityPlanning";
import { addDaysToDateStr } from "./utils";
const p={id:"p",unitId:"u",name:"Profissional",profession:"Fisioterapeuta",appointmentDurationMinutes:30};
const base=():CapacityPlanningInput=>({today:"2026-11-30",endDate:"2027-04-01",periodDates:Array.from({length:123},(_,i)=>addDaysToDateStr("2026-11-30",i)),professionals:[p],availabilities:[{professionalId:"p",unitId:"u",startDate:"2026-11-30",endDate:"2027-04-01",weekdays:[1,3],vacanciesPerDay:2,vacanciesPerHour:0,startTime:"08:00",endTime:"11:00"}],appointments:[],blocks:[],externalQuotas:[],pendingSessions:[],queueDemand:[]});
const opts={...defaultAdmissionOptions(p.profession,30,[1,3]),includeEvaluation:true};
const cycle:ExistingAdmissionCycle={id:"c",patient_id:"patient",professional_id:"p",unit_id:"u",status:"em_andamento",total_sessions:2,sessions_done:0,frequency:"2x_semana",start_date:"2026-11-30",end_date_predicted:"2026-12-02"};
const session=(n:number,date:string|null):ExistingAdmissionSession=>({cycle_id:"c",patient_id:"patient",professional_id:"p",session_number:n,status:"pendente_agendamento",scheduled_date:date,appointment_id:null});
describe("projeção de admissões sem gravar ou duplicar vagas",()=>{
  it("usa 12 apenas para fisio e seis para outras profissões",()=>{
    expect(opts.sessions).toBe(12);expect(defaultAdmissionOptions("Fonoaudiologia",30,[1]).sessions).toBe(6);
  });
  it("simula avaliação mais todas as sessões e conserva cada vaga na grade virtual",()=>{
    const input=base();const before=JSON.stringify(input);
    const result=buildAdmissionPlan(input,p,[],[],opts,0);
    expect(result.recommended).toBeGreaterThan(0);
    for(const plan of result.plans) {
      expect(plan.sessions).toHaveLength(12);expect(new Set(plan.sessions.map(s=>s.date)).size).toBe(12);
      expect(plan.evaluation!.date<plan.start).toBe(true);expect(plan.start<=result.admissionEnd).toBe(true);
      expect(plan.end).toBe(plan.sessions[11].date);
    }
    expect(result.days.reduce((n,s)=>n+s.projected,0)).toBe(result.plans.length*13);
    expect(result.days.every(s=>s.remaining>=0&&s.available===s.projected+s.remaining+s.backlogBuffer+s.margin)).toBe(true);
    expect(JSON.stringify(input)).toBe(before);
    const weeks=summarizeAdmissionWeeks(result);
    expect(weeks.reduce((n,w)=>n+w.starts,0)).toBe(result.plans.length);
    expect(weeks.reduce((n,w)=>n+w.projected,0)).toBe(result.plans.length*13);
    expect(weeks.every(w=>w.free===w.projected+w.reserved+w.remaining)).toBe(true);
    const daily=summarizeAdmissionDays(result);
    expect(daily.rows).toHaveLength(30);expect(daily.totals.total).toBe(result.pointSlots);
    expect(daily.totals.total).toBe(daily.totals.morning+daily.totals.afternoon+daily.totals.night);
    expect(daily.totals.total).toBe(daily.totals.projected+daily.totals.protection+daily.totals.remaining);
  });
  it("preserva sessões datadas e não anuncia recomendação se houver pendências sem cobertura",()=>{
    const input=base();const result=buildAdmissionPlan(input,p,[cycle],[session(1,"2026-11-30"),session(2,null)],opts,0);
    expect(result.unresolved).toBe(1);expect(result.recommended).toBeNull();
    expect(result.days.find(s=>s.date==="2026-11-30")?.available).toBe(1);
    expect(result.days.reduce((n,s)=>n+s.backlogBuffer,0)).toBe(1);
  });
  it("não desconta duas vezes um vínculo válido e detecta vínculo divergente",()=>{
    const input=base();input.appointments=[{id:"a",patientId:"patient",professionalId:"p",unitId:"u",date:"2026-11-30",time:"08:00",status:"confirmado"}];
    const linked={...session(1,"2026-11-30"),status:"agendada",appointment_id:"a"};
    const coverage=reviewAdmissionCycles(input,p,[cycle],[linked,session(2,"2026-12-02")]);
    expect(coverage.reviews[0]).toMatchObject({booked:1,datedPending:1,unresolved:0});
    expect(coverage.pending).toHaveLength(1);
    expect(coverage.reviews[0].sessions[0]).toMatchObject({verified:true,time:"08:00"});
    expect(coverage.reviews[0].sessions[1]).toMatchObject({verified:false,time:null});
    expect(reviewAdmissionCycles(input,p,[cycle],[{...linked,scheduled_date:"2026-12-02"},session(2,"2026-12-07")]).reviews[0].review).toBe(true);
  });
  it("ignora outro profissional/unidade, respeita bloqueios e sinaliza horizonte insuficiente",()=>{
    const input=base();input.blocks=[{startDate:"2026-12-02",endDate:"2026-12-02",allDay:true,unitId:"u"}];
    const result=buildAdmissionPlan(input,p,[{...cycle,unit_id:"other"}],[],opts,0);
    expect(result.cycles).toHaveLength(0);expect(result.days.some(d=>d.date==="2026-12-02")).toBe(false);
    input.endDate="2026-12-10";expect(buildAdmissionPlan(input,p,[],[],opts,0).recommended).toBeNull();
  });
});

describe("frequências mensal e manual",()=>{
  it("simula mensal em datas distintas com horizonte suficiente e sem fim de semana",()=>{
    const input=base();input.endDate="2027-12-01";input.availabilities[0]={...input.availabilities[0],endDate:input.endDate,weekdays:[1,2,3,4,5]};
    const result=buildAdmissionPlan(input,p,[],[],{...opts,frequency:"mensal",sessions:6,weekdays:[]},0);
    expect(result.recommended).toBeGreaterThan(0);
    const first=result.plans[0];expect(first.sessions).toHaveLength(6);expect(first.end>addDaysToDateStr(first.start,120)).toBe(true);
    expect(first.sessions.every(s=>![0,6].includes(new Date(s.date+"T12:00:00").getDay()))).toBe(true);
    expect(result.days.every(d=>d.remaining>=0)).toBe(true);
  });
  it("mantém a referência semanal para manual",()=>{
    const result=buildAdmissionPlan(base(),p,[],[],{...opts,frequency:"manual",sessions:6,weekdays:[]},0);
    expect(result.plans.length).toBeGreaterThan(0);
    expect(result.plans[0].sessions).toHaveLength(6);
    expect(result.plans[0].end>=addDaysToDateStr(result.plans[0].start,35)).toBe(true);
  });
});

it("não usa domingo ou sábado para ciclo mensal/manual, mesmo com oferta pontual",()=>{
  const input=base();input.availabilities[0]={...input.availabilities[0],weekdays:[0,6],endDate:input.endDate};
  for(const frequency of ["mensal","manual"] as const){
    const r=buildAdmissionPlan(input,p,[],[],{...opts,frequency,sessions:2,weekdays:[],includeEvaluation:false},0);
    expect(r.plans).toHaveLength(0);
  }
});

describe("refinamento de busca e frequência",()=>{
  it("compara combinações sem somar alternativas e conserva a grade vencedora",()=>{
    const input=base();
    input.availabilities=[{...input.availabilities[0],weekdays:[1],vacanciesPerDay:1},{...input.availabilities[0],weekdays:[3,5],vacanciesPerDay:4}];
    const options={...opts,sessions:6,weekdays:[1,3],includeEvaluation:false,searchMode:"optimized" as const};
    const before=JSON.stringify(input);
    const fixed=buildAdmissionPlan(input,p,[],[],{...options,searchMode:"fixed"},0);
    const optimized=buildAdmissionPlan(input,p,[],[],options,0);
    expect(optimized.search!.scenarios.length).toBeGreaterThan(3);
    expect(optimized.search!.baselineCount).toBe(fixed.potential);
    expect(optimized.potential).toBeGreaterThanOrEqual(fixed.potential);
    expect(optimized.search!.selected.count).toBe(optimized.plans.length);
    expect(optimized.days.reduce((n,d)=>n+d.projected,0)).toBe(optimized.plans.length*6);
    expect(optimized.days.every(d=>d.remaining>=0&&d.available===d.projected+d.remaining+d.margin+d.backlogBuffer)).toBe(true);
    expect(optimized.plans.every(plan=>plan.weekdays?.length===2&&plan.sessions.length===6)).toBe(true);
    expect(JSON.stringify(input)).toBe(before);
  });
  it("respeita turno restrito, dias fixos e não promove pendências",()=>{
    const input=base();
    const options={...opts,searchMode:"optimized" as const,shift:"Manhã" as const};
    const result=buildAdmissionPlan(input,p,[cycle],[session(1,null),session(2,null)],options,0);
    expect(result.recommended).toBeNull();
    expect(result.search!.scenarios.every(s=>s.shift==="Manhã")).toBe(true);
    expect(result.plans.every(plan=>plan.sessions.every(s=>s.shift==="Manhã"))).toBe(true);
    const fixed=buildAdmissionPlan(input,p,[],[],opts,0);expect(fixed.search).toBeUndefined();
  });
  it("usa histórico do profissional e unidade, sinaliza empate e horizonte mensal",()=>{
    const input=base();
    const monthly={...cycle,frequency:"mensal"};
    const suggestion=suggestAdmissionFrequency(p,input,[monthly,{...cycle,professional_id:"outro"}],30);
    expect(suggestion.options.frequency).toBe("mensal");expect(suggestion.options.sessions).toBe(12);
    expect(requiredAdmissionForecast(suggestion.options)).toBe(365);
    expect(suggestAdmissionFrequency(p,input,[monthly,cycle],30).tied).toBe(true);
    expect(suggestAdmissionFrequency(p,input,[{...cycle,frequency:"3x_semana"}],30).insufficient).toBe(true);
  });
});

it("encontra ciclos em dias alternativos quando a seleção inicial não comporta o tratamento",()=>{
  const input=base();
  input.availabilities[0]={...input.availabilities[0],weekdays:[1,2,3,4],vacanciesPerDay:3};
  input.blocks=Array.from({length:123},(_,i)=>addDaysToDateStr(input.today,i)).filter(date=>[1,3].includes(new Date(date+"T12:00:00Z").getUTCDay())).map(date=>({startDate:date,endDate:date,allDay:true,unitId:"u"}));
  const o={...opts,includeEvaluation:false,sessions:6,weekdays:[1,3],searchMode:"optimized" as const};
  const r=buildAdmissionPlan(input,p,[],[],o,0);
  expect(r.search?.baselineCount).toBe(0);expect(r.potential).toBeGreaterThan(0);
  expect(r.plans.every(plan=>plan.sessions.every(s=>[2,4].includes(new Date(s.date+"T12:00:00Z").getUTCDay())))).toBe(true);
  expect(r.days.reduce((n,d)=>n+d.projected,0)).toBe(r.potential*6);
});

it("não exibe data ou horário de sessão com identidade divergente no detalhamento",()=>{
 const input=base();
 input.appointments=[{id:"a",patientId:"patient",professionalId:"p",unitId:"u",date:"2026-11-30",time:"08:00",status:"confirmado"}];
 const row={...session(1,"2026-11-30"),patient_id:"terceiro",status:"agendada",appointment_id:"a"};
 const c=reviewAdmissionCycles(input,p,[cycle],[row,session(2,"2026-12-02")]).reviews[0];
 expect(c.review).toBe(true);expect(c.sessions[0]).toMatchObject({date:null,time:null,status:"vinculo_inconsistente",verified:false});
 expect(c.unresolved).toBe(1);
});

it("rejeita ciclos duplicados e grade inválida, e não recomenda agendamentos duplicados",()=>{
 expect(()=>buildAdmissionPlan(base(),p,[cycle,cycle],[],opts,0)).toThrow("Ciclos duplicados");
 expect(()=>buildAdmissionPlan({...base(),endDate:"2026-02-30"},p,[],[],opts,0)).toThrow();
 const input=base(),booking={id:"a",patientId:"patient",professionalId:"p",unitId:"u",date:"2026-11-30",time:"08:00",status:"confirmado"};
 input.appointments=[booking,booking];
 const r=buildAdmissionPlan(input,p,[],[],opts,0);
 expect(r.recommended).toBeNull();expect(r.currentBookings[booking.date]).toBe(1);
 expect(r.reasons.some(s=>s.includes("Agendamentos duplicados"))).toBe(true);
});
