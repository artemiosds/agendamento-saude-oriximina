import {buildAdmissionTimeline,timelineColumns,timelineCell,timelineDate,timelineShort,timelineOutside,TIMELINE_KINDS,timelineNote} from "./treatmentAdmissionTimeline";
import type {AdmissionResult} from "./treatmentAdmissionPlanning";
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));
/** Weekly blocks preserve readability in portrait A4. No identifiers are emitted. */
export function renderAdmissionTimeline(result:AdmissionResult,names?:ReadonlyMap<string,string>,include={current:true,proposed:true}){
 const t=buildAdmissionTimeline(result,names,include);
 const all=timelineColumns(t,7);
 let html='<h2 style="font-size:12pt;color:#17465d;break-after:avoid-page">Linha do tempo assistencial integrada</h2>';
 html+='<p style="font-size:9pt">Janela de admissões até '+timelineDate(t.admissionEnd)+' · Grade até '+timelineDate(t.forecastEnd)+'. '+esc(timelineNote)+'</p>';
 html+='<p style="font-size:8pt;line-height:1.5">'+Object.values(TIMELINE_KINDS).map(v=>'<span style="display:inline-block;margin-right:8px"><strong style="background:'+v.color+';color:'+v.ink+';padding:1px 3px">'+v.short+'</strong> '+esc(v.label)+'</span>').join("")+' · I = início · T = término · faixa = intervalo.</p>';
 if(t.conditional&&include.proposed)html+='<p style="font-size:9pt"><strong>Propostas condicionais:</strong> dependem de revisão, não representam autorização.</p>';
 if(!t.rows.length)return html+'<p>Nenhum ciclo no escopo selecionado.</p>';
 // A single roster contains every row, even those with dates missing or entirely outside the chart.
 html+='<table style="width:100%;border-collapse:collapse;font-size:8.5pt"><thead style="display:table-header-group"><tr><th>Paciente / ciclo</th><th>Início</th><th>Término</th><th>Progresso / pendências</th><th>Antes / sem data / após grade</th></tr></thead><tbody>'+t.rows.map(r=>{
  const out=timelineOutside(r,t);
  return '<tr style="break-inside:avoid-page"><td>'+esc(r.label)+'</td><td>'+timelineDate(r.start)+'</td><td>'+timelineDate(r.end)+'</td><td>'+esc(r.progress)+(r.group==="current"?" · "+r.remaining+" restantes · "+r.unresolved+" sem cobertura":"")+(r.review?" · Revisar":"")+'</td><td>'+out.prior+' / '+out.undated+' / '+out.beyond+'</td></tr>';
 }).join("")+'</tbody></table>';
 for(let offset=0;offset<all.length;offset+=6){
  const cols=all.slice(offset,offset+6);
  const rows=t.rows.filter(r=>cols.some(c=>{const cell=timelineCell(r,c);return cell.interval||cell.events.length||cell.starts||cell.ends;}));
  if(!rows.length)continue;
  html+='<table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:8pt;margin-top:8px;break-inside:auto"><colgroup><col style="width:28%">'+cols.map(()=>'<col style="width:'+72/cols.length+'%">').join("")+'</colgroup><thead style="display:table-header-group"><tr><th colspan="'+(cols.length+1)+'" style="text-align:left;background:#e9f1f5">Calendário semanal · '+timelineDate(cols[0].start)+' a '+timelineDate(cols[cols.length-1].end)+'</th></tr><tr><th>Paciente / ciclo</th>'+cols.map(c=>'<th style="text-align:center">'+timelineShort(c.start)+'–'+timelineShort(c.end)+(c.afterAdmission?'<br>Projeção':c.crossesAdmissionEnd?'<br>Fim janela':'')+'</th>').join("")+'</tr></thead><tbody>';
  for(const r of rows)html+='<tr style="break-inside:avoid-page;page-break-inside:avoid"><td style="overflow-wrap:anywhere">'+esc(r.label)+'</td>'+cols.map(c=>{const cell=timelineCell(r,c);return '<td style="text-align:center;'+(cell.interval?'background:'+(r.group==="current"?"#eff6ff":"#f0fdfa")+';':'')+'">'+(cell.starts?"I ":"")+cell.counts.map(({kind,count})=>'<span style="display:inline-block;background:'+TIMELINE_KINDS[kind].color+';color:'+TIMELINE_KINDS[kind].ink+';padding:1px 2px;margin:1px;font-weight:bold">'+TIMELINE_KINDS[kind].short+(count>1?count:"")+'</span>').join("")+(cell.ends?" T":"")+(!cell.counts.length&&!cell.starts&&!cell.ends?"·":"")+'</td>';}).join("")+'</tr>';
  html+='</tbody></table>';
 }
 return html+'<p style="font-size:8pt">O calendário semanal mostra apenas intervalos e eventos dentro da grade analisada. As datas individuais constam nas seções de ciclos atuais e novos ciclos, quando selecionadas. Não se presume liberação de vagas pela previsão de término.</p>';
}
