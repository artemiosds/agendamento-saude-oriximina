import {memo,useState} from "react";
import {ClipboardList,ChevronDown} from "lucide-react";
import type {ExameAgendado} from "@/lib/agendamentoSigtap";
export default memo(function PlannedProcedureChips({items}:{items:readonly ExameAgendado[]}){
 const [expanded,setExpanded]=useState(false);
 if(!items.length)return null;
 return <div className="min-w-0 space-y-1"><p className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground"><ClipboardList className="h-3 w-3"/>Procedimentos agendados</p><div className="flex flex-wrap gap-1">{(expanded?items:items.slice(0,2)).map(p=><span key={p.codigo} title={p.codigo+" · "+p.nome} className="max-w-full break-words rounded-md border border-primary/20 bg-primary/5 px-1.5 py-0.5 text-[11px] text-primary">{p.nome}</span>)}{items.length>2&&<button type="button" aria-expanded={expanded} onClick={e=>{e.stopPropagation();setExpanded(v=>!v);}} className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground">{expanded?"Recolher":"+"+(items.length-2)+" procedimentos"}<ChevronDown className="h-3 w-3"/></button>}</div></div>;
});
