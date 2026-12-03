import { addDays, format } from 'date-fns';

export interface OverviewPts {
  id: string;
  patient_id: string;
  professional_id: string;
  status: string;
  diagnostico_funcional: string;
  created_at: string;
  especialidades_envolvidas: string[];
  data_proxima_revisao?: string;
  metas_curto_prazo?: string;
  metas_medio_prazo?: string;
  metas_longo_prazo?: string;
}
export interface OverviewMeta { pts_id: string; status: string | null; prazo_estimado: string | null }
export interface MetaSummary { total: number; achieved: number; overdue: number; ongoing: number }
export const activePts = (p: OverviewPts) => !p.status || p.status === 'ativo';
export const reviewState = (p: OverviewPts, today: string) => {
  if (!activePts(p)) return 'inactive';
  const date = p.data_proxima_revisao;
  if (!date) return 'missing';
  if (date < today) return 'overdue';
  if (date === today) return 'today';
  const limit = format(addDays(new Date(`${today}T12:00:00`), 7), 'yyyy-MM-dd');
  return date <= limit ? 'week' : 'later';
};
export const normalizePtsSearch = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function summarizePtsMetas(metas: OverviewMeta[], today: string) {
  const summaries = new Map<string, MetaSummary>();
  for (const meta of metas) {
    const summary = summaries.get(meta.pts_id) || { total: 0, achieved: 0, overdue: 0, ongoing: 0 };
    // Suspended/cancelled goals do not contribute to the progress denominator or overdue count.
    if (meta.status !== 'Suspensa' && meta.status !== 'Cancelada') {
      summary.total += 1;
      if (meta.status === 'Atingida') summary.achieved += 1;
      else {
        summary.ongoing += 1;
        if (meta.prazo_estimado && meta.prazo_estimado < today) summary.overdue += 1;
      }
    }
    summaries.set(meta.pts_id, summary);
  }
  return summaries;
}

// Use deterministic ordering in the supplied query. Never expose a partial result on error.
export async function readAllPtsPages<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from, from + 999);
    if (error) throw error;
    all.push(...(data || []));
    if (!data || data.length < 1000) return all;
  }
}

export async function readScopedPtsMetas(ids: string[], query: (ids: string[], from: number, to: number) => PromiseLike<{ data: OverviewMeta[] | null; error: unknown }>) {
  const result: OverviewMeta[] = [];
  // Bounded ID batches avoid giant URLs and a request per patient.
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    result.push(...await readAllPtsPages((from, to) => query(batch, from, to)));
  }
  return result;
}
