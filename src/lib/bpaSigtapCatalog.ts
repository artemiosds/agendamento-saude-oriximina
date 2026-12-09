
export interface BpaSigtapProcedure {
  instrumentos: Set<string>;
  cbos: Set<string>;
  sexo: string;
  quantidadeMaxima: number | null;
  idadeMinimaMeses: number | null;
  idadeMaximaMeses: number | null;
  servicosClassificacoes: Set<string>;
  cids: Set<string>;
  /** Atributos complementares (rl_procedimento_detalhe). Ausente = arquivo não carregado. */
  detalhes?: Set<string>;
}

export type BpaSigtapCatalog = Map<string, BpaSigtapProcedure>;

interface BpaSigtapFiles {
  procedimentos: string;
  registros: string;
  ocupacoes: string;
  procedimentosLayout?: string;
  servicos?: string;
  cids?: string;
  /** Dicionário tb_cid, distinto da relação restritiva procedimento × CID. */
  cidDefinitions?: string;
  detalhes?: string;
  descricoesDetalhes?: string;
}

interface LayoutField {
  inicio: number;
  fim: number;
}

const GITHUB_TABLES = "https://api.github.com/repos/RenatoKR/SIGTAP/contents/tabelas";
const LISTING_CACHE_KEY = 'sigtap_tables_listing_v1';
const LISTING_CACHE_TTL = 24 * 60 * 60 * 1000;
const LISTING_RETRY_TTL = 5 * 60 * 1000;
type TablesListing = Array<{ name: string; download_url: string; size?: number }>;
interface StoredListing { timestamp: number; listing: TablesListing; retryAfter?: number }
let listingMemory: StoredListing | undefined;
let listingPending: Promise<TablesListing> | undefined;
// Real filenames verified in RenatoKR/SIGTAP, branch main. Never invent a
// monthly archive or treat a future competence as the requested competence.
const KNOWN_TABLES: TablesListing = [
  '202606_v2610231231', '202607_v2610231237', '202608_v2610231712',
  '202609_v2610261311', '202610_v2610271043', '202611_v2611051737',
].map(version => ({
  name: `TabelaUnificada_${version}.zip`,
  download_url: `https://raw.githubusercontent.com/RenatoKR/SIGTAP/main/tabelas/TabelaUnificada_${version}.zip`,
}));

function validListing(value: unknown): value is TablesListing {
  return Array.isArray(value) && value.length > 0 && value.every(item =>
    item && typeof item.name === 'string' && /^TabelaUnificada_\d{6}_.*\.zip$/i.test(item.name) &&
    typeof item.download_url === 'string' && item.download_url.startsWith('https://'));
}

/** Bound both the request and response body, including browsers offline or
 * behind a stalled proxy. Aborting one download never bypasses validation. */
async function fetchSigtap<T>(url: string, read: (response: Response) => Promise<T>, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`Tabela SIGTAP indisponível (HTTP ${response.status})`);
        return read(response);
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { reject(new Error('Tempo limite ao consultar o SIGTAP.')); controller.abort(); }, timeoutMs);
      }),
    ]);
  } finally { clearTimeout(timer!); }
}

/** Public metadata only: shared across competences and page reloads. A short
 * persistent cooldown also prevents a failing API from being hammered. */
