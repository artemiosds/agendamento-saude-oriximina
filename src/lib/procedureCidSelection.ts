import { procedureService } from '@/services/procedureService';

export interface ProcedureCidOption { codigo: string; descricao: string }
export const normalizeProcedureCid = (code: string) => code.trim().toUpperCase().replace(/\./g, '');

/** Clinical CID membership comes from the imported database, independent of billing month. */
export function loadProcedureCidOptions(code: string, _competencia: string): Promise<ProcedureCidOption[]> {
  return procedureService.getCidsForProcedure(code);
}

/** Never mutate the source record when repeating an old procedure. */
export function partitionProcedureCids(selected: string[], options: ProcedureCidOption[]) {
  const allowed = new Set(options.map(item => normalizeProcedureCid(item.codigo)));
  const accepted: string[] = [];
  const rejected: string[] = [];
  for (const value of selected) {
    const code = normalizeProcedureCid(value);
    // An empty local relation is not a restriction (same rule as BPA validation).
    const target = !allowed.size || allowed.has(code) ? accepted : rejected;
    if (!target.includes(code)) target.push(code);
  }
  return { accepted, rejected };
}

/** Copies only the caller's history. No writes, no mutation of the source and
 * no inference of billing compatibility when the local lookup fails. */
export async function copyPreviousProcedureCids(id: string, cids: string[], competencia: string) {
  try {
    return { id, ...partitionProcedureCids(cids, await loadProcedureCidOptions(id, competencia)), compatibilityPending: false };
  } catch (error) {
    console.warn('[SIGTAP] Leitura dos CIDs anteriores:', error);
    return { id, accepted: [...cids], rejected: [], compatibilityPending: true };
  }
}

/** The clinical list is enforced when available. Manual diagnoses may be
 * recorded even when the imported dictionary lacks a description. */
export async function resolveClinicalProcedureCid(procedure: string, competencia: string, typedCode: string): Promise<ProcedureCidOption> {
  const code = normalizeProcedureCid(typedCode);
  if (!/^[A-Z][0-9]{2}[A-Z0-9]?$/.test(code)) throw new Error('Informe um código CID-10 válido, por exemplo Z000 ou Z00.0.');

  const options = await loadProcedureCidOptions(procedure, competencia).catch(error => {
    console.warn('[SIGTAP] Leitura dos vínculos CID:', error);
    return [];
  });
  if (options.length) {
    const cid = options.find(item => item.codigo === code);
    if (!cid) throw new Error(`CID ${code} não relacionado a este procedimento. Selecione um dos CIDs vinculados.`);
    return cid;
  }

  const localCid = await procedureService.getCidByCode(code).catch(error => {
    console.warn('[SIGTAP] Leitura da descrição do CID:', error);
    return null;
  });
  return localCid || { codigo: code, descricao: '' };
}
