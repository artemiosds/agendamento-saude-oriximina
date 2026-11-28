import type { WeeklySafeOfferRow } from "@/lib/treatmentCapacityPlanning";

const escapeHtml = (value: string) => String(value).replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] || character);
export const shortDate = (date: string) => new Date(date + "T12:00:00").toLocaleDateString("pt-BR");
const weekdayDate = (date: string) => new Date(date + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
const shifts = ["Manhã", "Tarde", "Noite"] as const;
type Shift = typeof shifts[number];
type ShiftTotals = Record<Shift, number>;
const emptyShifts = (): ShiftTotals => ({ "Manhã": 0, "Tarde": 0, "Noite": 0 });
const sumShifts = (counts: ShiftTotals) => shifts.reduce((sum, shift) => sum + counts[shift], 0);
const sumRows = (rows: readonly WeeklySafeOfferRow[]) => rows.reduce((sum, row) => sum + row.vacancies, 0);
const formatCount = (n: number) => n.toLocaleString("pt-BR");
const increment = (map: Map<string, number>, key: string, n: number) => map.set(key, (map.get(key) || 0) + n);

function periodDates(startDate: string, endDate: string) {
  const dates: string[] = [];
  const cursor = new Date(startDate + "T12:00:00Z");
  const end = new Date(endDate + "T12:00:00Z");
  while (cursor <= end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

/** Read-only aggregation of exactly the same rows printed below. No new capacity calculation. */
export function summarizeWeeklyOfferMap(rows: readonly WeeklySafeOfferRow[], startDate: string, endDate: string) {
  const daily = new Map(periodDates(startDate, endDate).map(date => [date, emptyShifts()] as const));
  const shiftTotals = emptyShifts();
  const units = new Map<string, number>();
  const specialties = new Map<string, number>();
  const professionals = new Set<string>();
  for (const row of rows) {
    const day = daily.get(row.date);
    if (!day) throw new Error("Oferta fora do período do relatório.");
    day[row.shift] += row.vacancies;
    shiftTotals[row.shift] += row.vacancies;
    increment(units, row.unitId, row.vacancies);
    increment(specialties, row.specialty, row.vacancies);
    if (row.vacancies > 0) professionals.add(row.professionalId);
  }
  return {
    total: sumRows(rows), shiftTotals, units, specialties, professionals: professionals.size,
    daily: [...daily].map(([date, counts]) => ({ date, counts, total: sumShifts(counts) })),
    daysWithOffers: [...daily.values()].filter(counts => sumShifts(counts) > 0).length,
  };
}

const rowStyle = 'break-inside:avoid-page;page-break-inside:avoid';
const headStyle = 'display:table-header-group';
const tableStyle = 'width:100%;border-collapse:collapse;font-size:10pt;line-height:1.2;table-layout:fixed;break-inside:auto';
const cell = (value: number) => `<td style="text-align:right;font-variant-numeric:tabular-nums;padding:3px 6px">${formatCount(value)}</td>`;
const sectionTitle = (value: string) => `<h2 style="font-size:12pt;color:#17465d;margin:10px 0 4px;break-after:avoid-page">${escapeHtml(value)}</h2>`;

function renderCounts(title: string, entries: [string, number][], total: number) {
  return `${sectionTitle(title)}
    <table style="${tableStyle}"><colgroup><col style="width:80%"><col style="width:20%"></colgroup>
      <thead style="${headStyle}"><tr><th scope="col">Descrição</th><th scope="col" style="text-align:right">Vagas</th></tr></thead>
      <tbody>${entries.map(([name, count]) => `<tr style="${rowStyle}"><td style="padding:3px 6px">${escapeHtml(name)}</td>${cell(count)}</tr>`).join("")}
      <tr style="${rowStyle};font-weight:bold;background:#edf4f3"><td style="padding:3px 6px">Total geral</td>${cell(total)}</tr></tbody>
    </table>`;
}

export function renderWeeklyOfferMap(rows: WeeklySafeOfferRow[], startDate: string, endDate: string, unitNames: Map<string, string>, periodDays = 7) {
  const summary = summarizeWeeklyOfferMap(rows, startDate, endDate);
  const groups = new Map<string, WeeklySafeOfferRow[]>();
  for (const row of rows) {
    const unitRows = groups.get(row.unitId);
    if (unitRows) unitRows.push(row);
    else groups.set(row.unitId, [row]);
  }
  const sections = [...groups].map(([unitId, offers]) => {
    const unitName = unitNames.get(unitId) || unitId;
    const byProfessional = new Map<string, WeeklySafeOfferRow[]>();
    for (const row of offers) {
      const professionalRows = byProfessional.get(row.professionalId) || [];
      professionalRows.push(row);
      byProfessional.set(row.professionalId, professionalRows);
    }
    return `
    <section style="margin:12px 0;break-inside:auto">
      ${sectionTitle("Unidade: " + unitName + " — " + formatCount(sumRows(offers)) + " vagas")}
      ${[...byProfessional].map(([, professionalRows]) => `<div style="margin:9px 0;break-inside:auto">
          <table style="${tableStyle}">
            <colgroup><col style="width:28%"><col style="width:17%"><col style="width:40%"><col style="width:15%"></colgroup>
            <thead style="${headStyle}">
              <tr><th colspan="4" style="text-align:left;background:#e9f1f5;padding:5px 6px;color:#17465d">
                ${escapeHtml(professionalRows[0].professionalName)} · ${escapeHtml(professionalRows[0].specialty)}
                <span style="display:block;font-size:9pt;font-weight:normal">${escapeHtml(unitName)} · Total do profissional: <strong>${formatCount(sumRows(professionalRows))} vagas</strong></span>
              </th></tr>
              <tr><th scope="col">Dia</th><th scope="col">Turno</th><th scope="col">Horários livres seguros</th><th scope="col" style="text-align:right">Vagas</th></tr>
            </thead>
            <tbody>${professionalRows.map(row => `<tr style="${rowStyle}">
              <td style="padding:3px 6px;hyphens:none">${escapeHtml(weekdayDate(row.date))}</td><td style="padding:3px 6px">${escapeHtml(row.shift)}</td>
              <td style="padding:3px 6px">${row.times.map(slot => `${escapeHtml(slot.time)}${slot.count > 1 ? ` (${slot.count})` : ""}`).join(", ")}</td>
              ${cell(row.vacancies)}
            </tr>`).join("")}</tbody>
          </table>
        </div>`).join("")}
    </section>`;
  }).join("");
  const unitEntries: [string, number][] = [...summary.units].map(([id, count]) => [unitNames.get(id) || id, count]);
  const specialtyEntries = [...summary.specialties].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  const dailyRows = summary.daily.map(({date, counts, total}) => `<tr style="${rowStyle}"><td style="padding:3px 6px;hyphens:none">${escapeHtml(weekdayDate(date))}</td>${shifts.map(shift => cell(counts[shift])).join("")}<td style="text-align:right;font-weight:bold;padding:3px 6px">${formatCount(total)}</td></tr>`).join("");
  return `<p style="font-size:10pt;margin-bottom:6px">Período: ${escapeHtml(shortDate(startDate))} a ${escapeHtml(shortDate(endDate))}${periodDays === 7 ? " (semana)" : ` (${periodDays} dias)`}</p>
    <div style="border:1px solid #91b7ae;border-left:4px solid #087f5b;padding:9px;text-align:center;background:#f1f8f6;break-inside:avoid-page;page-break-inside:avoid">
      <div style="font-size:11pt;font-weight:bold;color:#17465d">Vagas pontuais disponíveis</div>
      <div style="font-size:29pt;line-height:1.15;font-weight:bold;color:#087f5b" data-offer-total="${summary.total}">${formatCount(summary.total)}</div>
      <div style="font-size:9pt">Próximos ${periodDays} dias, após proteger sessões datadas. Não equivale à capacidade de novos ciclos.</div>
      <div style="font-size:9pt;margin-top:4px">${formatCount(summary.professionals)} profissionais com vagas · ${formatCount(summary.specialties.size)} áreas profissionais · ${formatCount(summary.daysWithOffers)} dias com ofertas</div>
      <div style="font-size:10pt;margin-top:5px;font-weight:bold">${shifts.map(shift => escapeHtml(shift) + ": " + formatCount(summary.shiftTotals[shift])).join(" &nbsp; | &nbsp; ")}</div>
    </div>
    ${periodDays > 30 ? '<p style="font-size:9pt;margin:5px 0">O mapa abrange todo o período selecionado. A busca operacional da Agenda continua limitada aos primeiros 30 dias.</p>' : ''}
    ${rows.length ? renderCounts("Resumo por unidade", unitEntries, summary.total) + renderCounts("Resumo por especialidade", specialtyEntries, summary.total) : ''}
    ${sectionTitle("Distribuição por dia e turno")}
    <table style="${tableStyle}"><colgroup><col style="width:36%"><col style="width:16%"><col style="width:16%"><col style="width:16%"><col style="width:16%"></colgroup>
      <thead style="${headStyle}"><tr><th scope="col">Dia</th>${shifts.map(shift => `<th scope="col" style="text-align:right">${shift}</th>`).join("")}<th scope="col" style="text-align:right">Total</th></tr></thead>
      <tbody>${dailyRows}<tr style="${rowStyle};font-weight:bold;background:#edf4f3"><td style="padding:3px 6px">Total geral</td>${shifts.map(shift => cell(summary.shiftTotals[shift])).join("")}${cell(summary.total)}</tr></tbody>
    </table>
    ${sections ? sectionTitle("Detalhamento por profissional") + sections : '<p style="margin-top:10px">Nenhuma vaga segura confirmável para novos pacientes no período e nos filtros selecionados.</p>'}
    <p style="font-size:9pt;margin-top:12px">Horários calculados com proteção dos ciclos contínuos em andamento. Vagas sujeitas a preenchimento pela regulação oficial. Este mapa não reserva horários; confirme a disponibilidade na Agenda antes de agendar.</p>`;
}
