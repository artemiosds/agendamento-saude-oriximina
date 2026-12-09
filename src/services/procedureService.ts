import { supabase } from '@/integrations/supabase/client';

// Mantém a interface usada por Tratamentos/Regulação/Prontuário
export interface ProcedimentoDB {
  uuid: string;        // Real DB primary key (UUID)
  id: string;          // identifier used in UI/Logic (codigo SIGTAP or CUSTOM-xxx or UUID)
  nome: string;
  descricao: string;
  profissao: string;   // nome da profissão (Fisioterapeuta, Psicólogo, ...)
  especialidade: string; // chave normalizada (fisioterapia, psicologia, ...)
  profissional_id: string | null;
  profissionais_ids: string[] | null;
  ativo: boolean;
  criado_em: string;
  atualizado_em: string;
  total_cids?: number;
  origem?: 'SIGTAP' | 'PERSONALIZADO';
  valor?: number | null;
}

// Mapeia chave de especialidade -> nomes da profissão usados no cadastro de funcionários
export const SIGTAP_ESPECIALIDADE_TO_PROFISSAO: Record<string, string[]> = {
  fisioterapia: ['Fisioterapeuta'],
  psicologia: ['Psicólogo', 'Psicóloga'],
  fonoaudiologia: ['Fonoaudiólogo', 'Fonoaudióloga'],
  enfermagem: ['Enfermeiro', 'Enfermeira'],
  nutricao: ['Nutricionista'],
  terapia_ocupacional: ['Terapeuta Ocupacional'],
  assistencia_social: ['Assistente Social'],
  servico_social: ['Assistente Social'],
  medico: ['Médico', 'Médica'],
  medicina: ['Médico', 'Médica'],
  odontologia: ['Odontólogo', 'Odontóloga', 'Dentista', 'Cirurgião-Dentista', 'Cirurgiã-Dentista', 'Odontologia'],
  farmacia: ['Farmacêutico', 'Farmacêutica'],
  biomedicina: ['Biomédico', 'Biomédica'],
  educacao_fisica: ['Educador Físico', 'Profissional de Educação Física'],
  podologia: ['Podólogo', 'Podóloga'],
  optometria: ['Optometrista'],
  saude_coletiva: ['Sanitarista'],
  outros: [],
};

// Lista de chaves disponíveis para cadastro manual
export const ESPECIALIDADES_DISPONIVEIS: { key: string; label: string }[] = [
  { key: 'enfermagem', label: 'Enfermagem' },
  { key: 'medicina', label: 'Medicina' },
  { key: 'odontologia', label: 'Odontologia' },
  { key: 'fisioterapia', label: 'Fisioterapia' },
  { key: 'nutricao', label: 'Nutrição' },
  { key: 'psicologia', label: 'Psicologia' },
  { key: 'terapia_ocupacional', label: 'Terapia Ocupacional' },
  { key: 'fonoaudiologia', label: 'Fonoaudiologia' },
  { key: 'servico_social', label: 'Serviço Social' },
  { key: 'farmacia', label: 'Farmácia' },
  { key: 'biomedicina', label: 'Biomedicina' },
  { key: 'educacao_fisica', label: 'Educação Física' },
  { key: 'podologia', label: 'Podologia' },
  { key: 'optometria', label: 'Optometria' },
  { key: 'saude_coletiva', label: 'Saúde Coletiva' },
  { key: 'outros', label: 'Outros' },
];

const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const PROFISSAO_TO_SIGTAP: Record<string, string> = {};
for (const [esp, profs] of Object.entries(SIGTAP_ESPECIALIDADE_TO_PROFISSAO)) {
  profs.forEach((p) => (PROFISSAO_TO_SIGTAP[normalize(p)] = esp));
  PROFISSAO_TO_SIGTAP[normalize(esp)] = esp;
}

export const profissaoToEspecialidadeSigtap = (profissao?: string | null): string | null => {
  if (!profissao) return null;
  return PROFISSAO_TO_SIGTAP[normalize(profissao)] || null;
};

