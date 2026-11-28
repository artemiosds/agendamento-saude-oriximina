import {compareClinicalAndLegalPriority} from "./queuePriority";
import {queueViewEntry,type QueueViewInfo,WAITING_AGENDA_STATUSES} from "./queueViewFilter";
export const AGENDA_APTO_STATUSES=["apto_atendimento","apto","aguardando_atendimento","aguardando_profissional"] as const;
const apt=new Set<string>(AGENDA_APTO_STATUSES);
export function agendaDefaultStatus(role:string|undefined,date:string,today:string,patientSearch=false){return role==="profissional"&&date===today&&!patientSearch?"apto_atendimento":"all";}
export type AgendaQueuePosition={present:number;presentTotal:number;ready:number|null;readyTotal:number;partial:boolean};
type Appointment={id:string;unidadeId:string;profissionalId:string;status:string;hora?:string;data:string};
/** A local, advisory position in the current authorized professional/day/unit queue.
 * This is not a reservation, guaranteed calling sequence, or change to official sorting. */
export function buildAgendaQueuePositions<T extends Appointment>(rows:readonly T[],info:(row:T)=>QueueViewInfo,complete:boolean,today:string,now=new Date()){
 const result=new Map<string,AgendaQueuePosition>();
 if(!complete)return result;
 const groups=new Map<string,Array<{row:T;key:ReturnType<typeof queueViewEntry>;info:QueueViewInfo;ready:boolean}>>();
 const seen=new Set<string>();
 for(const row of rows){
  const status=String(row.status||"").toLowerCase();
  if(!row.id||!row.unidadeId||!row.profissionalId||row.data!==today||!WAITING_AGENDA_STATUSES.has(status)||seen.has(row.id))continue;
  const m=info(row);if(!m.waiting)continue;
  seen.add(row.id);const scope=JSON.stringify([row.unidadeId,row.profissionalId,row.data]);
  const items=groups.get(scope)||[];items.push({row,key:queueViewEntry(m,now),info:m,ready:apt.has(status)});groups.set(scope,items);
 }
 for(const items of groups.values()){
  items.sort((a,b)=>compareClinicalAndLegalPriority(a.key.risk,a.key.legal,b.key.risk,b.key.legal)||Number(b.ready)-Number(a.ready)||(a.key.arrival??Infinity)-(b.key.arrival??Infinity)||String(a.row.hora||"").localeCompare(String(b.row.hora||""))||a.row.id.localeCompare(b.row.id));
  const readyTotal=items.filter(x=>x.ready).length;
  const partial=items.some(x=>!x.info.known||!x.info.patientKnown||x.key.legal.age===null||x.key.arrival===null);
  let ready=0;
  items.forEach((x,i)=>result.set(x.row.id,{present:i+1,presentTotal:items.length,ready:x.ready?++ready:null,readyTotal,partial}));
 }
 return result;
}
