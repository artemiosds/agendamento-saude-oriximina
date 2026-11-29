import { memo } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
const labels = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export type WeekSummaryDay = { day: number; active: boolean; error?: string; blocks: readonly { inicio: string; fim: string; vagas: number; nome: string }[] };
export default memo(function AvailabilityWeekSummary({ days, disabled, onEdit }: { days: WeekSummaryDay[]; disabled: boolean; onEdit: (day: number) => void }) {
  const renderDay = (day: number) => {
    const row = days.find(item => item.day === day);
    if (!row) return null;
    return <article key={day} className="min-w-0 rounded-lg border bg-card p-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1"><h4 className="text-sm font-semibold">{labels[day]}</h4><span className={row.active ? 'text-xs text-emerald-700 dark:text-emerald-300' : 'text-xs text-muted-foreground'}>{row.active ? 'Ativo' : 'Folga'}</span></div>
      <div className="min-h-9 text-xs text-muted-foreground">{row.active ? row.blocks.length ? row.blocks.map((block, i) => <p key={i} className="tabular-nums">{block.inicio} – {block.fim}</p>) : 'Configure os horários' : 'Sem atendimento'}</div>
      {row.active && row.blocks.length > 0 && <Badge variant="outline" title="Capacidade nominal, antes de bloqueios, cotas e agendamentos">{row.blocks.reduce((sum, block) => sum + block.vagas, 0)} vagas nominais</Badge>}
      {row.error && <p role="alert" className="text-xs text-destructive">{row.error}</p>}
      <Button type="button" variant="outline" size="sm" className="w-full h-8" disabled={disabled} aria-label={`Editar ${labels[day]}`} onClick={() => onEdit(day)}>Editar dia</Button>
    </article>;
  };
  return <section aria-label="Resumo semanal" className="space-y-2">
    <h3 className="text-sm font-semibold">Resumo semanal</h3>
    <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-5 gap-2">{[1, 2, 3, 4, 5].map(renderDay)}</div>
    <details open={days.some(row => (row.day === 0 || row.day === 6) && row.active)} className="text-sm">
      <summary className="cursor-pointer py-1 text-muted-foreground">Sábado e domingo</summary><div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">{[6, 0].map(renderDay)}</div>
    </details>
    <p className="text-[11px] text-muted-foreground">Capacidade nominal. Feriados, bloqueios, cotas e atendimentos continuam sujeitos às regras da agenda.</p>
  </section>;
});