let cached: ProcedimentoDB[] | null = null;
let cachedLinks: Map<string, string[]> | null = null;
let cacheTimestamp = 0;
const CACHE_TTL = 5 * 60 * 1000;

// Bounded, session-partitioned lookup cache. It stores catalog data only, never
// patient notes. The existing full-procedure cache above keeps its own TTL.
const LOOKUP_TTL = 10 * 60 * 1000;
const LOOKUP_MAX_ENTRIES = 100;
const LOOKUP_MAX_ROWS = 5000;
const lookupCache = new Map<string, { value: unknown; expires: number; rows: number }>();
const lookupPending = new Map<string, Promise<unknown>>();
let lookupRows = 0;
let lookupVersion = 0;
let lookupScope = '';
function clearLookupCache() {
  lookupCache.clear(); lookupPending.clear(); lookupRows = 0; lookupVersion++;
}
function removeLookup(key: string) {
  const entry = lookupCache.get(key);
  if (entry) lookupRows -= entry.rows;
  lookupCache.delete(key);
}
async function lookup<T>(key: string, load: () => Promise<{ value: T; cacheable: boolean }>): Promise<T> {
  // getSession uses the SDK session; no catalog/database query is required on a hit.
  // If session verification fails, bypass caching and let the normal RLS request run.
  let scope: string | null = null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (!error) scope = data.session ? `${data.session.user.id}|${data.session.access_token}` : 'anonymous';
  } catch { /* Keep the normal request outside this catch: never repeat a failed query. */ }
  if (scope === null) return (await load()).value;
  if (scope !== lookupScope) { clearLookupCache(); lookupScope = scope; }
  const version = lookupVersion;
  const now = Date.now();
  // Expired entries release memory even if a different term is searched next.
  for (const [entryKey, entry] of lookupCache) if (entry.expires <= now) removeLookup(entryKey);
  const hit = lookupCache.get(key);
  if (hit) {
    lookupCache.delete(key); lookupCache.set(key, hit); // LRU touch
    return structuredClone(hit.value) as T;
  }
  const pending = lookupPending.get(key);
  if (pending) return structuredClone(await pending) as T;
  const promise = (async () => {
    const result = await load();
    const arrays = Array.isArray(result.value) ? [result.value] : Object.values(result.value || {}).filter(Array.isArray);
    const rows = arrays.reduce((total, array) => total + array.length, 0);
    if (result.cacheable && version === lookupVersion && scope === lookupScope && rows <= LOOKUP_MAX_ROWS) {
      while (lookupCache.size >= LOOKUP_MAX_ENTRIES || lookupRows + rows > LOOKUP_MAX_ROWS) {
        const oldest = lookupCache.keys().next().value;
        if (oldest === undefined) break;
        removeLookup(oldest);
      }
      lookupCache.set(key, { value: structuredClone(result.value), expires: Date.now() + LOOKUP_TTL, rows });
      lookupRows += rows;
    }
    return result.value;
  })();
  lookupPending.set(key, promise);
  try { return structuredClone(await promise); }
  finally { if (lookupPending.get(key) === promise) lookupPending.delete(key); }
}

