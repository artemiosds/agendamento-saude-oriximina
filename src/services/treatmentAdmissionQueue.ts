import { supabase } from "@/integrations/supabase/client";
import { classifyTreatmentCapacitySpecialty,eligibleEvaluationRequests,extractExplicitCboCode,type CapacityProfessionalInput,type QueueDemandInput } from "@/lib/treatmentCapacityAnalytics";
import { statusOcupaVaga } from "@/lib/appointmentCapacity";
import { ACTIVE_TREATMENT_CYCLE_STATUSES } from "@/lib/treatmentCycleStatus";
import { NO_ADMISSION_QUEUE,type AdmissionQueueRead } from "@/lib/treatmentAdmissionDemand";
const db=supabase as any;
const chunks=<T,>(rows:T[],n=100)=>Array.from({length:Math.ceil(rows.length/n)},(_,i)=>rows.slice(i*n,(i+1)*n));
async function pages<T>(q:(f:number,t:number)=>PromiseLike<{data:T[]|null;error:unknown}>){
 const all:T[]=[];for(let f=0;;f+=500){const {data,error}=await q(f,f+499);if(error||!data)throw error||Error("Leitura incompleta");all.push(...data);if(data.length<500)return all;}
}
type QueueRow={id:string;paciente_id:string;unidade_id:string;profissional_id:string|null;especialidade_destino:string|null;setor:string|null;status:string;origem_cadastro:string|null;data_solicitacao_original:string|null;custom_data:unknown};
type Booking={id:string;paciente_id:string;profissional_id:string;status:string};
type Cycle={patient_id:string;specialty:string|null;professional_id:string};
const area=(v?:string|null)=>classifyTreatmentCapacitySpecialty(v||"");
/** Recheck compatible candidates only, in their unit, without fetching names. Do not change the legacy queue snapshot. */
export async function readAdmissionQueue(rows:QueueDemandInput[],professionals:CapacityProfessionalInput[],today:string,available:boolean):Promise<AdmissionQueueRead>{
 if(!available)return NO_ADMISSION_QUEUE;
 const scoped=rows.filter(r=>professionals.some(p=>p.unitId===r.unitId));
 const candidates=scoped.filter(r=>professionals.some(p=>eligibleEvaluationRequests([r],p,today).length));
 const note="Fila disponível no recorte autorizado. Compatibilidades seguem a regra oficial de Fisio/Fono; vínculos dos candidatos são reconferidos na unidade. A leitura não substitui a validação na Agenda.";
 if(!candidates.length)return {available:true,rows:scoped,note};
 try{
  const refreshed=new Map<string,QueueDemandInput>();
  const units=[...new Set(candidates.map(r=>r.unitId))];
  for(const unit of units){
   const original=candidates.filter(r=>r.unitId===unit);
   const fresh:QueueRow[]=[];
   for(const ids of chunks(original.map(r=>r.id)))fresh.push(...await pages<QueueRow>((f,t)=>db.from("fila_espera").select("id,paciente_id,unidade_id,profissional_id,especialidade_destino,setor,status,origem_cadastro,data_solicitacao_original,custom_data").eq("unidade_id",unit).in("id",ids).order("id").range(f,t)));
   const allowed=new Map(original.map(r=>[r.id,r]));
   if(fresh.length!==allowed.size||fresh.some(r=>r.unidade_id!==unit||allowed.get(r.id)?.patientId!==r.paciente_id))throw Error("A fila mudou; atualize a análise.");
   const patients=[...new Set(fresh.map(r=>r.paciente_id))];
   const bookings:Booking[]=[],cycles:Cycle[]=[];
   for(const ids of chunks(patients)){
    bookings.push(...await pages<Booking>((f,t)=>db.from("agendamentos").select("id,paciente_id,profissional_id,status").eq("unidade_id",unit).in("paciente_id",ids).gte("data",today).order("id").range(f,t)));
    cycles.push(...await pages<Cycle>((f,t)=>db.from("treatment_cycles").select("patient_id,specialty,professional_id").eq("unit_id",unit).in("patient_id",ids).in("status",[...ACTIVE_TREATMENT_CYCLE_STATUSES]).order("id").range(f,t)));
   }
   const direct=new Set<string>();
   for(const ids of chunks(fresh.filter(r=>r.status==="apto_atendimento").map(r=>r.id))){
    for(const a of await pages<{id:string}>((f,t)=>db.from("agendamentos").select("id").eq("unidade_id",unit).in("id",ids).order("id").range(f,t)))direct.add(a.id);
   }
   const staff=new Map<string,string|null>();
   for(const ids of chunks([...new Set(bookings.filter(a=>statusOcupaVaga(a.status)).map(a=>a.profissional_id).filter(Boolean))])){
    for(const p of await pages<{id:string;profissao:string|null}>((f,t)=>db.from("funcionarios").select("id,profissao").in("id",ids).order("id").range(f,t)))staff.set(p.id,p.profissao);
   }
   for(const r of fresh){
    const dest=area(r.especialidade_destino);
    const linked=direct.has(r.id)||bookings.some(a=>a.paciente_id===r.paciente_id&&statusOcupaVaga(a.status)&&(!area(staff.get(a.profissional_id))||area(staff.get(a.profissional_id))===dest));
    const inTreatment=cycles.some(c=>c.patient_id===r.paciente_id&&(!area(c.specialty)||area(c.specialty)===dest));
    refreshed.set(r.id,{id:r.id,unitId:unit,patientId:r.paciente_id,professionalId:r.profissional_id,destinationProfession:r.especialidade_destino,sector:r.setor,status:r.status,origin:r.origem_cadastro,requestDate:r.data_solicitacao_original,cboCode:extractExplicitCboCode(r.custom_data,r.especialidade_destino||""),linkedToAppointment:linked,inTreatment});
   }
  }
  return {available:true,rows:scoped.map(r=>refreshed.get(r.id)||r),note};
 }catch{return {available:false,rows:[],note:"Não foi possível reconferir a fila e os vínculos no escopo autorizado. Atualize os dados; capacidade assistencial permanece independente."};}
}
