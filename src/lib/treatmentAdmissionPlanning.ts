import {assertAdmissionLedger} from "./treatmentAdmissionIntegrity";
import { statusOcupaVaga } from "./appointmentCapacity";
import { isActiveTreatmentCycleStatus } from "./treatmentCycleStatus";
import { planInitialEvaluations, type CapacityPlanningInput, type CapacityPlanningProfessionalInput } from "./treatmentCapacityPlanning";
import { getDefaultSessionsByProfession } from "./treatmentSessionDefaults";
import { addDaysToDateStr } from "./utils";
import type { PendingTreatmentSessionInput } from "./treatmentCapacityAnalytics";

export type AdmissionShift = "Manhã" | "Tarde" | "Noite";
export type AdmissionSlot = { date: string; time: string; shift: AdmissionShift };
export type ExistingAdmissionCycle = {
  id: string; patient_id: string; professional_id: string; unit_id: string; status: string;
  total_sessions: number; sessions_done: number; frequency: string; start_date: string | null; end_date_predicted: string | null;
};
export type ExistingAdmissionSession = {
  cycle_id: string; patient_id: string; professional_id: string; session_number: number; status: string; scheduled_date: string | null; appointment_id: string | null;
};
export type ActiveCycleReview = {
  cycleId: string; patientId: string; total: number; done: number; remaining: number; status: string; frequency: string;
  start: string | null; predictedEnd: string | null; lastKnownDate: string | null; booked: number; datedPending: number;
  unresolved: number; review: boolean; sessions: Array<{number:number; date:string|null; time:string|null; status:string; verified?:boolean}>;
};
export type AdmissionFrequency = "weekly" | "mensal" | "manual";
export type AdmissionOptions = { searchMode?: "fixed" | "optimized"; frequency?: AdmissionFrequency; admissionDays: number; sessions: number; weekdays: number[]; marginPercent: number; shift: AdmissionShift | "qualquer"; includeEvaluation: boolean };
export type NewAdmission = { number: number; evaluation: AdmissionSlot | null; start: string; end: string; sessions: AdmissionSlot[]; skippedDates: number; weekdays?: number[] };
export type AdmissionDay = { date: string; shift: AdmissionShift; time: string; available: number; backlogBuffer: number; margin: number; projected: number; remaining: number };
export type AdmissionSearchScenario = { label:string; weekdays:number[]; shift:AdmissionOptions["shift"]; mixed:boolean; count:number; skipped:number; lastEnd:string|null };
export type AdmissionSearchSummary = { selected:AdmissionSearchScenario; baselineCount:number; scenarios:AdmissionSearchScenario[] };
export type AdmissionResult = {
  search?: AdmissionSearchSummary;
  professional: CapacityPlanningProfessionalInput; options: AdmissionOptions; start: string; admissionEnd: string; forecastEnd: string;
  cycles: ActiveCycleReview[]; patients: number; unresolved: number; pointSlots: number; potential: number; recommended: number | null;
  plans: NewAdmission[]; days: AdmissionDay[]; currentBookings: Record<string,number>; currentDatedPending: Record<string,number>; state: "projetado" | "revisão" | "insuficiente"; reasons: string[]; capped: boolean;
};
const shiftOf = (time: string): AdmissionShift => time < "12:00" ? "Manhã" : time < "18:00" ? "Tarde" : "Noite";
const keyOf = (date:string, time:string) => date + "|" + time;
const validDate = (date:string|null|undefined): date is string => !!date && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date+"T12:00:00Z")) && new Date(date+"T12:00:00Z").toISOString().slice(0,10) === date;
export const defaultAdmissionOptions = (profession:string, days:number, weekdays:number[]): AdmissionOptions => ({
  frequency:"weekly", admissionDays: days, sessions:getDefaultSessionsByProfession(profession), weekdays, marginPercent:0, shift:"qualquer", includeEvaluation:true,
});