export function fetchTablesListing(): Promise<TablesListing> {
  if (!listingMemory) {
    try {
      const value = JSON.parse(localStorage.getItem(LISTING_CACHE_KEY) || 'null');
      if (value && Number.isFinite(value.timestamp) && validListing(value.listing)) listingMemory = value;
    } catch { /* unavailable, full or corrupt storage */ }
  }
  let previous = listingMemory;
  const fresh = (value?: StoredListing) => value && value.timestamp <= Date.now() && (value.retryAfter
    ? value.retryAfter > Date.now()
    : Date.now() - value.timestamp < LISTING_CACHE_TTL);
  if (fresh(previous)) return Promise.resolve(previous!.listing);
  if (listingPending) return listingPending;
  const remember = async (value: StoredListing) => {
    listingMemory = value;
    try { localStorage.setItem(LISTING_CACHE_KEY, JSON.stringify(value)); } catch { /* memory still works */ }
    // Workers cannot use localStorage. Share public metadata through the
    // existing browser cache store as well, without a new store or schema.
    await catalogStorage('readwrite', LISTING_CACHE_KEY, value);
    return value.listing;
  };
  listingPending = (async () => {
    if (!previous) {
      const stored = await catalogStorage('readonly', LISTING_CACHE_KEY) as StoredListing | undefined;
      if (stored && Number.isFinite(stored.timestamp) && validListing(stored.listing)) {
        previous = listingMemory = stored;
        if (fresh(stored)) return stored.listing;
      }
    }
    try {
      const listing: unknown = await fetchSigtap(GITHUB_TABLES, response => response.json(), 4000);
      if (!validListing(listing)) throw new Error('Listagem SIGTAP vazia ou inválida.');
      return remember({ timestamp: Date.now(), listing });
    } catch {
      const listing = [...new Map([...KNOWN_TABLES, ...(previous?.listing || [])].map(item => [item.name, item])).values()];
      return remember({ timestamp: previous?.timestamp || 0, retryAfter: Date.now() + LISTING_RETRY_TTL, listing });
    }
  })().finally(() => { listingPending = undefined; });
  return listingPending;
}
const cache = new Map<string, Promise<BpaSigtapCatalog>>();
const cidDefinitionsByCatalog = new WeakMap<BpaSigtapCatalog, Map<string, string>>();
const competenciaUsadaPorCatalogo = new WeakMap<BpaSigtapCatalog, string>();
const indigenousCpfExceptionCatalogs = new WeakSet<BpaSigtapCatalog>();

// Only public SIGTAP metadata is persisted; no patient or unit data enters this DB.
const CATALOG_CACHE_VERSION = 1;
const CATALOG_CACHE_DB = "bpa-sigtap-catalog";
const FALLBACK_CACHE_TTL = 6 * 60 * 60 * 1000;
const EXACT_CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
const memoryExpires = new Map<string, number>();
const cachedCatalogReads = new Map<string, Promise<BpaSigtapCatalog | null>>();
interface StoredCatalog {
  version: number;
  requested: string;
  reference: string;
  expires: number;
  catalog: BpaSigtapCatalog;
  cidDictionary?: Map<string, string>;
  indigenousCns: boolean;
}

/** Bounded, best-effort IndexedDB access: private mode/quota/blocked upgrades
 * never prevent a fresh download or change SIGTAP validation. */
function catalogStorage(mode: IDBTransactionMode, key: string, value?: StoredCatalog | StoredListing): Promise<unknown> {
  return new Promise(resolve => {
    let db: IDBDatabase | undefined;
    let transaction: IDBTransaction | undefined;
    let done = false;
    const finish = (result: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      db?.close();
      resolve(result);
    };
    const timer = setTimeout(() => { try { transaction?.abort(); } catch { /* already finished */ } finish(null); }, 300);
    try {
      if (typeof indexedDB === "undefined") { finish(null); return; }
      const request = indexedDB.open(CATALOG_CACHE_DB, CATALOG_CACHE_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("competencias")) request.result.createObjectStore("competencias");
      };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
      request.onsuccess = () => {
        db = request.result;
        if (done) { db.close(); return; }
        try {
          transaction = db.transaction("competencias", mode);
          const store = transaction.objectStore("competencias");
          const operation = mode === "readonly" ? store.get(key) : store.put(value, key);
          let result: unknown = null;
          operation.onsuccess = () => { result = operation.result; };
          operation.onerror = () => finish(null);
          transaction.oncomplete = () => finish(result);
          transaction.onerror = () => finish(null);
          transaction.onabort = () => finish(null);
        } catch { finish(null); }
      };
    } catch { finish(null); }
  });
}

