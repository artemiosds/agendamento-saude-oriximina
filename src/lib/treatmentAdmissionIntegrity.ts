import type {AdmissionDay,AdmissionOptions,NewAdmission} from "./treatmentAdmissionPlanning";
export const ADMISSION_FRESH_MS=120_000;
export function admissionSnapshotFresh(today:string,localToday:string,loadedAt:number,now=Date.now(),completedAt=loadedAt){
 return today===localToday&&Number.isFinite(loadedAt)&&loadedAt>0&&loadedAt<=completedAt&&completedAt<=now&&now-loadedAt<=ADMISSION_FRESH_MS&&now-completedAt<=ADMISSION_FRESH_MS;
}
const slotKey=(s:{date:string;time:string})=>s.date+"|"+s.time;
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
/** Independent invariant check: reject an inconsistent simulated ledger rather than publish a partial plan. */
export function assertAdmissionLedger(days:AdmissionDay[],plans:NewAdmission[],options:AdmissionOptions,start:string,admissionEnd:string,forecastEnd:string,pointSlots:number){
 const slots=new Map<string,AdmissionDay>(),used=new Map<string,number>();
 const fail=()=>{throw Error("A projeção não passou na conferência de capacidade. Atualize a grade e simule novamente.");};
 let total=0;
 for(const d of days){
  const k=slotKey(d);
  if(slots.has(k)||d.date<start||d.date>forecastEnd||![d.available,d.backlogBuffer,d.margin,d.projected,d.remaining].every(integer)||d.available!==d.backlogBuffer+d.margin+d.projected+d.remaining)fail();
  slots.set(k,d);if(d.date<=admissionEnd)total+=d.available;
 }
 if(total!==pointSlots)fail();
 const consume=(s:{date:string;time:string;shift:string})=>{
  const k=slotKey(s),row=slots.get(k);
  if(!row||row.shift!==s.shift||(options.shift!=="qualquer"&&s.shift!==options.shift))fail();
  used.set(k,(used.get(k)||0)+1);
 };
 for(const [i,p] of plans.entries()){
  if(p.number!==i+1||p.sessions.length!==options.sessions||!p.sessions.length||p.start!==p.sessions[0].date||p.end!==p.sessions[p.sessions.length-1].date||p.start<start||p.start>admissionEnd||p.end>forecastEnd||!!p.evaluation!==options.includeEvaluation)fail();
  if(p.evaluation){if(p.evaluation.date>=p.start||p.evaluation.shift!==p.sessions[0].shift)fail();consume(p.evaluation);}
  for(const [j,s] of p.sessions.entries()){
   if((j>0&&s.date<=p.sessions[j-1].date)||s.shift!==p.sessions[0].shift)fail();
   if((options.frequency||"weekly")==="weekly"&&!(p.weekdays||options.weekdays).includes(new Date(s.date+"T12:00:00Z").getUTCDay()))fail();
   consume(s);
  }
 }
 for(const d of days)if((used.get(slotKey(d))||0)!==d.projected)fail();
}
export async function readAdmissionPages<T>(query:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:unknown}>,active:()=>boolean=()=>true,pageSize=500,maxRows=100_000){
 const rows:T[]=[];
 for(let from=0;from<=maxRows;from+=pageSize){
  if(!active())throw Error("Consulta cancelada.");
  const {data,error}=await query(from,from+pageSize-1);
  if(!active())throw Error("Consulta cancelada.");
  if(error||!Array.isArray(data))throw Error("Não foi possível concluir a leitura autorizada.");
  rows.push(...data);
  if(rows.length>maxRows)throw Error("Limite de leitura atingido. Reduza o escopo da análise.");
  if(data.length<pageSize)return rows;
 }
 throw Error("Limite de leitura atingido. Reduza o escopo da análise.");
}
