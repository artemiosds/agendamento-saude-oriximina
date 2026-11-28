import {supabase} from "@/integrations/supabase/client";
import {appointmentProcedureEditable,examesAgendados,plannedProcedurePatch,samePlannedProcedures,type ExameAgendado} from "@/lib/agendamentoSigtap";
const db=supabase as any;
export type ProcedureTarget={id:string;pacienteId:string;unidadeId:string;profissionalId:string;tipo:string;status:string;customData?:Record<string,any>;procedimentoSigtap?:string;nomeProcedimento?:string};
type Row={id:string;paciente_id:string;unidade_id:string;profissional_id:string;tipo:string;status:string;custom_data:Record<string,unknown>|null;procedimento_sigtap:string|null;nome_procedimento:string|null};
const columns="id,paciente_id,unidade_id,profissional_id,tipo,status,custom_data,procedimento_sigtap,nome_procedimento";
function guard(q:any,key:string,value:unknown){return value==null?q.is(key,null):q.eq(key,typeof value==="object"?JSON.stringify(value):value);}
export async function saveAppointmentPlannedProcedures(target:ProcedureTarget,original:readonly ExameAgendado[],draft:readonly ExameAgendado[]){
 if(!appointmentProcedureEditable(target.tipo,target.status,target.customData)||!target.id||!target.pacienteId||!target.unidadeId||!target.profissionalId)throw Error("Este atendimento não permite edição de procedimentos agendados.");
 const {data,error}=await db.from("agendamentos").select(columns).eq("id",target.id).eq("paciente_id",target.pacienteId).eq("unidade_id",target.unidadeId).eq("profissional_id",target.profissionalId).maybeSingle();
 if(error||!data)throw Error(error?.message||"Agendamento indisponível. Atualize a Agenda.");
 const row=data as Row;
 if(!appointmentProcedureEditable(row.tipo,row.status,row.custom_data)||row.tipo!==target.tipo||row.status!==target.status)throw Error("O atendimento mudou em outro terminal. Atualize a Agenda antes de editar.");
 const current=examesAgendados(row.custom_data,row.procedimento_sigtap||"",row.nome_procedimento||"");
 if(!samePlannedProcedures(current,original))throw Error("Os procedimentos foram alterados em outro terminal. Reabra o agendamento para conferir.");
 const link=await db.from("treatment_sessions").select("id").eq("appointment_id",row.id).limit(1);
 if(link.error||!Array.isArray(link.data))throw Error("Não foi possível conferir o vínculo com Gestão de Tratamentos.");
 if(link.data.length)throw Error("Este agendamento pertence a uma sessão de tratamento. Utilize o fluxo próprio.");
 const patch=plannedProcedurePatch(row.custom_data,draft);
 // Existing RLS is authoritative. Compare-and-swap on all fields used for the merge:
 // a competing status, identity, or JSON update cannot silently overwrite data.
 let q=db.from("agendamentos").update(patch).eq("id",row.id).eq("paciente_id",row.paciente_id).eq("unidade_id",row.unidade_id).eq("profissional_id",row.profissional_id).eq("tipo",row.tipo).eq("status",row.status);
 for(const key of ["custom_data","procedimento_sigtap","nome_procedimento"] as const)q=guard(q,key,row[key]);
 const saved=await q.select(columns).maybeSingle();
 if(saved.error||!saved.data||saved.data.id!==row.id)throw Error(saved.error?.message||"O agendamento mudou ou não há permissão para salvar. Atualize e confira antes de tentar novamente.");
 const confirmed=saved.data as Row;
 if(!samePlannedProcedures(examesAgendados(confirmed.custom_data,confirmed.procedimento_sigtap||"",confirmed.nome_procedimento||""),patch.custom_data.procedimentos_agendados)||confirmed.procedimento_sigtap!==patch.procedimento_sigtap||confirmed.nome_procedimento!==patch.nome_procedimento)throw Error("O servidor não confirmou a lista de procedimentos esperada. Reabra o agendamento para conferir.");
 return confirmed;
}
