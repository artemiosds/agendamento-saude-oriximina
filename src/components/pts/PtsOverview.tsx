import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Target, CalendarDays, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { todayLocalStr } from '@/lib/utils';
import { activePts, normalizePtsSearch, readScopedPtsMetas, reviewState, summarizePtsMetas, type OverviewMeta, type OverviewPts, type MetaSummary } from '@/lib/ptsOverview';

interface Props<T extends OverviewPts> {
  records: T[];
  patients: { id: string; nome: string }[];
  professionals: { id: string; nome: string }[];
  loading: boolean;
  children: (records: T[], summaries: Map<string, MetaSummary> | null) => React.ReactNode;
}

export default function PtsOverview<T extends OverviewPts>({ records, patients, professionals, loading, children }: Props<T>) {
  const [search, setSearch] = useState('');
  const [professional, setProfessional] = useState('all');
  const [specialty, setSpecialty] = useState('all');
  const [status, setStatus] = useState('all');
  const [review, setReview] = useState('all');
  const [goals, setGoals] = useState('all');
  const [sort, setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [metaState, setMetaState] = useState<{ records: T[]; data: OverviewMeta[]; error: boolean } | null>(null);
  const [today, setToday] = useState(todayLocalStr);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayLocalStr()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let alive = true;
    if (loading) return;
    setMetaState(null);
    readScopedPtsMetas(records.map(p => p.id), (ids, from, to) => supabase.from('pts_metas')
      .select('pts_id,status,prazo_estimado').in('pts_id', ids).order('id').range(from, to))
      .then(data => { if (alive) setMetaState({ records, data, error: false }); })
      .catch(() => { if (alive) setMetaState({ records, data: [], error: true }); });
    return () => { alive = false; };
  }, [records, loading, retry]);
  const metasReady = !loading && metaState?.records === records && !metaState.error;
  const metasError = !loading && metaState?.records === records && metaState.error;
  const summaries = useMemo(() => metasReady ? summarizePtsMetas(metaState!.data, today) : null, [metasReady, metaState, today]);
  const patientNames = useMemo(() => new Map(patients.map(p => [p.id, p.nome])), [patients]);
  const professionalNames = useMemo(() => new Map(professionals.map(p => [p.id, p.nome])), [professionals]);
  const professionalOptions = useMemo(() => [...new Set(records.map(p => p.professional_id))].sort((a,b) => (professionalNames.get(a)||a).localeCompare(professionalNames.get(b)||b, 'pt-BR')), [records, professionalNames]);
  const specialtyOptions = useMemo(() => [...new Set(records.flatMap(p => p.especialidades_envolvidas || []))].sort((a,b)=>a.localeCompare(b,'pt-BR')), [records]);
  const base = useMemo(() => {
    const q = normalizePtsSearch(search);
    return records.filter(p => (professional === 'all' || p.professional_id === professional)
      && (specialty === 'all' || p.especialidades_envolvidas?.includes(specialty))
      && (status === 'all' || (status === 'ativo' ? activePts(p) : p.status === status))
      && (!q || normalizePtsSearch(`${patientNames.get(p.patient_id) || p.patient_id} ${p.diagnostico_funcional || ''}`).includes(q)));
  }, [records, professional, specialty, status, search, patientNames]);
  const filtered = useMemo(() => base.filter(p => {
    if (review !== 'all' && reviewState(p,today) !== review) return false;
    if (goals === 'all') return true;
    if (!summaries) return false;
    const summary = summaries.get(p.id);
    if (goals === 'overdue') return activePts(p) && !!summary?.overdue;
    if (goals === 'ongoing') return !!summary?.ongoing;
    if (goals === 'achieved') return !!summary?.total && summary.achieved === summary.total;
    return !summary;
  }).sort((a,b) => sort === 'review'
    ? (activePts(a) && a.data_proxima_revisao || '9999').localeCompare(activePts(b) && b.data_proxima_revisao || '9999') || a.id.localeCompare(b.id)
    : b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)), [base, review, today, goals, summaries, sort]);
  useEffect(() => setPage(1), [search, professional, specialty, status, review, goals, sort, records]);
  const pages = Math.max(1, Math.ceil(filtered.length / 20));
  const currentPage = Math.min(page, pages);
  const cards = [
    { label: 'PTS ativos', count: base.filter(activePts).length, selected: status === 'ativo' && review === 'all' && goals === 'all', Icon: Target, action: () => { setStatus('ativo'); setReview('all'); setGoals('all'); } },
    ...([{ key: 'overdue', label: 'Revisões vencidas' }, { key: 'today', label: 'Revisar hoje' }, { key: 'week', label: 'Próximos 7 dias' }]).map(({ key, label }) => ({ label, count: base.filter(p => reviewState(p,today) === key).length, selected: review === key, Icon: key === 'overdue' ? Clock : CalendarDays, action: () => { setReview(key); setGoals('all'); setSort('review'); } })),
    { label: 'Metas com prazo vencido', count: summaries ? base.filter(p => activePts(p) && !!summaries.get(p.id)?.overdue).length : '—', selected: goals === 'overdue', Icon: Target, action: () => { setGoals('overdue'); setReview('all'); } },
  ];
  const select = (label: string, value: string, onChange: (v: string) => void, options: [string,string][], disabled = false) => <label className="flex flex-col gap-1 text-xs text-muted-foreground min-w-0"><span>{label}</span><select aria-label={label} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)} className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">{options.map(([key,text])=><option key={key} value={key}>{text}</option>)}</select></label>;
  return <section className="space-y-3" aria-label="Acompanhamento dos PTS">
    <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-5 gap-2" aria-label="Indicadores dos PTS">
      {cards.map(({label,count,selected,Icon,action},i)=><button key={label} type="button" disabled={loading || (i===4 && !metasReady)} aria-pressed={selected} onClick={action} className={`clinical-premium p-3 text-left flex items-center gap-3 disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'ring-2 ring-primary' : ''}`}><Icon className={`h-5 w-5 shrink-0 ${i===1?'text-amber-600':'text-primary'}`} aria-hidden="true"/><span><span className="block text-xs font-medium">{label}</span><strong className="block text-2xl tabular-nums">{loading?'—':count}</strong></span></button>)}
    </div>
    <p className="text-xs text-muted-foreground">Indicadores conforme busca, profissional, especialidade e situação selecionados. Revisões e prazos vencidos consideram apenas PTS ativos.</p>
    <div className="clinical-premium p-3 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs text-muted-foreground"><span>Paciente ou diagnóstico</span><div className="relative mt-1"><Search className="absolute left-3 top-3 h-4 w-4" aria-hidden="true"/><Input aria-label="Buscar paciente ou diagnóstico" placeholder="Buscar paciente ou diagnóstico..." value={search} onChange={e=>setSearch(e.target.value)} className="pl-9"/></div></label>
        {select('Profissional',professional,setProfessional,[['all','Todos'],...professionalOptions.map(id=>[id,professionalNames.get(id)||'Profissional não identificado'] as [string,string])])}
        {select('Especialidade',specialty,setSpecialty,[['all','Todas'],...specialtyOptions.map(s=>[s,s] as [string,string])])}
        {select('Situação do PTS',status,setStatus,[['all','Todas'],['ativo','Ativo'],['encerrado','Encerrado'],['alta','Alta'],['suspenso','Suspenso']])}
        {select('Revisão',review,setReview,[['all','Todas'],['overdue','Vencidas'],['today','Hoje'],['week','Próximos 7 dias'],['missing','Sem data de revisão']])}
        {select('Metas',goals,setGoals,[['all','Todas'],['overdue','Com prazo vencido'],['ongoing','Pendentes'],['achieved','Todas atingidas'],['unstructured','Sem metas estruturadas']],!metasReady)}
        {select('Ordenar por',sort,setSort,[['recent','Mais recentes'],['review','Revisões mais antigas']])}
        <Button type="button" variant="outline" className="self-end h-10" onClick={()=>{setSearch('');setProfessional('all');setSpecialty('all');setStatus('all');setReview('all');setGoals('all');setSort('recent');}}>Limpar filtros</Button>
      </div>
    </div>
    {metasError ? <div role="alert" className="text-sm text-muted-foreground flex flex-wrap items-center gap-2">Não foi possível carregar os indicadores de metas. Os PTS continuam disponíveis.<Button size="sm" variant="outline" onClick={()=>setRetry(v=>v+1)}>Tentar novamente</Button></div> : !metasReady && !loading ? <p role="status" className="text-xs text-muted-foreground">Carregando indicadores de metas…</p> : null}
    {!loading && <p role="status" className="text-sm text-muted-foreground">{goals!=='all'&&!metasReady ? 'Aguardando indicadores de metas para aplicar o filtro.' : `${filtered.length} PTS encontrado(s)`}</p>}
    {children(loading || (goals!=='all'&&!metasReady) ? [] : filtered.slice((currentPage-1)*20,currentPage*20), summaries)}
    {!loading && filtered.length>0 && <nav aria-label="Paginação dos PTS" className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>Mostrando {(currentPage-1)*20+1}–{Math.min(currentPage*20,filtered.length)} de {filtered.length} • Página {currentPage} de {pages}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Anterior</Button><Button variant="outline" size="sm" disabled={currentPage===pages} onClick={()=>setPage(currentPage+1)}>Próxima</Button></div></nav>}
  </section>;
}

export function PtsGoalSummary({ pts, summary, ready }: { pts: OverviewPts; summary?: MetaSummary; ready: boolean }) {
  if (!ready) return <p className="text-xs text-muted-foreground mt-1">Indicadores de metas indisponíveis no momento</p>;
  if (!summary) return <p className="text-xs text-muted-foreground mt-1">{[pts.metas_curto_prazo,pts.metas_medio_prazo,pts.metas_longo_prazo].some(v=>v?.trim()) ? 'Metas em texto livre' : 'Sem metas estruturadas'}</p>;
  if (!summary.total) return <p className="text-xs text-muted-foreground mt-1">Metas suspensas ou canceladas</p>;
  return <div className="mt-2 space-y-1 max-w-xs"><p className="text-xs font-medium">{summary.achieved} de {summary.total} metas atingidas</p><div role="progressbar" aria-label="Metas atingidas" aria-valuenow={summary.achieved} aria-valuemin={0} aria-valuemax={summary.total} className="h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-emerald-600" style={{width:`${summary.achieved/summary.total*100}%`}}/></div>{activePts(pts)&&summary.overdue>0&&<p className="text-xs text-amber-700 dark:text-amber-300">{summary.overdue} meta(s) com prazo vencido</p>}</div>;
}
