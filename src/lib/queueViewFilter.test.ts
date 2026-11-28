import {describe,it,expect} from "vitest";
import {buildQueueView,arrivalSeconds,clinicalRiskWeight,nextQueueMode,WAITING_AGENDA_STATUSES,type QueueViewInfo} from "./queueViewFilter";
const now=new Date(2026,10,28);
const normal={waiting:true,patientKnown:true,known:true,patient:{dataNascimento:"1990-01-01"},risk:"",arrival:"08:10"};
const rows:Array<QueueViewInfo&{id:string}>=[{...normal,id:"normal-late"},{...normal,id:"elder",patient:{dataNascimento:"1930-01-01"},arrival:"08:01"},{...normal,id:"orange",risk:"laranja"},{...normal,id:"normal-early",arrival:"8:02:00"},{...normal,id:"unknown",patientKnown:false},{...normal,id:"finished",waiting:false,risk:"vermelho"},{...normal,id:"missing",arrival:null},{...normal,id:"red",risk:"vermelho"},{...normal,id:"yellow",risk:"amarelo"},{...normal,id:"tea",tea:true}];
describe("visualização não destrutiva da fila",()=>{
 it("mantém a lista original no padrão, sem alterar contagem, identidade ou ordem",()=>{const v=buildQueueView(rows,x=>x,"all",now);expect(v.items).toEqual(rows);expect(v.counts).toMatchObject({all:10,priority:5,arrival:3,unknown:1,other:1,urgent:2,emergency:1});});
 it("ordena riscos antes de prioridades legais na visão prioritária",()=>{expect(buildQueueView(rows,x=>x,"priority",now).items.map(x=>x.id)).toEqual(["red","orange","yellow","elder","tea"]);});
 it("ordena chegada real e coloca horário ausente no fim, sem confundir sem classificação com risco baixo",()=>{const v=buildQueueView(rows,x=>x,"arrival",now);expect(v.items.map(x=>x.id)).toEqual(["normal-early","normal-late","missing"]);expect(v.counts.urgent).toBe(2);expect(v.counts.unclassified).toBeGreaterThan(0);});
 it("não interpreta leitura incompleta como normal nem oculta prioridade conhecida",()=>{const v=buildQueueView([{...normal,known:false},{...normal,known:false,risk:"vermelho"}],x=>x,"arrival",now);expect(v.items).toHaveLength(0);expect(v.counts).toMatchObject({unknown:1,priority:1,urgent:1});});
 it("valida horários, risco e retorno ao padrão",()=>{expect(arrivalSeconds("8:02:59")).toBe(28979);expect(arrivalSeconds("25:00")).toBeNull();expect(arrivalSeconds("08:60")).toBeNull();expect(clinicalRiskWeight("não urgente")).toBe(5);expect(clinicalRiskWeight("")).toBe(6);expect(nextQueueMode("priority","priority")).toBe("all");expect(WAITING_AGENDA_STATUSES.has("em_atendimento")).toBe(false);});
});
