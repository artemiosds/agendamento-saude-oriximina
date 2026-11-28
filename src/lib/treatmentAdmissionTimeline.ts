import { admissionCycleLabels, type AdmissionResult, type ActiveCycleReview } from "./treatmentAdmissionPlanning";

export type TimelineKind="done"|"booked"|"pending"|"review"|"other"|"evaluation"|"proposed";
export const TIMELINE_KINDS:Record<TimelineKind,{short:string;label:string;color:string;ink:string}> = {
  done:{short:"R",label:"Realizada",color:"#dbeafe",ink:"#1e40af"},
  booked:{short:"A",label:"Agendada — vínculo verificado",color:"#c7d2fe",ink:"#3730a3"},
  pending:{short:"P",label:"Pendente de agendamento",color:"#fef3c7",ink:"#92400e"},
  review:{short:"?",label:"Data ou vínculo a conferir",color:"#fee2e2",ink:"#991b1b"},
  other:{short:"O",label:"Outro estado registrado",color:"#e2e8f0",ink:"#334155"},
  evaluation:{short:"E",label:"Avaliação sugerida",color:"#cffafe",ink:"#155e75"},
  proposed:{short:"N",label:"Sessão de novo ciclo simulada",color:"#ccfbf1",ink:"#115e59"},
};
export const timelineNote="A faixa representa o intervalo cadastrado ou simulado, não ocupação diária. Somente os marcadores representam sessões registradas ou propostas. Término cadastrado é previsão, não alta; proposta não é reserva. Datas anteriores e posteriores ao recorte são sinalizadas, e sessões sem data não são inventadas. Para ciclos atuais, as datas são as registradas nas sessões, não necessariamente a data efetiva de realização.";
export type TimelineEvent={date:string|null;time:string|null;kind:TimelineKind;label:string};
export type TimelineRow={key:string;label:string;group:"current"|"new";start:string|null;end:string|null;lastKnown:string|null;progress:string;remaining:number;unresolved:number;review:boolean;events:TimelineEvent[]};
export type TimelineColumn={start:string;end:string;future:boolean;afterAdmission:boolean;crossesAdmissionEnd:boolean};
export type TimelineCell={counts:Array<{kind:TimelineKind;count:number}>;events:TimelineEvent[];interval:boolean;starts:boolean;ends:boolean};
const valid=(d:string|null|undefined):d is string=>!!d&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+"T12:00:00Z"))&&new Date(d+"T12:00:00Z").toISOString().slice(0,10)===d;
export const timelineAdd=(d:string,n:number)=>{const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
export const timelineDate=(d:string|null)=>d&&valid(d)?d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4):"Não informada";
export const timelineShort=(d:string)=>d.slice(8,10)+"/"+d.slice(5,7);
const statuses:Record<string,string>={realizada:"Realizada",agendada:"Agendada",pendente_agendamento:"Pendente de agendamento",paciente_faltou:"Falta do paciente",profissional_faltou:"Falta do profissional",cancelada:"Cancelada",remarcada:"Remarcada",vinculo_inconsistente:"Vínculo inconsistente"};
function currentEvent(s:ActiveCycleReview["sessions"][number],result:AdmissionResult):TimelineEvent{
 const date=valid(s.date)?s.date:null;
 const inWindow=!!date&&date>=result.start&&date<=result.forecastEnd;
 const kind:TimelineKind=s.status==="realizada"&&date?"done":
  s.status==="agendada"&&inWindow&&s.verified===true?"booked":
  s.status==="pendente_agendamento"&&inWindow?"pending":
  !date||s.status==="agendada"||s.status==="pendente_agendamento"||s.status==="vinculo_inconsistente"?"review":"other";
 const recorded=statuses[s.status]||s.status||"Situação não informada";
 return {date,time:s.verified===true&&kind==="booked"?s.time:null,kind,label:"Sessão "+s.number+" · "+recorded+(kind==="review"?" (conferir)":"")};
}
export function buildAdmissionTimeline(result:AdmissionResult,names?:ReadonlyMap<string,string>,include:{current:boolean;proposed:boolean}={current:true,proposed:true}){
 const rows:TimelineRow[]=[];
 if(include.current)for(const {cycle:c,label} of admissionCycleLabels(result.cycles,names)){
  const start=valid(c.start)?c.start:null,end=valid(c.predictedEnd)?c.predictedEnd:null;
  rows.push({key:"current-"+rows.length,label,group:"current",start,end,lastKnown:valid(c.lastKnownDate)?c.lastKnownDate:null,progress:c.done+"/"+c.total+" realizadas",remaining:c.remaining,unresolved:c.unresolved,review:c.review||!!(start&&end&&end<start),events:c.sessions.map(s=>currentEvent(s,result))});
 }
 if(include.proposed)for(const p of result.plans){
  const events:TimelineEvent[]=[];
  if(p.evaluation)events.push({date:p.evaluation.date,time:p.evaluation.time,kind:"evaluation",label:"Avaliação inicial sugerida · "+p.evaluation.shift});
  p.sessions.forEach((s,i)=>events.push({date:s.date,time:s.time,kind:"proposed",label:"Sessão "+(i+1)+" sugerida · "+s.shift}));
  rows.push({key:"new-"+p.number,label:"Novo "+String(p.number).padStart(2,"0"),group:"new",start:p.start,end:p.end,lastKnown:null,progress:p.sessions.length+" sessões simuladas",remaining:p.sessions.length,unresolved:0,review:result.recommended===null,events});
 }
 return {rows,start:result.start,admissionEnd:result.admissionEnd,forecastEnd:result.forecastEnd,
  historyStart:timelineAdd(result.start,-28),conditional:result.recommended===null};
}
export type AdmissionTimeline=ReturnType<typeof buildAdmissionTimeline>;
export function timelineColumns(t:AdmissionTimeline,step:1|7,start=t.start,end=t.forecastEnd):TimelineColumn[]{
 const first=start<t.historyStart?t.historyStart:start,last=end>t.forecastEnd?t.forecastEnd:end;
 const cols:TimelineColumn[]=[];
 for(let day=first;day<=last;day=timelineAdd(day,step)){
  const finish=[timelineAdd(day,step-1),last].sort()[0];
  cols.push({start:day,end:finish,future:day>=t.start,afterAdmission:day>t.admissionEnd,crossesAdmissionEnd:day<=t.admissionEnd&&finish>t.admissionEnd});
 }
 return cols;
}
export function timelineCell(row:TimelineRow,col:TimelineColumn):TimelineCell{
 const events=row.events.filter(e=>e.date&&e.date>=col.start&&e.date<=col.end);
 const counts=(Object.keys(TIMELINE_KINDS) as TimelineKind[]).flatMap(kind=>{const count=events.filter(e=>e.kind===kind).length;return count?[{kind,count}]:[];});
 const interval=!!(row.start&&row.end&&row.start<=row.end&&row.start<=col.end&&row.end>=col.start);
 return {events,counts,interval,starts:!!row.start&&row.start>=col.start&&row.start<=col.end,ends:!!row.end&&row.end>=col.start&&row.end<=col.end};
}
export function timelineOutside(row:TimelineRow,t:AdmissionTimeline){
 return {prior:row.events.filter(e=>e.date&&e.date<t.start).length,beyond:row.events.filter(e=>e.date&&e.date>t.forecastEnd).length,undated:row.events.filter(e=>!e.date).length};
}
export function timelineEventText(e:TimelineEvent){return timelineDate(e.date)+(e.time?" às "+e.time:"")+" · "+e.label;}
