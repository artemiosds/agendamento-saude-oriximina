import { procedureService } from '@/services/procedureService';
export interface ProcedureCidOption { codigo: string; descricao: string }
export const normalizeProcedureCid = (code: string) => code.trim().toUpperCase().replace(/\./g, '');

/**
 * Clinical CID options are read only from the already-imported local database.
 * This path must never download or parse the monthly BPA archive.
 */
export async function loadProcedureCidOptions(code: string, _competencia: string): Promise<ProcedureCidOption[]> {
  const options = await procedureService.getCidsForProcedure(code);
  return options.filter(item => !!item.codigo?.trim());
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
export async function resolveClinicalProcedureCid(procedure: string, competencia: string, typedCode: string): Promise<ProcedureCidOption> {
  const code = normalizeProcedureCid(typedCode);
  if (!/^[A-Z][0-9]{2}[A-Z0-9]?$/.test(code)) throw new Error('Informe um código CID-10 válido, por exemplo Z000 ou Z00.0.');
  const options = await loadProcedureCidOptions(procedure, competencia);
  const matched = options.find(item => normalizeProcedureCid(item.codigo) === code);
  if (matched) return matched;
  if (options.length > 0) {
    throw new Error(`CID ${code} não relacionado a este procedimento. Selecione um dos CIDs vinculados.`);
  }
  const local = await procedureService.getCidByCode(code);
  return { codigo: code, descricao: local?.descricao || '' };
}

/** Manual entry is available only after the exact month's unrestricted relation is confirmed. */
export async function resolveManualProcedureCid(procedure: string, competencia: string, typedCode: string): Promise<ProcedureCidOption> {
  const code = normalizeProcedureCid(typedCode);
  if (!/^[A-Z][0-9]{2}[A-Z0-9]?$/.test(code)) throw new Error('Informe um código CID-10 válido, por exemplo Z000 ou Z00.0.');
  const options = await loadProcedureCidOptions(procedure, competencia);
  if (options.length > 0) throw new Error('Este procedimento possui lista restritiva. Selecione um dos CIDs relacionados.');
  const local = await procedureService.getCidByCode(code);
  return { codigo: code, descricao: local?.descricao || '' };
}
