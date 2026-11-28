import { classifyTreatmentCapacitySpecialty, eligibleEvaluationRequests, type QueueDemandInput, type CapacityProfessionalInput } from "./treatmentCapacityAnalytics";
import type { AdmissionResult } from "./treatmentAdmissionPlanning";

export type AdmissionQueueRead={available:boolean;rows:QueueDemandInput[];note:string};
export const NO_ADMISSION_QUEUE:AdmissionQueueRead={available:false,rows:[],note:"Fila não consultada ou sem permissão de leitura."};
const specialty=(v?:string|null)=>classifyTreatmentCapacitySpecialty(v||"");
const validCbo=(v?:string|null)=>/^\d{6}$/.test((v||"").replace(/[.\s-]/g,""));
const regulated=(p:CapacityProfessionalInput)=>["Fisioterapia","Fonoaudiologia"].includes(specialty(p.profession)||"");
const apt=(r:QueueDemandInput)=>["apto_atendimento","apto_agendamento"].includes(r.status||"");
const sameArea=(r:QueueDemandInput,p:CapacityProfessionalInput)=>r.unitId===p.unitId&&specialty(p.profession)!==null&&(specialty(r.destinationProfession)===specialty(p.profession)||(!r.destinationProfession&&specialty(r.sector)===specialty(p.profession)));
const pair=(p:CapacityProfessionalInput)=>JSON.stringify([p.id,p.unitId]);
const demandKey=(r:QueueDemandInput)=>JSON.stringify([r.patientId,r.unitId,specialty(r.destinationProfession)]);
function age(value:string|null|undefined,today:string) {
  if(!value||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value>today)return null;
  const t=Date.parse(value+"T00:00:00Z");
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value?Math.floor((Date.parse(today+"T00:00:00Z")-t)/86400000):null;
}
export type AdmissionDemandSummary={
  state:"unavailable"|"unsupported"|"review"|"available";note:string;
  visibleRequests:number|null;eligible:number|null;missingCbo:number|null;missingDestination:number|null;incompatibleCbo:number|null;otherProfessional:number|null;alreadyCovered:number|null;otherStatus:number|null;unverified:number|null;
  wait:{dated:number;undated:number;oldest:number|null;average:number|null}|null;
  capacity:number|null;conditional:number;absorbable:number|null;remainingDemand:number|null;capacityWithoutMatchedDemand:number|null;
};
export function summarizeAdmissionDemand(read:AdmissionQueueRead,p:CapacityProfessionalInput,today:string,result:AdmissionResult|null):AdmissionDemandSummary {
  const base={capacity:result?.recommended??null,conditional:result?.recommended===null?result.potential:0};
  const empty={...base,visibleRequests:null,eligible:null,missingCbo:null,missingDestination:null,incompatibleCbo:null,otherProfessional:null,alreadyCovered:null,otherStatus:null,unverified:null,wait:null,absorbable:null,remainingDemand:null,capacityWithoutMatchedDemand:null};
  if(!read.available)return {...empty,state:"unavailable",note:read.note};
  const visible=[...new Map(read.rows.filter(r=>sameArea(r,p)).map(r=>[r.id,r])).values()];
  const visibleRequests=visible.length;
  if(!regulated(p))return {...empty,visibleRequests,state:"unsupported",note:"A leitura oficial de elegibilidade por CBO ainda não valida esta especialidade. Solicitações visíveis não são pacientes aptos confirmados. A capacidade simulada continua independente da fila."};
  if(!validCbo(p.cboCode))return {...empty,visibleRequests,state:"review",note:"CBO do profissional ausente ou inválido. Não é possível confirmar compatibilidade."};
  const candidates=eligibleEvaluationRequests(visible,p,today);
  const eligible=candidates.length;
  const ages=candidates.map(r=>age(r.requestDate,today)).filter((v):v is number=>v!==null);
  const wait={dated:ages.length,undated:eligible-ages.length,oldest:ages.length?Math.max(...ages):null,average:ages.length?Math.round(ages.reduce((a,b)=>a+b,0)/ages.length):null};
  const absorbable=base.capacity===null?null:Math.min(base.capacity,eligible);
  return {...base,state:"available",note:read.note,visibleRequests,eligible,
    missingCbo:visible.filter(r=>apt(r)&&!validCbo(r.cboCode)).length,
    missingDestination:visible.filter(r=>apt(r)&&!r.destinationProfession).length,
    incompatibleCbo:visible.filter(r=>apt(r)&&validCbo(r.cboCode)&&(r.cboCode||"").replace(/[.\s-]/g,"")!==(p.cboCode||"").replace(/[.\s-]/g,"")).length,
    otherProfessional:visible.filter(r=>apt(r)&&!!r.professionalId&&r.professionalId!==p.id).length,
    alreadyCovered:visible.filter(r=>apt(r)&&(r.linkedToAppointment===true||r.inTreatment===true)).length,
    otherStatus:visible.filter(r=>!apt(r)).length,
    unverified:visible.filter(r=>apt(r)&&(!r.patientId||r.linkedToAppointment!==false||r.inTreatment!==false)&&r.linkedToAppointment!==true&&r.inTreatment!==true).length,
    wait,absorbable,remainingDemand:absorbable===null?null:eligible-absorbable,capacityWithoutMatchedDemand:absorbable===null?null:base.capacity!-absorbable};
}
export const admissionDemandNote="Estimativa informativa no escopo consultado. Não define prioridade, não associa pacientes a horários e não altera a fila. Confirme indicação clínica, ordem oficial e disponibilidade na regulação. Motivos de conferência podem se sobrepor.";
export type DemandConsolidatedRow={professional:CapacityProfessionalInput;result:AdmissionResult|null};
export type AdmissionDemandGroup={unitId:string;unitName:string;specialty:string;eligible:number|null;absorbable:number|null;remaining:number|null;conditional:boolean};
export type AdmissionDemandConsolidated={available:boolean;note:string;groups:AdmissionDemandGroup[];eligibleCases:number|null;distinctPeople:number|null;coveredCases:number|null;remainingCases:number|null;rows:Array<{key:string;summary:AdmissionDemandSummary;coverage:number|null}>};
/** Feasible aggregate matching, not a patient assignment or priority ranking. Each demand context
 * (patient, unit, specialty) can consume at most one simulated admission across the group. */