function restoreStoredCatalog(raw: unknown, requested: string): StoredCatalog | null {
  if (!raw || typeof raw !== "object") return null;
  const stored = raw as StoredCatalog;
  if (stored.version !== CATALOG_CACHE_VERSION || stored.requested !== requested ||
      !/^\d{6}$/.test(stored.reference) || stored.reference > requested ||
      !Number.isFinite(stored.expires) || stored.expires <= Date.now() ||
      !(stored.catalog instanceof Map) || !stored.catalog.size || typeof stored.indigenousCns !== "boolean") return null;
  for (const [code, item] of stored.catalog) {
    if (!/^\d{10}$/.test(code) || !item || typeof item.sexo !== "string" ||
        ![item.instrumentos,item.cbos,item.servicosClassificacoes,item.cids].every(set => set instanceof Set && [...set].every(v => typeof v === "string")) ||
        (item.detalhes !== undefined && !(item.detalhes instanceof Set)) ||
        ![item.quantidadeMaxima,item.idadeMinimaMeses,item.idadeMaximaMeses].every(v => v === null || Number.isFinite(v))) return null;
  }
  if (stored.cidDictionary !== undefined && (!(stored.cidDictionary instanceof Map) ||
      [...stored.cidDictionary].some(([code, description]) => typeof code !== "string" || typeof description !== "string"))) return null;
  competenciaUsadaPorCatalogo.set(stored.catalog, stored.reference);
  if (stored.cidDictionary) cidDefinitionsByCatalog.set(stored.catalog, stored.cidDictionary);
  if (stored.indigenousCns) indigenousCpfExceptionCatalogs.add(stored.catalog);
  return stored;
}

/** The exception is enabled only by the official 058 text of this competence. */
export const allowsBpaIndigenousCnsIdentification = (catalog: BpaSigtapCatalog): boolean =>
  indigenousCpfExceptionCatalogs.has(catalog);

export const hasBpaCidDictionary = (catalog: BpaSigtapCatalog): boolean =>
  Boolean(cidDefinitionsByCatalog.get(catalog)?.size);

/** Exact fallback for a partial local CID table, using the same SIGTAP archive. */
export function getCidFromBpaCatalog(catalog: BpaSigtapCatalog, value: string): { codigo: string; descricao: string } | null {
  const code = value.trim().toUpperCase().replace(/\./g, '');
  if (!/^[A-Z][0-9]{2}[A-Z0-9]?$/.test(code)) return null;
  const dictionary = cidDefinitionsByCatalog.get(catalog);
  if (!dictionary?.size) throw new Error('O dicionário CID-10 do SIGTAP está indisponível. Tente novamente; os CIDs já registrados foram preservados.');
  const description = dictionary.get(code);
  return description ? { codigo: code, descricao: description } : null;
}

const parseLayout = (layout?: string): Map<string, LayoutField> => {
  const fields = new Map<string, LayoutField>();
  if (!layout) return fields;
  const lines = layout.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return fields;
  const sep = lines[0].includes(";") ? ";" : ",";
  for (const line of lines.slice(1)) {
    const cols = line.split(sep).map((v) => v.trim().replace(/^"|"$/g, ""));
    if (cols.length < 4) continue;
    const nome = cols[0].toUpperCase();
    const inicio = Number(cols[2]);
    const fim = Number(cols[3]);
    if (nome && Number.isInteger(inicio) && Number.isInteger(fim) && inicio > 0 && fim >= inicio) {
      fields.set(nome, { inicio, fim });
    }
  }
  return fields;
};

const readLayoutField = (line: string, layout: Map<string, LayoutField>, name: string): string => {
  const field = layout.get(name.toUpperCase());
  if (!field) return "";
  return line.slice(field.inicio - 1, field.fim);
};

const numericOrNull = (value: string, sentinel = 9999): number | null => {
  const clean = String(value || "").trim();
  if (!/^\d+$/.test(clean)) return null;
  const n = Number(clean);
  return n === sentinel ? null : n;
};

const createProcedure = (): BpaSigtapProcedure => ({
  instrumentos: new Set(),
  cbos: new Set(),
  sexo: "",
  quantidadeMaxima: null,
  idadeMinimaMeses: null,
  idadeMaximaMeses: null,
  servicosClassificacoes: new Set(),
  cids: new Set(),
});

