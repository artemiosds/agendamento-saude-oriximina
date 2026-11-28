import {summarizeAdmissionWeeks,type AdmissionResult} from "./treatmentAdmissionPlanning";
export const OCCUPANCY_SERIES=[
 {key:"booked",label:"Agendamentos internos atuais",color:"#2563eb"},
 {key:"pending",label:"Pendências datadas",color:"#d97706"},
 {key:"projected",label:"Avaliações e sessões propostas",color:"#0d9488"},
 {key:"reserved",label:"Proteção virtual / margem",color:"#a78bfa"},
 {key:"remaining",label:"Saldo virtual",color:"#94a3b8"},
] as const;
export const occupancyNote="Barras em quantidade de atendimentos, não percentual de ocupação física. Agendamentos internos e pendências datadas são carga registrada (inclusive eventuais conflitos); vagas livres já descontam essa demanda. A projeção distribui somente as vagas protegidas em propostas, proteção virtual e saldo. Cotas externas, bloqueios e grade não verificável não integram a oferta. Não há reserva nem alta automática.";
export function buildAdmissionOccupancy(result:AdmissionResult){
 const weeks=summarizeAdmissionWeeks(result).map(w=>({...w,current:w.booked+w.pending,scenario:w.booked+w.pending+w.projected,reference:w.booked+w.pending+w.free,consistent:w.free===w.projected+w.reserved+w.remaining}));
 return {weeks,max:Math.max(1,...weeks.map(w=>Math.max(w.reference,w.scenario+w.reserved+w.remaining))),conditional:result.recommended===null};
}
