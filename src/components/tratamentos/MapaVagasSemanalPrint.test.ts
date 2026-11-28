import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import MapaVagasSemanalPrint from "./MapaVagasSemanalPrint";
import { renderWeeklyOfferMap, summarizeWeeklyOfferMap } from "@/lib/weeklyOfferPrint";
import type { WeeklySafeOfferRow } from "@/lib/treatmentCapacityPlanning";
import { addDaysToDateStr, todayLocalStr } from "@/lib/utils";

const printDocument = vi.hoisted(() =>
  vi.fn(async (_html: string, _title?: string, _meta?: Record<string, string>) => {}),
);
vi.mock("@/lib/printLayout", () => ({ openPrintDocument: printDocument }));

describe("mapa de balcão sem dados de pacientes", () => {
  it("limita o documento a ofertas seguras e escapa textos cadastrados", () => {
    const document = renderWeeklyOfferMap([{professionalId:"p1",unitId:"u1",professionalName:'Profissional <img src=x onerror=alert(1)>',
      specialty:"Fonoaudiologia",date:"2026-11-16",shift:"Manhã",times:[{date:"2026-11-16",time:"10:00",count:2,singleVisit:false}],vacancies:2}],
      "2026-11-16","2026-11-21",new Map([["u1","CER II"]]));
    expect(document).toContain("10:00 (2)");
    expect(document).toContain("Profissional &lt;img");
    expect(document).not.toContain("<img src=x");
    expect(document).toContain("não reserva horários");
  });

  it("identifica o horizonte longo e permite que tabelas extensas se distribuam em páginas A4", () => {
    const rows = Array.from({length: 35}, (_, index) => ({professionalId:"p1",unitId:"u1",professionalName:"Profissional A",
      specialty:"Psicologia",date:addDaysToDateStr("2026-11-13", index),shift:"Manhã" as const,
      times:[{date:"2026-11-13",time:"09:00",count:1,singleVisit:false}],vacancies:1}));
    const document = renderWeeklyOfferMap(rows,"2026-11-13","2027-02-10",new Map([["u1","CER II"]]),90);
    expect(document).toContain("(90 dias)");
    expect(document).toContain("Unidade: CER II");
    expect(document).toContain("Profissional A · Psicologia");
    expect(document).toContain('break-inside:auto');
    expect(document).toContain('break-inside:avoid-page;page-break-inside:avoid');
    expect(document).not.toContain("Paciente");
  });

  it("envia ao layout institucional o título e o intervalo exato dos 30 dias selecionados", async () => {
    printDocument.mockClear();
    const today = todayLocalStr();
    const endDate = addDaysToDateStr(today, 29);
    const professional = { id:"p1",unitId:"u1",unitName:"CER II",name:"Profissional A",profession:"Fonoaudióloga",appointmentDurationMinutes:30 };
    const input = { today, endDate, periodDates:[], professionals:[professional], availabilities:[],appointments:[],blocks:[],externalQuotas:[],pendingSessions:[],queueDemand:[] };
    render(createElement(MapaVagasSemanalPrint, {input, professionals:[professional], periodDays:30, loadedAt:Date.now()}));
    fireEvent.click(screen.getByRole("button",{name:"Imprimir Mapa de Ofertas (30 dias)"}));
    await waitFor(() => expect(printDocument).toHaveBeenCalledOnce());
    expect(printDocument.mock.calls[0][0]).toContain(`Mapa de Ofertas do Período — ${new Date(today+"T12:00:00").toLocaleDateString("pt-BR")} a ${new Date(endDate+"T12:00:00").toLocaleDateString("pt-BR")} (30 dias)`);
    expect(printDocument.mock.calls[0][2]["Período"]).toContain("(30 dias)");
  });
});


