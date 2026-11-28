import {useMemo,useState} from "react";
import {CalendarRange,ChevronLeft,ChevronRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {buildAdmissionTimeline,timelineColumns,timelineCell,timelineDate,timelineShort,timelineOutside,timelineEventText,TIMELINE_KINDS,timelineNote,type TimelineRow} from "@/lib/treatmentAdmissionTimeline";
import type {AdmissionResult} from "@/lib/treatmentAdmissionPlanning";
const PAGE=15;
const selectClass="h-8 rounded-md border border-input bg-background px-2 text-xs";
export default function AdmissionTimeline({result,names}:{result:AdmissionResult;names?:ReadonlyMap<string,string>}){
 const t=useMemo(()=>buildAdmissionTimeline(result,names),[result,names]);
 const [group,setGroup]=useState("all"),[step,setStep]=useState<1|7>(7),[history,setHistory]=useState(false);
 const [period,setPeriod]=useState(0),[page,setPage]=useState(0),[selected,setSelected]=useState<string|null>(null);
 const [reviewOnly,setReviewOnly]=useState(false);
 const rows=t.rows.filter(r=>(group==="all"||r.group===group)&&(!reviewOnly||r.review));
 const columns=useMemo(()=>timelineColumns(t,step,history?t.historyStart:t.start),[t,step,history]);
 const perPeriod=step===7?8:14;
 const maxPeriod=Math.max(0,Math.ceil(columns.length/perPeriod)-1),activePeriod=Math.min(period,maxPeriod);
 const maxPage=Math.max(0,Math.ceil(rows.length/PAGE)-1),activePage=Math.min(page,maxPage);
 const cols=columns.slice(activePeriod*perPeriod,(activePeriod+1)*perPeriod);
 const shown=rows.slice(activePage*PAGE,(activePage+1)*PAGE);
 const focus=rows.find(r=>r.key===selected);
 const reset=()=>{setPeriod(0);setPage(0);setSelected(null);};
 const details=(r:TimelineRow)=>{const out=timelineOutside(r,t);return <><p className="text-xs">{r.group==="current"?"Início cadastrado":"Início sugerido"}: {timelineDate(r.start)} · {r.group==="current"?"Término cadastrado":"Término previsto"}: {timelineDate(r.end)}</p><p className="text-xs text-muted-foreground">{r.progress} · {r.group==="current"?r.remaining+" restantes · "+r.unresolved+" sem cobertura":r.review?"Proposta condicional":"Proposta simulada"}{r.review&&r.group==="current"?" · Revisar":""}</p>{r.group==="current"&&<p className="text-xs text-muted-foreground">Última data registrada: {timelineDate(r.lastKnown)}</p>}<p className="text-xs text-muted-foreground">Antes da análise: {out.prior} · Sem data: {out.undated} · Após a grade: {out.beyond}</p></>};
 return <details open className="rounded-lg border p-3 space-y-3" aria-label="Linha do tempo assistencial integrada">
  <summary className="cursor-pointer font-semibold"><span className="inline-flex gap-2 items-center"><CalendarRange className="w-4 h-4"/>Linha do tempo assistencial integrada</span></summary>
  <p className="text-xs text-muted-foreground">Ciclos atuais e novos tratamentos no mesmo calendário. Admissões até {timelineDate(t.admissionEnd)}; grade consultada até {timelineDate(t.forecastEnd)}.</p>
  <div className="flex flex-wrap gap-2 items-center text-xs">
   <label>Exibir <select className={selectClass} value={group} onChange={e=>{setGroup(e.target.value);reset();}}><option value="all">Todos os ciclos</option><option value="current">Tratamentos atuais</option><option value="new">Novos ciclos</option></select></label>
   <label>Escala <select className={selectClass} value={step} onChange={e=>{setStep(Number(e.target.value) as 1|7);reset();}}><option value={7}>Semanas</option><option value={1}>Dias</option></select></label>
   <label className="flex gap-1 items-center"><input type="checkbox" checked={history} onChange={e=>{setHistory(e.target.checked);reset();}}/>Últimos 28 dias anteriores</label>
   <label className="flex gap-1 items-center"><input type="checkbox" checked={reviewOnly} onChange={e=>{setReviewOnly(e.target.checked);setPage(0);setSelected(null);}}/>Somente revisão/condicionais</label>
  </div>
  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">{Object.entries(TIMELINE_KINDS).map(([k,v])=><span key={k} className="inline-flex items-center gap-1"><span style={{background:v.color,color:v.ink}} className="px-1.5 rounded font-semibold">{v.short}</span>{v.label}</span>)}<span className="text-muted-foreground">I = início · T = término · faixa = intervalo</span></div>
  {t.conditional&&<p className="text-xs text-amber-700 dark:text-amber-300">Novos ciclos são condicionais à revisão da capacidade; não liberar como admissões confirmadas.</p>}
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div className="flex items-center gap-1"><Button size="sm" variant="outline" aria-label="Período anterior da linha do tempo" disabled={activePeriod===0} onClick={()=>setPeriod(activePeriod-1)}><ChevronLeft className="w-4 h-4"/></Button><span className="text-xs font-medium">{cols.length?timelineDate(cols[0].start)+" a "+timelineDate(cols[cols.length-1].end):"Sem período consultado"}</span><Button size="sm" variant="outline" aria-label="Próximo período da linha do tempo" disabled={activePeriod===maxPeriod} onClick={()=>setPeriod(activePeriod+1)}><ChevronRight className="w-4 h-4"/></Button></div>
   <span className="text-xs text-muted-foreground">{rows.length} ciclo(s) no filtro</span>
  </div>
  <div className="overflow-auto max-h-[540px] rounded-md border">
   <table className="text-xs w-full border-collapse" style={{minWidth:220+cols.length*(step===7?82:50)}}>
    <thead className="sticky top-0 z-20 bg-card"><tr><th scope="col" className="sticky left-0 bg-card text-left p-2 min-w-[200px] z-30">Paciente / ciclo</th>{cols.map(c=><th scope="col" key={c.start} className={"p-1 border-l text-center "+(c.afterAdmission?"bg-muted/60":"")} title={timelineDate(c.start)+" a "+timelineDate(c.end)}>{timelineShort(c.start)}{step===7&&<><br/>{timelineShort(c.end)}</>}{c.afterAdmission&&<span className="block text-[10px] font-normal">Projeção</span>}{c.crossesAdmissionEnd&&<span className="block text-[10px] font-normal">Fim da janela</span>}</th>)}</tr></thead>
    <tbody>{shown.map(r=><tr key={r.key} className="border-t">
     <th scope="row" className="sticky left-0 z-10 bg-card p-2 text-left align-top"><button type="button" className="text-left font-semibold underline-offset-2 hover:underline" onClick={()=>setSelected(r.key===selected?null:r.key)} aria-expanded={r.key===selected}>{r.label}</button><div className="font-normal text-muted-foreground">{r.progress}</div><div className="font-normal">{r.start?timelineShort(r.start):"—"} – {r.end?timelineShort(r.end):"—"}{r.review?" · Revisar":""}</div></th>
     {cols.map(c=>{const cell=timelineCell(r,c);return <td key={c.start} className="border-l p-1 align-middle text-center" style={{background:cell.interval?(r.group==="current"?"rgba(59,130,246,0.08)":"rgba(13,148,136,0.09)"):undefined}}><div className="flex flex-wrap justify-center gap-0.5" title={cell.events.map(timelineEventText).join("\n")||undefined}>{cell.starts&&<span className="text-[10px] font-semibold">I</span>}{cell.counts.map(({kind,count})=><span key={kind} style={{background:TIMELINE_KINDS[kind].color,color:TIMELINE_KINDS[kind].ink}} className="rounded px-1 font-semibold" aria-label={TIMELINE_KINDS[kind].label+": "+count}>{TIMELINE_KINDS[kind].short}{count>1?count:""}</span>)}{cell.ends&&<span className="text-[10px] font-semibold">T</span>}{!cell.counts.length&&!cell.starts&&!cell.ends&&<span className="text-muted-foreground">·</span>}</div></td>;})}
    </tr>)}</tbody>
   </table>
   {!shown.length&&<p className="p-3 text-xs text-muted-foreground">Nenhum ciclo neste filtro.</p>}
  </div>
  <div className="flex flex-wrap justify-between items-center gap-2"><span className="text-xs text-muted-foreground">Exibindo {shown.length?activePage*PAGE+1:0}–{activePage*PAGE+shown.length} de {rows.length}</span><div className="flex items-center gap-1"><Button size="sm" variant="outline" aria-label="Página anterior de ciclos" disabled={activePage===0} onClick={()=>{setPage(activePage-1);setSelected(null);}}><ChevronLeft className="w-4 h-4"/></Button><span className="text-xs">{activePage+1}/{maxPage+1}</span><Button size="sm" variant="outline" aria-label="Próxima página de ciclos" disabled={activePage===maxPage} onClick={()=>{setPage(activePage+1);setSelected(null);}}><ChevronRight className="w-4 h-4"/></Button></div></div>
  {focus?<div className="rounded-md border p-3 space-y-2"><strong className="text-sm">{focus.label}</strong>{details(focus)}<div className="grid sm:grid-cols-2 gap-1 max-h-64 overflow-auto">{[...focus.events].sort((a,b)=>(a.date||"9999").localeCompare(b.date||"9999")).map((e,i)=><p key={i} className="text-xs rounded px-2 py-1" style={{background:TIMELINE_KINDS[e.kind].color,color:TIMELINE_KINDS[e.kind].ink}}>{timelineEventText(e)}</p>)}</div>{!focus.events.length&&<p className="text-xs">Nenhuma sessão registrada.</p>}</div>:<p className="text-xs text-muted-foreground">Selecione o nome ou número do ciclo para consultar todas as datas, horários e pendências individuais, inclusive fora da janela visual.</p>}
  <p className="text-xs text-muted-foreground">{timelineNote} O histórico exibe registros, não uma auditoria retroativa da grade.</p>
 </details>;
}