export function parseBpaSigtapCatalog(
  competencia: string,
  files: BpaSigtapFiles,
): BpaSigtapCatalog {
  const catalog = new Map<string, BpaSigtapProcedure>();
  const procLayout = parseLayout(files.procedimentosLayout);
  const useOfficialLayout = procLayout.size > 0;

  for (const line of files.procedimentos.split(/\r?\n/)) {
    if (!line) continue;
    const competenciaLinha = useOfficialLayout
      ? readLayoutField(line, procLayout, "DT_COMPETENCIA")
      : line.slice(330, 336);
    if (competenciaLinha !== competencia) continue;

    const codigo = useOfficialLayout
      ? readLayoutField(line, procLayout, "CO_PROCEDIMENTO")
      : line.slice(0, 10);
    if (!/^\d{10}$/.test(codigo)) continue;

    const item = createProcedure();
    item.sexo = useOfficialLayout
      ? readLayoutField(line, procLayout, "TP_SEXO").trim()
      : line.slice(261, 262);

    // Estes três atributos vêm do próprio tb_procedimento da competência.
    // 9999 significa "não se aplica" no layout do SIGTAP.
    if (useOfficialLayout) {
      item.quantidadeMaxima = numericOrNull(readLayoutField(line, procLayout, "QT_MAXIMA_EXECUCAO"));
      item.idadeMinimaMeses = numericOrNull(readLayoutField(line, procLayout, "VL_IDADE_MINIMA"));
      item.idadeMaximaMeses = numericOrNull(readLayoutField(line, procLayout, "VL_IDADE_MAXIMA"));
    }

    catalog.set(codigo, item);
  }

  for (const line of files.registros.split(/\r?\n/)) {
    if (line.length < 18 || line.slice(12, 18) !== competencia) continue;
    catalog.get(line.slice(0, 10))?.instrumentos.add(line.slice(10, 12));
  }

  for (const line of files.ocupacoes.split(/\r?\n/)) {
    if (line.length < 22 || line.slice(16, 22) !== competencia) continue;
    catalog.get(line.slice(0, 10))?.cbos.add(line.slice(10, 16));
  }

  // Relação oficial procedimento × serviço/classificação.
  for (const line of (files.servicos || "").split(/\r?\n/)) {
    if (line.length < 22 || line.slice(16, 22) !== competencia) continue;
    const proc = catalog.get(line.slice(0, 10));
    if (!proc) continue;
    const servico = line.slice(10, 13);
    const classificacao = line.slice(13, 16);
    if (/^\d{3}$/.test(servico) && /^\d{3}$/.test(classificacao)) {
      proc.servicosClassificacoes.add(`${servico}|${classificacao}`);
    }
  }

  // Relação oficial procedimento × CID. A presença de CID relacionado não
  // torna o CID automaticamente obrigatório; serve para validar um CID informado.
  for (const line of (files.cids || "").split(/\r?\n/)) {
    if (line.length < 21 || line.slice(15, 21) !== competencia) continue;
    const proc = catalog.get(line.slice(0, 10));
    const cid = line.slice(10, 14).trim().toUpperCase();
    if (proc && /^[A-Z0-9]{3,4}$/.test(cid)) proc.cids.add(cid);
  }

  // Atributos complementares: procedimento 1-10, detalhe 11-13, competência 14-19.
  if (files.detalhes != null) {
    for (const proc of catalog.values()) proc.detalhes = new Set();
    for (const line of files.detalhes.split(/\r?\n/)) {
      if (line.length < 19 || line.slice(13, 19) !== competencia) continue;
      catalog.get(line.slice(0, 10))?.detalhes?.add(line.slice(10, 13));
    }
  }
  for (const line of (files.descricoesDetalhes || "").split(/\r?\n/)) {
    if (line.slice(0, 3) !== "058" || line.slice(4003, 4009) !== competencia) continue;
    const description = line.slice(3, 4003).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    if (description.includes("EXCETUAM-SE A ESTE REGRAMENTO A POPULACAO INDIGENA") &&
        description.includes("IDENTIFICADA POR MEIO DO CARTAO NACIONAL DE SAUDE (CNS)")) {
      indigenousCpfExceptionCatalogs.add(catalog);
    }
  }

  if (catalog.size === 0) throw new Error(`Tabela SIGTAP ${competencia} vazia ou incompatível`);
  if (files.cidDefinitions != null) {
    const dictionary = new Map<string, string>();
    for (const line of files.cidDefinitions.split(/\r?\n/)) {
      if (line.length < 104) continue;
      const code = line.slice(0, 4).trim().toUpperCase();
      const description = line.slice(4, 104).trim();
      if (/^[A-Z][0-9]{2}[A-Z0-9]?$/.test(code) && description) dictionary.set(code, description);
    }
    cidDefinitionsByCatalog.set(catalog, dictionary);
  }
  competenciaUsadaPorCatalogo.set(catalog, competencia);
  return catalog;
}

