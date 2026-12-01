export interface ProfessionalPresentationSource {
  nome?: string;
  profissao?: string;
  cargo?: string;
  cbo_codigo?: unknown;
  cbo_descricao?: unknown;
  customData?: Record<string, unknown> | null;
  custom_data?: Record<string, unknown> | null;
  tipoConselho?: string;
  numeroConselho?: string;
  ufConselho?: string;
  tipo_conselho?: string;
  numero_conselho?: string;
  uf_conselho?: string;
}
const text = (value: unknown): string => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

/** Presentation only: never changes profession, CBO or IDs used by business rules. */
export function professionalCbo(professional: ProfessionalPresentationSource) {
  const data = professional.customData || professional.custom_data || {};
  return {
    code: text(professional.cbo_codigo) || text(data.cbo_codigo),
    description: text(professional.cbo_descricao) || text(data.cbo_descricao),
  };
}
export function professionalOccupation(professional: ProfessionalPresentationSource) {
  return professionalCbo(professional).description || text(professional.profissao) || text(professional.cargo);
}
export function professionalDescription(professional: ProfessionalPresentationSource, includeCouncil = true) {
  const cbo = professionalCbo(professional);
  const registration = [
    text(professional.tipoConselho || professional.tipo_conselho),
    text(professional.numeroConselho || professional.numero_conselho),
  ].filter(Boolean).join(' ');
  const state = text(professional.ufConselho || professional.uf_conselho);
  const council = registration && state ? registration + '/' + state : registration;
  return [professionalOccupation(professional), cbo.code ? 'CBO ' + cbo.code : '', includeCouncil ? council : ''].filter(Boolean).join(' · ');
}
export function professionalLabel(professional: ProfessionalPresentationSource) {
  return [text(professional.nome), professionalDescription(professional)].filter(Boolean).join(' — ');
}
export function normalizeProfessionalSearch(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
export function professionalSearchText(professional: ProfessionalPresentationSource) {
  return [professionalLabel(professional), text(professional.profissao), text(professional.cargo)].filter(Boolean).join(' ');
}
export function professionalCommandFilter(value: string, search: string, keywords?: string[]) {
  return normalizeProfessionalSearch([value, ...(keywords || [])].join(' ')).includes(normalizeProfessionalSearch(search)) ? 1 : 0;
}
