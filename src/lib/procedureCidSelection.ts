import { loadBpaSigtapCatalog, getCompetenciaReferenciaCatalogo, getCidFromBpaCatalog } from './bpaSigtapCatalog';
import { procedureService } from '@/services/procedureService';

export interface ProcedureCidOption { codigo: string; descricao: string }
export const normalizeProcedureCid = (code: string) => code.trim().toUpperCase().replace(/\./g, '');

class ProcedureCidCatalogUnavailableError extends Error {}

// Clinical editing must not wait indefinitely for a shared catalog download.
// The download continues for subsequent actions; billing uses the full loader.
async function clinicalLookup<T>(pending: Promise<T>, timeoutMs = 2500): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ProcedureCidCatalogUnavailableError('Consulta SIGTAP demorando. Compatibilidade pendente; os CIDs registrados foram preservados.')), timeoutMs);
    })]);
  } finally { clearTimeout(timer!); }
}

/**
 * Local descriptions are labels only. Membership comes from the billing month's
 * catalog or, when DATASUS has not published it yet, the most recent earlier one
 * (SIGTAP delay must never block clinical registration).
 */
export async function loadProcedureCidOptions(code: string, competencia: string): Promise<ProcedureCidOption[]> {
  let catalog: Awaited<ReturnType<typeof loadBpaSigtapCatalog>>;
  try { catalog = await clinicalLookup(loadBpaSigtapCatalog(competencia)); }
  catch (error) { throw new ProcedureCidCatalogUnavailableError(error instanceof Error ? error.message : 'Catálogo SIGTAP indisponível.'); }
  const reference = getCompetenciaReferenciaCatalogo(catalog) || competencia;
  if (reference > competencia) throw new Error(`Catálogo SIGTAP recebido (${reference}) é posterior à competência ${competencia}.`);
  const procedure = catalog.get(code);
  if (!procedure) throw new Error(`Procedimento ${code} não encontrado no SIGTAP ${reference}.`);
  // Descriptions are optional labels, never a source of official membership.
  const descriptions: ProcedureCidOption[] = await clinicalLookup(procedureService.getCidsForProcedure(code), 500).catch(() => []);
  const labels = new Map(descriptions.map(item => [normalizeProcedureCid(item.codigo), item.descricao] as const));
  return [...procedure.cids].sort().map(codigo => ({ codigo, descricao: labels.get(codigo) || '' }));
}

/** Never mutate the source record when repeating an old procedure. */
export function partitionProcedureCids(selected: string[], options: ProcedureCidOption[]) {
  const allowed = new Set(options.map(item => normalizeProcedureCid(item.codigo)));
  const accepted: string[] = [];
  const rejected: string[] = [];
  for (const value of selected) {
    const code = normalizeProcedureCid(value);
    // An empty official relation is not a restriction (same rule as BPA validation).
    const target = !allowed.size || allowed.has(code) ? accepted : rejected;
    if (!target.includes(code)) target.push(code);
  }
  return { accepted, rejected };
}

/** Copies only the caller's history. No writes, no mutation of the source and
 * no inference of billing compatibility when the external lookup fails. */
export async function copyPreviousProcedureCids(id: string, cids: string[], competencia: string) {
  if (!/^\d{10}$/.test(id)) return { id, accepted: [...cids], rejected: [], compatibilityPending: false };
  try {
    return { id, ...partitionProcedureCids(cids, await loadProcedureCidOptions(id, competencia)), compatibilityPending: false };
  } catch {
    return { id, accepted: [...cids], rejected: [], compatibilityPending: true };
  }
}

/** Clinical-only fallback. An available restrictive relation is still enforced;
 * an outage permits a syntactically valid clinical CID pending later review.
 * This helper is deliberately not used by BPA export/validation. */
export async function resolveClinicalProcedureCid(procedure: string, competencia: string, typedCode: string): Promise<ProcedureCidOption & { compatibilityPending?: boolean }> {
  const code = normalizeProcedureCid(typedCode);
  if (!/^[A-Z][0-9]{2}[A-Z0-9]?$/.test(code)) throw new Error('Informe um código CID-10 válido, por exemplo Z000 ou Z00.0.');
  let options: ProcedureCidOption[];
  try { options = await loadProcedureCidOptions(procedure, competencia); }
  catch (error) {
    if (!(error instanceof ProcedureCidCatalogUnavailableError)) throw error;
    const local = await clinicalLookup(procedureService.getCidByCode(code), 500).catch(() => null);
    return { codigo: code, descricao: local?.descricao || '', compatibilityPending: true };
  }
  if (!options.length) return resolveManualProcedureCid(procedure, competencia, code);
  const cid = options.find(item => item.codigo === code);
  if (!cid) throw new Error(`CID ${code} não relacionado ao procedimento. Selecione um dos CIDs vinculados.`);
  return cid;
}

/** Manual entry is available only after the exact month's unrestricted relation is confirmed. */
export async function resolveManualProcedureCid(procedure: string, competencia: string, typedCode: string): Promise<ProcedureCidOption> {
  const options = await loadProcedureCidOptions(procedure, competencia);
  if (options.length) throw new Error('Este procedimento possui lista restritiva. Selecione um dos CIDs relacionados.');
  const code = normalizeProcedureCid(typedCode);
  if (!/^[A-Z][0-9]{2}[A-Z0-9]?$/.test(code)) throw new Error('Informe um código CID-10 válido, por exemplo Z000 ou Z00.0.');
  const localCid = await procedureService.getCidByCode(code);
  // The local table may contain only a subset; absence there is not an invalid CID.
  const cid = localCid || getCidFromBpaCatalog(await loadBpaSigtapCatalog(competencia), code);
  if (!cid) throw new Error(`CID ${code} não encontrado no catálogo CID-10. Confira o código.`);
  return cid;
}