describe("consolidação das vagas impressas", () => {
  const start = "2026-11-28", end = "2026-12-04";
  // Reproduce only the counts from the institutional sample, using fictitious professionals.
  const sample = [
    ["p1","Enfermagem", [10,10,9,10,10], "Manhã"],
    ["p2","Fisioterapia", [0,0,1,0,4], "Tarde"],
    ["p3","Fisioterapia", [0,2,0,0,1], "Manhã"],
    ["p4","Fisioterapia", [0,2,0,2,3], "Tarde"],
    ["p5","Fisioterapia", [0,0,0,2,0], "Manhã"],
    ["p6","Fonoaudiologia", [1,0,0,0,0], "Manhã"],
    ["p6","Fonoaudiologia", [0,0,0,0,2], "Tarde"],
    ["p7","Fonoaudiologia", [1,0,2,0,0], "Manhã"],
    ["p7","Fonoaudiologia", [0,0,0,0,5], "Tarde"],
    ["p8","Fonoaudiologia", [0,0,3,0,0], "Manhã"],
    ["p8","Fonoaudiologia", [1,1,0,1,0], "Tarde"],
    ["p10","Medicina", [16,0,0,0,0], "Manhã"],
    ["p10","Medicina", [0,3,0,6,0], "Tarde"],
    ["p11","Nutrição", [7,7,10,5,10], "Tarde"],
    ["p12","Serviço Social", [10,10,10,10,10], "Manhã"],
  ] as const;
  const rows: WeeklySafeOfferRow[] = sample.flatMap(([professionalId, specialty, counts, shift]) =>
    counts.flatMap((vacancies, i) => vacancies ? [{
      professionalId, unitId:"u1", professionalName:"Profissional "+professionalId, specialty,
      date:addDaysToDateStr(start,i+2), shift, vacancies,
      times:[{date:addDaysToDateStr(start,i+2),time:shift==="Manhã"?"07:30":"13:30",count:vacancies,singleVisit:false}],
    }] : []));
  rows.push({professionalId:"p9",unitId:"u1",professionalName:"Profissional p9",specialty:"Medicina",date:"2026-11-29",shift:"Manhã",vacancies:5,times:[{date:"2026-11-29",time:"08:00",count:5,singleVisit:false}]});
  it("reconcilia exatamente as 202 vagas por dia, turno, unidade e especialidade", () => {
    const summary = summarizeWeeklyOfferMap(rows,start,end);
    expect(summary.total).toBe(202);
    expect(summary.professionals).toBe(12);
    expect(summary.daysWithOffers).toBe(6);
    expect(summary.shiftTotals).toEqual({"Manhã":132,"Tarde":70,"Noite":0});
    expect(summary.daily.map(d=>d.total)).toEqual([0,5,46,35,35,36,45]);
    expect(Object.fromEntries(summary.specialties)).toEqual({"Enfermagem":49,"Fisioterapia":17,"Fonoaudiologia":17,"Medicina":30,"Nutrição":39,"Serviço Social":50});
    expect(summary.units.get("u1")).toBe(202);
  });
  it("imprime total geral, subtotais, horários e identidade no cabeçalho repetível", () => {
    const html = renderWeeklyOfferMap(rows,start,end,new Map([["u1","CER II"]]));
    expect(html).toContain('data-offer-total="202"');
    expect(html).toContain("Distribuição por dia e turno");
    expect(html).toContain("Total do profissional: <strong>49 vagas</strong>");
    expect(html).toContain("07:30 (10)");
    expect(html).toContain("Resumo por especialidade");
    expect(html).toContain("Resumo por unidade");
    expect(html).toMatch(/<thead[^>]*>[\s\S]*?Profissional p1 · Enfermagem/);
  });
  it("mantém zero como total legítimo, inclusive dias sem oferta", () => {
    const summary = summarizeWeeklyOfferMap([],start,end);
    expect(summary.total).toBe(0);
    expect(summary.daily).toHaveLength(7);
    expect(summary.daily.every(d=>d.total===0)).toBe(true);
    expect(renderWeeklyOfferMap([],start,end,new Map())).toContain('data-offer-total="0"');
  });
  it("não mistura profissionais homônimos, unidades ou turnos", () => {
    const extra = {...rows[0],unitId:"u2",professionalId:"other",shift:"Noite" as const,vacancies:3};
    const summary = summarizeWeeklyOfferMap([...rows,extra],start,end);
    expect(summary.total).toBe(205);
    expect(summary.professionals).toBe(13);
    expect(summary.units.get("u2")).toBe(3);
    expect(summary.shiftTotals.Noite).toBe(3);
  });
  it("rejeita uma oferta fora do intervalo em vez de gerar totais divergentes", () => {
    expect(()=>summarizeWeeklyOfferMap(rows,"2026-11-28","2026-11-29")).toThrow("Oferta fora do período");
  });
});
