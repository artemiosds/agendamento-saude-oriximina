import {buildAdmissionOccupancy,OCCUPANCY_SERIES,occupancyNote} from "./treatmentAdmissionOccupancy";
import {shortDate} from "./weeklyOfferPrint";
import type {AdmissionResult} from "./treatmentAdmissionPlanning";
const fmt=(n:number)=>n.toLocaleString("pt-BR");
type Week=ReturnType<typeof buildAdmissionOccupancy>["weeks"][number];
/** SVG rectangles print as vector shapes, with the same scale and counts as the UI.
 * Numeric labels below each pair make the graphic readable even in monochrome. */
export function renderAdmissionOccupancy(result:AdmissionResult){
 const model=buildAdmissionOccupancy(result);
 const bar=(w:Week,mode:"current"|"scenario")=>{
  let x=0;
  const rects=OCCUPANCY_SERIES.filter(s=>mode==="scenario"||s.key==="booked"||s.key==="pending").map(s=>{
   const width=w[s.key]/model.max*1000;
   const r=width>0?`<rect x="${x.toFixed(4)}" y="0" width="${width.toFixed(4)}" height="18" fill="${s.color}"/>`:"";
   x+=width;return r;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 18" preserveAspectRatio="none" width="100%" height="13" role="img" aria-label="${mode==="current"?"Carga registrada":"Cenário projetado"}: ${fmt(mode==="current"?w.current:w.scenario)} atendimentos"><rect width="1000" height="18" fill="#e2e8f0"/>${rects}</svg>`;
 };
 const legend=OCCUPANCY_SERIES.map(s=>`<span style="display:inline-block;margin:2px 8px 2px 0"><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" fill="${s.color}"/></svg> ${s.label}</span>`).join("");
 let html=`<h2 style="font-size:12pt;color:#17465d;margin:10px 0 4px;break-after:avoid-page">Ocupação atual e futura — gráfico semanal</h2><p style="font-size:8.5pt">Escala comum: 0 a ${fmt(model.max)} atendimentos e vagas de referência. A carga projetada soma somente agendamentos, pendências datadas e novas propostas; proteção e saldo não são atendimentos.</p><p style="font-size:8pt;line-height:1.35">${legend}</p>`;
 if(model.conditional)html+='<p style="font-size:9pt;color:#92400e"><strong>Projeção condicional:</strong> revisar antes de autorizar admissões.</p>';
 for(const w of model.weeks)html+=`<div data-occupancy-week="${w.start}" style="border:1px solid #cbd5e1;padding:5px 7px;margin-bottom:4px;break-inside:avoid-page;page-break-inside:avoid;font-size:8.5pt;line-height:1.2;text-align:left"><strong>${shortDate(w.start)} a ${shortDate(w.end)}</strong> · ${fmt(w.starts)} início(s) · ${fmt(w.evaluations)} avaliação(ões)
 <table style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:8.5pt;margin:2px 0"><colgroup><col style="width:15%"><col style="width:68%"><col style="width:17%"></colgroup><tbody><tr><td>Atual</td><td>${bar(w,"current")}</td><td style="text-align:right">${fmt(w.current)} atend.</td></tr><tr><td>Cenário</td><td>${bar(w,"scenario")}</td><td style="text-align:right">${fmt(w.scenario)} atend.</td></tr></tbody></table>
 <div>Agend. ${fmt(w.booked)} · Pend. ${fmt(w.pending)} · Novos ${fmt(w.projected)} · Proteção ${fmt(w.reserved)} · Saldo ${fmt(w.remaining)}</div>${w.consistent?"":'<strong style="color:#991b1b">Saldo não reconciliado — conferir análise.</strong>'}</div>`;
 return html+`<p style="font-size:8pt">${occupancyNote}</p>`;
}