export function consolidateAdmissionDemand(read:AdmissionQueueRead,rows:DemandConsolidatedRow[],today:string,allProfessionals:CapacityProfessionalInput[]):AdmissionDemandConsolidated {
  const normalized=[...new Map(rows.map(r=>[pair(r.professional),r])).values()];
  const summaries=normalized.map(r=>({key:pair(r.professional),summary:summarizeAdmissionDemand(read,r.professional,today,r.result),coverage:null as number|null}));
  if(!read.available)return {available:false,note:read.note,groups:[],eligibleCases:null,distinctPeople:null,coveredCases:null,remainingCases:null,rows:summaries};
  const multi=new Map<string,Set<string>>();
  for(const p of allProfessionals){const units=multi.get(p.id)||new Set<string>();units.add(p.unitId);multi.set(p.id,units);}
  const cases=new Map<string,{patient:string;choices:Set<string>}>();
  const capacities=new Map<string,number>();
  const groups=new Map<string,AdmissionDemandGroup>();
  for(const row of normalized){
    const p=row.professional,k=pair(p),area=specialty(p.profession)||p.profession,gk=JSON.stringify([p.unitId,area]);
    const summary=summaries.find(s=>s.key===k)!.summary;
    const group=groups.get(gk)||{unitId:p.unitId,unitName:p.unitName||p.unitId,specialty:area,eligible:null,absorbable:null,remaining:null,conditional:false};
    if(summary.state==="available"){
      if(group.eligible===null)group.eligible=0;
      if(row.result?.recommended!=null&&(multi.get(p.id)?.size||0)===1){capacities.set(k,row.result.recommended);if(group.absorbable===null)group.absorbable=0;}
      else group.conditional=true;
      for(const r of eligibleEvaluationRequests(read.rows,p,today)){
        const key=demandKey(r);
        const c=cases.get(key)||{patient:r.patientId!,choices:new Set<string>()};c.choices.add(k);cases.set(key,c);
      }
    }else group.conditional=true;
    groups.set(gk,group);
  }
  // More constrained cases first, then deterministic keys. Only counts are returned.
  const ordered=[...cases].filter(([,c])=>[...c.choices].some(k=>(capacities.get(k)||0)>0)).sort((a,b)=>a[1].choices.size-b[1].choices.size||a[0].localeCompare(b[0]));
  const assigned=new Map<string,string[]>();
  const matched=new Map<string,string>();
  // Augmenting paths across professional buckets find a feasible maximum for this compatibility graph;
  // clinical priorities and patient-specific availability are deliberately outside this model.
  function assign(id:string,seen:Set<string>):boolean {
    const choices=[...(cases.get(id)?.choices||[])].filter(k=>(capacities.get(k)||0)>0).sort();
    for(const k of choices){
      if(seen.has(k))continue;seen.add(k);
      const bucket=assigned.get(k)||[];
      if(bucket.length<capacities.get(k)!){bucket.push(id);assigned.set(k,bucket);matched.set(id,k);return true;}
      for(let i=0;i<bucket.length;i++){const previous=bucket[i];if(assign(previous,seen)){bucket[i]=id;matched.set(id,k);return true;}}
    }
    return false;
  }
  const totalCapacity=[...capacities.values()].reduce((n,v)=>n+v,0);
  for(const [id] of ordered){if(matched.size>=totalCapacity)break;assign(id,new Set());}
  for(const [id,c] of cases){
    const first=normalized.find(r=>c.choices.has(pair(r.professional)))!.professional;
    const group=groups.get(JSON.stringify([first.unitId,specialty(first.profession)||first.profession]))!;
    group.eligible=(group.eligible||0)+1;
    if(matched.has(id))group.absorbable=(group.absorbable||0)+1;
  }
  for(const g of groups.values())if(g.eligible!==null&&g.absorbable!==null)g.remaining=g.eligible-g.absorbable;
  for(const s of summaries)if(capacities.has(s.key))s.coverage=assigned.get(s.key)?.length||0;
  const hasEligibleScope=summaries.some(s=>s.summary.state==="available");
  const hasCapacityScope=capacities.size>0;
  return {available:true,note:read.note,groups:[...groups.values()],eligibleCases:hasEligibleScope?cases.size:null,distinctPeople:hasEligibleScope?new Set([...cases.values()].map(c=>c.patient)).size:null,coveredCases:hasCapacityScope?matched.size:null,remainingCases:hasCapacityScope?cases.size-matched.size:null,rows:summaries};
}
