import { describe, expect, it } from "vitest";
import { renderAdmissionReport,DEFAULT_ADMISSION_REPORT_SECTIONS } from "./treatmentAdmissionPrint";
import { buildAdmissionPlan,defaultAdmissionOptions,type ExistingAdmissionCycle,type ExistingAdmissionSession } from "./treatmentAdmissionPlanning";
import { buildAdmissionConsolidated,renderConsolidatedAdmissionReport } from "./treatmentAdmissionConsolidated";
import type { CapacityPlanningInput } from "./treatmentCapacityPlanning";
import { addDaysToDateStr } from "./utils";
import {buildAdmissionOccupancy} from "./treatmentAdmissionOccupancy";
import { summarizeAdmissionDemand,consolidateAdmissionDemand } from "./treatmentAdmissionDemand";
const p={id:"p",unitId:"u",name:"Profissional <script>",unitName:"CER II",profession:"Fisioterapeuta",appointmentDurationMinutes:30};
const input:CapacityPlanningInput={today:"2026-11-30",endDate:"2027-04-01",periodDates:Array.from({length:123},(_,i)=>addDaysToDateStr("2026-11-30",i)),professionals:[p],availabilities:[{professionalId:"p",unitId:"u",startDate:"2026-11-30",endDate:"2027-04-01",weekdays:[1,3],vacanciesPerDay:2,vacanciesPerHour:0,startTime:"08:00",endTime:"11:00"}],appointments:[],blocks:[],externalQuotas:[],pendingSessions:[],queueDemand:[]};
const cycle:ExistingAdmissionCycle={id:"private-cycle-id",patient_id:"private-patient-id",professional_id:"p",unit_id:"u",status:"em_andamento",total_sessions:1,sessions_done:0,frequency:"2x_semana",start_date:"2026-11-30",end_date_predicted:"2026-11-30"};
const session:ExistingAdmissionSession={cycle_id:cycle.id,patient_id:cycle.patient_id,professional_id:"p",session_number:1,status:"pendente_agendamento",scheduled_date:"2026-11-30",appointment_id:null};
describe("relatórios de planejamento",()=>{
 const result=buildAdmissionPlan(input,p,[cycle],[session],defaultAdmissionOptions(p.profession,30,[1,3]),0);
 const names=new Map([[cycle.patient_id,"Nome Teste <img>"]]);
 it("imprime o mesmo cenário, datas, sessões e escape HTML sem expor IDs",()=>{
  const html=renderAdmissionReport(result,"completo",DEFAULT_ADMISSION_REPORT_SECTIONS,names);
  expect(html).toContain("Nome Teste &lt;img&gt;");expect(html).not.toContain("<script>");expect(html).not.toContain("private-patient-id");expect(html).not.toContain("private-cycle-id");
  expect(html).toContain("Distribuição de vagas por dia e turno");expect(html).toContain("Mapa de vagas por dia, turno e horário");expect(html).toContain("Término previsto");expect(html).toContain("Projeção semanal");expect(html).toContain("não uma reserva");
 });
 it("não inclui nomes em modelos gerencial e operacional, mesmo se recebê-los",()=>{
  for(const mode of ["gerencial","operacional"] as const){const html=renderAdmissionReport(result,mode,DEFAULT_ADMISSION_REPORT_SECTIONS,names);expect(html).not.toContain("Nome Teste");expect(html).not.toContain("private-patient-id");}
  expect(renderAdmissionReport(result,"completo",DEFAULT_ADMISSION_REPORT_SECTIONS)).toContain("Paciente 01");
 });
 it("não soma grades compartilhadas nem divulga pacientes no consolidado",()=>{
  const shared={...p,unitId:"u2",unitName:"Outra unidade"};
  const multi={...input,professionals:[p,shared],availabilities:[...input.availabilities,{...input.availabilities[0],unitId:"u2"}]};
  const r=buildAdmissionConsolidated(multi,[p,shared],[cycle],[session],30,0);
  expect(r.recommendedSubtotal).toBe(0);expect(r.conditionalRows).toBe(2);
  const html=renderConsolidatedAdmissionReport(r,30);expect(html).not.toContain("private-patient-id");expect(html).not.toContain("<script>");
 });
});

