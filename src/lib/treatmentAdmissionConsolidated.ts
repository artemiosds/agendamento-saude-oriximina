import { admissionFrequencyLabel, admissionNominalDays, buildAdmissionPlan, suggestAdmissionFrequency, type AdmissionOptions, type AdmissionResult, type ExistingAdmissionCycle, type ExistingAdmissionSession } from "./treatmentAdmissionPlanning";
import type { CapacityPlanningInput,CapacityPlanningProfessionalInput } from "./treatmentCapacityPlanning";
import { classifyTreatmentCapacitySpecialty,normalizeCapacityText } from "./treatmentCapacityAnalytics";
import { isActiveTreatmentCycleStatus } from "./treatmentCycleStatus";
import { admissionDemandNote,type AdmissionDemandConsolidated } from "./treatmentAdmissionDemand";
export type ConsolidatedAdmissionRow={professional:CapacityPlanningProfessionalInput;specialty:string;options:AdmissionOptions|null;source:string;result:AdmissionResult|null;note:string};
export function buildAdmissionConsolidated(input:CapacityPlanningInput,professionals:CapacityPlanningProfessionalInput[],cycles:ExistingAdmissionCycle[],sessions:ExistingAdmissionSession[],periodDays:number,nowMinute:number) {
  const pairs=new Set(professionals.map(p=>p.id+"|"+p.unitId));
  const scopedCycles=cycles.filter(c=>pairs.has(c.professional_id+"|"+c.unit_id)&&isActiveTreatmentCycleStatus(c.status));
  const byPair=new Map<string,ExistingAdmissionCycle[]>(),byCycle=new Map<string,ExistingAdmissionSession[]>();
  for(const c of scopedCycles){const k=c.professional_id+"|"+c.unit_id;const group=byPair.get(k)||[];group.push(c);byPair.set(k,group);}
  for(const s of sessions){const group=byCycle.get(s.cycle_id)||[];group.push(s);byCycle.set(s.cycle_id,group);}
  const rows:ConsolidatedAdmissionRow[]=professionals.map(p=>{
    const specialty=classifyTreatmentCapacitySpecialty(p.profession)||p.profession;
    const cs=byPair.get(p.id+"|"+p.unitId)||[];
    const isContinuous=/fisio|fono|psico|nutri|terapia ocupacional|terapeuta ocupacional/.test(normalizeCapacityText(p.profession));
    if(!cs.length&&!isContinuous)return {professional:p,specialty,options:null,source:"Não aplicado",result:null,note:"Sem ciclo ativo e sem perfil contínuo identificado. Consulte o mapa de vagas pontuais ou simule individualmente."};
    const suggestion=suggestAdmissionFrequency(p,input,cs,periodDays);
    const {options,source}=suggestion;
    if(suggestion.insufficient||suggestion.tied)return {professional:p,specialty,options,source,result:null,note:"Confirme a frequência e os dias na análise individual."};
    const result=buildAdmissionPlan(input,p,cs,cs.flatMap(c=>byCycle.get(c.id)||[]),options,nowMinute);
    return {professional:p,specialty,options,source,result,note:result.reasons.join(" ")};
  });
  // Pairs sharing a clinician have independent scenarios, so they cannot be summed.
  const byId=new Map<string,number>();for(const p of input.professionals)byId.set(p.id,(byId.get(p.id)||0)+1);
  const eligible=rows.filter(r=>r.result?.recommended!=null&&(byId.get(r.professional.id)||0)===1);
  const group=new Map<string,{unitId:string;unitName:string;specialty:string;recommended:number;confirmedRows:number;conditionalRows:number;notApplied:number}>();
  for(const row of rows){
    const p=row.professional,k=p.unitId+"|"+row.specialty;
    const item=group.get(k)||{unitId:p.unitId,unitName:p.unitName||p.unitId,specialty:row.specialty,recommended:0,confirmedRows:0,conditionalRows:0,notApplied:0};
    if(eligible.includes(row)){item.recommended+=row.result!.recommended!;item.confirmedRows++;}
    else if(row.options)item.conditionalRows++;
    else item.notApplied++;
    group.set(k,item);
  }
  return {rows,groups:[...group.values()],recommendedSubtotal:eligible.reduce((n,r)=>n+r.result!.recommended!,0),confirmedRows:eligible.length,conditionalRows:rows.filter(r=>r.options&&!eligible.includes(r)).length,notApplied:rows.filter(r=>!r.options).length,forecastNeeded:Math.min(365,Math.max(90,...rows.filter(r=>r.options).map(r=>periodDays+admissionNominalDays(r.options!)+1)))};
}
export type ConsolidatedAdmissionResult=ReturnType<typeof buildAdmissionConsolidated>;
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));
export function renderConsolidatedAdmissionReport(result:ConsolidatedAdmissionResult,periodDays:number,demand?:AdmissionDemandConsolidated) {
  const cell=(v:unknown)=>"<td style='padding:4px'>"+esc(v)+"</td>";
  const table=(headers:string[],rows:unknown[][])=>`<table style="width:100%;border-collapse:collapse;font-size:9pt;line-height:1.2"><thead style="display:table-header-group"><tr>${headers.map(h=>"<th>"+esc(h)+"</th>").join("")}</tr></thead><tbody>${rows.map(r=>'<tr style="break-inside:avoid-page">'+r.map(cell).join("")+"</tr>").join("")}</tbody></table>`;
  const max=Math.max(1,...result.groups.map(g=>g.recommended));
  const bars=result.groups.map(g=>`<div style="margin:4px 0;padding:4px 6px;border:1px solid #dbe2e8;break-inside:avoid-page;font-size:9pt;text-align:left"><strong>${esc(g.unitName)} · ${esc(g.specialty)}</strong><br><svg xmlns="http://www.w3.org/2000/svg" width="75%" height="12" viewBox="0 0 1000 12" preserveAspectRatio="none" role="img" aria-label="${g.recommended} admissões no subtotal"><rect width="1000" height="12" fill="#e2e8f0"/><rect width="${(g.recommended/max*1000).toFixed(4)}" height="12" fill="#0d9488"/></svg> <strong>${g.recommended}</strong><br>${g.confirmedRows} cenário(s) contabilizado(s) · ${g.conditionalRows} revisão · ${g.notApplied} não aplicados</div>`).join("");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:9.5pt;text-align:left;line-height:1.3;print-color-adjust:exact"><p style="font-size:10pt"><strong>Planejamento gerencial · ${periodDays} dias</strong><br>Sem identificação de pacientes. Subtotal de cenários recomendados: <strong>${result.recommendedSubtotal}</strong> · ${result.confirmedRows} profissional/unidade com cenário confirmado · ${result.conditionalRows} exigem revisão · ${result.notApplied} não aplicados.</p>
  <p style="font-size:9pt">O subtotal não é teto máximo da rede: não agrega cenários condicionais ou grades do mesmo profissional em múltiplas unidades. Os parâmetros partem da frequência predominante registrada (ou cenário inicial explicitamente indicado), da grade e da regra de 12/6 sessões. Confirme individualmente a continuidade.</p>
  ${demand?`<h2 style="font-size:12pt">Demanda compatível consolidada</h2><p>${esc(demand.note)} Pessoas distintas: ${esc(demand.distinctPeople??"Não apurado")}; demandas por unidade/especialidade: ${esc(demand.eligibleCases??"Não apurado")}; cobertura possível: ${esc(demand.coveredCases??"Não apurado")}; saldo não coberto: ${esc(demand.remainingCases??"Não apurado")}.</p>${table(["Unidade","Especialidade","Demandas","Cobertura","Saldo","Revisão"],demand.groups.map(g=>[g.unitName,g.specialty,g.eligible??"Não apurado",g.absorbable??"Não apurado",g.remaining??"Não apurado",g.conditional?"Sim":"Não"]))}<p style="font-size:9pt">${esc(admissionDemandNote)} Subtotal dos grupos com elegibilidade verificada. Uma pessoa pode possuir demandas em áreas distintas; o mesmo contexto não é somado entre profissionais.</p>`:""}
  <h2 style="font-size:12pt;break-after:avoid-page">Distribuição das admissões recomendadas</h2><p style="font-size:8pt">Somente cenários contabilizáveis no subtotal; zero não significa ausência de demanda ou de capacidade nos cenários que exigem revisão.</p>${bars||"<p>Nenhum grupo analisado.</p>"}
  <h2 style="font-size:12pt;break-after:avoid-page">Consolidado por unidade e especialidade</h2>${table(["Unidade","Especialidade","Admissões recomendadas","Analisados","Revisão","Não aplicados"],result.groups.map(g=>[g.unitName,g.specialty,g.recommended,g.confirmedRows,g.conditionalRows,g.notApplied]))}
  <h2 style="font-size:12pt;margin-top:12px">Profissionais e parâmetros</h2>${table(["Profissional / unidade","Sessões / frequência","Vagas pontuais","Recomendação / cenário","Orientação"],result.rows.map(r=>[r.professional.name+" · "+(r.professional.unitName||r.professional.unitId),r.options?r.options.sessions+" · "+admissionFrequencyLabel(r.options):"—",r.result?.pointSlots??"—",r.result?r.result.recommended===null?"Revisão / "+r.result.potential:r.result.recommended:"Não apurado",r.source+" "+(r.result?.search?"Melhor cenário: "+r.result.search.selected.label+". ":"")+r.note]))}
  <p style="font-size:9pt;margin-top:12px">Nenhum agendamento, reserva ou alta foi realizado. Relatório de planejamento; consulte o relatório individual para início, término e datas de cada sessão. Atualize a grade antes de utilizar.</p></div>`;
}