/** A linked session is protected by the live appointment only if its exact identity and date match. */
export function reviewAdmissionCycles(input: CapacityPlanningInput, p: CapacityPlanningProfessionalInput, cycles: ExistingAdmissionCycle[], sessions: ExistingAdmissionSession[]) {
  const scoped = cycles.filter(c=>c.professional_id===p.id && c.unit_id===p.unitId && isActiveTreatmentCycleStatus(c.status));
  if(new Set(scoped.map(c=>c.id)).size!==scoped.length)throw Error("Ciclos duplicados na consulta; atualize a grade.");
  const byCycle = new Map<string,ExistingAdmissionSession[]>();
  for (const s of sessions) { const rows=byCycle.get(s.cycle_id)||[]; rows.push(s); byCycle.set(s.cycle_id,rows); }
  const bookedById = new Map(input.appointments.filter(a=>a.id && a.professionalId===p.id && a.unitId===p.unitId && statusOcupaVaga(a.status)).map(a=>[a.id!,a]));
  const claimed = new Set<string>();
  const pending: PendingTreatmentSessionInput[] = [];
  const reviews: ActiveCycleReview[] = [];
  for(const c of scoped) {
    const rows=byCycle.get(c.id)||[];
    const total=Number(c.total_sessions), done=Number(c.sessions_done);
    const validCounts=Number.isInteger(total)&&total>0&&Number.isInteger(done)&&done>=0&&done<=total;
    const remaining=validCounts?total-done:0;
    let review=!validCounts || rows.length!==total;
    let booked=0, datedPending=0, covered=0;
    const seen = new Set<number>(), coveredDates = new Set<string>();
    const detail:ActiveCycleReview["sessions"]=[];
    for(const s of [...rows].sort((a,b)=>a.session_number-b.session_number)) {
      const same=s.patient_id===c.patient_id && s.professional_id===p.id;
      const unique=Number.isInteger(s.session_number)&&s.session_number>=1&&s.session_number<=total&&!seen.has(s.session_number);
      seen.add(s.session_number);
      if(!same||!unique) review=true;
      const date=validDate(s.scheduled_date)?s.scheduled_date:null;
      const appointment=s.appointment_id?bookedById.get(s.appointment_id):undefined;
      const isLinked=!!appointment && appointment.date===date && appointment.patientId===c.patient_id && !!appointment.time && !claimed.has(s.appointment_id!);
      const verified=!!(same&&unique&&isLinked&&date&&date>=input.today&&date<=input.endDate&&s.status==="agendada");
      detail.push({number:s.session_number,date:same&&unique?date:null,time:verified?String(appointment!.time).slice(0,5):null,status:same&&unique?s.status:"vinculo_inconsistente",verified});
      if(s.status==="realizada") continue;
      if(!same||!unique) continue;
      if(s.status!=="agendada" && s.status!=="pendente_agendamento") continue;
      if(!date||date<input.today) continue;
      if(coveredDates.has(date)) review=true;
      coveredDates.add(date);
      if(date>input.endDate) { review=true; continue; }
      if(isLinked) { claimed.add(s.appointment_id!); booked++; covered++; if(s.status!=="agendada")review=true; continue; }
      if(s.appointment_id || s.status==="agendada") review=true;
      // Preserve any dated unlinked work as demand even when its link is inconsistent.
      pending.push({professionalId:p.id,unitId:p.unitId,cycleStatus:"em_andamento",status:"pendente_agendamento",scheduledDate:date,appointmentId:null});
      datedPending++; covered++;
    }
    const unresolved=Math.max(0,remaining-covered);
    if(unresolved || covered>remaining || rows.filter(s=>s.status==="realizada").length!==done) review=true;
    const known=detail.map(s=>s.date).filter((s):s is string=>!!s).sort();
    reviews.push({cycleId:c.id,patientId:c.patient_id,total:validCounts?total:0,done:validCounts?done:0,remaining,status:c.status,frequency:c.frequency,start:c.start_date,predictedEnd:c.end_date_predicted,lastKnownDate:known[known.length-1]||null,booked,datedPending,unresolved,review,sessions:detail});
  }
  return {reviews,pending,unresolved:reviews.reduce((n,c)=>n+c.unresolved,0)};
}