it("imprime demanda somente agregada, inclusive nos relatórios sem nomes",()=>{
 const prof={...p,cboCode:"223605"};
 const result=buildAdmissionPlan({...input,professionals:[prof]},prof,[],[],defaultAdmissionOptions(prof.profession,30,[1,3]),0);
 const read={available:true,note:"Recorte autorizado",rows:[{id:"queue-private-id",patientId:"queue-private-patient",patientName:"Nome fila sigiloso",unitId:"u",destinationProfession:"Fisioterapia",cboCode:"223605",status:"apto_atendimento",linkedToAppointment:false,inTreatment:false,requestDate:"2026-11-01"}]};
 const demand=summarizeAdmissionDemand(read,prof,input.today,result);
 for(const mode of ["completo","gerencial","operacional"] as const){
  const html=renderAdmissionReport(result,mode,DEFAULT_ADMISSION_REPORT_SECTIONS,undefined,demand);
  expect(html).toContain("Demanda da fila e capacidade de absorção");
  expect(html).toContain("Cobertura possível da fila");
  expect(html).not.toContain("queue-private");expect(html).not.toContain("Nome fila sigiloso");
 }
 const r=buildAdmissionConsolidated({...input,professionals:[prof]},[prof],[],[],30,0);
 const consolidated=consolidateAdmissionDemand(read,r.rows,input.today,[prof]);
 const html=renderConsolidatedAdmissionReport(r,30,consolidated);
 expect(html).toContain("Demanda compatível consolidada");
 expect(html).not.toContain("queue-private");expect(html).not.toContain("Nome fila sigiloso");
});

it("respeita a escolha de linha do tempo e não imprime pacientes no modelo operacional",()=>{
 const r=buildAdmissionPlan(input,p,[cycle],[session],defaultAdmissionOptions(p.profession,30,[1,3]),0);
 const names=new Map([[cycle.patient_id,"Nome sigiloso"]]);
 const full=renderAdmissionReport(r,"completo",DEFAULT_ADMISSION_REPORT_SECTIONS,names);
 expect(full).toContain("Linha do tempo assistencial integrada");
 expect(full).toContain("Calendário semanal");
 expect(renderAdmissionReport(r,"completo",{...DEFAULT_ADMISSION_REPORT_SECTIONS,timeline:false},names)).not.toContain("Linha do tempo assistencial integrada");
 const op=renderAdmissionReport(r,"operacional",DEFAULT_ADMISSION_REPORT_SECTIONS,names);
 expect(op).toContain("Linha do tempo assistencial integrada");expect(op).not.toContain("Nome sigiloso");
 expect(renderAdmissionReport(r,"gerencial",DEFAULT_ADMISSION_REPORT_SECTIONS,names)).not.toContain("Linha do tempo assistencial integrada");
});

it("imprime todas as semanas com os mesmos números do gráfico da tela e respeita as seções",()=>{
 const result=buildAdmissionPlan(input,p,[cycle],[session],defaultAdmissionOptions(p.profession,30,[1,3]),0);
 const graph=buildAdmissionOccupancy(result);
 const html=renderAdmissionReport(result,"completo");
 expect(html).toContain("Ocupação atual e futura — gráfico semanal");
 expect(html).toContain("Plano de admissões por semana");
 expect((html.match(/data-occupancy-week=/g)||[]).length).toBe(graph.weeks.length);
 for(const w of graph.weeks){
   expect(html).toContain('data-occupancy-week="'+w.start+'"');
   expect(html).toContain("Carga registrada: "+w.current.toLocaleString("pt-BR")+" atendimentos");
   expect(html).toContain("Cenário projetado: "+w.scenario.toLocaleString("pt-BR")+" atendimentos");
 }
 expect(renderAdmissionReport(result,"completo",{...DEFAULT_ADMISSION_REPORT_SECTIONS,projection:false})).not.toContain("data-occupancy-week");
 const compact=renderAdmissionReport(result,"completo",{...DEFAULT_ADMISSION_REPORT_SECTIONS,sessionDetails:false});
 expect(compact).toContain("Detalhamento de cada sessão omitido");
 expect(compact).toContain("Linha do tempo assistencial integrada");
 expect(compact).not.toContain("Data sugerida</th>");
 expect(compact).not.toContain("Horário verificado</th>");
});

it("coloca o calendário resumido de inícios antes das tabelas extensas e conserva horários na versão compacta",()=>{
 const result=buildAdmissionPlan(input,p,[],[],defaultAdmissionOptions(p.profession,30,[1,3]),0);
 const html=renderAdmissionReport(result,"completo",{...DEFAULT_ADMISSION_REPORT_SECTIONS,sessionDetails:false});
 expect(result.plans.length).toBeGreaterThan(0);
 expect(html.indexOf("Novas admissões e sessões sugeridas")).toBeLessThan(html.indexOf("Mapa de vagas por dia, turno e horário"));
 const first=result.plans[0].sessions[0];
 expect(html).toContain(first.shift+" "+first.time);
 const consolidated=renderConsolidatedAdmissionReport(buildAdmissionConsolidated(input,[p],[],[],30,0),30);
 expect(consolidated).toContain("Distribuição das admissões recomendadas");
 expect(consolidated).toContain("cenário(s) contabilizado(s)");
});