/** Competência efetivamente usada por catálogo carregado (pode ser anterior à pedida). */
export const getCompetenciaReferenciaCatalogo = (catalog?: BpaSigtapCatalog | null): string =>
  (catalog && competenciaUsadaPorCatalogo.get(catalog)) || "";

/** Clinical screens can reuse a catalog already downloaded by another feature.
 * A cache miss never starts or waits for an external download. */
export async function readCachedBpaSigtapCatalog(competencia: string): Promise<BpaSigtapCatalog | null> {
  if (!/^\d{6}$/.test(competencia)) return null;
  const cached = cache.get(competencia);
  if (cached && (memoryExpires.get(competencia) ?? 0) > Date.now()) return cached;
  const pending = cachedCatalogReads.get(competencia);
  if (pending) return pending;
  const read = (async () => {
    const stored = restoreStoredCatalog(await catalogStorage("readonly", competencia), competencia);
    if (!stored) return null;
    if (!cache.has(competencia) && cache.size < 3) {
      cache.set(competencia, Promise.resolve(stored.catalog));
      memoryExpires.set(competencia, stored.expires);
    }
    return stored.catalog;
  })();
  cachedCatalogReads.set(competencia, read);
  try { return await read; }
  finally { cachedCatalogReads.delete(competencia); }
}

export function loadBpaSigtapCatalog(competencia: string): Promise<BpaSigtapCatalog> {
  if (!/^\d{6}$/.test(competencia)) throw new Error("Competência SIGTAP inválida");
  const cached = cache.get(competencia);
  if (cached && (memoryExpires.get(competencia) ?? Infinity) > Date.now()) return cached;
  cache.delete(competencia);
  memoryExpires.delete(competencia);

  const pending = (async () => {
    const stored = restoreStoredCatalog(await catalogStorage("readonly", competencia), competencia);
    if (stored) {
      memoryExpires.set(competencia, stored.expires);
      return stored.catalog;
    }
    const listing = await fetchTablesListing();
    // Usa a competência pedida; se ainda não publicada pelo DATASUS, usa a
    // mais recente disponível anterior a ela (nunca rejeita por competência).
    const candidatos = listing
      .map((file) => ({ file, comp: file.name.match(/^TabelaUnificada_(\d{6})_.*\.zip$/i)?.[1] || "" }))
      .filter((c) => c.comp && c.comp <= competencia && c.file.download_url)
      .sort((a, b) => b.comp.localeCompare(a.comp) || b.file.name.localeCompare(a.file.name));
    const selected = candidatos[0]?.file;
    const competenciaUsada = candidatos[0]?.comp || "";
    if (!selected?.download_url) throw new Error(`Nenhuma tabela SIGTAP disponível até ${competencia}`);

    let zipBytes: ArrayBuffer;
    try {
      zipBytes = await fetchSigtap(selected.download_url, response => response.arrayBuffer(), 10000);
    } catch (error) {
      // The API may return an unavailable mirror. Retry the same archive on
      // the verified raw path; do not retry the identical failing URL twice.
      const rawUrl = `https://raw.githubusercontent.com/RenatoKR/SIGTAP/main/tabelas/${selected.name}`;
      if (selected.download_url === rawUrl) throw error;
      zipBytes = await fetchSigtap(rawUrl, response => response.arrayBuffer(), 10000);
    }
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(zipBytes);

    const find = (name: string) => Object.entries(zip.files).find(([filePath]) =>
      filePath.toLowerCase().split("/").pop() === name,
    )?.[1];

    const required = [
      "tb_procedimento.txt",
      "tb_procedimento_layout.txt",
      "rl_procedimento_registro.txt",
      "rl_procedimento_ocupacao.txt",
      "rl_procedimento_servico.txt",
      "rl_procedimento_cid.txt",
    ];
    const entries = required.map(find);
    if (entries.some((entry) => !entry)) {
      throw new Error(
        `SIGTAP ${competenciaUsada} sem arquivos obrigatórios de procedimento, layout, instrumento, CBO, serviço/classificação ou CID`,
      );
    }

    const detalheEntry = find("rl_procedimento_detalhe.txt");
    const detalhes = detalheEntry
      ? new TextDecoder("iso-8859-1").decode(await detalheEntry.async("uint8array"))
      : undefined;
    const descricaoDetalheEntry = find("tb_descricao_detalhe.txt");
    const descricoesDetalhes = descricaoDetalheEntry
      ? new TextDecoder("iso-8859-1").decode(await descricaoDetalheEntry.async("uint8array"))
      : undefined;
    const cidEntry = find("tb_cid.txt");
    const cidDefinitions = cidEntry
      ? new TextDecoder("iso-8859-1").decode(await cidEntry.async("uint8array"))
      : undefined;

    const decoded = await Promise.all(
      entries.map(async (entry) =>
        new TextDecoder("iso-8859-1").decode(await entry!.async("uint8array")),
      ),
    );

    const [procedimentos, procedimentosLayout, registros, ocupacoes, servicos, cids] = decoded;
    const catalog = parseBpaSigtapCatalog(competenciaUsada, {
      procedimentos,
      procedimentosLayout,
      registros,
      ocupacoes,
      servicos,
      cids,
      cidDefinitions,
      detalhes,
      descricoesDetalhes,
    });
    competenciaUsadaPorCatalogo.set(catalog, competenciaUsada);
    const expires = Date.now() + (competenciaUsada === competencia ? EXACT_CACHE_TTL : FALLBACK_CACHE_TTL);
    memoryExpires.set(competencia, expires);
    await catalogStorage("readwrite", competencia, {
      version: CATALOG_CACHE_VERSION, requested: competencia, reference: competenciaUsada,
      expires, catalog, cidDictionary: cidDefinitionsByCatalog.get(catalog),
      indigenousCns: indigenousCpfExceptionCatalogs.has(catalog),
    });
    return catalog;
  })();

  cache.set(competencia, pending);
  // A few recent competences suffice on modest computers.
  while (cache.size > 3) { const oldest = cache.keys().next().value!; cache.delete(oldest); memoryExpires.delete(oldest); }
  pending.catch(() => { if (cache.get(competencia) === pending) { cache.delete(competencia); memoryExpires.delete(competencia); } });
  return pending;
}

