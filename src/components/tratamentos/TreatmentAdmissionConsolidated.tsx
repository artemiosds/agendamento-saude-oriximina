import { useLayoutEffect,useEffect,useRef,useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { openPrintDocument } from "@/lib/printLayout";
import { nowMinutesInBrazil,todayLocalStr } from "@/lib/utils";
import { ACTIVE_TREATMENT_CYCLE_STATUSES } from "@/lib/treatmentCycleStatus";
import { admissionFrequencyLabel,requiredAdmissionForecast,suggestAdmissionFrequency,type AdmissionFrequencyHistory,type ExistingAdmissionCycle,type ExistingAdmissionSession } from "@/lib/treatmentAdmissionPlanning";
import { buildAdmissionConsolidated,renderConsolidatedAdmissionReport,type ConsolidatedAdmissionResult } from "@/lib/treatmentAdmissionConsolidated";
import type { CapacityPlanningInput,CapacityPlanningProfessionalInput } from "@/lib/treatmentCapacityPlanning";
import { shortDate } from "@/lib/weeklyOfferPrint";
import { toast } from "sonner";
import {admissionSnapshotFresh,readAdmissionPages} from "@/lib/treatmentAdmissionIntegrity";
import { readAdmissionQueue } from "@/services/treatmentAdmissionQueue";
import { consolidateAdmissionDemand,NO_ADMISSION_QUEUE,admissionDemandNote,type AdmissionDemandConsolidated } from "@/lib/treatmentAdmissionDemand";
const EMPTY_HISTORY:AdmissionFrequencyHistory[]=[];
type Props={onRefreshCapacity?:()=>void;queueAvailable?:boolean;frequencyHistory?:AdmissionFrequencyHistory[];input:CapacityPlanningInput;professionals:CapacityPlanningProfessionalInput[];periodDays:number;loadedAt:number;disabled?:boolean;scopeKey:string;onExtendForecast:(days:number)=>void};
const pair=(p:CapacityPlanningProfessionalInput)=>p.id+"|"+p.unitId;
const groups=<T,>(a:T[],n=100)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,(i+1)*n));