export function admissionNominalDays(o:Pick<AdmissionOptions,"frequency"|"weekdays"|"sessions">) {
  return (o.frequency==="mensal"?o.sessions*31:o.frequency==="manual"?o.sessions*7:Math.ceil(o.sessions/Math.max(1,o.weekdays.length))*7)+14;
}
export function admissionFrequencyLabel(o:AdmissionOptions) {
  return o.frequency==="mensal"?"Mensal":o.frequency==="manual"?"Manual (referência semanal)":o.weekdays.length+"x/semana";
}
function addMonthsClamped(start:string,months:number) {
  const d=new Date(start+"T12:00:00Z"),day=d.getUTCDate();
  d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);
  const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(day,end));return d.toISOString().slice(0,10);
}
export type AdmissionFrequencyHistory = Pick<ExistingAdmissionCycle,"professional_id"|"unit_id"|"status"|"frequency">;
export function suggestAdmissionFrequency(p:CapacityPlanningProfessionalInput,input:CapacityPlanningInput,history:readonly AdmissionFrequencyHistory[],periodDays:number) {
  const counts=new Map<string,number>();
  for(const c of history) {
    if(c.professional_id!==p.id||c.unit_id!==p.unitId||!isActiveTreatmentCycleStatus(c.status))continue;
    const f=c.frequency==="semanal"?"1x_semana":c.frequency;
    if(/^[1-6]x_semana$/.test(f)||f==="mensal"||f==="manual")counts.set(f,(counts.get(f)||0)+1);
  }
  const ranked=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  const tied=ranked.length>1&&ranked[0][1]===ranked[1][1];
  const historical=ranked[0]?.[0];
  const f=historical||(p.profession.toLowerCase().includes("fisio")?"2x_semana":"1x_semana");
  const weekdays=[...new Set(input.availabilities.filter(a=>a.professionalId===p.id&&a.unitId===p.unitId&&a.endDate>=input.today).flatMap(a=>a.weekdays))].filter(d=>d>=1&&d<=6).sort((a,b)=>a-b);
  const required=/^[1-6]x_semana$/.test(f)?Number(f[0]):0;
  const insufficient=required>weekdays.length||!weekdays.length;
  const options:AdmissionOptions={...defaultAdmissionOptions(p.profession,periodDays,weekdays.slice(0,required||1)),frequency:f==="mensal"?"mensal":f==="manual"?"manual":"weekly",searchMode:"optimized"};
  const source=historical
    ? "Frequência predominante nos ciclos ativos: "+(f.includes("x_semana")?f.replace("x_semana","x/semana"):f)+" ("+ranked[0][1]+" ciclo(s))."+(tied?" Há empate; confirme a frequência com o profissional.":"")
    : "Cenário inicial, sem frequência histórica comprovada.";
  return {options,source:source+(insufficient?" Grade sem dias suficientes para a frequência de referência; confirme ou ajuste os parâmetros.":""),insufficient,required,weekdays,tied};
}
export function requiredAdmissionForecast(o:AdmissionOptions) {
  return Math.min(365,Math.max(90,o.admissionDays+admissionNominalDays(o)+1));
}
function dayCombinations(days:number[],size:number):number[][] {
  const out:number[][]=[];
  const visit=(start:number,prefix:number[])=>{
    if(prefix.length===size){out.push(prefix);return;}
    for(let i=start;i<=days.length-(size-prefix.length);i++)visit(i+1,[...prefix,days[i]]);
  };
  if(size>0&&size<=days.length)visit(0,[]);
  return out;
}
const MAX_PLANS=200;
const addSearchDays=(date:string,days:number)=>{const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
function allocateAdmissionPlans(entries:AdmissionDay[],o:AdmissionOptions,admissionEnd:string,forecastEnd:string,patterns:number[][]) {
  const byDate=new Map<string,AdmissionDay[]>(),weekdayCache=new Map<string,number>();
  const weekday=(date:string)=>{const stored=weekdayCache.get(date);if(stored!==undefined)return stored;const value=new Date(date+"T12:00:00Z").getUTCDay();weekdayCache.set(date,value);return value;};
  for(const s of entries){const day=byDate.get(s.date)||[];day.push(s);byDate.set(s.date,day);}
  const allowed=(s:AdmissionDay)=>s.remaining>0&&(o.shift==="qualquer"||s.shift===o.shift);
  const plans:NewAdmission[]=[];
  const nominalDays=admissionNominalDays(o);
  // For each admission, require a separate earlier evaluation (if selected), unique dates,
  // a consistent shift, and all prescribed sessions within the loaded grade.
  // The bounded search allows skipped selected weekdays, at most 14 calendar days of delay
  // beyond the nominal treatment length. It is an explicit planning assumption.
  for(const candidate of entries) {
    if(candidate.date>admissionEnd||plans.length>=MAX_PLANS) break;
    while(allowed(candidate)&&plans.length<MAX_PLANS) {
      const chosen:AdmissionDay[]=[];
      let skipped=0;
      let selectedDays=o.weekdays;
      const firstPossible=o.includeEvaluation?addSearchDays(candidate.date,1):candidate.date;
      const deadline=addSearchDays(firstPossible,nominalDays);
      const shift=candidate.shift;

      let lastStart=addSearchDays(firstPossible,14);
      if(lastStart>admissionEnd)lastStart=admissionEnd;
      const onDate=(date:string)=> {
        if(!o.includeEvaluation&&date===candidate.date)return candidate;
        const day=byDate.get(date)||[];
        return day.find(s=>allowed(s)&&s.shift===shift&&s.time===candidate.time)||day.find(s=>allowed(s)&&s.shift===shift);
      };
      if(o.frequency==="weekly") {
        let best:{slots:AdmissionDay[];skipped:number;days:number[];sameTime:number}|undefined;
        for(const pattern of patterns){
          if(!o.includeEvaluation&&!pattern.includes(weekday(candidate.date)))continue;
          const trial:AdmissionDay[]=[];let missed=0;
          for(let date=firstPossible;date<=deadline&&date<=forecastEnd;date=addSearchDays(date,1)){
            if(!pattern.includes(weekday(date)))continue;
            if(!trial.length&&date>lastStart)break;
            const slot=onDate(date);
            if(!slot){missed++;continue;}
            trial.push(slot);if(trial.length===o.sessions)break;
          }
          if(trial.length!==o.sessions)continue;
          const sameTime=trial.filter(s=>s.time===candidate.time).length;
          const end=trial[trial.length-1].date;
          if(!best||end<best.slots[best.slots.length-1].date||(end===best.slots[best.slots.length-1].date&&(missed<best.skipped||(missed===best.skipped&&sameTime>best.sameTime))))best={slots:trial,skipped:missed,days:pattern,sameTime};
        }
        if(best){chosen.push(...best.slots);skipped=best.skipped;selectedDays=best.days;}
      } else {
        // Manual and monthly follow the existing generator's weekday rules:
        // original calendar target, then next matching weekday, never weekend.
        if(!o.includeEvaluation&&[0,6].includes(weekday(candidate.date)))break;
        for(let start=firstPossible;start<=lastStart&&start<=forecastEnd;start=addSearchDays(start,1)) {
          if([0,6].includes(weekday(start))||(!o.includeEvaluation&&start!==candidate.date))continue;
          const first=onDate(start);if(!first)continue;
          const trial=[first];let adjusted=0;
          for(let i=1;i<o.sessions;i++){
            const target=o.frequency==="mensal"?addMonthsClamped(start,i):addSearchDays(start,7*i);
            const targetWeekday=weekday(target);
            const after=addSearchDays(trial[trial.length-1].date,1);
            let next=target<after?after:target;
            let found:AdmissionDay|undefined;
            for(;next<=deadline&&next<=forecastEnd;next=addSearchDays(next,1)) {
              const dayOfWeek=weekday(next);
              if(dayOfWeek===0||dayOfWeek===6||(targetWeekday>=1&&targetWeekday<=5&&dayOfWeek!==targetWeekday))continue;
              found=onDate(next);if(found)break;
            }
            if(!found)break;
            if(found.date!==target)adjusted++;
            trial.push(found);
          }
          if(trial.length===o.sessions){chosen.push(...trial);skipped=adjusted;break;}
        }
      }
      if(chosen.length!==o.sessions)break;
      const evaluation=o.includeEvaluation?candidate:null;
      for(const s of [...(evaluation?[evaluation]:[]),...chosen]) {s.remaining--;s.projected++;}
      const toSlot=(s:AdmissionDay):AdmissionSlot=>({date:s.date,time:s.time,shift:s.shift});
      plans.push({number:plans.length+1,evaluation:evaluation?toSlot(evaluation):null,start:chosen[0].date,end:chosen[chosen.length-1].date,sessions:chosen.map(toSlot),skippedDates:skipped,...(o.frequency==="weekly"?{weekdays:[...selectedDays]}:{})});
    }
  }

  return plans;
}

/** Deterministic feasible scenario, not a mathematical maximum or a reservation. */
export function buildAdmissionPlan(input: CapacityPlanningInput,p:CapacityPlanningProfessionalInput,cycles:ExistingAdmissionCycle[],sessions:ExistingAdmissionSession[],options:AdmissionOptions,nowMinute:number):AdmissionResult {
  const o={...options,frequency:options.frequency||"weekly",weekdays:[...new Set(options.weekdays)].sort((a,b)=>a-b)};
  if(!validDate(input.today)||!validDate(input.endDate)||input.endDate<input.today||!["qualquer","Manhã","Tarde","Noite"].includes(o.shift)||typeof o.includeEvaluation!=="boolean")throw Error("Grade ou parâmetros de admissão inválidos.");
  if(![7,15,30,60,90].includes(o.admissionDays)||!Number.isInteger(o.sessions)||o.sessions<1||o.sessions>200||!["weekly","mensal","manual"].includes(o.frequency)||(o.frequency==="weekly"&&!o.weekdays.length)||o.weekdays.some(d=>!Number.isInteger(d)||d<1||d>6)||!Number.isInteger(o.marginPercent)||o.marginPercent<0||o.marginPercent>50) throw Error("Parâmetros de admissão inválidos.");
  if(!input.professionals.some(x=>x.id===p.id&&x.unitId===p.unitId)) throw Error("Profissional fora do escopo.");
  const admissionEnd=addDaysToDateStr(input.today,o.admissionDays-1);
  const days=Math.min(365,Math.max(0,Math.round((Date.parse(input.endDate+"T00:00:00Z")-Date.parse(input.today+"T00:00:00Z"))/86400000)+1));
  const forecastEnd=days>0?addDaysToDateStr(input.today,days-1):input.today;
  const reviewed=reviewAdmissionCycles({...input,endDate:forecastEnd},p,cycles,sessions);
  const reasons:string[]=[];
  if(days<o.admissionDays) reasons.push("A janela carregada não cobre o período de admissão.");
  if(reviewed.unresolved) reasons.push(reviewed.unresolved+" sessão(ões) restantes sem cobertura futura verificável. O cenário desconta uma reserva virtual para esse estoque; a distribuição real precisa ser conferida.");
  if(reviewed.reviews.some(c=>c.review)) reasons.push("Há ciclos com dados, vínculos ou quantidades que exigem conferência.");
  if(input.professionals.some(x=>x.id===p.id&&x.unitId!==p.unitId)) reasons.push("Profissional possui grade em mais de uma unidade no escopo. Conferir a compatibilidade antes de confirmar admissões.");
  // Preserve every original dated pending row not represented by the independently read cycle set:
  // a mismatch means the snapshot changed and is not a basis for an unconditional recommendation.
  const original=input.pendingSessions.filter(s=>s.professionalId===p.id&&s.unitId===p.unitId&&s.status==="pendente_agendamento"&&!s.appointmentId);
  const pendingCounts=new Map<string,number>();
  for(const s of reviewed.pending) if(s.scheduledDate) pendingCounts.set(s.scheduledDate,(pendingCounts.get(s.scheduledDate)||0)+1);
  const originalCounts=new Map<string,number>();
  for(const s of original) if(s.scheduledDate&&s.scheduledDate>=input.today&&s.scheduledDate<=forecastEnd) originalCounts.set(s.scheduledDate,(originalCounts.get(s.scheduledDate)||0)+1);
  const protectedPending=[...reviewed.pending];
  for(const [date,count] of originalCounts) for(let i=pendingCounts.get(date)||0;i<count;i++) {
    protectedPending.push({professionalId:p.id,unitId:p.unitId,cycleStatus:"em_andamento",status:"pendente_agendamento",scheduledDate:date,appointmentId:null});
    if(!reasons.includes("As sessões pendentes mudaram desde a carga da grade; atualize os dados.")) reasons.push("As sessões pendentes mudaram desde a carga da grade; atualize os dados.");
  }
  const oldUndated=original.filter(s=>!s.scheduledDate||s.scheduledDate<input.today).length;
  const unresolved=Math.max(reviewed.unresolved,oldUndated);
  if(oldUndated>reviewed.unresolved) reasons.push("Há pendências anteriores não reconciliadas; atualize a análise.");
  const scoped={...input,endDate:forecastEnd,pendingSessions:protectedPending};
  const baseline=planInitialEvaluations(scoped,p,Math.max(1,days),nowMinute);
  if(baseline.review) reasons.push("A grade contém conflitos, cotas ou pendências que exigem revisão; horários não comprovados foram excluídos.");
  const offers=[...baseline.offers].sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time));
  const ledger=new Map<string,AdmissionDay>();
  for(const s of offers) {
    const k=keyOf(s.date,s.time);
    if(ledger.has(k)) { if(!reasons.includes("A grade contém horários repetidos.")) reasons.push("A grade contém horários repetidos."); continue; }
    ledger.set(k,{date:s.date,time:s.time,shift:shiftOf(s.time),available:s.count,backlogBuffer:0,margin:0,projected:0,remaining:s.count});
  }
  const entries=[...ledger.values()];
  const pointSlots=entries.filter(s=>s.date<=admissionEnd).reduce((n,s)=>n+s.available,0);
  // A date-less backlog has no known cadence. Reserve a virtual budget, but never promote
  // the resulting scenario to an unconditional recommendation.
  let backlog=unresolved;
  for(const s of entries) {const n=Math.min(backlog,s.remaining);s.backlogBuffer=n;s.remaining-=n;backlog-=n;if(!backlog)break;}
  if(backlog>0) reasons.push("O estoque sem cobertura supera a capacidade disponível na janela.");
  // Reserve a per-day budget, not ceil per slot (which would discard every singleton).
  const byDate=new Map<string,AdmissionDay[]>();
  for(const s of entries) {const day=byDate.get(s.date)||[];day.push(s);byDate.set(s.date,day);}
  for(const day of byDate.values()) {
    let reserve=Math.ceil(day.reduce((n,s)=>n+s.remaining,0)*o.marginPercent/100);
    for(const s of [...day].reverse()) {const n=Math.min(reserve,s.remaining);s.margin=n;s.remaining-=n;reserve-=n;if(!reserve)break;}
  }
  // All scenarios start from the same protected ledger. Never add alternative counts together.
  let search:AdmissionSearchSummary|undefined;
  let finalEntries=entries;
  let plans:NewAdmission[];
  if(o.searchMode==="optimized"){
    const availableDays=[...new Set(input.availabilities.filter(a=>a.professionalId===p.id&&a.unitId===p.unitId&&a.endDate>=input.today&&a.startDate<=forecastEnd).flatMap(a=>a.weekdays))].filter(d=>d>=1&&d<=6).sort((a,b)=>a-b);
    const patterns=o.frequency==="weekly"?dayCombinations(availableDays,o.weekdays.length):[o.weekdays];
    const baselinePattern=[o.weekdays];
    const labelDays=(d:number[])=>d.map(v=>["","Seg","Ter","Qua","Qui","Sex","Sáb"][v]).join("/");
    const candidates:{label:string;patterns:number[][];shift:AdmissionOptions["shift"];mixed:boolean}[]=[{label:"Dias e turno selecionados",patterns:baselinePattern,shift:o.shift,mixed:false}];
    if(o.frequency==="weekly"){
      for(const pattern of patterns)if(pattern.join(",")!==o.weekdays.join(","))candidates.push({label:labelDays(pattern),patterns:[pattern],shift:o.shift,mixed:false});
      if(patterns.length>1)candidates.push({label:"Combinações mistas de dias",patterns,shift:o.shift,mixed:true});
    }
    const outcomes:AdmissionSearchScenario[]=[];
    let best:{scenario:AdmissionSearchScenario;entries:AdmissionDay[];plans:NewAdmission[];patterns:number[][]}|undefined;
    const evaluate=(candidate:typeof candidates[number])=>{
      const copy=entries.map(s=>({...s}));
      const list=allocateAdmissionPlans(copy,{...o,shift:candidate.shift},admissionEnd,forecastEnd,candidate.patterns);
      const scenario:AdmissionSearchScenario={label:candidate.label,weekdays:candidate.mixed?[]:[...(candidate.patterns[0]||[])],shift:candidate.shift,mixed:candidate.mixed,count:list.length,skipped:list.reduce((n,p)=>n+p.skippedDates,0),lastEnd:list.map(p=>p.end).sort().at(-1)||null};
      outcomes.push(scenario);
      if(!best||scenario.count>best.scenario.count||(scenario.count===best.scenario.count&&(scenario.skipped<best.scenario.skipped||(scenario.skipped===best.scenario.skipped&&scenario.lastEnd&&best.scenario.lastEnd&&scenario.lastEnd<best.scenario.lastEnd))))best={scenario,entries:copy,plans:list,patterns:candidate.patterns};
    };
    for(const candidate of candidates)evaluate(candidate);
    // Compare restricted turns for the best day strategy as alternatives, not additive capacity.
    const winner=best!;
    if(o.shift==="qualquer")for(const shift of ["Manhã","Tarde","Noite"] as const){
      if(entries.some(s=>s.shift===shift&&s.remaining>0))evaluate({label:winner.scenario.label+" · "+shift,patterns:winner.patterns,shift,mixed:winner.scenario.mixed});
    }
    const selected=best!;
    finalEntries=selected.entries;plans=selected.plans;
    search={selected:selected.scenario,baselineCount:outcomes[0].count,scenarios:outcomes};
  }else plans=allocateAdmissionPlans(entries,o,admissionEnd,forecastEnd,[o.weekdays]);
  const nominalEnd=addDaysToDateStr(admissionEnd,admissionNominalDays(o));
  if(forecastEnd<nominalEnd) reasons.push("A projeção termina antes da janela conservadora necessária para testar todos os inícios. Amplie a análise para avaliar mais oportunidades.");
  assertAdmissionLedger(finalEntries,plans,o,input.today,admissionEnd,forecastEnd,pointSlots);
  const capped=plans.length===MAX_PLANS;
  if(capped) reasons.push("Limite técnico de 200 planos simulados nesta análise; o resultado não é o teto máximo.");
  const currentBookings:Record<string,number>={}, currentDatedPending:Record<string,number>={};
  const seenBookings=new Set<string>();
  for(const a of input.appointments) if(a.professionalId===p.id&&a.unitId===p.unitId&&a.origin!=="externo"&&statusOcupaVaga(a.status)&&a.date>=input.today&&a.date<=forecastEnd) {if(a.id&&seenBookings.has(a.id)){if(!reasons.includes("Agendamentos duplicados na leitura; confira a grade."))reasons.push("Agendamentos duplicados na leitura; confira a grade.");continue;}if(a.id)seenBookings.add(a.id);currentBookings[a.date]=(currentBookings[a.date]||0)+1;}
  for(const s of protectedPending) if(s.scheduledDate&&s.scheduledDate>=input.today&&s.scheduledDate<=forecastEnd) currentDatedPending[s.scheduledDate]=(currentDatedPending[s.scheduledDate]||0)+1;
  return {professional:p,options:o,start:input.today,admissionEnd,forecastEnd,cycles:reviewed.reviews,patients:new Set(reviewed.reviews.map(c=>c.patientId).filter(Boolean)).size,unresolved,pointSlots,potential:plans.length,recommended:reasons.length?null:plans.length,plans,days:finalEntries,search,currentBookings,currentDatedPending,state:reasons.length?"revisão":plans.length?"projetado":"insuficiente",reasons,capped};
}

