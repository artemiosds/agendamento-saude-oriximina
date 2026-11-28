import {beforeEach,describe,it,expect,vi} from "vitest";
const item={codigo:"0205010040",nome:"Teste A"},other={codigo:"0205010058",nome:"Teste B"};
const f=vi.hoisted(()=>({row:null as any,links:[] as any[],saved:null as any,patch:vi.fn(),filters:[] as any[],error:null as any}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:(table:string)=>{let write=false;const q:any={select:()=>q,update:(patch:any)=>{write=true;f.patch(patch);if(f.saved)f.saved={...f.saved,...patch};return q;},eq:(key:string,value:any)=>{f.filters.push([table,write,key,value]);return q;},is:(key:string,value:any)=>{f.filters.push([table,write,key,value]);return q;},limit:async()=>({data:f.links,error:null}),maybeSingle:async()=>({data:write?f.saved:f.row,error:write?f.error:null})};return q;}}}));
import {saveAppointmentPlannedProcedures} from "./appointmentPlannedProcedures";
const target={id:"a",pacienteId:"p",unidadeId:"u",profissionalId:"m",tipo:"Retorno",status:"confirmado"};
beforeEach(()=>{f.row={id:"a",paciente_id:"p",unidade_id:"u",profissional_id:"m",tipo:"Retorno",status:"confirmado",custom_data:{fila_regulacao_id:"r",outro:"preservado",procedimentos_agendados:[item]},procedimento_sigtap:item.codigo,nome_procedimento:item.nome};f.saved={...f.row};f.filters=[];f.links=[];f.error=null;f.patch.mockClear();});
describe("gravação concorrente de procedimentos planejados",()=>{
 it("preserva metadados e compara identidade, estado e JSON antes de atualizar",async()=>{
  await saveAppointmentPlannedProcedures(target,[item],[item,other,item]);
  expect(f.patch).toHaveBeenCalledWith({custom_data:{fila_regulacao_id:"r",outro:"preservado",procedimentos_agendados:[item,other]},procedimento_sigtap:item.codigo,nome_procedimento:item.nome});
  for(const key of ["id","paciente_id","unidade_id","profissional_id","tipo","status","custom_data","procedimento_sigtap","nome_procedimento"])expect(f.filters.some(x=>x[1]&&x[2]===key)).toBe(true);
  expect(f.filters).toContainEqual(["agendamentos",true,"custom_data",JSON.stringify(f.row.custom_data)]);
 });
 it("não sobrescreve rascunho de outro terminal",async()=>{await expect(saveAppointmentPlannedProcedures(target,[other],[item])).rejects.toThrow(/outro terminal/);expect(f.patch).not.toHaveBeenCalled();});
 it("não escreve em sessão vinculada nem após mudança clínica",async()=>{f.links=[{id:"s"}];await expect(saveAppointmentPlannedProcedures(target,[item],[other])).rejects.toThrow(/sessão/);expect(f.patch).not.toHaveBeenCalled();f.links=[];f.row.status="em_atendimento";await expect(saveAppointmentPlannedProcedures(target,[item],[other])).rejects.toThrow(/mudou/);expect(f.patch).not.toHaveBeenCalled();});
 it("não declara sucesso se comparação concorrente ou RLS impedir a alteração",async()=>{f.saved=null;await expect(saveAppointmentPlannedProcedures(target,[item],[])).rejects.toThrow(/mudou ou não há permissão/);});
});