type Snapshot={input:CapacityPlanningInput;key:string;result:ConsolidatedAdmissionResult;when:number;demand:AdmissionDemandConsolidated};
export default function TreatmentAdmissionConsolidated({input,professionals,periodDays,loadedAt,disabled,scopeKey,onExtendForecast,frequencyHistory=EMPTY_HISTORY,queueAvailable=false,onRefreshCapacity}:Props){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [printing,setPrinting]=useState(false);
 const request=useRef(0),scope=JSON.stringify([scopeKey,loadedAt,periodDays,queueAvailable,professionals.map(pair).sort()]);
 const result=snapshot?.key===scope&&snapshot.input===input?snapshot.result:null;
 const fresh=()=>admissionSnapshotFresh(input.today,todayLocalStr(),loadedAt);
  const [clock,setClock]=useState(()=>Date.now());
  useEffect(()=>{const now=Date.now();setClock(now);const delay=loadedAt+120_001-now;if(delay<=0)return;const timer=setTimeout(()=>setClock(Date.now()),delay);return ()=>clearTimeout(timer);},[loadedAt]);
  const expired=!admissionSnapshotFresh(input.today,todayLocalStr(),loadedAt,clock);
 useLayoutEffect(()=>{request.current++;setSnapshot(null);setBusy(false);setError("");},[input,scope,disabled]);
 useLayoutEffect(()=>()=>{request.current++;},[]);
 const [requestedDays,setRequestedDays]=useState(0);
 useEffect(()=>setRequestedDays(0),[scopeKey,periodDays]);
 const loadedDays=Math.round((Date.parse(input.endDate+"T00:00:00Z")-Date.parse(input.today+"T00:00:00Z"))/86400000)+1;
 const run=async()=>{
  if(disabled||busy||!professionals.length)return;
  if(!fresh()){setError("Atualize a capacidade antes de gerar o consolidado.");return;}
  if(professionals.length>40){setError("Selecione uma unidade ou especialidade com até 40 vínculos de profissionais por análise.");return;}
  const candidates=professionals.map(p=>suggestAdmissionFrequency(p,input,frequencyHistory,periodDays)).filter(s=>!s.insufficient&&!s.tied);
  const needed=Math.max(90,...candidates.map(s=>requiredAdmissionForecast(s.options)));
  if(needed>loadedDays){setRequestedDays(needed);onExtendForecast(needed);return;}
  const id=++request.current;setBusy(true);setError("");setSnapshot(null);
  try{
   const byUnit=new Map<string,string[]>();for(const p of professionals){const arr=byUnit.get(p.unitId)||[];arr.push(p.id);byUnit.set(p.unitId,arr);}
   const cycles:ExistingAdmissionCycle[]=[];
   const allowed=new Set(professionals.map(pair));
   for(const [unit,ids] of byUnit)for(const chunk of groups([...new Set(ids)])){
    const rows=await readAdmissionPages<ExistingAdmissionCycle>((f,t)=>(supabase as any).from("treatment_cycles").select("id,patient_id,professional_id,unit_id,status,total_sessions,sessions_done,frequency,start_date,end_date_predicted").eq("unit_id",unit).in("professional_id",chunk).in("status",[...ACTIVE_TREATMENT_CYCLE_STATUSES]).order("id").range(f,t),()=>id===request.current);
    if(id!==request.current)return;
    if(rows.some(c=>!allowed.has(c.professional_id+"|"+c.unit_id)))throw Error("Ciclo fora do escopo.");
    cycles.push(...rows);
   }
   const currentNeeded=Math.max(90,...professionals.map(p=>suggestAdmissionFrequency(p,input,cycles,periodDays)).filter(s=>!s.insufficient&&!s.tied).map(s=>requiredAdmissionForecast(s.options)));
   if(currentNeeded>loadedDays){setRequestedDays(currentNeeded);onExtendForecast(currentNeeded);return;}
   const sessions:ExistingAdmissionSession[]=[];
   for(const chunk of groups(cycles.map(c=>c.id))){
    sessions.push(...await readAdmissionPages<ExistingAdmissionSession>((f,t)=>(supabase as any).from("treatment_sessions").select("cycle_id,patient_id,professional_id,session_number,status,scheduled_date,appointment_id").in("cycle_id",chunk).order("id").range(f,t),()=>id===request.current));
    if(id!==request.current)return;
   }
   if(!fresh())throw Error("A grade expirou durante a consulta. Atualize antes de simular novamente.");
   const result=buildAdmissionConsolidated(input,professionals,cycles,sessions,periodDays,nowMinutesInBrazil());
   const queue=queueAvailable?await readAdmissionQueue(input.queueDemand,professionals,input.today,true,()=>id===request.current):NO_ADMISSION_QUEUE;
   if(id!==request.current)return;
   if(!fresh())throw Error("A grade expirou durante a consulta da demanda. Atualize antes de simular novamente.");
   const demand=consolidateAdmissionDemand(queue,result.rows,input.today,input.professionals);
   if(id===request.current)setSnapshot({input,key:scope,result,when:Date.now(),demand});
  }catch(e){if(id===request.current)setError(e instanceof Error?e.message:"Não foi possível gerar o consolidado.");}
  finally{if(id===request.current)setBusy(false);}
 };
 const print=async()=>{
  if(!result||!snapshot||disabled||printing)return;
  const generation=++request.current;const allowed=()=>generation===request.current&&admissionSnapshotFresh(input.today,todayLocalStr(),loadedAt,Date.now(),snapshot.when);
  if(!fresh()||Date.now()-snapshot.when>120_000){toast.error("Atualize e refaça a análise antes de imprimir.");return;}
  setPrinting(true);
  try{await openPrintDocument("Planejamento gerencial consolidado",renderConsolidatedAdmissionReport(result,periodDays,snapshot.demand),{"Período":periodDays+" dias a partir de "+shortDate(input.today),"Grade carregada até":shortDate(input.endDate),"Base consultada":new Date(loadedAt).toLocaleString("pt-BR"),"Simulação":new Date(snapshot.when).toLocaleString("pt-BR")},undefined,allowed);}
  catch{toast.error("Não foi possível imprimir o consolidado.");}
  finally{setPrinting(false);}
 };
 return <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-semibold">Visão gerencial consolidada · {professionals.length} vínculos no filtro</summary>
 <p className="mt-2 text-xs text-muted-foreground">Simula por profissional e unidade, usando a frequência predominante dos ciclos ativos ou um cenário inicial explicitado. Não inclui nomes de pacientes e não soma cenários condicionais ou de grades compartilhadas.</p>
 <div className="flex flex-wrap gap-2 mt-3"><Button size="sm" variant="outline" disabled={disabled||busy||expired||!professionals.length} onClick={()=>void run()}>{busy?"Analisando profissionais…":"Simular consolidado do filtro"}</Button>{result&&!expired&&!disabled&&<Button size="sm" variant="outline" disabled={disabled||printing} onClick={()=>void print()}>Imprimir relatório gerencial</Button>}{result&&result.forecastNeeded>loadedDays&&<Button size="sm" variant="outline" disabled={disabled||busy} onClick={()=>onExtendForecast(result.forecastNeeded)}>Ampliar grade para {result.forecastNeeded} dias</Button>}</div>
 {requestedDays>0&&!result&&<p role="status" className="mt-2 text-xs text-muted-foreground">{loadedDays<requestedDays?"Solicitada ampliação automática da grade para "+requestedDays+" dias.":"Horizonte ampliado. Clique em Simular consolidado do filtro para concluir a análise."}</p>}
 {error&&<p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
 {expired&&<p role="status" className="text-xs text-muted-foreground">Base desatualizada. {onRefreshCapacity&&<Button size="sm" variant="outline" disabled={disabled} onClick={onRefreshCapacity}>Atualizar base gerencial</Button>}</p>}
 {result&&!expired&&!disabled&&<div className="mt-3 space-y-3">
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[["Subtotal recomendado",result.recommendedSubtotal],["Cenários recomendáveis",result.confirmedRows],["Necessitam revisão",result.conditionalRows],["Não aplicados",result.notApplied]].map(([label,n])=><div key={label} className="rounded border p-2"><p className="text-xs text-muted-foreground">{label}</p><strong className="text-xl">{n}</strong></div>)}</div>
 {snapshot?.demand&&<div className="rounded border p-2 space-y-2"><h4 className="font-semibold text-sm">Demanda compatível consolidada</h4><p className="text-xs">{snapshot.demand.note}</p><p className="text-sm">Pessoas distintas: <strong>{snapshot.demand.distinctPeople??"Não apurado"}</strong> · Demandas por unidade/especialidade: <strong>{snapshot.demand.eligibleCases??"Não apurado"}</strong> · Cobertura possível: <strong>{snapshot.demand.coveredCases??"Não apurado"}</strong> · Saldo não coberto: <strong>{snapshot.demand.remainingCases??"Não apurado"}</strong></p>{snapshot.demand.groups.length>0&&<div className="overflow-auto"><table className="w-full text-xs text-left"><thead><tr>{["Unidade","Especialidade","Demandas","Cobertura","Saldo"].map(h=><th key={h} className="p-1">{h}</th>)}</tr></thead><tbody>{snapshot.demand.groups.map(g=><tr key={g.unitId+g.specialty} className="border-t"><td className="p-1">{g.unitName}</td><td>{g.specialty}</td><td>{g.eligible??"Não apurado"}</td><td>{g.absorbable??"Não apurado"}</td><td>{g.remaining??"Não apurado"}{g.conditional?" · Revisão":""}</td></tr>)}</tbody></table></div>}<p className="text-xs text-muted-foreground">Subtotal apenas dos grupos com elegibilidade verificada; áreas sem validação não entram na contagem. Uma demanda por paciente, unidade e especialidade; uma pessoa pode ter demandas em áreas diferentes. O consolidado não soma a mesma demanda entre profissionais. {admissionDemandNote}</p></div>}
 <p className="text-xs text-muted-foreground">O subtotal não é o teto máximo da rede; as projeções condicionais não são contabilizadas como recomendação.</p>
 <div className="overflow-auto max-h-80"><table className="w-full text-xs text-left"><thead><tr>{["Unidade","Especialidade","Admissões","Revisão"].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{result.groups.map(g=><tr key={g.unitId+g.specialty} className="border-t"><td className="p-2">{g.unitName}</td><td>{g.specialty}</td><td>{g.recommended}</td><td>{g.conditionalRows}</td></tr>)}</tbody></table></div>
 <div className="space-y-2 max-h-80 overflow-y-auto">{result.rows.map(r=><div key={pair(r.professional)} className="rounded border p-2 text-xs"><strong>{r.professional.name} · {r.specialty}</strong><p className="text-muted-foreground">{r.professional.unitName||r.professional.unitId} · {r.options?r.options.sessions+" sessões · "+admissionFrequencyLabel(r.options):"Não aplicado"}</p><p>{r.result?r.result.recommended===null?"Revisão · "+r.result.potential+" proposta(s) condicionais":r.result.recommended+" admissões recomendadas":"Não apurado"}</p>{snapshot?.demand&&<p>Cobertura no cenário consolidado: {snapshot.demand.rows.find(s=>s.key===JSON.stringify([r.professional.id,r.professional.unitId]))?.coverage??"Não apurada"}</p>}<p>{r.source} {r.result?.search?"Melhor cenário: "+r.result.search.selected.label+".":""} {r.note}</p></div>)}</div>
 </div>}
 </details>;
}
