import {useState,useMemo} from "react";
import {Button} from "@/components/ui/button";
import SigtapProcedurePicker from "@/components/documents/SigtapProcedurePicker";
import {termoSigtap,type ExameAgendado} from "@/lib/agendamentoSigtap";
export default function PlannedProcedureField({items,onChange,disabled=false,forceOpen=false}:{items:ExameAgendado[];onChange:(items:ExameAgendado[])=>void;disabled?:boolean;forceOpen?:boolean}){
 const [open,setOpen]=useState(false);
 const visible=open||forceOpen||items.length>0;
 const codes=useMemo(()=>new Set(items.map(p=>p.codigo)),[items]);
 return <section className="space-y-2 min-w-0">{visible?<><div className="flex flex-wrap items-center justify-between gap-1"><p className="text-sm font-medium">Exames e procedimentos (SIGTAP)</p>{!forceOpen&&<Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={()=>setOpen(v=>!v)}>{open?"Recolher pesquisa":"Adicionar exame ou procedimento"}</Button>}</div><p className="text-xs text-muted-foreground">Vínculo ao agendamento; não registra execução nem produção.</p>{(open||forceOpen)&&!disabled&&<SigtapProcedurePicker cacheSchedulingSearch normalizeSearch={termoSigtap} onChange={p=>{if(p&&!codes.has(p.codigo)&&items.length<50)onChange([...items,p]);}}/>}<div className="flex flex-wrap gap-1.5">{items.map(p=><Button key={p.codigo} type="button" size="sm" variant="secondary" disabled={disabled} aria-label={"Remover "+p.nome} title={p.codigo} className="h-auto min-h-8 max-w-full whitespace-normal text-left" onClick={()=>onChange(items.filter(x=>x.codigo!==p.codigo))}>{p.nome} ×</Button>)}</div>{items.length>=50&&<p className="text-xs text-muted-foreground">Limite de 50 procedimentos.</p>}</>:<Button type="button" variant="outline" disabled={disabled} onClick={()=>setOpen(true)}>Adicionar exame ou procedimento</Button>}</section>;
}
