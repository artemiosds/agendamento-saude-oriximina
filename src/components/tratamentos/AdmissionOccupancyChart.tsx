import {useMemo,useState} from "react";
import {BarChart3} from "lucide-react";
import {Button} from "@/components/ui/button";
import {buildAdmissionOccupancy,OCCUPANCY_SERIES,occupancyNote} from "@/lib/treatmentAdmissionOccupancy";
import {shortDate} from "@/lib/weeklyOfferPrint";
import type {AdmissionResult} from "@/lib/treatmentAdmissionPlanning";
export default function AdmissionOccupancyChart({result}:{result:AdmissionResult}){
 const data=useMemo(()=>buildAdmissionOccupancy(result),[result]);
 const [all,setAll]=useState(false);
 const weeks=all?data.weeks:data.weeks.slice(0,8);
 return <details open className="rounded-xl border bg-card p-3 space-y-3" aria-label="Projeção assistencial por semana">
 <summary className="cursor-pointer font-semibold"><span className="inline-flex gap-2 items-center"><BarChart3 className="w-4 h-4"/>Ocupação atual e futura · projeção semanal</span></summary>
 <p className="text-xs text-muted-foreground">Compare a carga registrada com o cenário de novos atendimentos e o saldo virtual. O número à direita mostra somente a carga de atendimentos; as faixas de proteção e saldo não representam atendimentos. A escala é a mesma para todas as semanas.</p>
 <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">{OCCUPANCY_SERIES.map(s=><span key={s.key} className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{background:s.color}}/>{s.label}</span>)}</div>
 {data.conditional&&<p className="text-xs text-amber-700 dark:text-amber-300">Projeção condicional: não representa autorização para novas admissões.</p>}
 <div className="space-y-2">{weeks.map(w=><div key={w.start} className="rounded-md border p-2 space-y-2">
 <div className="flex flex-wrap justify-between text-xs gap-1"><strong>{shortDate(w.start)} a {shortDate(w.end)}</strong><span className="text-muted-foreground">{w.starts} início(s) · {w.evaluations} avaliação(ões)</span></div>
 {(["current","scenario"] as const).map(mode=><div key={mode} className="grid grid-cols-[76px_minmax(0,1fr)_auto] gap-2 items-center text-xs"><span>{mode==="current"?"Atual":"Cenário"}</span><div className="flex rounded h-4 overflow-hidden bg-muted" aria-hidden="true">{OCCUPANCY_SERIES.filter(s=>mode==="scenario"||s.key==="booked"||s.key==="pending").map(s=><span key={s.key} title={s.label+": "+w[s.key]} style={{width:w[s.key]/data.max*100+"%",background:s.color}}/>)}</div><strong className="tabular-nums">{mode==="current"?w.current:w.scenario} atend.</strong></div>)}
 <div className="grid grid-cols-2 sm:grid-cols-5 gap-1 text-xs text-muted-foreground">{OCCUPANCY_SERIES.map(s=><span key={s.key}>{s.label}: <strong className="text-foreground">{w[s.key]}</strong></span>)}</div>
 {!w.consistent&&<p role="alert" className="text-xs text-destructive">Saldo não reconciliado; confira a análise.</p>}
 </div>)}</div>
 {data.weeks.length>8&&<Button size="sm" variant="outline" onClick={()=>setAll(v=>!v)}>{all?"Mostrar primeiras 8 semanas":"Mostrar todas as "+data.weeks.length+" semanas"}</Button>}
 <p className="text-xs text-muted-foreground">{occupancyNote}</p>
 </details>;
}
