import {describe,it,expect} from "vitest";
import {agendaDefaultStatus,buildAgendaQueuePositions} from "./agendaQueuePosition";
import type {QueueViewInfo} from "./queueViewFilter";
const today="2026-11-28",now=new Date(2026,10,28);
const row=(id:string,status:string,profissionalId="m1",unidadeId="u1",data=today)=>({id,status,profissionalId,unidadeId,data,hora:"08:00"});
const rows=[row("normal","apto_atendimento"),row("older","apto"),row("urgent","aguardando_triagem"),row("another","aguardando_profissional","m2"),row("unit","apto_atendimento","m1","u2"),row("scheduled","confirmado"),row("done","concluido"),row("running","em_atendimento"),row("future","apto_atendimento","m1","u1","2026-11-29")];
const info=(x:typeof rows[number]):QueueViewInfo=>({waiting:true,known:true,patientKnown:true,patient:{dataNascimento:x.id==="older"?"1930-01-01":"1990-01-01"},risk:x.id==="urgent"?"vermelho":"",arrival:x.id==="normal"?"08:00":"08:15"});
describe("posição assistencial estimada da Agenda",()=>{
 it("usa Aptos somente para profissional no dia atual e sem busca direta",()=>{
  expect(agendaDefaultStatus("profissional",today,today)).toBe("apto_atendimento");
  for(const role of ["recepcao","master","gestao","coordenador",undefined])expect(agendaDefaultStatus(role,today,today)).toBe("all");
  expect(agendaDefaultStatus("profissional","2026-11-27",today)).toBe("all");expect(agendaDefaultStatus("profissional","2026-11-29",today)).toBe("all");expect(agendaDefaultStatus("profissional",today,today,true)).toBe("all");
 });
 it("separa presentes de aptos, por unidade e profissional, sem contar concluídos, ausentes, em atendimento ou outras datas",()=>{
  const p=buildAgendaQueuePositions(rows,info,true,today,now);
  expect(p.get("urgent")).toMatchObject({present:1,presentTotal:3,ready:null,readyTotal:2});
  expect(p.get("older")).toMatchObject({present:2,ready:1,readyTotal:2});
  expect(p.get("normal")).toMatchObject({present:3,ready:2,readyTotal:2});
  expect(p.get("another")).toMatchObject({present:1,presentTotal:1,ready:1,readyTotal:1});
  expect(p.get("unit")).toMatchObject({present:1,presentTotal:1});
  for(const id of ["scheduled","done","running","future"])expect(p.has(id)).toBe(false);
 });
 it("não muda posição quando o usuário filtra apenas a visualização; empates são determinísticos e falha não fabrica posição",()=>{
  const p=buildAgendaQueuePositions(rows,info,true,today,now);const p2=buildAgendaQueuePositions([...rows].reverse(),info,true,today,now);
  expect(p.get("normal")).toEqual(p2.get("normal"));
  expect(buildAgendaQueuePositions(rows,info,false,today,now).size).toBe(0);
  const partial=buildAgendaQueuePositions(rows,x=>({...info(x),arrival:null}),true,today,now);
  expect(partial.get("normal")?.partial).toBe(true);
  expect(buildAgendaQueuePositions([...rows,rows[0]],info,true,today,now).get("normal")?.presentTotal).toBe(3);
 });
});