export type AdmissionWeek = {start:string; end:string; booked:number; pending:number; free:number; projected:number; reserved:number; remaining:number; starts:number; evaluations:number};
export function summarizeAdmissionWeeks(result:AdmissionResult):AdmissionWeek[] {
  const weeks:AdmissionWeek[]=[];
  const indexByDate=new Map<string,AdmissionWeek>();
  for(let start=result.start;start<=result.forecastEnd;start=addDaysToDateStr(start,7)) {
    const end=[addDaysToDateStr(start,6),result.forecastEnd].sort()[0];
    const week:AdmissionWeek={start,end,booked:0,pending:0,free:0,projected:0,reserved:0,remaining:0,starts:0,evaluations:0};
    weeks.push(week);
    for(let day=start;day<=end;day=addDaysToDateStr(day,1)) {
      indexByDate.set(day,week);week.booked+=result.currentBookings[day]||0;week.pending+=result.currentDatedPending[day]||0;
    }
  }
  for(const day of result.days) {const w=indexByDate.get(day.date);if(w){w.free+=day.available;w.projected+=day.projected;w.reserved+=day.backlogBuffer+day.margin;w.remaining+=day.remaining;}}
  for(const p of result.plans) {const w=indexByDate.get(p.start);if(w)w.starts++;if(p.evaluation){const e=indexByDate.get(p.evaluation.date);if(e)e.evaluations++;}}
  return weeks;
}
export function admissionCycleLabels(cycles:ActiveCycleReview[],names?:ReadonlyMap<string,string>) {
  const patientNumbers=new Map<string,number>();
  return cycles.map((c,i)=>{
    const key=c.patientId||"cycle-"+i;
    if(!patientNumbers.has(key))patientNumbers.set(key,patientNumbers.size+1);
    return {cycle:c,label:(names?.get(c.patientId)||"Paciente "+String(patientNumbers.get(key)).padStart(2,"0"))+" · ciclo "+String(i+1).padStart(2,"0")};
  });
}

