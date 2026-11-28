import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { eligibleEvaluationRequests, classifyTreatmentCapacitySpecialty, type CapacityProfessionalInput } from "@/lib/treatmentCapacityAnalytics";
import { planInitialEvaluations, type CapacityPlanningInput } from "@/lib/treatmentCapacityPlanning";
import { strictSpecialtyOf, type ManualAvailabilityScope } from "@/lib/localizarVagas";
import { addDaysToDateStr, formatDateBR, nowMinutesInBrazil } from "@/lib/utils";

interface Props {
  input: CapacityPlanningInput;
  period: number;
  professionals: CapacityProfessionalInput[];
  queueAvailable: boolean;
  canSchedule: boolean;
}

const riskColor = { "Capacidade segura": "text-emerald-700", "Atenção": "text-amber-700", "Esgotado": "text-red-700", "Sem grade": "text-muted-foreground" };

export default function RegulationCockpit({ input, period, professionals, queueAvailable, canSchedule }: Props) {
  const navigate = useNavigate();
  const horizon = period;
  const agendaHorizon = Math.min(30, period);
  const rows = useMemo(() => professionals.flatMap(p => {
    const specialty = strictSpecialtyOf(p.profession) || classifyTreatmentCapacitySpecialty(p.profession);
    if (!specialty) return [];
    const professional = input.professionals.find(x=>x.id===p.id && x.unitId===p.unitId);
    if (!professional) return [];
    const plan = planInitialEvaluations(input, professional, horizon, nowMinutesInBrazil());
    const candidates = eligibleEvaluationRequests(input.queueDemand, professional, input.today);
    const totals = plan;
    return [{ professional, specialty, plan, totals, candidates }];
  }), [input, professionals, horizon, period]);
  const firstWeek = Array.from({ length:7 }, (_,i)=>addDaysToDateStr(input.today,i));
  const slots = rows.reduce((n,r)=>n+r.plan.count,0);
  const demand = new Set(rows.flatMap(r=>r.candidates.map(c=>c.patientId))).size;
  const regulatedRows = rows.some(r=>r.specialty === "Fisioterapia" || r.specialty === "Fonoaudiologia");
  const operational = rows.reduce((n,r)=>n+r.totals.configured,0);
  const committed = rows.reduce((n,r)=>n+r.totals.occupied+r.totals.datedProjected,0);
  const undated = rows.reduce((n,r)=>n+r.plan.undated,0);
  const cards = [
    ["Vagas pontuais disponíveis", slots, `Próximos ${horizon} dias, após proteger sessões datadas. Não equivalem a novos ciclos.`],
    ["Sessões aguardando marcação", rows.reduce((n,r)=>n+r.plan.pending,0), "Ciclos em andamento, sem agendamento vinculado."],
    ["Pacientes aptos na fila (Fisio/Fono)", !regulatedRows ? "Não apurado" : queueAvailable ? demand : "Indisponível", "Pacientes distintos com destino e CBO compatíveis; outras áreas exigem conferência."],
    ["Ocupação da grade regular", operational ? Math.round(100*committed/operational) + "%" : "Sem capacidade", `Agendamentos internos e sessões previstas na janela de ${period} dias sobre ${operational} vagas cadastradas. Não inclui ${undated} pendência(s) sem data vigente.`],
  ];
  return <section aria-label="Cockpit de regulação" className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">Visão geral · regulação e mapa de vagas</h3><p className="text-xs text-muted-foreground">Disponibilidade pontual no período de {horizon} dias; use o planejamento para estimar novos ciclos completos.</p></div><Badge variant="outline">{rows.length} vínculo(s) no filtro</Badge></div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([label,value,note])=><div key={label} className="rounded-lg border bg-card p-3">
      <p className="text-sm">{label}</p><p className="my-1 text-2xl font-semibold">{value}</p><p className="text-xs text-muted-foreground">{note}</p>
    </div>)}</div>
    <p className="text-xs text-muted-foreground">Pendências sem data vigente permanecem no estoque e exigem planejamento, mas não bloqueiam toda a semana. Horários de sessões ainda sem hora definida são uma distribuição conservadora por data; a oferta é revalidada na Agenda. A fila apta confirmada cobre Fisioterapia e Fonoaudiologia.</p>
    {!rows.length && <p className="text-sm">Nenhum profissional no filtro atual.</p>}
    {rows.map(({professional:p, specialty, plan, candidates})=>{
      const key = p.id + "|" + p.unitId;
      const orphan = plan.offers.find(s=>s.singleVisit);
      const offersByDate = new Map<string, typeof plan.offers>();
      for (const offer of plan.offers) {
        const dateOffers = offersByDate.get(offer.date);
        if (dateOffers) dateOffers.push(offer);
        else offersByDate.set(offer.date, [offer]);
      }
      return <details key={key} open={rows.length===1?true:undefined} className="space-y-3 rounded-lg border bg-card p-3">
        <summary className="cursor-pointer"><span className="inline-flex flex-wrap items-baseline gap-x-3 gap-y-1"><span className="font-semibold">{p.name}</span><span className="text-xs text-muted-foreground">{specialty} · {p.unitName || p.unitId}</span><span className="text-sm font-semibold tabular-nums">{plan.count} vagas pontuais</span><strong className={"text-xs "+riskColor[plan.risk]}>{plan.risk}</strong></span></summary>
        <p className="text-sm">{plan.count > 0 ? `${plan.count} vaga(s) disponível(is) após proteger sessões datadas` : "Nenhuma vaga confirmável para avaliação"} · {plan.datedProjected} pendência(s) datada(s) no horizonte{plan.undated > 0 && ` · ${plan.undated} sem data vigente`}{plan.review && " · Revisar pendências ou grade"}</p>
        {plan.count > 0 && <p className="text-sm text-muted-foreground">{p.name} ({specialty}) possui {plan.count} vaga(s) pontual(is) nos próximos {horizon} dias. {specialty !== "Fisioterapia" && specialty !== "Fonoaudiologia" ? "A elegibilidade da fila para esta área exige conferência." : queueAvailable ? `${candidates.length} paciente(s) apto(s) na mesma unidade e com CBO compatível.` : "A fila não está disponível para conferência."} {plan.offers.slice(0,2).map(offer=>`${formatDateBR(offer.date)} às ${offer.time}`).join(" e ")}.</p>}
        {horizon <= 7 ? (
          <div className="grid grid-cols-4 gap-1 sm:grid-cols-7" aria-label="Próximos sete dias por turno">{firstWeek.map(date=>{
            const daySlots = offersByDate.get(date) || [];
            const turns = ["Manhã","Tarde","Noite"].map((label,i)=>({label, n:daySlots.filter(s=> (s.time < "12:00" ? 0 : s.time < "18:00" ? 1 : 2) === i).reduce((n,s)=>n+s.count,0)}));
            return <div key={date} className="rounded bg-muted/60 p-2 text-xs"><strong>{new Date(date+"T12:00:00").toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit",month:"2-digit"})}</strong>
              {turns.filter(t=>t.n || t.label !== "Noite").map(t=><p key={t.label}>{t.label} {t.n}</p>)}</div>;
          })}</div>
        ) : (
          <div aria-label={`Datas com vagas nos próximos ${horizon} dias`} className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-2">
            {[...offersByDate.keys()].sort().map(date=>{
              const daySlots = offersByDate.get(date) || [];
              const turns = ["Manhã","Tarde","Noite"].map(label=>({ label, count: daySlots.filter(slot => (slot.time < "12:00" ? "Manhã" : slot.time < "18:00" ? "Tarde" : "Noite") === label).reduce((total,slot)=>total+slot.count,0) })).filter(turn=>turn.count>0);
              return <div key={date} className="flex flex-wrap items-center gap-2 rounded bg-muted/60 p-2 text-xs">
                <strong className="min-w-20">{new Date(date+"T12:00:00").toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit",month:"2-digit"})}</strong>
                {turns.map(turn=><Badge key={turn.label} variant="secondary">{turn.label}: {turn.count} vaga(s)</Badge>)}
              </div>;
            })}
            {!plan.offers.length && <p className="text-xs text-muted-foreground">Nenhuma data com vaga segura nesta janela.</p>}
          </div>
        )}
        {orphan && <p className="rounded border border-sky-300 bg-sky-50 p-2 text-sm text-sky-950">Ideal para avaliação inicial ou encaixe único · {formatDateBR(orphan.date)} às {orphan.time}. Mesmo horário indisponível nas três semanas seguintes.</p>}
        {canSchedule && strictSpecialtyOf(p.profession) === specialty && <div className="flex flex-wrap items-end gap-2">
          <Button type="button" size="sm" variant="outline" disabled={!plan.offers.some(s=>s.date<=addDaysToDateStr(input.today,agendaHorizon-1))} onClick={()=>{
            const scope = {professionalId:p.id,unitId:p.unitId,specialty,days:agendaHorizon as 7 | 15 | 30};
            if ((specialty === "Fisioterapia" || specialty === "Fonoaudiologia") && queueAvailable && candidates.length > 0) {
              navigate("/painel/agenda",{state:{regulation:{...scope,candidates:candidates.map(c=>({id:c.id,name:c.patientName || "Paciente",requestDate:c.requestDate || null}))}}});
            } else {
              const manualAvailability: ManualAvailabilityScope = {...scope,candidates:[],queueReadUnavailable:!queueAvailable && (specialty === "Fisioterapia" || specialty === "Fonoaudiologia")};
              navigate("/painel/agenda",{state:{manualAvailability}});
            }
          }}>
            Localizar vagas e agendar</Button>{horizon>30&&<p className="text-xs text-muted-foreground">Mapa: {horizon} dias. Busca operacional na Agenda: primeiros 30 dias, conforme limite atual.</p>}
        </div>}
      </details>;
    })}
  </section>;
}