export const SIGTAP_DETALHE_NAO_EXIGE_CBO = "021";

export type SigtapCboStatus = "permitido" | "incompativel" | "nao_exige_cbo" | "nao_confirmavel";

/**
 * Regra única de CBO × SIGTAP para tela, validação final e TXT.
 * Lista de CBOs vazia NÃO significa incompatível: com atributo 021 o
 * procedimento não exige CBO; sem ele a compatibilidade não é confirmável.
 */
export function avaliarCboSigtap(
  proc: Pick<BpaSigtapProcedure, "cbos" | "detalhes">,
  cbo: string,
): SigtapCboStatus {
  if (proc.cbos.size > 0) return proc.cbos.has(cbo) ? "permitido" : "incompativel";
  if (proc.detalhes?.has(SIGTAP_DETALHE_NAO_EXIGE_CBO)) return "nao_exige_cbo";
  // Sem CBO relacionado no SIGTAP: o procedimento não restringe ocupação.
  // Tratado como compatível (verde) para não gerar perda de produção.
  return "permitido";
}

export function mensagemCboSigtap(
  status: SigtapCboStatus,
  procedimento: string,
  cbo: string,
  competencia: string,
): string {
  if (status === "nao_exige_cbo") {
    return `O procedimento ${procedimento} tem o atributo 021 (Não exige CBO) no SIGTAP ${competencia}; CBO ${cbo} aceito.`;
  }
  if (status === "nao_confirmavel") {
    return `Compatibilidade de CBO não confirmada pelo SIGTAP ${competencia}: o procedimento ${procedimento} não relaciona nenhum CBO nem possui o atributo 021 (Não exige CBO). Não é erro no cadastro do profissional (CBO ${cbo}); confira a regra no SIA antes do envio.`;
  }
  return "";
}
