import {legalPriorityKey,compareClinicalAndLegalPriority,type QueuePriorityPatient} from "./queuePriority";

export type QueueViewMode="all"|"priority"|"arrival";
export type QueueViewInfo={waiting:boolean;patient?:QueuePriorityPatient|null;patientKnown:boolean;risk?:string|null;tea?:boolean;arrival?:string|null;known:boolean};
export function mergeQueuePatient(fresh?:QueuePriorityPatient|null,cached?:QueuePriorityPatient|null):QueuePriorityPatient|undefined{
 if(!fresh&&!cached)return undefined;
 return {dataNascimento:fresh?.dataNascimento||cached?.dataNascimento,isGestante:!!(fresh?.isGestante||cached?.isGestante),isPne:!!(fresh?.isPne||cached?.isPne),isAutista:!!(fresh?.isAutista||cached?.isAutista)};
}
export const WAITING_AGENDA_STATUSES=new Set(["confirmado_chegada","chegada_confirmada","aguardando_triagem","triagem_concluida","aguardando_enfermagem","aguardando_atendimento","apto_atendimento","apto","aguardando_profissional","chamado"]);
export function clinicalRiskWeight(raw?:string|null){
 const r=String(raw||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 if(r.includes("vermelho")||r.includes("emergencia")||r.includes("imediato"))return 1;
 if(r.includes("laranja")||r.includes("muito urgente"))return 2;
 if(r.includes("amarelo")||(r.includes("urgente")&&!r.includes("nao")&&!r.includes("pouco")&&!r.includes("muito")))return 3;
 if(r.includes("verde")||r.includes("pouco urgente"))return 4;
 if(r.includes("azul")||r.includes("nao urgente"))return 5;
 return 6;
}
export const riskLabels:Record<number,string>={1:"Emergência",2:"Muito urgente",3:"Urgente",4:"Pouco urgente",5:"Não urgente",6:"Sem classificação"};
export function arrivalSeconds(value?:string|null){
 const match=String(value||"").trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/);
 if(!match)return null;
 const h=Number(match[1]),m=Number(match[2]),s=Number(match[3]||0);
 return h<24&&m<60&&s<60?h*3600+m*60+s:null;
}
export function queueViewEntry(info:QueueViewInfo,today=new Date()){
 const legal=legalPriorityKey(info.patient,!!info.tea,today),risk=clinicalRiskWeight(info.risk);
 const priority=legal.tier<3||risk<=3;
 const arrival=arrivalSeconds(info.arrival);
 // A positive recorded priority is enough to show the patient; missing information
 // must never be interpreted as evidence of no priority.
 const category=!info.waiting?"other":priority?"priority":!info.known||!info.patientKnown||legal.age===null?"unknown":"arrival";
 return {category,legal,risk,arrival,unclassified:risk===6,waiting:info.waiting} as const;
}
export function buildQueueView<T>(items:readonly T[],info:(row:T)=>QueueViewInfo,mode:QueueViewMode,today=new Date()){
 const rows=items.map((row,index)=>({row,index,...queueViewEntry(info(row),today)}));
 const counts={all:rows.length,priority:0,arrival:0,unknown:0,other:0,unclassified:0,missingArrival:0,urgent:0,emergency:0,yellow:0};
 for(const r of rows){
  counts[r.category]++;
  if(r.waiting&&r.unclassified)counts.unclassified++;
  if(r.waiting&&r.arrival===null)counts.missingArrival++;
  if(r.waiting&&r.risk<=2){counts.urgent++;if(r.risk===1)counts.emergency++;}
  if(r.waiting&&r.risk===3)counts.yellow++;
 }
 const compareArrival=(a:typeof rows[number],b:typeof rows[number])=>(a.arrival??Infinity)-(b.arrival??Infinity)||a.index-b.index;
 const visible=mode==="all"?rows:rows.filter(r=>r.category===mode).sort((a,b)=>mode==="priority"?compareClinicalAndLegalPriority(a.risk,a.legal,b.risk,b.legal)||compareArrival(a,b):compareArrival(a,b));
 return {items:visible.map(r=>r.row),counts};
}
export function queueViewLabels(info:QueueViewInfo){const r=queueViewEntry(info);return {legal:r.legal.tier<3?(r.legal.tier===0?"Superprioridade 80+":r.legal.tier===1?"Prioridade 60+":"Prioridade legal"):"",risk:r.risk<=5?riskLabels[r.risk]:"",riskWeight:r.risk,unknown:r.category==="unknown",missingArrival:r.waiting&&r.arrival===null};}
export function nextQueueMode(current:QueueViewMode,clicked:QueueViewMode):QueueViewMode{return current===clicked?"all":clicked;}
