import {useEffect,useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";
import PlannedProcedureField from "./PlannedProcedureField";
import PlannedProcedureChips from "./PlannedProcedureChips";
import {appointmentProcedureEditable,examesAgendados,samePlannedProcedures,type ExameAgendado} from "@/lib/agendamentoSigtap";
import {saveAppointmentPlannedProcedures,type ProcedureTarget} from "@/services/appointmentPlannedProcedures";
export default function AppointmentProcedureEditor({appointment,allowed,disabled,onSaved,onPending}:{appointment:ProcedureTarget;allowed:boolean;disabled?:boolean;onSaved:(row:Awaited<ReturnType<typeof saveAppointmentPlannedProcedures>>)=>void;onPending:(pending:boolean)=>void}){
 const stored=useMemo(()=>examesAgendados(appointment.customData,appointment.procedimentoSigtap,appointment.nomeProcedimento),[appointment.customData,appointment.procedimentoSigtap,appointment.nomeProcedimento]);
 const [draft,setDraft]=useState<{base:ExameAgendado[];items:ExameAgendado[]}|null>(null);
 const [busy,setBusy]=useState(false);const lock=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;onPending(false);};},[onPending]);
 const items=draft?.items||stored;
 const dirty=!!draft&&!samePlannedProcedures(draft.base,draft.items);
 const editable=allowed&&appointmentProcedureEditable(appointment.tipo,appointment.status,appointment.customData);
 const save=async()=>{
  if(!editable||disabled||!draft||!dirty||lock.current)return;
  lock.current=true;setBusy(true);onPending(true);
  try{const row=await saveAppointmentPlannedProcedures(appointment,draft.base,draft.items);onSaved(row);if(mounted.current){setDraft(null);onPending(false);toast.success("Procedimentos agendados salvos.");}}
  catch(e){if(mounted.current)toast.error(e instanceof Error?e.message:"Não foi possível salvar os procedimentos.");}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 };
 if(!editable&&!draft)return <PlannedProcedureChips items={stored}/>;
 return <div className="rounded-lg border p-2.5 space-y-2"><PlannedProcedureField items={items} disabled={disabled||busy||!editable} onChange={next=>{setDraft({base:draft?.base||stored,items:next});onPending(!samePlannedProcedures(draft?.base||stored,next));}}/>{dirty&&<div className="flex flex-wrap gap-2 items-center"><p className="text-xs text-amber-700 dark:text-amber-300 w-full">Salve ou descarte os procedimentos antes de continuar. Esta gravação é independente do horário e da confirmação de chegada.</p><Button type="button" size="sm" disabled={busy||disabled||!editable} onClick={()=>void save()}>{busy?"Salvando...":"Salvar procedimentos"}</Button><Button type="button" variant="outline" size="sm" disabled={busy||disabled} onClick={()=>{setDraft(null);onPending(false);}}>Descartar alterações</Button></div>}</div>;
}
