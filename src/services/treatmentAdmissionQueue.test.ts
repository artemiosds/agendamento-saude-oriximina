import {describe,it,expect,vi,beforeEach} from "vitest";
import {readAdmissionQueue} from "./treatmentAdmissionQueue";
import type {QueueDemandInput} from "@/lib/treatmentCapacityAnalytics";
const state=vi.hoisted(()=>({calls:[] as unknown[][],fail:false,linked:false,changed:false,active:false}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:(table:string)=>{
 const filters:Record<string,unknown>={};let columns="";
 const q:any={};
 q.select=(s:string)=>{columns=s;state.calls.push([table,"select",s]);return q;};
 q.eq=(k:string,v:unknown)=>{filters[k]=v;state.calls.push([table,"eq",k,v]);return q;};
 q.in=(k:string,v:unknown)=>{filters[k]=v;state.calls.push([table,"in",k,v]);return q;};
 q.gte=()=>q;q.order=()=>q;
 q.range=async()=>{
  if(state.fail)return {data:null,error:Error("negado")};
  if(table==="fila_espera")return {error:null,data:[{id:"r",paciente_id:state.changed?"outro":"a",unidade_id:"u",profissional_id:null,especialidade_destino:"Fisioterapia",setor:null,status:"apto_atendimento",origem_cadastro:null,data_solicitacao_original:"2026-11-20",custom_data:{cbo_codigo:"223605"}}]};
  if(table==="agendamentos"&&columns.includes("paciente_id"))return {error:null,data:state.linked?[{id:"booking",paciente_id:"a",profissional_id:"q",status:"confirmado"}]:[]};
  if(table==="treatment_cycles")return {error:null,data:state.active?[{patient_id:"a",specialty:"Fisioterapia",professional_id:"q"}]:[]};
  if(table==="funcionarios")return {error:null,data:[{id:"q",profissao:"Fisioterapia"}]};
  return {error:null,data:[]};
 };
 return q;
}}}));
const p={id:"p",unitId:"u",name:"Fisio",profession:"Fisioterapeuta",cboCode:"223605"};
const row:QueueDemandInput={id:"r",patientId:"a",patientName:"Privado",unitId:"u",status:"apto_atendimento",destinationProfession:"Fisioterapia",cboCode:"223605",linkedToAppointment:false,inTreatment:false};
beforeEach(()=>{state.calls=[];state.fail=false;state.linked=false;state.changed=false;state.active=false;});
describe("reconferência somente leitura da fila",()=>{
 it("não consulta sem permissão ou sem candidato compatível",async()=>{
  expect((await readAdmissionQueue([row],[p],"2026-11-30",false)).available).toBe(false);
  expect((await readAdmissionQueue([{...row,cboCode:null}],[p],"2026-11-30",true)).available).toBe(true);
  expect(state.calls).toHaveLength(0);
 });
 it("reconfere a unidade e detecta atendimento ou ciclo com outro profissional",async()=>{
  state.linked=true;state.active=true;
  const r=await readAdmissionQueue([row,{...row,id:"other",unitId:"other"}],[p],"2026-11-30",true);
  expect(r.available).toBe(true);expect(r.rows).toHaveLength(1);
  expect(r.rows[0]).toMatchObject({linkedToAppointment:true,inTreatment:true});
  expect(state.calls).toContainEqual(["agendamentos","eq","unidade_id","u"]);
  expect(state.calls).toContainEqual(["treatment_cycles","eq","unit_id","u"]);
  expect(state.calls.filter(c=>c[1]==="select").every(c=>!String(c[2]).includes("nome"))).toBe(true);
  expect(r.rows[0].patientName).toBeUndefined();
 });
 it("falha fechada se leitura falhar ou paciente mudar",async()=>{
  state.fail=true;expect((await readAdmissionQueue([row],[p],"2026-11-30",true)).available).toBe(false);
  state.fail=false;state.changed=true;const r=await readAdmissionQueue([row],[p],"2026-11-30",true);expect(r.available).toBe(false);expect(r.rows).toHaveLength(0);
 });
});
