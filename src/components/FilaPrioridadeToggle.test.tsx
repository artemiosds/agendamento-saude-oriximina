import {useState} from "react";
import {render,screen,fireEvent} from "@testing-library/react";
import {describe,it,expect} from "vitest";
import FilaPrioridadeToggle from "./FilaPrioridadeToggle";
import {buildQueueView,type QueueViewMode} from "@/lib/queueViewFilter";
const rows=[{id:"normal",waiting:true,patientKnown:true,known:true,patient:{dataNascimento:"1990-01-01"},arrival:"08:01"},{id:"urgent",waiting:true,patientKnown:true,known:true,patient:{dataNascimento:"1990-01-01"},risk:"vermelho",arrival:"08:15"},{id:"finished",waiting:false,patientKnown:true,known:true,patient:{dataNascimento:"1990-01-01"}}];
function Harness({ready=true}:{ready?:boolean}){const [mode,setMode]=useState<QueueViewMode>("all");const active=ready?mode:"all";const v=buildQueueView(rows,r=>r,active);return <><FilaPrioridadeToggle mode={active} onChange={setMode} counts={v.counts} ready={ready} agenda/><ul>{v.items.map(r=><li key={r.id}>{r.id}</li>)}</ul></>;}
describe("minicards da fila",()=>{
 it("alterna e desmarca sem ocultar alerta clínico",()=>{render(<Harness/>);fireEvent.click(screen.getByRole("button",{name:/Normal \/ Chegada/}));expect(screen.queryByText("urgent")).toBeNull();expect(screen.getByText(/risco vermelho\/laranja/)).toBeTruthy();fireEvent.click(screen.getByRole("button",{name:/Prioridade/}));expect(screen.getByText("urgent")).toBeTruthy();expect(screen.queryByText("normal")).toBeNull();fireEvent.click(screen.getByRole("button",{name:/Prioridade/}));expect(screen.getByText("finished")).toBeTruthy();});
 it("retorna a Todos quando a leitura falha e não permite classificar dados incompletos",()=>{const v=render(<Harness/>);fireEvent.click(screen.getByRole("button",{name:/Normal \/ Chegada/}));v.rerender(<Harness ready={false}/>);expect(screen.getByText("finished")).toBeTruthy();expect(screen.getByRole("button",{name:/Prioridade/})).toBeDisabled();expect(screen.getByRole("button",{name:/Normal \/ Chegada/})).toBeDisabled();});
});
