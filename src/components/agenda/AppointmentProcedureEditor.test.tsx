import {render,screen,fireEvent,waitFor,cleanup} from "@testing-library/react";
import {afterEach,beforeEach,describe,it,expect,vi} from "vitest";
const f=vi.hoisted(()=>({save:vi.fn(),success:vi.fn(),error:vi.fn()}));
vi.mock("sonner",()=>({toast:{success:f.success,error:f.error}}));
vi.mock("@/services/appointmentPlannedProcedures",()=>({saveAppointmentPlannedProcedures:f.save}));
vi.mock("@/components/documents/SigtapProcedurePicker",()=>({default:({onChange}:any)=><button type="button" onClick={()=>onChange({codigo:"0205010058",nome:"Exame B"})}>Selecionar exame teste</button>}));
import AppointmentProcedureEditor from "./AppointmentProcedureEditor";
const appointment={id:"a",pacienteId:"p",unidadeId:"u",profissionalId:"m",tipo:"Retorno",status:"confirmado",customData:{procedimentos_agendados:[{codigo:"0205010040",nome:"Exame A"}]}};
beforeEach(()=>{vi.clearAllMocks();f.save.mockResolvedValue({id:"a"});});afterEach(cleanup);
describe("editor de procedimentos planejados",()=>{
 it("abre pesquisa somente sob demanda, deduplica e salva antes de liberar",async()=>{
  const pending=vi.fn(),saved=vi.fn();render(<AppointmentProcedureEditor appointment={appointment} allowed onSaved={saved} onPending={pending}/>);
  expect(screen.queryByText("Selecionar exame teste")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Adicionar exame ou procedimento"}));
  fireEvent.click(screen.getByRole("button",{name:"Selecionar exame teste"}));fireEvent.click(screen.getByRole("button",{name:"Selecionar exame teste"}));
  expect(screen.getAllByRole("button",{name:"Remover Exame B"})).toHaveLength(1);expect(pending).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button",{name:"Salvar procedimentos"}));
  await waitFor(()=>expect(saved).toHaveBeenCalledWith({id:"a"}));expect(f.save).toHaveBeenCalledTimes(1);expect(pending).toHaveBeenLastCalledWith(false);
 });
 it("mantém rascunho se falhar e libera ao descartar; permissão insuficiente mostra só leitura",async()=>{
  const pending=vi.fn(),saved=vi.fn();f.save.mockRejectedValueOnce(new Error("Conflito"));
  const v=render(<AppointmentProcedureEditor appointment={appointment} allowed onSaved={saved} onPending={pending}/>);
  fireEvent.click(screen.getByRole("button",{name:"Remover Exame A"}));fireEvent.click(screen.getByRole("button",{name:"Salvar procedimentos"}));
  await waitFor(()=>expect(f.error).toHaveBeenCalledWith("Conflito"));expect(saved).not.toHaveBeenCalled();expect(pending).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button",{name:"Descartar alterações"}));expect(pending).toHaveBeenLastCalledWith(false);
  v.rerender(<AppointmentProcedureEditor appointment={appointment} allowed={false} onSaved={saved} onPending={pending}/>);expect(screen.queryByRole("button",{name:"Adicionar exame ou procedimento"})).toBeNull();expect(screen.getByText("Exame A")).toBeTruthy();
 });
});