export type AdmissionDaySummary={date:string; morning:number; afternoon:number; night:number; total:number; projected:number; protection:number; remaining:number};
/** Include days with zero slots, but never report zero for a date not covered by the snapshot. */
export function summarizeAdmissionDays(result:AdmissionResult) {
  const rows:AdmissionDaySummary[]=[];
  const dates=new Map<string,AdmissionDaySummary>();
  for(let date=result.start;date<=result.admissionEnd&&date<=result.forecastEnd;date=addDaysToDateStr(date,1)){
    const row={date,morning:0,afternoon:0,night:0,total:0,projected:0,protection:0,remaining:0};rows.push(row);dates.set(date,row);
  }
  for(const slot of result.days){const row=dates.get(slot.date);if(!row)continue;
    if(slot.shift==="Manhã")row.morning+=slot.available;else if(slot.shift==="Tarde")row.afternoon+=slot.available;else row.night+=slot.available;
    row.total+=slot.available;row.projected+=slot.projected;row.protection+=slot.backlogBuffer+slot.margin;row.remaining+=slot.remaining;
  }
  const totals=rows.reduce((a,r)=>({morning:a.morning+r.morning,afternoon:a.afternoon+r.afternoon,night:a.night+r.night,total:a.total+r.total,projected:a.projected+r.projected,protection:a.protection+r.protection,remaining:a.remaining+r.remaining}),{morning:0,afternoon:0,night:0,total:0,projected:0,protection:0,remaining:0});
  return {rows,totals};
}
