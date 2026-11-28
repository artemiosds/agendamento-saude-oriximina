import {useEffect,useMemo,useState} from "react";
import {supabase} from "@/integrations/supabase/client";
import {hasTriageTea,type QueuePriorityPatient} from "@/lib/queuePriority";
// PostgREST JSON-path aliases exceed the generated SDK recursive select parser.
// Widen only this read adapter; the selected result rows below have explicit shapes.
const readClient=supabase as any;
export type QueueViewTarget={id:string;patientId:string;unitId:string};
type Metadata={patient?:QueuePriorityPatient;patientKnown:boolean;risk:string;tea:boolean;known:boolean};
const empty:ReadonlyMap<string,Metadata>=new Map();
const chunk=<T,>(a:T[],n:number)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,(i+1)*n));
/** Only current, explicitly scoped queue IDs. No historical patient lookup, mutation,
 * additional realtime channel or clinical record detail retained. */
export function useQueueViewMetadata(targets:QueueViewTarget[],scope:string,enabled:boolean,refreshSignal?:unknown){
 const key=JSON.stringify([...new Map(targets.filter(t=>t.id&&t.patientId&&t.unitId).map(t=>[t.id,t])).values()].sort((a,b)=>a.id.localeCompare(b.id)));
 const [snapshot,setSnapshot]=useState<{key:string;scope:string;map:Map<string,Metadata>;complete:boolean}|null>(null);
 useEffect(()=>{
  if(!enabled){setSnapshot(null);return;}
  const rows=JSON.parse(key) as QueueViewTarget[];
  if(!rows.length){setSnapshot({key,scope,map:new Map(),complete:true});return;}
  let cancelled=false,busy=false;
  const read=async()=>{
   if(cancelled||busy)return;busy=true;
   try{
    const patients=new Map<string,QueuePriorityPatient>(),risks=new Map<string,{risk:string;tea:boolean}>();
    for(const unit of [...new Set(rows.map(r=>r.unitId))]){
     for(const ids of chunk([...new Set(rows.filter(r=>r.unitId===unit).map(r=>r.patientId))],100)){
      const {data,error}=await readClient.from("pacientes").select("id,data_nascimento,is_gestante,is_pne,is_autista,gestante_extra:custom_data->is_gestante,pne_extra:custom_data->is_pne,autista_extra:custom_data->is_autista").eq("unidade_id",unit).in("id",ids);
      if(cancelled)return;if(error||!data)throw Error("Cadastro indisponível");
      for(const p of data as unknown as Array<{id:string;data_nascimento:string|null;is_gestante:boolean|null;is_pne:boolean|null;is_autista:boolean|null;gestante_extra?:unknown;pne_extra?:unknown;autista_extra?:unknown}>){patients.set(unit+"|"+p.id,{dataNascimento:p.data_nascimento,isGestante:!!(p.is_gestante??p.gestante_extra),isPne:!!(p.is_pne??p.pne_extra),isAutista:!!(p.is_autista??p.autista_extra)});}
     }
    }
    for(const ids of chunk(rows.map(r=>r.id),100)){
     // Latest confirmed classification for the current encounter, not a historical risk.
     for(let offset=0;offset<=10000;offset+=500){
      const {data,error}=await readClient.from("triage_records").select("id,agendamento_id,classificacao_risco,confirmado_em,comorbidades:custom_data->comorbidades").in("agendamento_id",ids).not("confirmado_em","is",null).order("confirmado_em",{ascending:false}).order("id",{ascending:false}).range(offset,offset+499);
      if(cancelled)return;if(error||!data)throw Error("Classificação indisponível");
      for(const r of data as unknown as Array<{agendamento_id:string;classificacao_risco:string;comorbidades?:unknown}>){if(risks.has(r.agendamento_id))continue;risks.set(r.agendamento_id,{risk:r.classificacao_risco||"",tea:hasTriageTea(r.comorbidades)});}
      if(data.length<500)break;if(offset===10000)throw Error("Limite de classificações excedido");
     }
    }
    if(!cancelled){const map=new Map<string,Metadata>();for(const row of rows){const patient=patients.get(row.unitId+"|"+row.patientId),risk=risks.get(row.id);map.set(row.id,{patient,patientKnown:!!patient,risk:risk?.risk||"",tea:!!risk?.tea,known:true});}setSnapshot({key,scope,map,complete:true});}
   }catch{if(!cancelled)setSnapshot(prev=>prev?.key===key&&prev.scope===scope?{...prev,complete:false}:null);}
   finally{busy=false;}
  };
  void read();
  const timer=setInterval(()=>{if(typeof document==="undefined"||document.visibilityState!=="hidden")void read();},30000);
  const focus=()=>void read();window.addEventListener("focus",focus);
  return ()=>{cancelled=true;clearInterval(timer);window.removeEventListener("focus",focus);};
 },[key,scope,enabled,refreshSignal]);
 return useMemo(()=>enabled&&snapshot?.key===key&&snapshot.scope===scope?{map:snapshot.map as ReadonlyMap<string,Metadata>,complete:snapshot.complete}:{map:empty,complete:JSON.parse(key).length===0&&enabled},[snapshot,key,scope,enabled]);
}