async function fetchAll(): Promise<{ procs: ProcedimentoDB[]; links: Map<string, string[]> }> {
  const PAGE_SIZE = 1000;
  let allSigtap: any[] = [];
  let from = 0;

  // Busca TODOS os procedimentos SIGTAP (paginado para quebrar o limite de 1000 do Supabase)
  while (true) {
    const { data, error } = await (supabase as any)
      .from('sigtap_procedimentos')
      .select('*')
      .eq('ativo', true)
      .order('especialidade')
      .order('nome')
      .range(from, from + PAGE_SIZE - 1);
    
    if (error) {
      console.error('[procedureService] Erro ao buscar sigtap_procedimentos:', error);
      break;
    }
    if (!data || data.length === 0) break;
    allSigtap.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  const [{ data: legacy }, { data: vinc }] = await Promise.all([
    (supabase as any)
      .from('procedimentos')
      .select('*')
      .eq('ativo', true),
    (supabase as any).from('procedimento_profissionais').select('procedimento_codigo, profissional_id'),
  ]);

  const links = new Map<string, string[]>();
  (vinc || []).forEach((v: any) => {
    const arr = links.get(v.procedimento_codigo) || [];
    arr.push(v.profissional_id);
    links.set(v.procedimento_codigo, arr);
  });

  const procs: ProcedimentoDB[] = (allSigtap || []).map((p: any) => {
    const profsLinkados = links.get(p.codigo) || [];
    const profissaoNome = SIGTAP_ESPECIALIDADE_TO_PROFISSAO[p.especialidade]?.[0] || p.especialidade || '';
    return {
      uuid: p.id,
      id: p.codigo,
      nome: p.nome,
      descricao: p.descricao || '',
      profissao: profissaoNome,
      especialidade: p.especialidade || '',
      profissional_id: null,
      profissionais_ids: profsLinkados,
      ativo: p.ativo,
      criado_em: p.created_at,
      atualizado_em: p.updated_at,
      total_cids: p.total_cids || 0,
      origem: (p.origem || 'SIGTAP') as 'SIGTAP' | 'PERSONALIZADO',
      valor: p.valor ?? null,
    };
  });

  // Merge legacy procedures if they are not already in sigtap
  (legacy || []).forEach((p: any) => {
    const exists = procs.some(existing => existing.id === (p.codigo_sigtap || p.id));
    if (!exists) {
      procs.push({
        uuid: p.id,
        id: p.codigo_sigtap || p.id,
        nome: p.nome,
        descricao: p.descricao || '',
        profissao: p.profissao || '',
        especialidade: p.especialidade || '',
        profissional_id: null,
        profissionais_ids: p.profissionais_ids || [],
        ativo: p.ativo,
        criado_em: p.criado_em,
        atualizado_em: p.atualizado_em,
        origem: 'PERSONALIZADO',
      });
    }
  });

  return { procs, links };
}

function mapSigtapProcedure(p: any, profissionaisIds: string[] = []): ProcedimentoDB {
  const profissaoNome = SIGTAP_ESPECIALIDADE_TO_PROFISSAO[p.especialidade]?.[0] || p.especialidade || '';
  return {
    uuid: p.id,
    id: p.codigo,
    nome: p.nome,
    descricao: p.descricao || '',
    profissao: profissaoNome,
    especialidade: p.especialidade || '',
    profissional_id: null,
    profissionais_ids: profissionaisIds,
    ativo: p.ativo ?? true,
    criado_em: p.created_at || '',
    atualizado_em: p.updated_at || '',
    total_cids: p.total_cids || 0,
    origem: (p.origem || 'SIGTAP') as 'SIGTAP' | 'PERSONALIZADO',
    valor: p.valor ?? null,
  };
}

function mapLegacyProcedure(p: any): ProcedimentoDB {
  return {
    uuid: p.id,
    id: p.codigo_sigtap || p.id,
    nome: p.nome || p.descricao || p.codigo_sigtap || p.id,
    descricao: p.descricao || '',
    profissao: p.profissao || '',
    especialidade: p.especialidade || '',
    profissional_id: null,
    profissionais_ids: p.profissionais_ids || [],
    ativo: p.ativo ?? true,
    criado_em: p.criado_em || '',
    atualizado_em: p.atualizado_em || '',
    origem: 'PERSONALIZADO',
  };
}

export const procedureService = {
  async getAll(forceRefresh = false): Promise<ProcedimentoDB[]> {
    if (!forceRefresh && cached && Date.now() - cacheTimestamp < CACHE_TTL) return cached;
    const { procs, links } = await fetchAll();
    cached = procs;
    cachedLinks = links;
    cacheTimestamp = Date.now();
    return cached;
  },

  async getActive(): Promise<ProcedimentoDB[]> {
    return (await this.getAll()).filter((p) => p.ativo);
  },

  /** Carrega somente procedimentos específicos, sem materializar o catálogo SIGTAP completo. */
  async getSpecific({ uuids = [], codes = [] }: { uuids?: string[]; codes?: string[] }): Promise<ProcedimentoDB[]> {
    const uniqueUuids = Array.from(new Set(uuids.filter(Boolean)));
    const uniqueCodes = Array.from(new Set(codes.filter(Boolean)));
    if (uniqueUuids.length === 0 && uniqueCodes.length === 0) return [];

    const sigtapByUuid = uniqueUuids.length > 0
      ? (supabase as any).from('sigtap_procedimentos').select('id,codigo,nome,descricao,especialidade,ativo,created_at,updated_at,total_cids,origem,valor').in('id', uniqueUuids)
      : Promise.resolve({ data: [], error: null });
    const sigtapByCode = uniqueCodes.length > 0
      ? (supabase as any).from('sigtap_procedimentos').select('id,codigo,nome,descricao,especialidade,ativo,created_at,updated_at,total_cids,origem,valor').in('codigo', uniqueCodes)
      : Promise.resolve({ data: [], error: null });
    const legacyByUuid = uniqueUuids.length > 0
      ? (supabase as any).from('procedimentos').select('id,codigo_sigtap,nome,descricao,profissao,especialidade,profissionais_ids,ativo,criado_em,atualizado_em').in('id', uniqueUuids)
      : Promise.resolve({ data: [], error: null });
    const legacyByCode = uniqueCodes.length > 0
      ? (supabase as any).from('procedimentos').select('id,codigo_sigtap,nome,descricao,profissao,especialidade,profissionais_ids,ativo,criado_em,atualizado_em').in('codigo_sigtap', uniqueCodes)
      : Promise.resolve({ data: [], error: null });

    const [sigtapUuidRes, sigtapCodeRes, legacyUuidRes, legacyCodeRes] = await Promise.all([
      sigtapByUuid, sigtapByCode, legacyByUuid, legacyByCode,
    ]);
    const sigtapRows = [...(sigtapUuidRes.data || []), ...(sigtapCodeRes.data || [])];
    const codesFound = Array.from(new Set(sigtapRows.map((row: any) => row.codigo).filter(Boolean)));
    const { data: links } = codesFound.length > 0
      ? await (supabase as any).from('procedimento_profissionais').select('procedimento_codigo,profissional_id').in('procedimento_codigo', codesFound)
      : { data: [] };
    const linksByCode = new Map<string, string[]>();
    (links || []).forEach((link: any) => {
      const current = linksByCode.get(link.procedimento_codigo) || [];
      current.push(link.profissional_id);
      linksByCode.set(link.procedimento_codigo, current);
    });

    const byUuid = new Map<string, ProcedimentoDB>();
    sigtapRows.forEach((row: any) => byUuid.set(row.id, mapSigtapProcedure(row, linksByCode.get(row.codigo) || [])));
    [...(legacyUuidRes.data || []), ...(legacyCodeRes.data || [])].forEach((row: any) => {
      if (!byUuid.has(row.id)) byUuid.set(row.id, mapLegacyProcedure(row));
    });
    return Array.from(byUuid.values());
  },

  /**
   * Lê configuração SIGTAP de system_config.configuracoes.config_sigtap.
   * Suporta override por unidade em config_sigtap.por_unidade[unidadeId].
   * Retorna { disponibilizarTodos: boolean } resolvido para a unidade informada.
   */
  async getSigtapConfig(unidadeId?: string | null): Promise<{ disponibilizarTodos: boolean }> {
    try {
      const { data } = await supabase
        .from('system_config')
        .select('configuracoes')
        .eq('id', 'default')
        .maybeSingle();
      const cfg = ((data?.configuracoes as any) || {}) as Record<string, any>;
      const sig = (cfg.config_sigtap || {}) as Record<string, any>;
      const porUnidade = (sig.por_unidade || {}) as Record<string, { disponibilizarTodos?: boolean }>;
      
      // POR PADRÃO, agora disponibilizamos todos para garantir acesso à base completa importada.
      // O override pode ser usado para restringir se desejado.
      if (unidadeId && porUnidade[unidadeId] && typeof porUnidade[unidadeId].disponibilizarTodos === 'boolean') {
        return { disponibilizarTodos: !!porUnidade[unidadeId].disponibilizarTodos };
      }
      
      // Se não houver config específica, o padrão agora é TRUE para acompanhar a nova arquitetura
      return { disponibilizarTodos: sig.disponibilizarTodos !== false };
    } catch {
      return { disponibilizarTodos: true };
    }
  },

  async getByProfissao(profissao: string): Promise<ProcedimentoDB[]> {
    const all = await this.getActive();
    if (!profissao) return all;
    const espKey = profissaoToEspecialidadeSigtap(profissao);
    if (!espKey) {
      const np = normalize(profissao);
      return all.filter((p) => normalize(p.profissao) === np || normalize(p.especialidade) === np);
    }
    return all.filter((p) => p.especialidade === espKey);
  },

  async getByProfissional(profissionalId: string, profissao: string): Promise<ProcedimentoDB[]> {
    const byArea = await this.getByProfissao(profissao);
    return byArea.filter((p) => {
      const linked = p.profissionais_ids || [];
      return linked.length === 0 || linked.includes(profissionalId);
    });
  },

  async getCidsForProcedure(codigo: string): Promise<{ codigo: string; descricao: string }[]> {
    const digits = codigo.replace(/\\D/g, '');
    const formatted = digits.length === 10
      ? `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`
      : '';
    const searchCodes = Array.from(new Set([codigo, digits, formatted].filter(Boolean)));
    if (searchCodes.length === 0) return [];

    return lookup(`procedure-cids:${searchCodes.slice().sort().join('|')}`, async () => {
      const { data, error } = await (supabase as any)
        .from('sigtap_procedimento_cids')
        .select('cid_codigo, cid_descricao')
        .in('procedimento_codigo', searchCodes)
        .order('cid_codigo');
      if (error) throw error;
      const seen = new Set<string>();
      const value = (data || []).reduce((acc: { codigo: string; descricao: string }[], row: any) => {
        const cid = String(row.cid_codigo || '').trim().toUpperCase();
        const descricao = String(row.cid_descricao || '').trim();
        if (!cid || seen.has(cid)) return acc;
        seen.add(cid);
        acc.push({ codigo: cid, descricao });
        return acc;
      }, []);
      return { value, cacheable: data != null };
    });
  },

  /** Busca CID-10 localmente, aceitando código com ou sem máscara. */
  async getCidByCode(value: string): Promise<{ codigo: string; descricao: string } | null> {
    const code = value.trim().toUpperCase().replace(/\\./g, '');
    if (!/^[A-Z][0-9]{2}[A-Z0-9]?$/.test(code)) return null;
    const dotted = code.length === 4 ? `${code.slice(0, 3)}.${code.slice(3)}` : code;
    const searchCodes = Array.from(new Set([code, dotted]));

    const { data, error } = await (supabase as any).from('cid10_codigos')
      .select('codigo,descricao').in('codigo', searchCodes).limit(1).maybeSingle();
    if (error) throw error;
    if (data) return { codigo: code, descricao: data.descricao || '' };

    const { data: linked, error: linkedError } = await (supabase as any)
      .from('sigtap_procedimento_cids')
      .select('cid_codigo,cid_descricao')
      .in('cid_codigo', searchCodes)
      .limit(1)
      .maybeSingle();
    if (linkedError) throw linkedError;
    return linked?.cid_codigo
      ? { codigo: code, descricao: linked.cid_descricao || '' }
      : null;
  },

  async searchCids(query: string): Promise<{ codigo: string; descricao: string }[]> {
    const q = query.trim();
    if (!q) return [];
    return lookup(`cid-search:${q}`, async () => {
    const { data, error } = await (supabase as any)
      .from('cid10_codigos')
      .select('codigo, descricao')
      .or(`codigo.ilike.%${q}%,descricao.ilike.%${q}%`)
      .limit(100);
    // Dedupe by codigo (cid10_codigos may have multiple rows per codigo for different especialidades)
    const seen = new Set<string>();
    const value = (data || []).reduce((acc: { codigo: string; descricao: string }[], r: any) => {
      if (seen.has(r.codigo)) return acc;
      seen.add(r.codigo);
      acc.push({ codigo: r.codigo, descricao: r.descricao });
      return acc;
    }, []);
    return { value, cacheable: !error && data != null };
    });
  },

  /**
   * Busca unificada (procedimentos SIGTAP + CIDs) usando RPC com índices GIN trigram.
   * Retorna até `lim` resultados por seção, ordenados por similaridade.
   */
  async searchUnified(query: string, lim = 50): Promise<{
    procedimentos: {
      codigo: string;
      nome: string;
      especialidade: string | null;
      matched_by?: 'codigo' | 'nome' | 'cid';
      cid_codigo?: string | null;
      cid_descricao?: string | null;
    }[];
    cids: { codigo: string; descricao: string }[];
  }> {
    const q = query.trim();
    if (!q) return { procedimentos: [], cids: [] };
    return lookup(`unified:${JSON.stringify([q, lim])}`, async () => {
      const { data, error } = await (supabase as any).rpc('search_sigtap_and_cid', { q, lim });
      return {
        value: error || !data ? { procedimentos: [], cids: [] } : {
          procedimentos: (data.procedimentos || []) as any,
          cids: (data.cids || []) as any,
        },
        cacheable: !error && data != null,
      };
    });
  },

  /**
   * Lista procedimentos vinculados a um CID (para sugestão automática).
   */
  async getProceduresForCid(cidCodigo: string, lim = 50): Promise<{ codigo: string; nome: string; especialidade: string | null }[]> {
    const { data, error } = await (supabase as any).rpc('get_procedures_for_cid', { p_cid: cidCodigo, lim });
    if (error || !data) return [];
    return data as any;
  },

  async createCustom(input: {
    codigo?: string;
    nome: string;
    descricao?: string;
    especialidade: string;
    valor?: number | null;
    cids?: { codigo: string; descricao: string }[];
    criadoPor?: string;
  }): Promise<{ codigo: string }> {
    const codigo = (input.codigo?.trim() || `CUSTOM-${Date.now().toString(36).toUpperCase()}`);
    const { error } = await (supabase as any).from('sigtap_procedimentos').insert({
      codigo,
      nome: input.nome.trim(),
      descricao: input.descricao || '',
      especialidade: input.especialidade,
      origem: 'PERSONALIZADO',
      valor: input.valor ?? null,
      ativo: true,
      total_cids: input.cids?.length || 0,
      criado_por: input.criadoPor || '',
    });
    if (error) throw error;

    if (input.cids && input.cids.length > 0) {
      await (supabase as any).from('sigtap_procedimento_cids').insert(
        input.cids.map((c) => ({
          procedimento_codigo: codigo,
          cid_codigo: c.codigo,
          cid_descricao: c.descricao || '',
        })),
      );
    }
    this.invalidateCache();
    return { codigo };
  },

  async updateCustom(codigo: string, patch: { nome?: string; descricao?: string; especialidade?: string; valor?: number | null; ativo?: boolean }) {
    const { error } = await (supabase as any)
      .from('sigtap_procedimentos')
      .update(patch)
      .eq('codigo', codigo)
      .eq('origem', 'PERSONALIZADO');
    if (error) throw error;
    this.invalidateCache();
  },

  async deleteCustom(codigo: string) {
    const { error } = await (supabase as any)
      .from('sigtap_procedimentos')
      .delete()
      .eq('codigo', codigo)
      .eq('origem', 'PERSONALIZADO');
    if (error) throw error;
    this.invalidateCache();
  },

  invalidateCache() {
    clearLookupCache();
    cached = null;
    cachedLinks = null;
    cacheTimestamp = 0;
  },
};
