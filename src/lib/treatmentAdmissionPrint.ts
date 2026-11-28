import { admissionCycleLabels, admissionFrequencyLabel, summarizeAdmissionDays, summarizeAdmissionWeeks, type AdmissionResult } from "./treatmentAdmissionPlanning";
import { shortDate } from "./weeklyOfferPrint";
import { admissionDemandNote,type AdmissionDemandSummary } from "./treatmentAdmissionDemand";
import { renderAdmissionTimeline } from "./treatmentAdmissionTimelinePrint";
export type AdmissionReportMode="gerencial"|"operacional"|"completo";
export type AdmissionReportSections={availability:boolean;cycles:boolean;plans:boolean;projection:boolean;timeline?:boolean;guidance:boolean};
export const DEFAULT_ADMISSION_REPORT_SECTIONS:AdmissionReportSections={availability:true,cycles:true,plans:true,projection:true,timeline:true,guidance:true};
const esc=(value:unknown)=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));
const date=(value:string|null|undefined)=>value?esc(shortDate(value)):"Não informada";
const n=(value:number)=>value.toLocaleString("pt-BR");
const weekdayLabels=["","Seg","Ter","Qua","Qui","Sex","Sáb"];
const statusLabels:Record<string,string>={em_andamento:"Em andamento",aguardando_vaga:"Aguardando vaga",em_fila:"Em fila",realizada:"Realizada",agendada:"Agendada",pendente_agendamento:"Pendente de agendamento",paciente_faltou:"Falta do paciente",profissional_faltou:"Falta do profissional",cancelada:"Cancelada",remarcada:"Remarcada",vinculo_inconsistente:"Vínculo inconsistente"};
const status=(value:string)=>esc(statusLabels[value]||value||"Não informado");
const frequency=(value:string)=>esc(/^\d+x_semana$/.test(value)?value.replace("x_semana","x/semana"):value==="mensal"?"Mensal":value==="manual"?"Manual":value==="semanal"?"Semanal":value||"Não informada");
const h=(value:string)=>`<h2 style="font-size:12pt;color:#17465d;margin:12px 0 4px;break-after:avoid-page">${esc(value)}</h2>`;
const table=(headers:string[],rows:string[][],repeatTitle?:string)=>`<table style="width:100%;border-collapse:collapse;font-size:9pt;line-height:1.2;break-inside:auto"><thead style="display:table-header-group">${repeatTitle?`<tr><th colspan="${headers.length}" style="background:#e9f1f5;text-align:left;color:#17465d">${esc(repeatTitle)}</th></tr>`:""}<tr>${headers.map(s=>`<th>${esc(s)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr style="break-inside:avoid-page;page-break-inside:avoid">${r.map(s=>`<td style="padding:4px 5px">${s}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
export const admissionReportTitle=(mode:AdmissionReportMode)=>mode==="gerencial"?"Capacidade e demanda — relatório gerencial":mode==="operacional"?"Planejamento operacional de novas admissões":"Planejamento assistencial de capacidade e demanda";
/** All three report modes use the exact same calculated snapshot; names only in the explicit complete mode. */
export function renderAdmissionReport(result:AdmissionResult,mode:AdmissionReportMode,selected:AdmissionReportSections=DEFAULT_ADMISSION_REPORT_SECTIONS,names?:ReadonlyMap<string,string>,demand?:AdmissionDemandSummary) {
  const r=result,o=r.options;
  const sections=mode==="completo"?selected:mode==="operacional"?{availability:true,cycles:false,plans:true,projection:true,timeline:true,guidance:true}:{availability:false,cycles:false,plans:false,projection:true,timeline:false,guidance:true};
  const nominal=mode==="completo"&&sections.cycles&&!!names?.size;
  const labels=admissionCycleLabels(r.cycles,nominal?names:undefined);
  const recommendation=r.recommended===null?"Não confirmada":n(r.recommended);
  const future=r.plans.reduce((sum,p)=>sum+p.sessions.length,0);
  const weeks=summarizeAdmissionWeeks(r);
  let html=`<div style="font-size:10pt;line-height:1.3;text-align:left">
  <p><strong>Profissional:</strong> ${esc(r.professional.name)} · ${esc(r.professional.profession)}<br><strong>Unidade:</strong> ${esc(r.professional.unitName||r.professional.unitId)}<br><strong>Janela de admissões:</strong> ${date(r.start)} a ${date(r.admissionEnd)} (${o.admissionDays} dias)<br><strong>Projeção da grade:</strong> até ${date(r.forecastEnd)}</p>
  <div style="border:1px solid #91b7ae;border-left:4px solid #087f5b;padding:10px;background:#f1f8f6;break-inside:avoid-page">
    <strong>Admissões recomendadas: <span style="font-size:18pt;color:#17465d">${recommendation}</span></strong><br>
    Vagas pontuais protegidas no período: <strong>${n(r.pointSlots)}</strong> · Pacientes em ciclos ativos: <strong>${n(r.patients)}</strong> · Ciclos ativos: <strong>${n(r.cycles.length)}</strong><br>
    Sessões restantes sem cobertura verificável: <strong>${n(r.unresolved)}</strong> · Cenário de novos ciclos encontrados: <strong>${n(r.potential)}</strong> · Sessões dos novos ciclos simulados: <strong>${n(future)}</strong>
  </div>
  <p><strong>Parâmetros ${r.search?"de referência":"do cenário"}:</strong> ${o.sessions} sessões por ciclo · ${esc(admissionFrequencyLabel(o))}${(!o.frequency||o.frequency==="weekly")?" ("+o.weekdays.map(d=>weekdayLabels[d]).join(", ")+")":""} · turno ${esc(o.shift)} · margem ${o.marginPercent}% · avaliação inicial ${o.includeEvaluation?"separada":"não incluída"}.</p>
  ${r.recommended===null?`<p style="border:1px solid #c99339;padding:7px"><strong>Revisão necessária — cenário condicional, não liberar como teto de admissão.</strong><br>${r.reasons.map(esc).join("<br>")}</p>`:r.recommended===0?"<p><strong>Nenhum ciclo completo encontrado nos parâmetros escolhidos.</strong> Isso não elimina a oferta de atendimentos pontuais.</p>":"<p><strong>Capacidade projetada encontrada.</strong> As sugestões são um cenário viável na grade consultada, não uma reserva nem o máximo matemático.</p>"}
  <p>${nominal?"Uso assistencial restrito. Contém nomes de pacientes; não divulgar fora dos perfis autorizados.":"Relatório sem identificação nominal dos pacientes."}</p></div>`;
  if(demand){const v=(x:number|null)=>x===null?"Não apurado":n(x);html+=h("Demanda da fila e capacidade de absorção")+`<p>${esc(demand.note)}</p>`+table(["Indicador","Quantidade"],[["Solicitações visíveis",v(demand.visibleRequests)],["Pacientes aptos compatíveis",v(demand.eligible)],["Admissões recomendadas",v(demand.capacity)],["Cobertura possível da fila",v(demand.absorbable)],["Demanda restante",v(demand.remainingDemand)],["Capacidade sem demanda identificada",v(demand.capacityWithoutMatchedDemand)],["CBO ausente ou inválido",v(demand.missingCbo)],["Destino não informado",v(demand.missingDestination)],["CBO incompatível",v(demand.incompatibleCbo)],["Direcionadas a outro profissional",v(demand.otherProfessional)],["Com atendimento/ciclo existente",v(demand.alreadyCovered)],["Outros estados de regulação",v(demand.otherStatus)],["Vínculo ou identidade não verificados",v(demand.unverified)]])+ (demand.wait?`<p>Tempo de espera: média ${v(demand.wait.average)} dia(s); maior espera ${v(demand.wait.oldest)} dia(s); sem data válida ${n(demand.wait.undated)}.</p>`:"")+`<p>${esc(admissionDemandNote)}</p>`;}
  if(r.search)html+=h("Comparação de cenários de admissão")+`<p><strong>Melhor cenário encontrado:</strong> ${esc(r.search.selected.label)} · ${n(r.search.selected.count)} proposta(s) ${r.recommended===null?"condicionais":"simuladas"}. Cenário original: ${n(r.search.baselineCount)}. Alternativas independentes, não somáveis; não representam o teto máximo.</p>`+table(["Cenário","Turno","Ciclos"],r.search.scenarios.map(s=>[esc(s.label),esc(s.shift),n(s.count)]));
  if(sections.availability){
    const daily=summarizeAdmissionDays(r);
    html+=h("1. Distribuição de vagas por dia e turno")+table(["Dia","Manhã","Tarde","Noite","Total","Novos atend.²","Saldo³"],[
      ...daily.rows.map(d=>[date(d.date),n(d.morning),n(d.afternoon),n(d.night),n(d.total),n(d.projected),n(d.remaining)]),
      ["<strong>Total</strong>",n(daily.totals.morning),n(daily.totals.afternoon),n(daily.totals.night),n(daily.totals.total),n(daily.totals.projected),n(daily.totals.remaining)]
    ])+'<p style="font-size:9pt">Proteção virtual no período: '+n(daily.totals.protection)+' vaga(s). Dias fora do horizonte consultado não são apresentados como zero.</p>';
    html+=h("Mapa de vagas por dia, turno e horário")+table(["Dia","Turno / horário","Vagas antes","Proteção virtual¹","Novas²","Saldo³"],
    r.days.filter(d=>d.date<=r.admissionEnd).map(d=>[date(d.date),esc(d.shift+" · "+d.time),n(d.available),n(d.backlogBuffer+d.margin),n(d.projected),n(d.remaining)]))+
    '<p style="font-size:9pt">¹ Estoque sem data e margem do cenário. ² Avaliações e sessões propostas, não agendadas. ³ Saldo exclusivamente virtual; não representa reserva na Agenda.</p>';
  }
  if(sections.timeline&&(sections.cycles||sections.plans))html+=renderAdmissionTimeline(r,nominal?names:undefined,{current:sections.cycles,proposed:sections.plans});
  if(sections.cycles) {
    html+=h("2. Pacientes em tratamento e ciclos atuais")+(labels.length?table(["Paciente / ciclo","Início","Frequência","Realizadas / total","Restantes","Agendadas verificadas / pendentes datadas","Término cadastrado / última data registrada"],
      labels.map(({cycle:c,label})=>[esc(label)+"<br>"+status(c.status)+(c.review?"<br><strong>Revisar</strong>":""),date(c.start),frequency(c.frequency),n(c.done)+"/"+n(c.total),n(c.remaining),n(c.booked)+" / "+n(c.datedPending)+"<br>Sem cobertura: "+n(c.unresolved),date(c.predictedEnd)+"<br>"+date(c.lastKnownDate)])):"<p>Nenhum ciclo ativo encontrado no escopo consultado.</p>");
    html+='<p style="font-size:9pt">Término cadastrado é previsão, não alta clínica. Horário só é apresentado quando há vínculo de agendamento verificado. As demais datas são registros de sessão, não reservas.</p>';
    for(const {cycle:c,label} of labels)html+=`<div style="margin-top:8px;break-inside:auto">${table(["Sessão","Data registrada","Horário verificado","Situação"],c.sessions.map(s=>[n(s.number),date(s.date),s.time?esc(s.time):"—",status(s.status)]),label)}</div>`;
  }
  if(sections.plans) {
    html+=h("3. Novas admissões e sessões sugeridas")+(r.plans.length?table(["Proposta","Avaliação","Início do ciclo","Término previsto","Sessões"],r.plans.map(p=>["Novo "+n(p.number),p.evaluation?date(p.evaluation.date)+" · "+esc(p.evaluation.shift+" "+p.evaluation.time):"Não incluída",date(p.start),date(p.end),n(p.sessions.length)])):"<p>Nenhuma proposta completa encontrada para os parâmetros escolhidos.</p>");
    for(const p of r.plans)html+=`<div style="margin-top:8px;break-inside:auto">${table(["Sessão","Data sugerida","Turno","Horário"],p.sessions.map((s,i)=>[n(i+1),date(s.date),esc(s.shift),esc(s.time)]),"Novo "+p.number+(p.weekdays?.length?" · "+p.weekdays.map(d=>weekdayLabels[d]).join("/"):"")+" · "+(r.recommended===null?"cenário condicional":"proposta simulada"))}</div>`;
  }
  if(sections.projection)html+=h("4. Projeção semanal de carga e saldo")+table(["Semana","Agend. atuais","Pend. datadas","Vagas antes","Novos atend.²","Proteção¹","Saldo³","Inícios"],weeks.map(w=>[date(w.start)+" a "+date(w.end),n(w.booked),n(w.pending),n(w.free),n(w.projected),n(w.reserved),n(w.remaining),n(w.starts)]))+
    '<p style="font-size:9pt">Agendamentos atuais e pendências datadas são cargas de trabalho já consideradas nas vagas pontuais. Não devem ser descontados novamente. As propostas e a proteção virtual são descontadas das vagas antes para obter o saldo do cenário.</p>';
  if(sections.guidance)html+=h("5. Orientações e metodologia")+`<p>${r.recommended===null?"Organize as pendências e confira os vínculos e a extensão da grade antes de autorizar as admissões.":r.potential?"Planeje as avaliações e inícios nas datas indicadas, com revalidação da Agenda e decisão clínica.":"Revise a frequência, os dias, o turno ou a extensão da grade; aproveite vagas pontuais para atendimentos apropriados."}</p><p>O motor reutiliza a grade, agendamentos, bloqueios, cotas externas e sessões pendentes. Cada avaliação e sessão nova consome uma vaga exclusivamente em memória. Os dias semanais selecionados são preferenciais; mensal/manual seguem as referências do calendário. Datas sem capacidade podem ser ajustadas dentro da tolerância de 14 dias além da duração nominal. A janela de inícios é distinta do horizonte necessário para concluir os ciclos. Feriados e bloqueios só entram quando cadastrados. O cenário não prevê altas, ampliações de grade nem novas demandas não registradas. A frequência e a quantidade de sessões são parâmetros gerenciais, não prescrição.</p>`;
  return html+'<p style="font-size:9pt;margin-top:12px"><strong>Importante:</strong> relatório de planejamento, sem agendamento automático, reserva, alta ou garantia de vaga futura. Confirme na Agenda antes de agendar. O cálculo se limita à unidade e aos dados acessíveis no momento da consulta.</p>';
}
