import { isInstrumentRejection, instrumentoRotulo } from '@/lib/sigtapInstruments';
import BpaBlockMultiSelect from "@/components/bpa/BpaBlockMultiSelect";
import { filterBpaAttendanceBlocks, UNKNOWN_BPA_BLOCK, describeBpaBlock, bpaAvailabilityOnDate, createBpaAttendanceBlockResolver, type BpaAvailability } from "@/lib/bpaAttendanceBlock";
import { buildBpaConferenceGroups, buildBpaConferenceAudit, type BpaConferenceRow, BPA_CONFERENCE_CSS } from "@/lib/bpaConferencePrint";
import React, { useState, useEffect, useRef, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Download, AlertCircle, CheckCircle2, User, UserCog, X, FileSpreadsheet, Printer, Plus, Trash2, RefreshCw, CalendarDays, SlidersHorizontal, ChevronDown, ChevronRight, Settings, ClipboardList, ShieldAlert, Database } from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/contexts/PermissionsContext";
import { loadDocumentConfig, buildDocumentShell, printViaIframe } from "@/lib/printLayout";
import { bpaService } from "@/services/bpaService";
import { getDiagnosticBpaSigtap } from "@/lib/diagnosticExams";
import BpaResolverSigtapModal, { ResolverSigtapItem } from "@/components/bpa/BpaResolverSigtapModal";
import {
  isValidCnsAlgo,
  pickValidCnsPaciente,
  normalizeRacaCorBpa,
  normalizeEtniaBpa,
  fetchCepInfoMap,
  resolveMunicipioBpa,
  normalizeCep,
  type CepInfo,
} from "@/lib/bpaNormalization";
import { validarListaProcedimentosBpaI } from "@/lib/bpaFinalValidation";
import { loadBpaSigtapCatalog, getCompetenciaReferenciaCatalogo, avaliarCboSigtap } from "@/lib/bpaSigtapCatalog";
import { isBpaAttendanceInCompetence } from "@/lib/bpaCompetencia";
import {
  BPA_HEADER_LENGTH,
  BPA_I_RECORD_LENGTH,
  buildHeaderBpa,
  buildRegistro03,
  auditRegistro03Serialization,
  auditBpaTxtFinal,
  readRegistro03Field,
  calcularCampoControleBpa,
  type BpaRegistroFinal,
  type BpaLayoutIssue,
} from "@/lib/bpaTxtLayout";
import {
  buildBpaProductionKey,
  consolidateBpaProcedureCandidates,
} from "@/lib/bpaDeduplication";
import {
  normalizeBpaAddress,
  type DneLogradouroEntry,
} from "@/lib/bpaAddressNormalization";
import { resolveBpaHeaderDocument } from "@/lib/bpaHeaderSource";
import { normalizeBpaPhone } from "@/lib/bpaPhoneNormalization";
import { hasValidBpaPatientCpf, prepareBpaTxtRecord } from "@/lib/bpaTxtPreparation";
import { parseBpaDate as parseDataSegura } from "@/lib/bpaDate";
import { extractBpaCidCodes as extrairCodigosCid, resolveBpaCidDetails, resolveBpaTreatmentCycleCid, resolveBpaTreatmentCycleCidsForProcedures, resolveBpaSamePatientProcedureCidsForProcedures } from "@/lib/bpaCid";
import { includeBpaProductionResolution, loadBpaEntitiesByIds } from "@/lib/bpaSourceLoading";


// Comparador alfabético estável: nome → data
const cmpAlfa = (a: any, b: any) => {
  const na = String(a?.paciente_nome || "").toLocaleLowerCase("pt-BR");
  const nb = String(b?.paciente_nome || "").toLocaleLowerCase("pt-BR");
  const c = na.localeCompare(nb, "pt-BR");
  if (c !== 0) return c;
  return String(a?.data_atendimento || "").localeCompare(String(b?.data_atendimento || ""));
};

/**
 * Funções de Formatação e Utilitários
 */

const limparTexto = (str: string): string => {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // remove acentos
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "") // remove tudo que não for A-Z, 0-9 ou espaço (agora sem trocar por espaço para evitar caracteres extras)
    .replace(/\s+/g, " ") // normaliza espaços repetidos
    .trim();
};

const somenteNumeros = (str: any): string => {
  return String(str || "").replace(/\D/g, "");
};

const zfill = (valor: any, tamanho: number): string => {
  const s = somenteNumeros(valor);
  if (s.length > tamanho) return s.slice(0, tamanho);
  return s.padStart(tamanho, "0");
};

const primeiroValorPreenchido = (...valores: any[]): any =>
  valores.find((valor) => valor !== null && valor !== undefined && String(valor).trim() !== "");

const chaveNomePaciente = (nome: any): string => limparTexto(String(nome || "")).toUpperCase();

const scoreCompletudePaciente = (pac: any): number => {
  const cd = pac?.custom_data || {};
  return (
    (primeiroValorPreenchido(pac?.cpf, cd.cpf) ? 1 : 0) +
    (primeiroValorPreenchido(pac?.cns, cd.cns) ? 1 : 0) +
    (primeiroValorPreenchido(pac?.data_nascimento, cd.data_nascimento) ? 1 : 0)
  );
};

const rpad = (valor: any, tamanho: number): string => {
  const s = String(valor || "");
  if (s.length > tamanho) return s.slice(0, tamanho);
  return s.padEnd(tamanho, " ");
};

const formatarData = (date: any): string => {
  const d = parseDataSegura(date);
  if (!d) return "00000000";
  return `${d.ano}${String(d.mes).padStart(2, "0")}${String(d.dia).padStart(2, "0")}`;
};

const formatarDataBR = (date: any): string => {
  const d = parseDataSegura(date);
  if (!d) return "";
  return `${String(d.dia).padStart(2, "0")}/${String(d.mes).padStart(2, "0")}/${d.ano}`;
};

const calcularIdade = (dataNasc: any, dataAtendimento: any): string => {
  const nasc = parseDataSegura(dataNasc);
  const aten = parseDataSegura(dataAtendimento);
  if (!nasc || !aten) return "000";
  let idade = aten.ano - nasc.ano;
  if (aten.mes < nasc.mes || (aten.mes === nasc.mes && aten.dia < nasc.dia)) idade--;
  return zfill(Math.max(0, idade), 3);
};

const calcularIdadeMeses = (dataNasc: any, dataAtendimento: any): number | null => {
  const nasc = parseDataSegura(dataNasc);
  const aten = parseDataSegura(dataAtendimento);
  if (!nasc || !aten) return null;
  let meses = (aten.ano - nasc.ano) * 12 + (aten.mes - nasc.mes);
  if (aten.dia < nasc.dia) meses--;
  return meses >= 0 ? meses : null;
};

// PostgREST limita a resposta a 1000 linhas mesmo com .range(0, 9999). Sem
// paginação recursiva, competências com muitas triagens/agendamentos perdem
// registros — e profissionais (ex.: técnicos de enfermagem) desaparecem do
// filtro e da produção. Helper único usado nas varreduras da exportação.
const PAGE_SIZE_BPA = 1000;
const BPA_CYCLE_QUERY_BATCH = 100;
// IDs sintéticos de agenda/triagem não são chaves UUID de prontuários clínicos.
const UUID_REGEX_BPA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const formatBpaQueryError = (error: any): string => {
  if (error === null || error === undefined) return "Erro sem detalhes retornados pela API.";
  if (typeof error === "string") return error;
  const parts: string[] = [];
  const message = error instanceof Error ? error.message : error.message || error.error_description || error.error;
  if (message) parts.push(String(message));
  if (error.details) parts.push(`Detalhes: ${String(error.details)}`);
  if (error.hint) parts.push(`Orientação: ${String(error.hint)}`);
  if (error.code) parts.push(`Código: ${String(error.code)}`);
  if (error.status) parts.push(`HTTP: ${String(error.status)}`);
  if (parts.length) return parts.join(" | ");
  try {
    return JSON.stringify(error) || "Erro sem mensagem legível retornada pela API.";
  } catch {
    return "Erro sem mensagem legível retornada pela API.";
  }
};
async function fetchAllRowsBpa<T = any>(build: () => any): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE_BPA) {
    const { data, error } = await build().range(offset, offset + PAGE_SIZE_BPA - 1);
    if (error) throw error;
    const rows = (data || []) as T[];
    out.push(...rows);
    if (rows.length < PAGE_SIZE_BPA) break;
    if (offset > 400000) break; // trava de segurança
  }
  return out;
}


const obterCboValido = (prof: any): string => {
  if (!prof) return "";
  const cd = prof.custom_data || {};

  // Lista de campos possíveis para CBO
  const candidatos = [
    cd.cbo_codigo,
    cd.cbo,
    cd.codigo_cbo,
    cd.cbo_sus,
    prof.cbo,
    prof.cbo_codigo,
    prof.profissao,
    prof.cargo,
  ];

  for (const c of candidatos) {
    const limpo = somenteNumeros(c);
    if (limpo.length === 6) return limpo;
  }

  return "";
};

const CBOS_MULTIPLOS_SIGTAP = new Set(["223810", "251510", "223710"]);
const profissionalPermiteMultiplosSigtap = (prof: any): boolean => CBOS_MULTIPLOS_SIGTAP.has(obterCboValido(prof));

// Profissões que EXIGEM procedimento SIGTAP válido para BPA-I.
// Médico e demais perfis NÃO são bloqueados por ausência de SIGTAP.
// Categoria determina a exigência de um procedimento realizado e válido.
type CategoriaSigtap = "psicolog" | "fonoaudiolog" | "nutricion" | "fisioterap" | "";
const CATEGORIAS_SIGTAP: CategoriaSigtap[] = ["psicolog", "fonoaudiolog", "fisioterap", "nutricion"];
const normalizarProfissaoTxt = (v: any) =>
  String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const profissaoExigeSigtap = (prof: any): { exige: boolean; profissao: string; categoria: CategoriaSigtap } => {
  if (!prof) return { exige: false, profissao: "", categoria: "" };
  const cd = prof.custom_data || {};
  const candidatos = [prof.profissao, prof.cargo, cd.profissao, cd.cargo, cd.especialidade]
    .map(normalizarProfissaoTxt)
    .filter(Boolean);
  const profissao = candidatos[0] || "";
  let categoria: CategoriaSigtap = "";
  for (const p of candidatos) {
    const hit = CATEGORIAS_SIGTAP.find((k) => p.includes(k));
    if (hit) {
      categoria = hit;
      break;
    }
  }
  if (!categoria) {
    const cbo = obterCboValido(prof);
    if (cbo.startsWith("2515")) categoria = "psicolog";
    else if (cbo.startsWith("2238")) categoria = "fonoaudiolog";
    else if (cbo.startsWith("2236")) categoria = "fisioterap";
    else if (cbo.startsWith("2237")) categoria = "nutricion";
  }
  return { exige: !!categoria, profissao, categoria };
};

// Identifica profissional médico pelo CBO (família 225) ou pela descrição
// cadastrada em profissão, cargo ou especialidade. Essa identificação é usada
// somente para tornar o CID opcional no BPA-I.
const profissionalEhMedico = (prof: any): boolean => {
  if (!prof) return false;
  const cbo = obterCboValido(prof);
  if (cbo.startsWith("225")) return true;

  const cd = prof.custom_data || {};
  const descricoes = [prof.profissao, prof.cargo, cd.profissao, cd.cargo, cd.especialidade]
    .map(normalizarProfissaoTxt)
    .filter(Boolean);

  return descricoes.some((texto) => texto.includes("medic") || texto.includes("medico") || texto.includes("medica"));
};

// Fontes consultadas para o SIGTAP de acordo com a categoria da profissão.
const fontesSigtapParaCategoria = (cat: CategoriaSigtap, prof?: any): string[] => {
  if (profissionalPermiteMultiplosSigtap(prof) || cat === "fisioterap") {
    return ["Prontuário", "Procedimentos vinculados", "Sessão realizada", "Produção BPA"];
  }
  if (cat) return ["Prontuário", "Procedimentos vinculados"];
  return [];
};

// Extrai SIGTAP do prontuário olhando em TODAS as fontes possíveis dentro do registro:
// campo fixo (outro_procedimento, procedimentos_texto), custom_data (procedimento_sigtap,
// codigo_sigtap, sigtap, procedimento, procedimento_codigo) e arrays dinâmicos
// (procedimentos[], procedimentos_realizados[], sigtap[]). Retorna o primeiro
// código de 10 dígitos válido encontrado e o nome do campo de origem.
const extrairTodosSigtapDoProntuario = (pront: any): Array<{ codigo: string; campo: string }> => {
  if (!pront) return [];
  const cd = pront.custom_data || {};
  const dados = pront.dados || cd.dados || {};
  const metadata = pront.metadata || cd.metadata || {};

  const normalizarCodigo = (v: any): string => {
    const n = somenteNumeros(v);
    if (n.length >= 6 && n.length <= 10) return n.padStart(10, "0").slice(-10);
    return "";
  };

  const pickCodigos = (v: any): string[] => {
    if (v === null || v === undefined) return [];
    if (Array.isArray(v)) return v.flatMap((item) => pickCodigos(item));
    if (typeof v === "number") return [normalizarCodigo(v)].filter(Boolean);
    if (typeof v === "string") {
      const direto = normalizarCodigo(v);
      if (direto) return [direto];
      return [...v.matchAll(/\b\d{6,10}\b/g)].map((m) => normalizarCodigo(m[0])).filter(Boolean);
    }
    if (typeof v === "object") {
      const candidatos = [
        v.codigo_sigtap,
        v.sigtap_codigo,
        v.sigtap,
        v.procedimento_sigtap,
        v.procedimento_codigo,
        v.co_procedimento,
        v.cod_procedimento,
        v.codigo,
        v.procedimento,
        v.procedimentos,
        v.procedimentos_sigtap,
        v.procedimentos_realizados,
        v.sigtap_lista,
        v.procedimentos_extras,
      ];
      return candidatos.flatMap((cand) => pickCodigos(cand));
    }
    return [];
  };

  const pickCodigosEmCamposDeProcedimento = (v: any): string[] => {
    const out: string[] = [];
    const visitar = (valor: any, chavePai = "") => {
      if (valor === null || valor === undefined) return;
      const chaveProc = /(sigtap|proced|proc_)/i.test(chavePai);
      if (Array.isArray(valor)) {
        valor.forEach((item) => visitar(item, chavePai));
        return;
      }
      if (typeof valor === "object") {
        Object.entries(valor).forEach(([chave, item]) => visitar(item, `${chavePai}.${chave}`));
        return;
      }
      if (chaveProc) out.push(...pickCodigos(valor));
    };
    visitar(v);
    return out;
  };

  const resultado: Array<{ codigo: string; campo: string }> = [];
  const vistos = new Set<string>();
  const push = (codigo: string, campo: string) => {
    if (codigo && !vistos.has(codigo)) {
      vistos.add(codigo);
      resultado.push({ codigo, campo });
    }
  };
  const fontes: Array<[string, any]> = [
    ["custom_data.procedimento_sigtap", cd.procedimento_sigtap],
    ["custom_data.codigo_sigtap", cd.codigo_sigtap],
    ["custom_data.sigtap", cd.sigtap],
    ["custom_data.procedimento_codigo", cd.procedimento_codigo],
    ["custom_data.procedimento", cd.procedimento],
    ["custom_data.procedimentos", cd.procedimentos],
    ["custom_data.procedimentos_realizados", cd.procedimentos_realizados],
    ["custom_data.procedimentosSelecionados", cd.procedimentosSelecionados],
    ["custom_data.procedimentos_sigtap", cd.procedimentos_sigtap],
    ["custom_data.sigtap_lista", cd.sigtap_lista],
    ["custom_data.procedimentos_extras", cd.procedimentos_extras],
    ["dados.procedimentos", dados.procedimentos],
    ["dados.procedimentos_realizados", dados.procedimentos_realizados],
    ["metadata.procedimentos", metadata.procedimentos],
    ["procedimentos", pront.procedimentos],
    ["procedimentos_realizados", pront.procedimentos_realizados],
    ["procedimentosSelecionados", pront.procedimentosSelecionados],
    ["procedimentos_sigtap", pront.procedimentos_sigtap],
    ["outro_procedimento", pront.outro_procedimento],
    ["procedimentos_texto", pront.procedimentos_texto],
  ];
  for (const [campo, valor] of fontes) {
    for (const codigo of pickCodigos(valor)) push(codigo, campo);
  }
  for (const codigo of pickCodigosEmCamposDeProcedimento(cd)) push(codigo, "custom_data profundo");
  for (const codigo of pickCodigosEmCamposDeProcedimento(dados)) push(codigo, "dados profundo");
  for (const codigo of pickCodigosEmCamposDeProcedimento(metadata)) push(codigo, "metadata profundo");
  for (const codigo of pickCodigosEmCamposDeProcedimento(pront)) push(codigo, "prontuário JSON completo");
  return resultado;
};


const resolverCodigosSigtapPorProcedimentoId = async (procedimentoIds: any[]): Promise<Map<string, string>> => {
  const entradas = [...new Set(procedimentoIds.map((id) => String(id || "").trim()).filter(Boolean))];
  const ids = entradas.filter((id) => UUID_REGEX_BPA.test(id));
  const codigoPorProcId = new Map<string, string>();
  const BATCH = 100;

  entradas.forEach((entrada) => {
    const code = sigtapCodigoExibicao(entrada);
    if (code) codigoPorProcId.set(entrada, code);
  });

  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = ids.slice(i, i + BATCH);
    const { data: procRows, error } = await (supabase as any)
      .from("procedimentos")
      .select("id, codigo_sigtap")
      .in("id", batch);
    if (error) throw error;
    (procRows || []).forEach((p: any) => {
      const code = sigtapCodigoExibicao(p.codigo_sigtap || "");
      if (code) codigoPorProcId.set(String(p.id), code);
    });
  }

  const faltantes = ids.filter((id) => !codigoPorProcId.has(id));
  for (let i = 0; i < faltantes.length; i += BATCH) {
    const batch = faltantes.slice(i, i + BATCH);
    const { data: sigRows, error } = await (supabase as any)
      .from("sigtap_procedimentos")
      .select("id, codigo")
      .in("id", batch);
    if (error) throw error;
    (sigRows || []).forEach((p: any) => {
      const code = sigtapCodigoExibicao(p.codigo || "");
      if (code) codigoPorProcId.set(String(p.id), code);
    });
  }

  return codigoPorProcId;
};

// ============================================================================
// Helpers de EXIBIÇÃO (Excel/PDF/Diagnóstico) — NÃO mexem no TXT BPA-I.
// Garantem que SIGTAP apareça sempre como código numérico (igual ao TXT) e
// que CID exibido só apareça quando for um código válido (ex.: M545, F328).
// ============================================================================

// Extrai códigos CID de valores que também contenham descrição ou vários
// diagnósticos. Preserva a ordem informada e remove apenas o ponto.
// Exemplos aceitos:
//   "M545"                     -> "M545"
//   "M54.5"                    -> "M545"
//   "M545 — Dor lombar baixa"  -> "M545"
//   "CID: F84.0 - Autismo"     -> "F840"
//   "I64"                      -> "I64"
//   "F79/G70/G80"              -> ["F79", "G70", "G80"]
//
// Importante: códigos CID de categoria com 3 caracteres podem ser completos.
// Não acrescentamos "0" automaticamente, pois isso pode criar outro
// diagnóstico ou um código inexistente.
const extrairCodigoCid = (v: any): string => extrairCodigosCid(v)[0] || "";

// Normaliza um valor qualquer para o código SIGTAP de 10 dígitos.
// Aceita number/string que contenha o código; ignora descrições textuais.
// Retorna '' quando não houver código resolvível.
const sigtapCodigoExibicao = (v: any): string => {
  if (v === null || v === undefined) return "";
  const n = somenteNumeros(String(v));
  if (n.length < 6 || n.length > 10) return "";
  return n.padStart(10, "0").slice(-10);
};

// Valida e normaliza CID para exibição: aceita formatos oficiais (ex.: M54,
// M545, F32, F329). Rejeita lixo textual como "DESE", strings vazias, etc.
// Retorna '—' quando inválido. NÃO inventa CID.
const cidExibicao = (v: any): string => {
  return extrairCodigoCid(v) || "—";
};

// Normalização para o campo CID do BPA-I, que possui 4 posições fixas.
// Aceita:
//   - categorias CID completas de 3 caracteres, como I64 e F79;
//   - subcategorias de 4 caracteres, como M545 e F840;
//   - código acompanhado de descrição;
//   - múltiplos códigos, usando o primeiro e registrando aviso na exportação.
// O preenchimento da quarta posição é feito depois com espaço por rpad().
// Nunca acrescenta "0" para inventar uma subcategoria.
const validarCidBpa = (v: any): { valido: boolean; codigo: string; motivo: string; normalizado: string } => {
  const original = String(v ?? "")
    .trim()
    .toUpperCase();
  if (!original) return { valido: false, codigo: "", motivo: "CID vazio", normalizado: "" };

  const codigoExtraido = extrairCodigoCid(original);
  if (codigoExtraido) {
    return { valido: true, codigo: codigoExtraido, motivo: "", normalizado: codigoExtraido };
  }

  const compacto = original.replace(/\./g, "").replace(/\s+/g, "");
  return {
    valido: false,
    codigo: "",
    motivo: `CID inválido "${original}" — nenhum código CID completo foi reconhecido`,
    normalizado: compacto,
  };
};

const inferirSexoPorNome = (nome: string): "M" | "F" | null => {
  if (!nome) return null;
  const primeiroNome = limparTexto(nome).split(" ")[0];

  const femininos = [
    "MARIA",
    "ANA",
    "FRANCISCA",
    "JOSEFA",
    "ANTONIA",
    "JULIA",
    "LUCIANA",
    "PATRICIA",
    "DAMARIS",
    "JESSICA",
    "ADRIANA",
    "ALINE",
    "AMANDA",
    "BEATRIZ",
    "CAMILA",
    "CARLA",
    "CRISTINA",
    "DANIELA",
    "DEBORA",
    "ELIANE",
    "FERNANDA",
    "GABRIELA",
    "ISABELA",
    "JULIANA",
    "LETICIA",
    "MARCELA",
    "NATALIA",
    "PAULA",
    "RAFAELA",
    "RENATA",
    "SIMONE",
    "TATIANE",
    "VANESSA",
    "VITORIA",
  ];

  const masculinos = [
    "JOSE",
    "JOAO",
    "FRANCISCO",
    "ANTONIO",
    "MARCOS",
    "CARLOS",
    "LUCAS",
    "MARCO",
    "LUIZ",
    "ALEXANDRE",
    "ANDRE",
    "BRUNO",
    "DANIEL",
    "DIEGO",
    "EDUARDO",
    "FELIPE",
    "FERNANDO",
    "GABRIEL",
    "GUILHERME",
    "GUSTAVO",
    "IGOR",
    "LEANDRO",
    "LEONARDO",
    "MARCELO",
    "MATEUS",
    "PAULO",
    "RAFAEL",
    "RICARDO",
    "RODRIGO",
    "SAMUEL",
    "TIAGO",
    "VINICIUS",
    "VITOR",
  ];

  if (femininos.includes(primeiroNome)) return "F";
  if (masculinos.includes(primeiroNome)) return "M";

  return null;
};

const CRLF_BYTES = new Uint8Array([0x0d, 0x0a]);

const bytesToHex = (arr: number[] | Uint8Array, sep = " ") =>
  Array.from(arr)
    .map((b) => b.toString(16).toUpperCase().padStart(2, "0"))
    .join(sep);

const toIsoBytes = (content: string): Uint8Array => {
  const bytes = new Uint8Array(content.length);
  for (let i = 0; i < content.length; i++) {
    const code = content.charCodeAt(i);
    bytes[i] = code <= 255 ? code : 0x20;
  }
  return bytes;
};

const fixedText = (valor: any, tamanho: number): string => rpad(limparTexto(String(valor || "")), tamanho);

const fixedDigits = (valor: any, tamanho: number): string => {
  const s = somenteNumeros(valor);
  if (!s) return " ".repeat(tamanho);
  return s.slice(-tamanho).padStart(tamanho, "0");
};

const mapRacaCorBpa = (valor: any): string => {
  const s = limparTexto(String(valor || "")).toLowerCase();
  if (["01", "branca", "branco"].includes(s)) return "01";
  if (["02", "preta", "preto", "negra", "negro"].includes(s)) return "02";
  if (["03", "parda", "pardo"].includes(s)) return "03";
  if (["04", "amarela", "amarelo"].includes(s)) return "04";
  if (["05", "indigena", "indígena"].includes(s)) return "05";
  return "99";
};

// Valida e normaliza nacionalidade (3 dígitos). Retorna null se cadastro não tiver código oficial.
// Tabela SIA/SUS de Nacionalidade (DATASUS) — códigos mais comuns. Usada para validar
// que o valor gravado no cadastro está dentro da faixa aceita pelo importador BPA.
const NACIONALIDADE_BPA_VALIDAS = new Set<string>([
  "010",
  "020",
  "022",
  "030",
  "031",
  "035",
  "040",
  "045",
  "050",
  "060",
  "070",
  "080",
  "090",
  "105",
  "110",
  "115",
  "120",
  "130",
  "140",
  "150",
  "160",
  "170",
  "180",
  "190",
  "200",
  "210",
  "220",
  "230",
  "240",
  "250",
  "260",
  "270",
  "280",
  "290",
  "300",
  "999",
]);

// Mapeia textos amigáveis do cadastro -> código oficial SIA/SUS de Nacionalidade
const NACIONALIDADE_TEXTO_MAP: Record<string, string> = {
  brasileiro: "010",
  brasileira: "010",
  brasileiroa: "010",
  brasileirao: "010",
  "brasileirao a": "010",
  brasil: "010",
  "brasileiro nato": "010",
  "brasileira nata": "010",
  nato: "010",
  nata: "010",
  naturalizado: "020",
  naturalizada: "020",
  "brasileiro naturalizado": "020",
  "brasileira naturalizada": "020",
  "naturalizado brasileiro": "020",
  "naturalizada brasileira": "020",
  estrangeiro: "030",
  estrangeira: "030",
};

const normalizarTextoNacionalidade = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[()\-_/\\.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const resolverNacionalidadeBpa = (
  valorCadastro: any,
): {
  codigo: string | null;
  descricao?: string;
  origem: "numerico" | "texto" | "vazio" | "desconhecido";
  motivoErro?: string;
} => {
  if (valorCadastro === null || valorCadastro === undefined || String(valorCadastro).trim() === "") {
    return { codigo: null, origem: "vazio", motivoErro: "Sem valor no cadastro" };
  }
  const str = String(valorCadastro).trim();
  // Tentativa 1: numérico puro
  if (/^\d+$/.test(str)) {
    const num = somenteNumeros(str);
    if (num.length > 3)
      return { codigo: null, origem: "numerico", motivoErro: `Tamanho inválido (${num.length} dígitos)` };
    const codigo = num.padStart(3, "0");
    if (codigo === "000") return { codigo: null, origem: "numerico", motivoErro: "Código 000 não é aceito" };
    if (!NACIONALIDADE_BPA_VALIDAS.has(codigo)) {
      return { codigo: null, origem: "numerico", motivoErro: `Código ${codigo} fora da tabela SIA conhecida` };
    }
    return { codigo, origem: "numerico" };
  }
  // Tentativa 2: texto amigável -> mapeamento
  const norm = normalizarTextoNacionalidade(str);
  if (NACIONALIDADE_TEXTO_MAP[norm]) {
    return { codigo: NACIONALIDADE_TEXTO_MAP[norm], descricao: str, origem: "texto" };
  }
  // Tentativa 3: heurística por palavra-chave segura
  if (/\bbrasil/.test(norm) && /natural/.test(norm)) {
    return { codigo: "020", descricao: str, origem: "texto" };
  }
  if (/\bbrasil/.test(norm)) {
    return { codigo: "010", descricao: str, origem: "texto" };
  }
  return { codigo: null, origem: "desconhecido", motivoErro: `Valor textual não mapeado: "${str}"` };
};

const nacionalidadeBpa = (pac: any): { codigo: string | null; motivo?: string } => {
  const cd = pac?.custom_data || {};
  const raw = pac?.nacionalidade ?? cd.nacionalidade_codigo ?? cd.nacionalidade ?? cd.nacionalidadeCodigo;
  const res = resolverNacionalidadeBpa(raw);
  if (res.codigo) return { codigo: res.codigo };
  return { codigo: null, motivo: res.motivoErro };
};

const ConsultaSigtapIntegrada = React.lazy(() => import("./ConsultaSigtap"));

const BpaExportar: React.FC = () => {
  const { user } = useAuth();
  const { can, loading: permissionsLoading } = usePermissions();
  // Mesmo guard do módulo prontuário utilizado pela rota independente.
  const podeConsultarSigtap = Boolean(user && !permissionsLoading && (user.role?.toLowerCase().trim() === "master" || can("prontuario", "can_view")));
  const [abaAtiva, setAbaAtiva] = useState<"bpa" | "sigtap">("bpa");
  const [sigtapVisitado, setSigtapVisitado] = useState(false);
  const sigtapAtivo = podeConsultarSigtap && abaAtiva === "sigtap";
  const podeVerTodosProfissionais = user?.role === "master" || user?.role === "gestao";
  const correcaoAbertaRef = useRef<{
    aberta: boolean;
    categoria: string | null;
    scrollY: number;
  }>({ aberta: false, categoria: null, scrollY: 0 });
  const [formData, setFormData] = useState({
    competencia: "",
    unidade_id: "all",
    cnes: "",
    profissional_id: "all",
    cns_profissional: "",
    cbo: "",
    procedimento_padrao: "0301010072",
    municipio_padrao: "150530",
    exportar_com_pendencias: false,
    exportar_cbo_incompativel: true,
    incluir_agenda_sem_prontuario: false,
    // Filtros avançados (opcionais). Vazio/"todos" = comportamento atual.
    data_especifica: "",
    turno: "todos",
    blocos: [] as string[],
  });

  const [blockData, setBlockData] = useState<{ scope: string; rows: BpaAvailability[]; names: Map<string, string> }>({ scope: "", rows: [], names: new Map() });
  const [blocksLoading, setBlocksLoading] = useState(false);
  const [blocksError, setBlocksError] = useState("");
  const generatedBlockLabel = useRef("Todos os blocos");
  const blockScope = JSON.stringify([formData.competencia, formData.unidade_id, formData.profissional_id]);
  const blockOptions = useMemo(() => {
    if (blockData.scope !== blockScope) return [];
    const options = new Map<string, ReturnType<typeof describeBpaBlock>>();
    for (const d of blockData.rows) {
      if (d.vagas_por_hora !== 0 || (formData.data_especifica && !bpaAvailabilityOnDate(d, formData.data_especifica))) continue;
      const b = describeBpaBlock(d, blockData.names);
      if (formData.turno === "manha" && b.start >= "12:00") continue;
      if (formData.turno === "tarde" && b.start < "12:00") continue;
      if (formData.turno === "noite" && b.start < "18:00") continue;
      options.set(b.key, b);
    }
    return [...options.values()].sort((a, b) => a.start.localeCompare(b.start) || a.label.localeCompare(b.label, "pt-BR"));
  }, [blockData, blockScope, formData.data_especifica, formData.turno]);

  useEffect(() => {
    let cancelled = false;
    setFormData(prev => prev.blocos.length === 0 ? prev : { ...prev, blocos: [] as string[] });
    setBlocksError("");
    if (!/^\d{6}$/.test(formData.competencia) || formData.profissional_id === "all") {
      setBlocksLoading(false);
      return;
    }
    const year = Number(formData.competencia.slice(0, 4)), month = Number(formData.competencia.slice(4));
    if (year < 2000 || month < 1 || month > 12) return;
    setBlocksLoading(true);
    void (async () => {
      try {
        const start = `${formData.competencia.slice(0, 4)}-${String(month).padStart(2, "0")}-01`;
        const end = `${start.slice(0, 8)}${new Date(year, month, 0).getDate()}`;
        const [rows, config] = await Promise.all([
          fetchAllRowsBpa<BpaAvailability>(() => {
            let q = supabase.from("disponibilidades").select("id, profissional_id, unidade_id, sala_id, data_inicio, data_fim, dias_semana, hora_inicio, hora_fim, vagas_por_hora")
              .eq("profissional_id", formData.profissional_id).lte("data_inicio", end).gte("data_fim", start).order("id");
            if (formData.unidade_id !== "all") q = q.eq("unidade_id", formData.unidade_id);
            return q;
          }),
          supabase.from("system_config").select("configuracoes").eq("id", "default").maybeSingle(),
        ]);
        if (config.error) throw config.error;
        const turns = (config.data?.configuracoes as any)?.config_fluxo_atendimento?.turnos || [];
        if (!cancelled) setBlockData({ scope: blockScope, rows, names: new Map(turns.map((t: any) => [String(t.id), String(t.nome)])) });
      } catch {
        if (!cancelled) { setBlockData({ scope: "", rows: [], names: new Map() }); setBlocksError("Não foi possível carregar os blocos. Selecione novamente o profissional para tentar de novo."); }
      } finally { if (!cancelled) setBlocksLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [blockScope]);

  useEffect(() => {
    setFormData(prev => {
      const valid = prev.blocos.filter(key => key === UNKNOWN_BPA_BLOCK || blockOptions.some(b => b.key === key));
      return valid.length === prev.blocos.length ? prev : { ...prev, blocos: valid };
    });
  }, [blockOptions]);

  // Listas de procedimentos SIGTAP padrão (multi). Persistência em localStorage.
  // - procedimentosPadraoList: usado quando o profissional NÃO exige SIGTAP e
  //   nenhum código foi localizado no prontuário.
  // - procedimentosTecnicoEnfList: usado quando CBO === 322205 (Técnico de Enfermagem).
  const LS_KEY_PADRAO = "bpa_procedimentos_padrao_v1";
  const LS_KEY_TEC_ENF = "bpa_procedimentos_tec_enf_v1";
  const loadList = (key: string, fallback: string[]): string[] => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.map((s) => String(s).replace(/\D/g, "")).filter((s) => s.length >= 6 && s.length <= 10);
      return fallback;
    } catch {
      return fallback;
    }
  };
  const [procedimentosPadraoList, setProcedimentosPadraoList] = useState<string[]>(() =>
    loadList(LS_KEY_PADRAO, ["0301010072"]),
  );
  const [procedimentosTecnicoEnfList, setProcedimentosTecnicoEnfList] = useState<string[]>(() =>
    loadList(LS_KEY_TEC_ENF, ["0301100030", "0301100021", "0301100013"]),
  );
  useEffect(() => {
    try { localStorage.setItem(LS_KEY_PADRAO, JSON.stringify(procedimentosPadraoList)); } catch {}
  }, [procedimentosPadraoList]);
  // CID curinga por procedimento padrão — usado SOMENTE quando a linha não
  // tem nenhum CID real (procedimento, produção, prontuário ou paciente).
  const LS_KEY_PADRAO_CID = "bpa_procedimentos_padrao_cid_v1";
  const [cidPadraoMap, setCidPadraoMap] = useState<Record<string, string>>(() => {
    try {
      const obj = JSON.parse(localStorage.getItem(LS_KEY_PADRAO_CID) || "{}");
      return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try { localStorage.setItem(LS_KEY_PADRAO_CID, JSON.stringify(cidPadraoMap)); } catch {}
  }, [cidPadraoMap]);
  useEffect(() => {
    try { localStorage.setItem(LS_KEY_TEC_ENF, JSON.stringify(procedimentosTecnicoEnfList)); } catch {}
  }, [procedimentosTecnicoEnfList]);

  const [unidades, setUnidades] = useState<any[]>([]);
  const [profissionais, setProfissionais] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [generationSeconds, setGenerationSeconds] = useState(0);
  const [loadingData, setLoadingData] = useState(true);
  const [loadingProfissionais, setLoadingProfissionais] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const [results, setResults] = useState<{
    totalFound: number;
    exportedCount: number;
    txtExportedCount?: number;
    txtAudit?: Array<{ paciente: string; procedimento: string; motivos: string[] }>;
    warnings: string[];
    criticalCount: number;
    stats: {
      all: number;
      missingCns: number;
      missingSexo: number;
      inferredSexo: number;
      missingMunicipio: number;
      missingCbo: number;
      fallbackCbo: number;
      invalidCbo: number;
      defaultProc: number;
      invalidNascimento: number;
      missingNacionalidade: number;
      missingLogradouro: number;
      missingSigtap: number;
      rejectedProc: number;
      autoCorrected: number;
    };
    details: {
      all: any[];
      missingCns: any[];
      missingSexo: any[];
      inferredSexo: any[];
      missingMunicipio: any[];
      missingCbo: any[];
      fallbackCbo: any[];
      invalidCbo: any[];
      defaultProc: any[];
      invalidNascimento: any[];
      missingNacionalidade: any[];
      missingLogradouro: any[];
      missingSigtap: any[];
      rejectedProc: any[];
      autoCorrected: any[];
      critical: any[];
    };
    resumo?: {
      totalAtendimentos: number;
      totalOcorrenciasBrutas: number;
      totalRepeticoesEntreFontes: number;
      totalProcedimentosEncontrados: number;
      totalProcedimentosValidos: number;
      totalRegistros03: number;
      totalEliminacoesFinais: number;
      rejeitados: Array<{ paciente: string; data: string; codigo: string; cbo: string; motivo: string }>;
      municipios: string[];
      codigosIbge: string[];
      inconsistencias: string[];
      producaoMultipla: string[];
      cboDivergenciasExportadas: string[];
    } | null;

    error: string | null;

    fileName: string;
    confRows: any[];
    pendRows: any[];
    blobUrl: string | null;
    headerPreview: string | null;
    headerDetails: {
      tipo: string;
      identificacao: string;
      competencia: string;
      registros: string;
      totalFolhas: string;
      campoControle: string;
      tamanho: number;
      recordLength: number;
      headerHex: string;
      crlf: boolean;
      bom: boolean;
      firstRecordPreview: string;
      firstRecordLength: number;
    } | null;
  } | null>(null);

  // Modal de correção SIGTAP/CID (somente para pendência "Procedimento SIGTAP Ausente")
  const [resolverModal, setResolverModal] = useState<{ open: boolean; item: ResolverSigtapItem | null }>({
    open: false,
    item: null,
  });
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const conferenceCandidatesRef = useRef<BpaConferenceRow[]>([]);
  // Apenas para a Conferência impressa: procedimentos do prontuário que não
  // entraram no TXT por CID × procedimento. Não interfere no TXT nem contadores.
  type RejCidExtra = {
    prontId?: string; pacienteId?: string; cns?: string; cpf?: string; nasc?: string; sexo?: string; dataBpa?: string;
    cidsAdicionais?: string[];
    tipoLog?: string; logradouro?: string; numero?: string; bairro?: string;
  };
  const rejeitadosCidRef = useRef<Array<{ paciente: string; data: string; codigo: string; cid: string; origem?: string } & RejCidExtra>>([]);
  const registrarRejeicaoCid = (
    rej: { codigo?: string; cid?: string; origem?: string; rejeicoes?: string[] },
    paciente: string,
    data: string,
    extra: RejCidExtra = {},
  ) => {
    // Captura apenas rejeições exclusivamente por CID × procedimento (idade, faixa,
    // instrumento etc. ficam fora) para a Conferência impressa. Não interfere no TXT.
    const motivos = (rej.rejeicoes || []).filter((m) => String(m || "").trim());
    if (!motivos.length || !motivos.every((m) => /\bCID\b/i.test(String(m)))) return;
    rejeitadosCidRef.current.push({ paciente, data, codigo: String(rej.codigo || ""), cid: String(rej.cid || ""), origem: rej.origem, ...extra });
  };
  const extraRejeicao = (pront: any, pac: any, cns: string, nasc: string, sexo: string, dataBpa: string, cidsAdicionais: string[] = []): RejCidExtra => {
    const cd = (pac?.custom_data as any) || {};
    const pick = (...v: any[]) => String(v.find((x) => x !== undefined && x !== null && String(x).trim() !== "") ?? "");
    return {
      prontId: pront?.id, pacienteId: pront?.paciente_id || pac?.id, cidsAdicionais: [...cidsAdicionais], cns, cpf: pick(pac?.cpf, cd.cpf), nasc, sexo, dataBpa,
      tipoLog: pick(cd.codigo_logradouro, cd.tipo_logradouro_codigo, pac?.tipo_logradouro, cd.tipo_logradouro),
      logradouro: pick(pac?.logradouro, cd.logradouro, pac?.endereco, cd.endereco),
      numero: pick(pac?.numero, cd.numero) || "S/N",
      bairro: pick(pac?.bairro, cd.bairro),
    };
  };

  useEffect(() => {
    if (!loading) {
      setGenerationSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setGenerationSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    if (!results || loading) return;
    window.requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [results, loading]);

  useEffect(() => {
    fetchInitialData();
  }, []);

  // Carrega somente profissionais que realmente possuem atendimentos
  // finalizados na competência e unidade selecionadas. Funcionários de
  // recepção/administrativo deixam de aparecer por serem apenas "ativos".
  useEffect(() => {
    let cancelado = false;

    const carregarProfissionaisComAtendimento = async () => {
      const competencia = somenteNumeros(formData.competencia);
      const ano = Number(competencia.slice(0, 4));
      const mes = Number(competencia.slice(4, 6));

      if (competencia.length !== 6 || ano < 2000 || mes < 1 || mes > 12) {
        setProfissionais([]);
        setFormData((prev) => ({
          ...prev,
          profissional_id: "all",
          cns_profissional: "",
          cbo: "",
        }));
        return;
      }

      try {
        setLoadingProfissionais(true);
        const startDate = `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}-01`;
        const endDate = new Date(ano, mes, 0).toISOString().split("T")[0];

        // PERF: uma única RPC resolve no banco quais profissionais tiveram
        // atendimento na competência (prontuários finalizados + triagens de
        // técnicos + agendamentos com presença). Antes a tela baixava milhares
        // de linhas dessas três tabelas só para montar o combo.
        const { data: rpcRows, error: rpcError } = await (supabase as any).rpc(
          "bpa_profissionais_com_atendimento",
          {
            p_start: startDate,
            p_end: endDate,
            p_unidade_id: formData.unidade_id !== "all" ? formData.unidade_id : null,
          },
        );
        if (rpcError) throw rpcError;

        const profissionalIds = [
          ...new Set(
            ((rpcRows || []) as any[]).map((r: any) => r?.profissional_id).filter(Boolean),
          ),
        ] as string[];



        if (profissionalIds.length === 0) {
          if (!cancelado) {
            setProfissionais([]);
            setFormData((prev) => ({
              ...prev,
              profissional_id: "all",
              cns_profissional: "",
              cbo: "",
            }));
          }
          return;
        }

        const { data: funcionarios, error: funcionariosError } = await supabase
          .from("funcionarios")
          .select("*")
          .in("id", profissionalIds)
          .eq("ativo", true);

        if (funcionariosError) throw funcionariosError;

        if (!cancelado) {
          const listaCompleta = [...(funcionarios || [])].sort((a: any, b: any) =>
            String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"),
          );
          // Restrição por login: só Master e Gestão veem todos.
          const lista = podeVerTodosProfissionais
            ? listaCompleta
            : listaCompleta.filter((p: any) => p.id === user?.id);
          setProfissionais(lista);

          if (!podeVerTodosProfissionais) {
            const proprio = lista[0];
            setFormData((prev) => ({
              ...prev,
              profissional_id: proprio ? proprio.id : "all",
              cns_profissional: proprio ? ((proprio as any).cns || (proprio.custom_data as any)?.cns || "") : "",
              cbo: proprio ? obterCboValido(proprio) : "",
            }));
            return;
          }

          // Se o profissional anteriormente selecionado não possui atendimento
          // no novo filtro, volta para "Todos os profissionais com atendimento".
          setFormData((prev) =>
            prev.profissional_id === "all" || lista.some((p: any) => p.id === prev.profissional_id)
              ? prev
              : {
                  ...prev,
                  profissional_id: "all",
                  cns_profissional: "",
                  cbo: "",
                },
          );
        }
      } catch (err) {
        console.error("Erro ao carregar profissionais com atendimento:", err);
        if (!cancelado) {
          setProfissionais([]);
          toast.error("Não foi possível carregar os profissionais que realizaram atendimentos.");
        }
      } finally {
        if (!cancelado) setLoadingProfissionais(false);
      }
    };

    void carregarProfissionaisComAtendimento();
    return () => {
      cancelado = true;
    };
  }, [formData.competencia, formData.unidade_id, podeVerTodosProfissionais, user?.id]);

  const fetchInitialData = async () => {
    try {
      setLoadingData(true);
      const unidadesRes = await supabase.from("unidades").select("*").eq("ativo", true);

      if (unidadesRes.error) throw unidadesRes.error;

      setUnidades(unidadesRes.data || []);
    } catch (err: any) {
      console.error("Erro ao carregar dados iniciais:", err);
      toast.error("Erro ao carregar unidades");
    } finally {
      setLoadingData(false);
    }
  };

  const handleUnidadeChange = (unidadeId: string) => {
    const unidade = unidades.find((u) => u.id === unidadeId);
    const customData = unidade?.custom_data as any;
    const cnes = customData?.cnes || "";
    setFormData((prev) => ({
      ...prev,
      unidade_id: unidadeId,
      cnes,
      profissional_id: "all",
      cns_profissional: "",
      cbo: "",
    }));
  };

  const handleProfissionalChange = (profId: string) => {
    const prof = profissionais.find((p) => p.id === profId);
    const customData = prof?.custom_data as any;
    const cns = prof?.cns || customData?.cns || "";
    const cbo = obterCboValido(prof);

    setFormData((prev) => ({
      ...prev,
      profissional_id: profId,
      cns_profissional: cns,
      cbo: cbo,
    }));

    if (profId !== "all" && !cbo) {
      toast.warning("Este profissional não possui CBO numérico de 6 dígitos cadastrado.");
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === "cbo") {
      const numeric = somenteNumeros(value);
      if (numeric.length > 6) return;
      setFormData((prev) => ({ ...prev, [name]: numeric }));
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleLimpar = () => {
    setFormData({
      competencia: "",
      unidade_id: "all",
      cnes: "",
      profissional_id: "all",
      cns_profissional: "",
      cbo: "",
      procedimento_padrao: "0301010072",
      municipio_padrao: "150530",
      exportar_com_pendencias: false,
      exportar_cbo_incompativel: true,
      incluir_agenda_sem_prontuario: false,
      data_especifica: "",
      turno: "todos",
      blocos: [] as string[],
    });
    setResults(null);
    setSelectedCategory(null);
  };

  // Limpa apenas os filtros avançados, preservando competência, unidade,
  // profissional, fallbacks e os Procedimentos Padrão.
  const handleLimparFiltrosAvancados = () => {
    setFormData((prev) => ({ ...prev, data_especifica: "", turno: "todos", blocos: [] as string[] }));
  };

  const handleGerar = async () => {
    conferenceCandidatesRef.current = [];
    setResults(null);
    setSelectedCategory(null);
    if (formData.blocos.length > 0 && (blocksLoading || blockData.scope !== blockScope || blocksError)) {
      toast.error("Aguarde o carregamento dos blocos antes de gerar a exportação.");
      return;
    }
    const selectedLabels = formData.blocos.map(key => {
      if (key === UNKNOWN_BPA_BLOCK) return "Sem bloco identificado";
      const block = blockOptions.find(b => b.key === key);
      if (!block) return "";
      const unitName = formData.unidade_id === "all" && unidades.find(u => u.id === block.unit)?.nome;
      return block.label + (unitName ? ` · ${unitName}` : "");
    });
    if (selectedLabels.some(label => !label)) { toast.error("Selecione novamente os blocos de atendimento."); return; }
    generatedBlockLabel.current = selectedLabels.join("; ") || "Todos os blocos";

    if (formData.competencia.length !== 6 || isNaN(Number(formData.competencia))) {
      toast.error("Competência deve ter 6 dígitos (AAAAMM)");
      return;
    }

    // Filtro avançado: a data específica precisa pertencer à competência.
    if (formData.data_especifica) {
      const compDaData = formData.data_especifica.slice(0, 7).replace("-", "");
      if (compDaData !== formData.competencia) {
        const mesNome = new Date(
          Number(formData.competencia.slice(0, 4)),
          Number(formData.competencia.slice(4, 6)) - 1,
          1,
        ).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
        toast.error(
          `A data selecionada não pertence à competência ${formData.competencia}. Selecione uma data dentro de ${mesNome}.`,
        );
        return;
      }
    }

    setLoading(true);
    const warnings: string[] = [];
    const stats = {
      all: 0,
      missingCns: 0,
      missingSexo: 0,
      inferredSexo: 0,
      missingMunicipio: 0,
      missingCbo: 0,
      fallbackCbo: 0,
      invalidCbo: 0,
      defaultProc: 0,
      invalidNascimento: 0,
      missingNacionalidade: 0,
      missingLogradouro: 0,
      missingSigtap: 0,
      rejectedProc: 0,
      autoCorrected: 0,
    };

    const details = {
      all: [] as any[],
      missingCns: [] as any[],
      missingSexo: [] as any[],
      inferredSexo: [] as any[],
      missingMunicipio: [] as any[],
      missingCbo: [] as any[],
      fallbackCbo: [] as any[],
      invalidCbo: [] as any[],
      defaultProc: [] as any[],
      invalidNascimento: [] as any[],
      missingNacionalidade: [] as any[],
      missingLogradouro: [] as any[],
      missingSigtap: [] as any[],
      rejectedProc: [] as any[],
      autoCorrected: [] as any[],
      critical: [] as any[],
    };

    // Resumo de integridade final (permissivo para encontrar, rigoroso para exportar)
    const resumoIntegridade = {
      totalAtendimentos: 0,
      totalOcorrenciasBrutas: 0,
      totalRepeticoesEntreFontes: 0,
      totalProcedimentosEncontrados: 0,
      totalProcedimentosValidos: 0,
      totalRegistros03: 0,
      totalEliminacoesFinais: 0,
      rejeitados: [] as Array<{ paciente: string; data: string; codigo: string; cbo: string; motivo: string }>,
      municipios: [] as string[],
      codigosIbge: [] as string[],
      inconsistencias: [] as string[],
      producaoMultipla: [] as string[],
      cboDivergenciasExportadas: [] as string[],
    };
    const municipiosSet = new Set<string>();
    const ibgeSet = new Set<string>();



    try {
      const { competencia } = formData;
      const ano = competencia.substring(0, 4);
      const mes = competencia.substring(4, 6);

      // Filtro avançado de data: estreita a janela da competência para o dia
      // escolhido. Todas as consultas seguintes já usam este par, então o
      // pipeline (coleta, consolidação, validação, TXT) segue idêntico.
      const startDate = formData.data_especifica || `${ano}-${mes}-01`;
      const endDate =
        formData.data_especifica ||
        new Date(parseInt(ano), parseInt(mes), 0).toISOString().split("T")[0];
      // Start independent sources together; paging within each source stays bounded.
      const PAGE = 1000;
      const loadProntuarios = async () => {
        const prontuariosOriginais: any[] = [];
        for (let offset = 0; ; offset += PAGE) {
          let query = (supabase as any)
            .from("prontuarios")
            .select("*")
            .gte("data_atendimento", startDate)
            .lte("data_atendimento", endDate)
            .eq("status", "finalizado")
            .order("id", { ascending: true })
            .range(offset, offset + PAGE - 1);

          if (formData.unidade_id !== "all") {
            query = query.eq("unidade_id", formData.unidade_id);
          }
          if (formData.profissional_id !== "all") {
            query = query.eq("profissional_id", formData.profissional_id);
          }

          const { data: pageRows, error: pError } = await query;
          if (pError) throw pError;
          prontuariosOriginais.push(...(pageRows || []));
          if (!pageRows || pageRows.length < PAGE) break;
        }

        return prontuariosOriginais;
      };
      const loadBpaConfiguration = async () => {
        let triagemSigtapDefault = "";
        let bpaConfigValue: any = {};
        let systemConfigValue: any = {};
        try {
          const [{ data: cfgRowTr }, { data: systemCfgRow }] = await Promise.all([
            (supabase as any)
              .from("system_config")
              .select("configuracoes")
              .eq("id", "bpa_config")
              .maybeSingle(),
            (supabase as any)
              .from("system_config")
              .select("configuracoes")
              .eq("id", "default")
              .maybeSingle(),
          ]);
          bpaConfigValue = cfgRowTr?.configuracoes || {};
          systemConfigValue = systemCfgRow?.configuracoes || {};
          triagemSigtapDefault = String(bpaConfigValue.bpa_triagem_sigtap || "").replace(/\D/g, "");
        } catch {
          /* sem config → cai no procedimento padrão da exportação */
        }

        return {triagemSigtapDefault,bpaConfigValue,systemConfigValue};
      };
      const loadTriagensPeriodo = () => fetchAllRowsBpa<any>(() => {
        let q = (supabase as any)
          .from("triage_records")
          .select("id, agendamento_id, tecnico_id, criado_em")
          .gte("criado_em", `${startDate}T00:00:00`)
          .lte("criado_em", `${endDate}T23:59:59`)
          .not("tecnico_id", "is", null)
          .order("id", { ascending: true });
        if (formData.profissional_id !== "all") {
          q = q.eq("tecnico_id", formData.profissional_id);
        }
        return q;
      });
      const [catalogoOficial,prontuariosOriginais,{triagemSigtapDefault,bpaConfigValue,systemConfigValue},triagensPeriodo] = await Promise.all([
        loadBpaSigtapCatalog(competencia),loadProntuarios(),loadBpaConfiguration(),loadTriagensPeriodo(),
      ]);
      const competenciaRefSigtap = getCompetenciaReferenciaCatalogo(catalogoOficial);
      if (competenciaRefSigtap && competenciaRefSigtap !== competencia) {
        toast.info(
          `Tabela SIGTAP ${competencia} ainda não publicada pelo DATASUS. Conferência feita com a referência oficial mais recente (${competenciaRefSigtap}).`,
        );
      }

      // === Base da validação final BPA-I (SIGTAP × CBO × competência) ===
      const validacaoCtxBase = {
        competencia: formData.competencia,
        catalogoOficial,
        permitirCboIncompativel: formData.exportar_cbo_incompativel,
        restricoes: (bpaConfigValue.sigtap_restricoes || {}) as Record<string, any>,
        permitidosPorCbo: (bpaConfigValue.sigtap_permitidos_por_cbo || {}) as Record<string, string[]>,
        bloqueadosPorCbo: (bpaConfigValue.sigtap_bloqueados_por_cbo || {}) as Record<string, string[]>,
        liberarTodos: !!bpaConfigValue.sigtap_liberar_todos,
      };



      const agIdsTriagem = [
        ...new Set(((triagensPeriodo as any[]) || []).map((t) => t.agendamento_id).filter(Boolean)),
      ] as string[];
      const agsTriagemMap = new Map<string, any>();
      for (let i = 0; i < agIdsTriagem.length; i += 500) {
        const parte = agIdsTriagem.slice(i, i + 500);
        const agsTr = await fetchAllRowsBpa<any>(() =>
          (supabase as any)
            .from("agendamentos")
            .select("id, paciente_id, paciente_nome, unidade_id, data")
            .in("id", parte)
            .order("id", { ascending: true }),
        );
        (agsTr || []).forEach((a: any) => agsTriagemMap.set(a.id, a));
      }

      const prontuariosTriagem = ((triagensPeriodo as any[]) || [])
        .map((t: any) => {
          const ag = t.agendamento_id ? agsTriagemMap.get(t.agendamento_id) : null;
          const unidadeIdTr = ag?.unidade_id || (formData.unidade_id !== "all" ? formData.unidade_id : null);
          if (formData.unidade_id !== "all" && unidadeIdTr !== formData.unidade_id) return null;
          if (!ag?.paciente_id) return null;
          const dataAtend = (ag?.data || String(t.criado_em || "").slice(0, 10)) as string;
          return {
            id: `triagem:${t.id}`,
            paciente_id: ag.paciente_id,
            paciente_nome: ag.paciente_nome || "",
            profissional_id: t.tecnico_id,
            profissional_nome: "",
            unidade_id: unidadeIdTr,
            data_atendimento: dataAtend,
            hora_atendimento: String(t.criado_em || "").slice(11, 16),
            status: "finalizado",
            tipo_registro: "triagem",
            hipotese: "",
            procedimentos_texto: "",
            outro_procedimento: "",
            origem: "Triagem",
            custom_data: {
              procedimento_sigtap: triagemSigtapDefault || "",
            },
          };
        })
        .filter(Boolean) as any[];

      // Evita duplicidade caso já exista prontuário para mesmo paciente/profissional/data.
      const chavesPront = new Set(
        ((prontuariosOriginais as any[]) || []).map(
          (p) => `${p.paciente_id}|${p.profissional_id}|${String(p.data_atendimento).slice(0, 10)}`,
        ),
      );
      const triagensInseridas = prontuariosTriagem.filter(
        (t) => !chavesPront.has(`${t.paciente_id}|${t.profissional_id}|${String(t.data_atendimento).slice(0, 10)}`),
      );
      const prontuarios: any[] = [...((prontuariosOriginais as any[]) || []), ...triagensInseridas];

      // CIDs do PTS (pts_cid) por paciente — fallback quando o prontuário não tem CID.
      const ptsCidPorPaciente = new Map<string, Array<{ profissional: string; cid: string }>>();
      const pacIdsPts = Array.from(new Set(prontuarios.map((p: any) => String(p.paciente_id || "")).filter(Boolean)));
      const loadPtsCids = async () => {
        try {
          for (let i = 0; i < pacIdsPts.length; i += 300) {
            const lote = pacIdsPts.slice(i, i + 300);
            const ptsRows = await fetchAllRowsBpa<any>(() => (supabase as any)
              .from("pts").select("id, patient_id, professional_id, status, updated_at").in("patient_id", lote).order("id"));
            const ptsAtivos = ((ptsRows || []) as any[]).filter((r) => !/cancel|inativ|exclu/i.test(String(r.status || "")));
            const ids = ptsAtivos.map((r) => r.id);
            if (!ids.length) continue;
            const cidRows: any[] = [];
            for (let j = 0; j < ids.length; j += 300) {
              cidRows.push(...await fetchAllRowsBpa<any>(() => (supabase as any).from("pts_cid")
                .select("pts_id, cid_codigo").in("pts_id", ids.slice(j, j + 300)).order("pts_id").order("cid_codigo")));
            }
            const porPts = new Map<string, string[]>();
            for (const c of (cidRows || []) as any[]) {
              const l = porPts.get(c.pts_id) || []; l.push(String(c.cid_codigo || "")); porPts.set(c.pts_id, l);
            }
            ptsAtivos.sort((x, y) => String(y.updated_at || "").localeCompare(String(x.updated_at || "")));
            for (const r of ptsAtivos) {
              const cid = extrairCodigosCid(porPts.get(r.id) || []).join(" / ");
              if (!cid) continue;
              const l = ptsCidPorPaciente.get(String(r.patient_id)) || [];
              l.push({ profissional: String(r.professional_id || ""), cid });
              ptsCidPorPaciente.set(String(r.patient_id), l);
            }
          }
        } catch (e) { throw new Error("Não foi possível consultar os CIDs do PTS. Tente gerar novamente."); }
      };
      const cidPtsDoAtendimento = (pront: any): string => {
        const l = ptsCidPorPaciente.get(String(pront?.paciente_id || "")) || [];
        return (l.find((x) => x.profissional === String(pront?.profissional_id || "")) || l[0])?.cid || "";
      };

      // === Inclusão de pacientes da AGENDA sem prontuário ===
      // Sempre injeta agendamentos com presença confirmada que já tenham
      // produção manual (custom_data.bpa_manual) salva — assim, após corrigir
      // uma vez, a exportação seguinte reaproveita automaticamente o SIGTAP/CID.
      // Quando o checkbox "Incluir pacientes da Agenda sem prontuário" estiver
      // ligado, também traz os agendamentos AINDA sem bpa_manual para que o
      // usuário possa corrigir pelo mesmo modal. Não cria prontuário nem PTS.
      try {
        const STATUS_PRESENCA = [
          "concluido",
          "confirmado_chegada",
          "aguardando_atendimento",
          "em_atendimento",
          "falta",
          "paciente_faltou",
        ];
        // Exceção autorizada (Odontologia — JÉSSICA CARDOSO QUEIROZ): a agenda
        // dela não recebe encerramento de atendimento, os registros ficam em
        // "apto_atendimento"/"confirmado". Somente para este profissional, e
        // somente quando os DOIS checkboxes estão marcados, esses status também
        // são considerados presença presumida.
        const PROF_PRESENCA_PRESUMIDA = "f444b6b3-86f7-4bed-8b54-ce40482e8061";
        const STATUS_PRESUMIDOS = ["apto_atendimento", "confirmado"];
        const presumirJessica =
          !!formData.incluir_agenda_sem_prontuario && !!formData.exportar_com_pendencias;
        const statusConsulta = presumirJessica
          ? [...STATUS_PRESENCA, ...STATUS_PRESUMIDOS]
          : STATUS_PRESENCA;
        const loadAgendaRows = () => fetchAllRowsBpa<any>(() => {
          let q = (supabase as any)
            .from("agendamentos")
            .select("id, paciente_id, paciente_nome, profissional_id, profissional_nome, unidade_id, data, hora, custom_data, status")
            .gte("data", startDate)
            .lte("data", endDate)
            .in("status", statusConsulta)
            .order("id", { ascending: true });
          if (formData.unidade_id !== "all") q = q.eq("unidade_id", formData.unidade_id);
          if (formData.profissional_id !== "all") q = q.eq("profissional_id", formData.profissional_id);
          return q;
        });

        // Fase 6: exames diagnósticos com laudo liberado e SIGTAP cadastrado.
        // O status geral do agendamento continua "confirmado"; o laudo vive em custom_data.
        const loadDiagnosticRows = () => fetchAllRowsBpa<any>(() => {
          let q = (supabase as any)
            .from("agendamentos")
            .select("id, paciente_id, paciente_nome, profissional_id, profissional_nome, unidade_id, data, hora, custom_data, status, tipo")
            .gte("data", startDate)
            .lte("data", endDate)
            .ilike("tipo", "exame")
            .eq("custom_data->>status_exame", "laudo_liberado")
            .order("id", { ascending: true });
          if (formData.unidade_id !== "all") q = q.eq("unidade_id", formData.unidade_id);
          if (formData.profissional_id !== "all") q = q.eq("profissional_id", formData.profissional_id);
          return q;
        }).catch(() => []);
        const [agsRowsRaw,diagRowsRaw] = await Promise.all([loadAgendaRows(),loadDiagnosticRows()]);
        // Status presumidos valem exclusivamente para o profissional autorizado.
        const agsRows = ((agsRowsRaw as any[]) || []).filter(
          (a) =>
            !STATUS_PRESUMIDOS.includes(String(a?.status)) ||
            a?.profissional_id === PROF_PRESENCA_PRESUMIDA,
        );


        const agsIdsExistentes = new Set(agsRows.map((a: any) => a.id));
        const diagIds = new Set<string>();
        ((diagRowsRaw as any[]) || []).forEach((a) => {
          const codigo = getDiagnosticBpaSigtap(a);
          if (!codigo) return;
          diagIds.add(a.id);
          const linha = { ...a, custom_data: { ...(a.custom_data || {}), bpa_manual: a.custom_data?.bpa_manual || { sigtap: codigo, origem: "exame_diagnostico" } } };
          if (agsIdsExistentes.has(a.id)) {
            const idx = agsRows.findIndex((r: any) => r.id === a.id);
            if (idx >= 0 && !agsRows[idx]?.custom_data?.bpa_manual?.sigtap) agsRows[idx] = linha;
          } else agsRows.push(linha);
        });

        // Chaves de prontuário/triagem já cobertos: mesmo paciente+profissional+data
        const cobertos = new Set<string>(
          (prontuarios as any[]).map(
            (p) => `${p.paciente_id}|${p.profissional_id}|${String(p.data_atendimento).slice(0, 10)}`,
          ),
        );
        const incluirSemBpa = !!formData.incluir_agenda_sem_prontuario;
        const sinteticos = ((agsRows as any[]) || [])
          .filter((a) => a?.paciente_id && a?.profissional_id && a?.unidade_id && a?.data)
          .filter(
            (a) =>
              diagIds.has(a.id) ||
              !cobertos.has(
                `${a.paciente_id}|${a.profissional_id}|${String(a.data).slice(0, 10)}`,
              ),
          )
          .map((a) => {
            const cd = (a.custom_data as any) || {};
            const manual = (cd.bpa_manual as any) || null;
            const sigtapManual = manual?.sigtap ? String(manual.sigtap).replace(/\D/g, "") : "";
            const cidManual = manual?.cid ? String(manual.cid).toUpperCase() : "";
            return {
              id: `agenda:${a.id}`,
              agendamento_id: a.id,
              paciente_id: a.paciente_id,
              paciente_nome: a.paciente_nome || "",
              profissional_id: a.profissional_id,
              profissional_nome: a.profissional_nome || "",
              unidade_id: a.unidade_id,
              data_atendimento: String(a.data).slice(0, 10),
              hora_atendimento: String(a.hora || "").slice(0, 5),
              status: "finalizado",
              tipo_registro: "agenda_sem_prontuario",
              hipotese: "",
              procedimentos_texto: "",
              outro_procedimento: "",
              origem: "AGENDA_SEM_PRONTUARIO",
              custom_data: {
                procedimento_sigtap: sigtapManual,
                cid: cidManual,
                bpa_manual: manual,
              },
              _hasManual: !!sigtapManual,
              _isFalta: ["falta", "paciente_faltou"].includes(String(a.status || "")),
            };
          })
          // Faltas entram sempre na produção, com procedimento resolvido pela
          // cascata (sessão/PTS → CBO do profissional → padrão do formulário).
          .filter((s) => s._hasManual || incluirSemBpa || s._isFalta);

        if (sinteticos.length > 0) {
          prontuarios.push(...sinteticos);
        }
      } catch (e) {
        console.warn("[BPA-Exportar] falha ao injetar agenda sem prontuário:", e);
      }

      // This single selection feeds validation, preview, TXT, Excel and print.
      if (formData.blocos.length > 0) {
        const appointments = await fetchAllRowsBpa<any>(() => {
          let q = supabase.from("agendamentos").select("id, paciente_id, profissional_id, unidade_id, data, hora")
            .gte("data", startDate).lte("data", endDate).eq("profissional_id", formData.profissional_id).order("id");
          if (formData.unidade_id !== "all") q = q.eq("unidade_id", formData.unidade_id);
          return q;
        });
        const resolveBlock = createBpaAttendanceBlockResolver(appointments, blockData.rows, blockData.names);
        const selected = filterBpaAttendanceBlocks(prontuarios, formData.blocos, resolveBlock);
        const unknown = prontuarios.filter(p => resolveBlock(p) === UNKNOWN_BPA_BLOCK).length;
        warnings.push(`Bloco de atendimento: ${generatedBlockLabel.current}. ${selected.length} atendimento(s) selecionado(s).`);
        if (unknown && !formData.blocos.includes(UNKNOWN_BPA_BLOCK)) warnings.push(`${unknown} atendimento(s) sem bloco identificado não foram incluídos neste recorte. Confira-os em “Sem bloco identificado” ou “Todos os blocos”.`);
        prontuarios.splice(0, prontuarios.length, ...selected);
      }

      // === Filtro avançado de turno ===
      // Aplica-se apenas à SELEÇÃO dos atendimentos, antes de qualquer coleta
      // de procedimentos. Usa a mesma convenção de período do sistema
      // (< 12:00 Manhã, < 18:00 Tarde, senão Noite).
      // IMPORTANTE: o horário de referência é o do ATENDIMENTO AGENDADO, não o
      // horário em que o prontuário foi digitado (que costuma ser horas depois).
      if (formData.turno && formData.turno !== "todos") {
        // Mesma regra da Agenda: Manhã < 12:00; Tarde ≥ 12:00 (a Agenda não
        // separa noite). "Noite" só seleciona horários agendados ≥ 18:00.
        const casaTurno = (hora: string, turno: string): boolean | null => {
          const h = String(hora || "").slice(0, 5);
          if (!/^\d{2}:\d{2}$/.test(h)) return null;
          if (turno === "manha") return h < "12:00";
          if (turno === "tarde") return h >= "12:00";
          if (turno === "noite") return h >= "18:00";
          return true;
        };

        // Resolve a hora da agenda em lote: por agendamento_id e, como
        // reserva, por paciente + profissional + data.
        const horaPorAgendamento = new Map<string, string>();
        const horaPorChave = new Map<string, string>();
        try {
          const agIdsTurno = [
            ...new Set(
              prontuarios
                .map((p: any) => p?.agendamento_id)
                .filter((v: any) => !!v)
                .map((v: any) => String(v)),
            ),
          ] as string[];
          for (let i = 0; i < agIdsTurno.length; i += 500) {
            const parte = agIdsTurno.slice(i, i + 500);
            const { data: agHoras } = await (supabase as any)
              .from("agendamentos")
              .select("id, hora")
              .in("id", parte);
            (agHoras || []).forEach((a: any) => {
              if (a?.id && a?.hora) horaPorAgendamento.set(String(a.id), String(a.hora).slice(0, 5));
            });
          }
          const semVinculo = prontuarios.some(
            (p: any) => !horaPorAgendamento.has(String(p?.agendamento_id || "")),
          );
          if (semVinculo) {
            const agsDia = await fetchAllRowsBpa<any>(() => {
              let q = (supabase as any)
                .from("agendamentos")
                .select("id, paciente_id, profissional_id, data, hora")
                .gte("data", startDate)
                .lte("data", endDate)
                .order("id", { ascending: true });
              if (formData.unidade_id !== "all") q = q.eq("unidade_id", formData.unidade_id);
              if (formData.profissional_id !== "all") q = q.eq("profissional_id", formData.profissional_id);
              return q;
            });
            ((agsDia as any[]) || []).forEach((a: any) => {
              const k = `${a.paciente_id}|${a.profissional_id}|${String(a.data).slice(0, 10)}`;
              const h = String(a?.hora || "").slice(0, 5);
              if (!h) return;
              const atual = horaPorChave.get(k);
              if (!atual || h < atual) horaPorChave.set(k, h);
            });
          }
        } catch (e) {
          console.warn("[BPA-Exportar] falha ao resolver hora da agenda para turno:", e);
        }

        const horaDeReferencia = (p: any): string =>
          horaPorAgendamento.get(String(p?.agendamento_id || "")) ||
          horaPorChave.get(`${p?.paciente_id}|${p?.profissional_id}|${String(p?.data_atendimento || "").slice(0, 10)}`) ||
          String(p?.hora_atendimento || "").slice(0, 5);

        let semHora = 0;
        const filtrados = prontuarios.filter((p: any) => {
          const ok = casaTurno(horaDeReferencia(p), formData.turno);
          if (ok === null) {
            // Sem horário conhecido: mantém na exportação para não perder
            // produção válida, apenas informa no resumo.
            semHora++;
            return true;
          }
          return ok;
        });
        const foraDoTurno = prontuarios.length - filtrados.length;
        if (foraDoTurno > 0) {
          warnings.push(
            `Filtro de turno: ${foraDoTurno} atendimento(s) fora do turno selecionado foram desconsiderados.`,
          );
        }
        if (semHora > 0) {
          warnings.push(
            `${semHora} atendimento(s) sem horário identificado foram mantidos na exportação (não classificáveis por turno).`,
          );
        }
        prontuarios.length = 0;
        prontuarios.push(...filtrados);
      }

      if (!prontuarios || prontuarios.length === 0) {

        setResults({
          totalFound: 0,
          exportedCount: 0,
          warnings: ["Nenhum prontuário finalizado encontrado para esta competência e filtros."],
          criticalCount: 0,
          stats,
          details,
          error: null,
          fileName: "",
          blobUrl: null,
          confRows: [],
          pendRows: [],
          headerPreview: null,
          headerDetails: null,
        });
        setLoading(false);
        return;
      }

      const pacienteIds = [...new Set(prontuarios.map((p: any) => p.paciente_id).filter(Boolean))] as string[];
      const profIds = [...new Set(prontuarios.map((p: any) => p.profissional_id).filter(Boolean))] as string[];
      const unidadeIds = [...new Set(prontuarios.map((p: any) => p.unidade_id).filter(Boolean))] as string[];

      // paciente_id é o vínculo oficial. Nome não deve ser usado para escolher
      // outro cadastro, pois pode mudar e pode haver homônimos/duplicidades.
      const [pacientesRows, funcionariosRows, unidadesRows] = await Promise.all([
        loadBpaEntitiesByIds(pacienteIds, "pacientes", async (batch) => {
          const { data, error } = await supabase.from("pacientes").select("*").in("id", batch);
          return { data, error };
        }),
        loadBpaEntitiesByIds(profIds, "profissionais", async (batch) => {
          const { data, error } = await supabase.from("funcionarios").select("*").in("id", batch);
          return { data, error };
        }),
        loadBpaEntitiesByIds(unidadeIds, "unidades", async (batch) => {
          const { data, error } = await supabase.from("unidades").select("*").in("id", batch);
          return { data, error };
        }),
      ]);

      const pacMap = new Map(pacientesRows.map((p: any) => [String(p.id), p]));
      const funcMap = new Map(funcionariosRows.map((f) => [f.id, f]));
      const unitMap = new Map(unidadesRows.map((u) => [u.id, u]));

      // Fonte exclusiva de código + descrição do logradouro no Registro 03.
      // Sem mapa manual ou código inventado: uma falha mantém o texto e gera alerta.
      let dneCatalog: DneLogradouroEntry[] = [];
      const loadDneCatalog = async () => {
        try {
          dneCatalog = await fetchAllRowsBpa<DneLogradouroEntry>(() =>
            supabase.from("logradouros_dne").select("codigo, descricao").order("descricao", { ascending: true }),
          );
        } catch (error) {
          console.warn("[BPA-Exportar] catálogo DNE indisponível; nenhum código será inferido.", error);
          warnings.push("Catálogo DNE indisponível: os códigos de logradouro não serão inventados e exigirão auditoria.");
        }

      };

      // === Procedimentos Aditivos por Competência ===
      // Lê pacientes.custom_data.bpa_aditivos[] e indexa por paciente_id,
      // filtrando pela competência atual (ou "*" = todas as competências).
      // Cada aditivo gera 1 linha BPA-I extra por sessão exportada do paciente.
      const aditivosByPaciente = new Map<string, Array<{ codigo: string; nome?: string; cid?: string }>>();
      const competenciaAtual = String(formData.competencia || "").replace(/\D/g, "");
      pacMap.forEach((pac: any, pid: string) => {
        const lista = Array.isArray(pac?.custom_data?.bpa_aditivos) ? pac.custom_data.bpa_aditivos : [];
        const filtrados: Array<{ codigo: string; nome?: string; cid?: string }> = [];
        const vistos = new Set<string>();
        for (const a of lista) {
          const comp = String(a?.competencia || "").replace(/\D/g, "");
          if (comp && comp !== "*" && comp !== competenciaAtual) continue;
          const cod = somenteNumeros(a?.codigo || a?.codigo_sigtap || "");
          if (!cod || cod.length < 6 || cod.length > 10) continue;
          const codNorm = cod.padStart(10, "0").slice(-10);
          if (vistos.has(codNorm)) continue;
          vistos.add(codNorm);
          filtrados.push({ codigo: codNorm, nome: a?.nome, cid: a?.cid });
        }
        if (filtrados.length) aditivosByPaciente.set(pid, filtrados);
      });

      // === Pré-carrega informações de CEP (ViaCEP) para validar município/IBGE ===
      // (c) Só consulta CEPs de pacientes cujo município_ibge está faltando/inválido.
      // Quando o cadastro já tem IBGE de 6 dígitos, pulamos a chamada externa —
      // isso elimina o gargalo principal nas execuções repetidas.
      const cepsParaConsulta: string[] = [];
      prontuarios.forEach((pr: any) => {
        const pac = pacMap.get(String(pr.paciente_id)) as any;
        const cd = (pac?.custom_data as any) || {};
        const munCadastro = somenteNumeros(pac?.municipio || cd?.municipio_ibge || "").slice(0, 6);
        const cadastroValido = munCadastro.length === 6 && munCadastro !== "000000";
        if (cadastroValido) return; // não precisa consultar ViaCEP
        const c = normalizeCep(pac?.cep || cd.cep);
        if (c) cepsParaConsulta.push(c);
      });
      let cepInfoMap = new Map<string, CepInfo>();
      const loadCepInfo = async () => {
        try {
          cepInfoMap = await fetchCepInfoMap(cepsParaConsulta);
        } catch (e) {
          console.warn("[BPA-Exportar] ViaCEP indisponível — município será resolvido pelo cadastro/padrão.", e);
        }


      };

      // === Carga de SIGTAP via prontuario_procedimentos (todas as profissões) ===
      // Alguns prontuários gravam o procedimento somente na tabela vinculada
      // prontuario_procedimentos -> procedimentos.codigo_sigtap, sem espelhar em
      // custom_data. Carregamos isso para evitar falso "SIGTAP ausente".
      const prontIdsAll = prontuarios
        .map((p: any) => String(p?.id || "").trim())
        // Somente prontuários clínicos reais podem consultar prontuario_procedimentos.
        // Registros virtuais agenda:/triagem: continuam disponíveis no fluxo BPA,
        // mas nunca são enviados ao filtro UUID do banco.
        .filter((id: string) => UUID_REGEX_BPA.test(id));
      const sigtapItensPorProntuario = new Map<string, Array<{ codigo: string; cid?: string }>>();
      const sigtapPorProntuario = new Map<string, string[]>();
      const loadLinkedProcedures = async () => {
        if (prontIdsAll.length > 0) {
          const ppRows: any[] = [];
          for (let i = 0; i < prontIdsAll.length; i += 500) {
            const batch = prontIdsAll.slice(i, i + 500);
            for (let offset = 0; ; offset += PAGE) {
              const { data: rows, error: ppErr } = await (supabase as any)
                .from("prontuario_procedimentos")
                .select("id, prontuario_id, procedimento_id, cids_selecionados")
                .in("prontuario_id", batch)
                .order("id", { ascending: true })
                .range(offset, offset + PAGE - 1);
              if (ppErr) throw ppErr;
              ppRows.push(...(rows || []));
              if (!rows || rows.length < PAGE) break;
            }
          }
          const procIds = [...new Set((ppRows || []).map((r: any) => r.procedimento_id).filter(Boolean))] as string[];
          const codigoPorProcId = await resolverCodigosSigtapPorProcedimentoId(procIds);
          (ppRows || []).forEach((r: any) => {
            const code = codigoPorProcId.get(String(r.procedimento_id));
            if (!code) {
              console.warn(
                `[BPA-Exportar] procedimento_id ${r.procedimento_id || "vazio"} sem código SIGTAP resolvido ` +
                  `(prontuario_id ${r.prontuario_id || "vazio"}).`,
              );
              return;
            }
            const cid = extrairCodigosCid(r.cids_selecionados).join(" / ");
            const itens = sigtapItensPorProntuario.get(r.prontuario_id) || [];
            if (!itens.some((item) => item.codigo === code && (item.cid || "") === cid)) {
              itens.push({ codigo: code, cid });
              sigtapItensPorProntuario.set(r.prontuario_id, itens);
            }
            const lista = sigtapPorProntuario.get(r.prontuario_id) || [];
            if (!lista.includes(code)) {
              lista.push(code);
              sigtapPorProntuario.set(r.prontuario_id, lista);
            }
          });
        }

      };

      // === Fallback profundo via sessões/ciclos de tratamento ===
      // Mantém vínculo entre sessões do mesmo ciclo para recuperar CID ausente
      // sem misturar tratamentos, pacientes, profissionais ou unidades.
      const sigtapPorSessaoTratamento = new Map<string, string[]>();
      const cidCandidatosPorCiclo = new Map<string, Array<any>>();
      const cidCandidatosMesmoPaciente: Array<any> = [];
      const sessaoMetaPorAgendamento = new Map<string, any>();
      const prontuarioPorAgendamento = new Map<string, any>();
      // A exportação pode filtrar prontuários por bloco/turno. Esses filtros
      // selecionam o que será exportado, mas não podem remover uma sessão válida
      // usada apenas como referência de CID no mesmo ciclo de tratamento.
      (prontuariosOriginais || []).forEach((p: any) => {
        if (p?.agendamento_id && p?.id) prontuarioPorAgendamento.set(String(p.agendamento_id), p);
      });
      // Preserva também registros sintéticos/currentes que não existam na consulta
      // original, sem substituir um prontuário clínico já vinculado.
      (prontuarios || []).forEach((p: any) => {
        const id = String(p?.agendamento_id || "");
        if (id && p?.id && !prontuarioPorAgendamento.has(id)) prontuarioPorAgendamento.set(id, p);
      });
      const loadPeriodSessions = async () => {
        let etapaConsultaSessoes = "preparação da consulta";
        try {
        const sessoesRows: any[] = [];
        for (let i = 0; i < pacienteIds.length; i += BPA_CYCLE_QUERY_BATCH) {
          const batch = pacienteIds.slice(i, i + BPA_CYCLE_QUERY_BATCH);
          etapaConsultaSessoes = `consulta das sessões da competência (lote ${Math.floor(i / BPA_CYCLE_QUERY_BATCH) + 1}, ${batch.length} pacientes)`;
          sessoesRows.push(...await fetchAllRowsBpa<any>(() => {
            let q = (supabase as any)
              .from("treatment_sessions")
              .select("id, cycle_id, patient_id, professional_id, appointment_id, session_number, scheduled_date, status, procedure_done")
              .in("patient_id", batch)
              .gte("scheduled_date", startDate)
              .lte("scheduled_date", endDate)
              .in("status", ["realizada", "falta", "paciente_faltou"])
              .order("id", { ascending: true });
            if (formData.profissional_id !== "all") {
              q = q.eq("professional_id", formData.profissional_id);
            }
            return q;
          }));
        }
        return sessoesRows;
        } catch (error) {
          throw new Error(`Falha ao consultar sessões realizadas para o BPA-I. Etapa: ${etapaConsultaSessoes}. ${formatBpaQueryError(error)}`);
        }
      };
      const [sessoesRows] = await Promise.all([
        loadPeriodSessions(),loadPtsCids(),loadLinkedProcedures(),loadCepInfo(),loadDneCatalog(),
      ]);
      let etapaConsultaSessoes = "preparação da consulta";
      try {
        const sessoesDaCompetencia = (sessoesRows || []).filter((s: any) => s?.patient_id && s?.professional_id && s?.scheduled_date);
        const cycleIds = [...new Set(sessoesDaCompetencia.map((s: any) => s.cycle_id).filter(Boolean))] as string[];
        const cycleMap = new Map<string, any>();
        if (cycleIds.length > 0) {
          for (let i = 0; i < cycleIds.length; i += BPA_CYCLE_QUERY_BATCH) {
            etapaConsultaSessoes = `leitura dos ciclos de tratamento (lote ${Math.floor(i / BPA_CYCLE_QUERY_BATCH) + 1})`;
            const { data: cyclesRows, error } = await (supabase as any)
              .from("treatment_cycles")
              .select("id, patient_id, professional_id, unit_id")
              .in("id", cycleIds.slice(i, i + BPA_CYCLE_QUERY_BATCH));
            if (error) throw error;
            (cyclesRows || []).forEach((c: any) => cycleMap.set(String(c.id), c));
          }
        }

        // Amplia a leitura para TODAS as sessões dos ciclos encontrados no período,
        // inclusive sessões em competências anteriores e posteriores. Assim a
        // exportação mensal consegue aproveitar uma referência clínica de outro mês.
        const sessoesCicloRows: any[] = [];
        for (let i = 0; i < cycleIds.length; i += BPA_CYCLE_QUERY_BATCH) {
          // A consulta pode retornar milhares de sessões para os ciclos da competência.
          // Pagina explicitamente para não truncar em 1.000 linhas (limite padrão do PostgREST)
          // e perder justamente as sessões históricas que contêm o CID de referência.
          etapaConsultaSessoes = `leitura de todas as sessões dos ciclos (lote ${Math.floor(i / BPA_CYCLE_QUERY_BATCH) + 1})`;
          sessoesCicloRows.push(...await fetchAllRowsBpa<any>(() => (supabase as any)
            .from("treatment_sessions")
            .select("id, cycle_id, patient_id, professional_id, appointment_id, session_number, scheduled_date, status, procedure_done")
            .in("cycle_id", cycleIds.slice(i, i + BPA_CYCLE_QUERY_BATCH))
            .in("status", ["realizada", "falta", "paciente_faltou"])
            .order("session_number", { ascending: true })
            .order("scheduled_date", { ascending: true })));
        }
        const sessoes = sessoesCicloRows.filter((s: any) => s?.patient_id && s?.professional_id && s?.scheduled_date);

        // Carrega os prontuários vinculados às sessões do ciclo fora da competência.
        // A consulta é restrita aos agendamentos desses ciclos, não ao cadastro inteiro.
        const appointmentIdsCiclo = [...new Set(sessoes.map((s: any) => String(s.appointment_id || "")).filter(Boolean))];
        const appointmentsSemProntuario = appointmentIdsCiclo.filter((id) => !prontuarioPorAgendamento.has(id));
        const prontuariosCicloExtras: any[] = [];
        for (let i = 0; i < appointmentsSemProntuario.length; i += BPA_CYCLE_QUERY_BATCH) {
          const batch = appointmentsSemProntuario.slice(i, i + BPA_CYCLE_QUERY_BATCH);
          etapaConsultaSessoes = `leitura dos prontuários das sessões de referência (lote ${Math.floor(i / BPA_CYCLE_QUERY_BATCH) + 1})`;
          prontuariosCicloExtras.push(...await fetchAllRowsBpa<any>(() => (supabase as any)
            .from("prontuarios")
            .select("*")
            .in("agendamento_id", batch)
            .order("data_atendimento", { ascending: true })));
        }
        prontuariosCicloExtras.forEach((p: any) => {
          if (p?.agendamento_id && p?.id) prontuarioPorAgendamento.set(String(p.agendamento_id), p);
        });

        // Busca os CIDs de TODOS os prontuários de referência do ciclo que ainda
        // não tiveram seus procedimentos carregados na seleção exportável. Isso
        // inclui sessões da competência ocultadas apenas por bloco/turno, além das
        // sessões históricas fora do mês, preservando procedimento × CID.
        const prontIdsJaCarregados = new Set(prontIdsAll.map((id: any) => String(id)));
        const prontIdsCicloExtras = [...new Set([
          ...prontuariosCicloExtras.map((p: any) => String(p?.id || "").trim()),
          ...Array.from(prontuarioPorAgendamento.values()).map((p: any) => String(p?.id || "").trim()),
        ].filter((id) =>
          UUID_REGEX_BPA.test(id) && !prontIdsJaCarregados.has(id)
        ))];
        const ppRowsCicloExtras: any[] = [];
        for (let i = 0; i < prontIdsCicloExtras.length; i += BPA_CYCLE_QUERY_BATCH) {
          const batch = prontIdsCicloExtras.slice(i, i + BPA_CYCLE_QUERY_BATCH);
          etapaConsultaSessoes = `leitura dos procedimentos vinculados aos prontuários de referência (lote ${Math.floor(i / BPA_CYCLE_QUERY_BATCH) + 1})`;
          ppRowsCicloExtras.push(...await fetchAllRowsBpa<any>(() => (supabase as any)
            .from("prontuario_procedimentos")
            .select("id, prontuario_id, procedimento_id, cids_selecionados")
            .in("prontuario_id", batch)
            .order("id", { ascending: true })));
        }
        const procIdsCicloExtras = [...new Set(ppRowsCicloExtras.map((r: any) => r.procedimento_id).filter(Boolean))];
        etapaConsultaSessoes = "resolução dos códigos SIGTAP dos prontuários de referência";
        const codigoPorProcCicloExtras = await resolverCodigosSigtapPorProcedimentoId(procIdsCicloExtras);
        ppRowsCicloExtras.forEach((r: any) => {
          const code = codigoPorProcCicloExtras.get(String(r.procedimento_id));
          if (!code) return;
          const items = sigtapItensPorProntuario.get(String(r.prontuario_id)) || [];
          const cid = extrairCodigosCid(r.cids_selecionados).join(" / ");
          if (!items.some((item) => item.codigo === code && (item.cid || "") === cid)) {
            items.push({ codigo: code, cid });
            sigtapItensPorProntuario.set(String(r.prontuario_id), items);
          }
        });

        // Fallback solicitado para o PDF: se faltar CID, permite aproveitar
        // somente de outro dia do MESMO paciente e do MESMO SIGTAP.
        // A fonte precisa ser outro prontuário finalizado com CID vinculado
        // individualmente ao procedimento; não depende de haver ciclo na sessão-alvo.
        cidCandidatosMesmoPaciente.length = 0;
        for (const prontuarioFonte of prontuarioPorAgendamento.values()) {
          const appointmentIdFonte = String(prontuarioFonte?.agendamento_id || "");
          const patientIdFonte = String(prontuarioFonte?.paciente_id || "");
          const dateFonte = String(prontuarioFonte?.data_atendimento || "").slice(0, 10);
          if (!appointmentIdFonte || !patientIdFonte || !dateFonte ||
              String(prontuarioFonte?.status || "").toLowerCase() !== "finalizado") continue;
          const itensFonte = sigtapItensPorProntuario.get(String(prontuarioFonte.id)) || [];
          for (const itemFonte of itensFonte) {
            const cidsFonte = extrairCodigosCid(itemFonte.cid);
            if (!cidsFonte.length) continue;
            cidCandidatosMesmoPaciente.push({
              patientId: patientIdFonte,
              procedureCode: somenteNumeros(itemFonte.codigo),
              appointmentId: appointmentIdFonte,
              scheduledDate: dateFonte,
              status: String(prontuarioFonte.status),
              cids: cidsFonte,
            });
          }
        }

        const procIdsSessao = sessoes.map((s: any) => s.procedure_done).filter(Boolean);
        etapaConsultaSessoes = "resolução dos códigos SIGTAP das sessões";
        const codigoPorProcSessao = await resolverCodigosSigtapPorProcedimentoId(procIdsSessao);
        sessoes.forEach((s: any) => {
          const cycle = s.cycle_id ? cycleMap.get(String(s.cycle_id)) : null;
          if (!cycle?.unit_id || String(cycle.patient_id) !== String(s.patient_id) ||
              String(cycle.professional_id) !== String(s.professional_id)) return;
          if (formData.unidade_id !== "all" && cycle?.unit_id && cycle.unit_id !== formData.unidade_id) return;
          const appointmentId = String(s.appointment_id || "");
          const linkedProntuario = appointmentId ? prontuarioPorAgendamento.get(appointmentId) : null;
          const prontuarioVinculadoValido = !!linkedProntuario &&
            String(linkedProntuario.paciente_id || "") === String(s.patient_id) &&
            String(linkedProntuario.profissional_id || "") === String(s.professional_id) &&
            String(linkedProntuario.unidade_id || "") === String(cycle.unit_id) &&
            String(linkedProntuario.data_atendimento || "").slice(0, 10) === String(s.scheduled_date).slice(0, 10);
          const linkedItems = prontuarioVinculadoValido
            ? (sigtapItensPorProntuario.get(String(linkedProntuario.id)) || [])
            : [];
          const linkedCodes = [...new Set(linkedItems.map((item) => somenteNumeros(item.codigo)).filter(Boolean))];

          // A sessão-alvo mantém seus metadados mesmo quando procedure_done é texto
          // ou não resolve sozinho; o procedimento da linha do BPA fará o match final.
          if (appointmentId) {
            sessaoMetaPorAgendamento.set(appointmentId, {
              cycleId: String(s.cycle_id || ""),
              patientId: String(s.patient_id),
              professionalId: String(s.professional_id),
              unitId: String(cycle.unit_id),
              appointmentId,
              sessionNumber: Number(s.session_number) > 0 ? Number(s.session_number) : null,
              scheduledDate: String(s.scheduled_date).slice(0, 10),
            });
          }

          // O campo procedure_done pode conter uma descrição concatenada de vários
          // procedimentos. A fonte mais precisa é prontuario_procedimentos, que mantém
          // o vínculo individual procedimento_id × cids_selecionados.
          const codeFallback = codigoPorProcSessao.get(String(s.procedure_done)) || (linkedCodes.length === 1 ? linkedCodes[0] : "");
          const sessionCodes = [...new Set([
            ...linkedItems.map((item) => somenteNumeros(item.codigo)).filter(Boolean),
            somenteNumeros(codeFallback),
          ].filter(Boolean))];
          if (!sessionCodes.length) return;
          const key = [String(s.patient_id), String(s.professional_id), String(cycle.unit_id), String(s.scheduled_date).slice(0, 10)].join("|");
          const lista = sigtapPorSessaoTratamento.get(key) || [];
          sessionCodes.forEach((code) => {
            if (!lista.includes(code)) lista.push(code);
          });
          sigtapPorSessaoTratamento.set(key, lista);

          // Só sessões realizadas, com prontuário exatamente vinculado e CID explícito
          // no item daquele procedimento podem fornecer referência a outra sessão.
          if (prontuarioVinculadoValido && String(s.status).toLowerCase() === "realizada") {
            const explicit = resolveBpaCidDetails({ prontuario: linkedProntuario });
            sessionCodes.forEach((code) => {
              const procedureCids = linkedItems
                .filter((item) => somenteNumeros(item.codigo) === code)
                .flatMap((item) => extrairCodigosCid(item.cid));
              // CID geral do prontuário só é reaproveitado quando há um único
              // procedimento SIGTAP vinculado; nunca é copiado entre procedimentos.
              const sourceCids = procedureCids.length
                ? procedureCids
                : sessionCodes.length === 1
                  ? [explicit.cid, ...explicit.adicionais].filter(Boolean)
                  : [];
              if (!sourceCids.length) return;
              const candidateKey = [String(s.cycle_id), code].join("|");
              const candidates = cidCandidatosPorCiclo.get(candidateKey) || [];
              candidates.push({
                cycleId: String(s.cycle_id), procedureCode: code,
                patientId: String(s.patient_id), professionalId: String(s.professional_id),
                unitId: String(cycle.unit_id), appointmentId,
                sessionNumber: s.session_number, scheduledDate: String(s.scheduled_date).slice(0, 10),
                status: String(s.status), cids: sourceCids,
              });
              cidCandidatosPorCiclo.set(candidateKey, candidates);
            });
          }
        });
      } catch (e) {
        const detalhe = formatBpaQueryError(e);
        console.error("[BPA-Exportar] falha na consulta das sessões/ciclos:", etapaConsultaSessoes, detalhe);
        throw new Error(`Falha ao consultar sessões realizadas para o BPA-I. Etapa: ${etapaConsultaSessoes}. ${detalhe}`);
      }

      // BPA-Produção auxilia na resolução; a Exportar só usa procedimentos
      // planejados no PTS quando também constam de uma sessão realizada do dia.
      const producaoByPront = new Map<
        string,
        Array<{
          codigo_sigtap: string;
          cid: string;
          fonte_procedimento: string;
          fonte_cid: string;
          fonte_resolucao: string;
          status: string;
        }>
      >();
      try {
        // (e) Reaproveita bpaConfigValue já carregado acima — sem nova ida ao banco.
        const triagemSigtapPadrao = String(bpaConfigValue?.bpa_triagem_sigtap || "").replace(/\D/g, "");

        const linhasProducaoSvc = await bpaService.resolveBpaProcedimentosECids({
          competencia: formData.competencia,
          unidadeId: formData.unidade_id !== "all" ? formData.unidade_id : undefined,
          profissionalId: formData.profissional_id !== "all" ? formData.profissional_id : undefined,
          triagemSigtapPadrao,
        });

        for (const ln of linhasProducaoSvc) {
          if (!ln.prontuario_id) continue;
          const item = {
            codigo_sigtap: ln.codigo_sigtap || "",
            cid: ln.cid || "",
            fonte_procedimento: ln.fonte_procedimento || "",
            fonte_cid: ln.fonte_cid || "",
            fonte_resolucao: ln.fonte_resolucao || "",
            status: ln.status_bpa || "",
          };
          const lista = producaoByPront.get(ln.prontuario_id) || [];
          const chave = `${item.codigo_sigtap}|${item.cid}|${item.fonte_resolucao}`;
          if (!lista.some((atual) => `${atual.codigo_sigtap}|${atual.cid}|${atual.fonte_resolucao}` === chave)) {
            lista.push(item);
            producaoByPront.set(ln.prontuario_id, lista);
          }
        }
        console.log("[BPA-Exportar] resoluções herdadas do BPA-Produção:", producaoByPront.size);
      } catch (e) {
        console.warn("[BPA-Exportar] falha ao consultar bpaService (fallback para lógica local):", e);
      }

      let exportedCount = 0;
      let conferenceCount = 0;
      const conferenceOnlyCns: Array<Record<string, unknown>> = [];
      const conferenceExcludedIds = new Set<string>();
      const txtAudit: Array<{ paciente: string; procedimento: string; motivos: string[] }> = [];
      let criticalCount = 0;
      const linhasProducao: string[] = [];
      const itensControle: Array<{ procedimento: string; quantidade: string }> = [];
      const confRows: any[] = [];
      const pendRows: any[] = [];
      rejeitadosCidRef.current = [];
      const chavesAtendimentos = new Set<string>();
      const chavesLinhasBpa = new Set<string>();
      const errosEstruturais: Array<BpaLayoutIssue & {
        paciente: string;
        data: string;
        linha: number;
        procedimento?: string;
        expected?: string;
        found?: string;
      }> = [];

      let hasError = false;

      // Linhas de Produção
      prontuarios.forEach((pront: any, index: number) => {
        const pac = pacMap.get(String(pront.paciente_id)) as any;
        const prof = funcMap.get(pront.profissional_id) as any;
        const unit = unitMap.get(pront.unidade_id) as any;

        const ident = pac?.nome || pront.paciente_nome || `Registro ${index + 1}`;
        const itemDetail = {
          id: pront.id,
          paciente_id: pront.paciente_id,
          paciente_nome: ident,
          paciente_cpf: primeiroValorPreenchido(pac?.cpf, (pac?.custom_data as any)?.cpf),
          paciente_nascimento: primeiroValorPreenchido(
            pac?.data_nascimento,
            (pac?.custom_data as any)?.data_nascimento,
          ),
          data_atendimento: pront.data_atendimento,
          profissional_id: pront.profissional_id,
          profissional_nome: prof?.nome || "Profissional não encontrado",
          unidade_id: pront.unidade_id,
          unidade_nome: unit?.nome || "Unidade não encontrada",
          procedimento: pront.custom_data?.procedimento_sigtap || pront.outro_procedimento,
          cns_paciente: primeiroValorPreenchido(pac?.cns, (pac?.custom_data as any)?.cns),
          sexo: pac?.sexo,
          municipio: pac?.municipio || (pac?.custom_data as any)?.municipio_ibge,
          cbo: obterCboValido(prof),
          tipo_registro: pront.tipo_registro,
          agendamento_id: pront.agendamento_id || null,
          origem: pront.tipo_registro === "agenda_sem_prontuario" ? "AGENDA_SEM_PRONTUARIO" : undefined,
        };

        if (!isBpaAttendanceInCompetence(pront.data_atendimento, competencia, formData.data_especifica)) {
          const motivo = "Atendimento fora da competência selecionada";
          resumoIntegridade.rejeitados.push({
            paciente: ident, data: String(pront.data_atendimento || ""), codigo: "—",
            cbo: String(itemDetail.cbo || ""), motivo,
          });
          warnings.push(`${ident}: ${motivo} (${String(pront.data_atendimento || "sem data")}).`);
          details.rejectedProc.push({ ...itemDetail, pendencia: motivo, valor_atual: String(pront.data_atendimento || "sem data"), motivo });
          stats.rejectedProc++;
          return;
        }

        // Lista mestre: TODOS os registros da competência (com ou sem pendência).
        // Permite ao usuário abrir o modal e adicionar Procedimentos Aditivos
        // mesmo em prontuários considerados "limpos".
        stats.all++;
        details.all.push({
          ...itemDetail,
          pendencia: "Sem pendência",
          valor_atual: "Registro válido",
        });


        // Consolida atendimentos iguais sem descartar prontuários antes da
        // leitura dos procedimentos. A deduplicação acontece só no nível da
        // linha BPA-I: mesmo paciente/profissional/unidade/data + SIGTAP + CID.
        const chaveAtendimento = [
          String(pront.paciente_id || ""),
          String(pront.profissional_id || ""),
          String(pront.unidade_id || ""),
          String(pront.data_atendimento || "").slice(0, 10),
        ].join("|");

        if (chavesAtendimentos.has(chaveAtendimento)) {
          warnings.push(
            `${ident}: outro prontuário no mesmo paciente/profissional/unidade/data foi consolidado por linha BPA-I.`,
          );
        } else {
          chavesAtendimentos.add(chaveAtendimento);
        }

        // Sem o paciente correspondente ao paciente_id do prontuário não é
        // seguro usar outro cadastro por semelhança de nome.
        if (!pac) {
          criticalCount++;
          const pacienteId = String(pront.paciente_id || "Vazio");
          const motivo =
            `Vínculo inválido: o prontuário aponta para o paciente_id ${pacienteId}, ` +
            `mas esse cadastro não foi encontrado. Prontuário: ${pront.id}.`;
          warnings.push(`${ident}: ${motivo}`);
          details.critical.push({
            ...itemDetail,
            pendencia: "Vínculo de paciente inválido",
            valor_atual: motivo,
          });
          return;
        }

        // O nome atual da tabela pacientes é sempre a fonte oficial. Se o
        // prontuário ainda guardar o nome antigo, apenas registramos o ajuste.
        if (pront.paciente_nome && chaveNomePaciente(pront.paciente_nome) !== chaveNomePaciente(pac.nome)) {
          warnings.push(
            `${pac.nome}: nome do prontuário estava desatualizado ` +
              `("${pront.paciente_nome}"). Foi usado o nome atual do cadastro pelo paciente_id ${pac.id}.`,
          );
        }

        let isCritical = false;
        const errosCadastro: string[] = [];

        // CNS Paciente — validação oficial (mod-11), com substituição automática
        // por outro CNS válido cadastrado, quando disponível.
        const cnsPick = pickValidCnsPaciente(pac);
        const cpfPacienteValido = hasValidBpaPatientCpf(primeiroValorPreenchido(pac?.cpf, (pac?.custom_data as any)?.cpf));
        // Nunca substituir um CNS existente por 000000000000000. Um valor
        // cadastrado com 15 dígitos permanece rastreável no registro final;
        // ausência real só é emitida em branco quando o usuário autoriza pendências.
        const cnsOriginalDigits = somenteNumeros(cnsPick.original);
        const cns_pac = cnsPick.cns || (cnsOriginalDigits.length === 15 ? cnsOriginalDigits : "");
        if (!cnsPick.cns && !cpfPacienteValido) {
          isCritical = true;
          errosCadastro.push(cnsPick.original ? `CNS inválido (${cnsPick.original})` : "CNS ausente");
          stats.missingCns++;
          const detalhe = cnsPick.original
            ? `CNS original "${cnsPick.original}" reprovado na validação oficial e sem alternativa válida no cadastro.`
            : "CNS do paciente ausente.";
          warnings.push(`${ident}: ${detalhe}`);
          details.missingCns.push({
            ...itemDetail,
            pendencia: "CNS Ausente/Inválido",
            valor_atual: cnsPick.original || "Vazio",
          });
        } else if (!cnsPick.cns && cpfPacienteValido) {
          // O TXT aceita CPF; a aba de pendências do Excel mantém seu retrato anterior.
          conferenceOnlyCns.push({ ...itemDetail, pendencia: "CNS Ausente/Inválido", valor_atual: cnsPick.original || "Vazio" });
          if (!formData.exportar_com_pendencias) conferenceExcludedIds.add(String(pront.id));
        } else if (cnsPick.substituido) {
          stats.autoCorrected++;
          details.autoCorrected.push({
            ...itemDetail,
            pendencia: "CNS substituído",
            valor_atual: `Original "${cnsPick.original}" inválido → usado "${cnsPick.cns}" (fonte: ${cnsPick.fonte})`,
          });
        }

        // Sexo
        let sexo = " ";
        const raw_sexo = (pac?.sexo || (pac?.custom_data as any)?.sexo || "").toUpperCase();
        if (raw_sexo.startsWith("M") || raw_sexo === "MASCULINO" || raw_sexo === "MALE") {
          sexo = "M";
        } else if (raw_sexo.startsWith("F") || raw_sexo === "FEMININO" || raw_sexo === "FEMALE") {
          sexo = "F";
        } else {
          const inferred = inferirSexoPorNome(pac?.nome || pront.paciente_nome || "");
          if (inferred) {
            sexo = inferred;
            stats.inferredSexo++;
            details.inferredSexo.push({
              ...itemDetail,
              pendencia: "Sexo Inferido",
              valor_atual: "Indefinido",
              sugestao: inferred,
            });
          } else {
            isCritical = true;
            errosCadastro.push("Sexo ausente ou não reconhecido");
            stats.missingSexo++;
            warnings.push(`${ident}: Sexo do paciente não informado.`);
            details.missingSexo.push({ ...itemDetail, pendencia: "Sexo Indefinido", valor_atual: "Vazio" });
          }
        }

        // Nascimento
        const raw_nasc = primeiroValorPreenchido(pac?.data_nascimento, (pac?.custom_data as any)?.data_nascimento);
        const data_nasc = formatarData(raw_nasc);
        if (data_nasc === "00000000") {
          isCritical = true;
          errosCadastro.push(`Nascimento inválido (${raw_nasc || "vazio"})`);
          stats.invalidNascimento++;
          warnings.push(`${ident}: Data de nascimento inválida (${raw_nasc || "Vazio"}).`);
          details.invalidNascimento.push({
            ...itemDetail,
            pendencia: "Nascimento Inválido",
            valor_atual: raw_nasc || "Vazio",
          });
        }

        // Município — resolve via cadastro + CEP (ViaCEP) + padrão da exportação.
        // Quando o CEP do paciente pertence a outro município, ajusta IBGE.
        const mun_raw = pac?.municipio || (pac?.custom_data as any)?.municipio_ibge;
        const cepNormalizado = normalizeCep(pac?.cep || (pac?.custom_data as any)?.cep);
        const cepInfo = cepNormalizado ? cepInfoMap.get(cepNormalizado) : undefined;
        const munRes = resolveMunicipioBpa({
          municipioCadastro: mun_raw,
          cepInfo,
          municipioPadrao: formData.municipio_padrao,
        });
        const municipio = munRes.codigo;
        if (!municipio || municipio.length !== 6 || municipio === "000000") {
          isCritical = true;
          errosCadastro.push(`Município/IBGE inválido (${mun_raw || "vazio"})`);
          stats.missingMunicipio++;
          warnings.push(`${ident}: Município de residência inválido ou ausente.`);
          details.missingMunicipio.push({
            ...itemDetail,
            pendencia: "Município Inválido",
            valor_atual: mun_raw || "Vazio",
          });
        } else if (munRes.autoCorrigido) {
          stats.autoCorrected++;
          details.autoCorrected.push({
            ...itemDetail,
            pendencia: munRes.fonte === "cep" ? "Município ajustado pelo CEP" : "Município corrigido",
            valor_atual: `${munRes.motivo || ""} (final: ${municipio})`,
          });
        } else if (munRes.motivo) {
          warnings.push(`${ident}: ${munRes.motivo}.`);
          resumoIntegridade.inconsistencias.push(`${ident}: ${munRes.motivo}.`);
        }

        if (isCritical) {
          criticalCount++;
          details.critical.push({
            ...itemDetail,
            pendencia: "Erro Crítico no cadastro do paciente",
            valor_atual: errosCadastro.join(" + ") || "Motivo não identificado",
          });
        }

        // Mantém a população original da Conferência/Excel; CPF alternativo só libera o TXT.
        const conferenceEligible = formData.exportar_com_pendencias || (!isCritical && Boolean(cnsPick.cns));
        // Se não for crítico ou se o usuário permitiu exportar com pendências
        if (!isCritical || formData.exportar_com_pendencias) {
          const unitCd = unit?.custom_data as any;
          const cnes = zfill(unitCd?.cnes || unit?.cnes || formData.cnes, 7);
          const profCd = prof?.custom_data as any;
          const cns_prof = zfill(prof?.cns || profCd?.cns || formData.cns_profissional, 15);

          let cbo_raw = obterCboValido(prof);
          if (!cbo_raw) {
            cbo_raw = somenteNumeros(formData.cbo);
            if (cbo_raw.length === 6) {
              stats.fallbackCbo++;
            } else {
              stats.missingCbo++;
            }
          }
          const cbo = zfill(cbo_raw, 6);

          let pendenciaPaciente = false;
          const motivosPendencia: string[] = [];
          const sigtapReq = profissaoExigeSigtap(prof);
          // Origem do SIGTAP varia por profissão:
          //   psicólogo / fonoaudiólogo / nutricionista → Prontuário (campo fixo, custom_data
          //     ou tabela vinculada prontuario_procedimentos)
          //   fisioterapeuta → as fontes acima e a sessão realizada do dia
          const permiteMultiplosSigtap = profissionalPermiteMultiplosSigtap(prof);
          const sigtapTodos = extrairTodosSigtapDoProntuario(pront);
          const sigtapVinculadoItens = sigtapItensPorProntuario.get(pront.id) || [];
          const sigtapVinculadoList = sigtapVinculadoItens.length
            ? sigtapVinculadoItens.map((item) => item.codigo)
            : sigtapPorProntuario.get(pront.id) || [];
          const chaveSessaoTratamento = [
            String(pront.paciente_id || ""),
            String(pront.profissional_id || ""),
            String(pront.unidade_id || ""),
            String(pront.data_atendimento || "").slice(0, 10),
          ].join("|");
          const sigtapSessaoList = sigtapPorSessaoTratamento.get(chaveSessaoTratamento) || [];
          const fontesConsultadas = fontesSigtapParaCategoria(sigtapReq.categoria, prof);

          // === Override unificado com BPA-Produção (Psico/Fono/Fisio/Nutri) ===
          const producaoResolvidaList = sigtapReq.exige ? producaoByPront.get(pront.id) || [] : [];

          // === Coleta consolidada de TODOS os procedimentos a exportar ===
          // Suporta múltiplos SIGTAPs no mesmo atendimento (ex.: Fisio + Psico
          // em prontuários distintos OU vários procedimentos do mesmo prontuário).
          const codigosColetados: Array<{ codigo: string; origem: string; cid?: string }> = [];
          const dedupeSomentePorCodigo = permiteMultiplosSigtap;
          const addCodigo = (codigo: string, origem: string, cid?: string) => {
            const c = sigtapCodigoExibicao(codigo);
            const cidNorm = extrairCodigoCid(cid);
            if (!c) return;
            codigosColetados.push({ codigo: c, origem, cid: cidNorm });
          };
          // 1) Todos os SIGTAPs do prontuário (custom_data, campos fixos, arrays).
          for (const t of sigtapTodos) addCodigo(t.codigo, `Prontuário:${t.campo}`);
          // 2) Todos os SIGTAPs vinculados (prontuario_procedimentos).
          if (sigtapVinculadoItens.length) {
            for (const item of sigtapVinculadoItens) addCodigo(item.codigo, "Procedimentos vinculados", item.cid);
          } else {
            for (const c of sigtapVinculadoList) addCodigo(c, "Procedimentos vinculados");
          }
          // 2.5) SIGTAPs vinculados à sessão recorrente do mesmo paciente/profissional/data.
          for (const c of sigtapSessaoList) addCodigo(c, "Sessão de Tratamento");
          // 3) Resolução do BPA-Produção: PTS é planejamento, não execução.
          // A sessão realizada do mesmo paciente/profissional/unidade/data
          // precisa comprovar o código antes que uma resolução de PTS seja usada.
          if (sigtapReq.exige && producaoResolvidaList.length > 0) {
            for (const ln of producaoResolvidaList) {
              const codigoResolvido = sigtapCodigoExibicao(ln.codigo_sigtap);
              if (!includeBpaProductionResolution(
                ln.fonte_procedimento,
                codigoResolvido,
                sigtapSessaoList,
              )) continue;
              addCodigo(
                ln.codigo_sigtap,
                `bpaService:${ln.fonte_resolucao || "resolvido"}`,
                ln.fonte_cid === "pts" && !sigtapSessaoList.includes(codigoResolvido) ? "" : ln.cid,
              );
            }
          }
          // 4.5) Técnico de Enfermagem (CBO 322205): injeta toda a lista de
          // procedimentos cadastrados — gera 1 linha BPA-I para cada código.
          const cboParaInjecao = obterCboValido(prof);
          if (cboParaInjecao === "322205" && codigosColetados.length === 0) {
            for (const c of procedimentosTecnicoEnfList) {
              addCodigo(c, "Padrão (Téc. Enfermagem)");
            }
          }
          // 4.6) Procedimentos Aditivos por Competência (configurados em
          // pacientes.custom_data.bpa_aditivos). Somam-se aos clínicos — geram
          // 1 linha BPA-I extra por sessão. Set já garante deduplicação.
          const aditivosPac = pront.paciente_id ? aditivosByPaciente.get(String(pront.paciente_id)) || [] : [];
          for (const a of aditivosPac) {
            addCodigo(a.codigo, "Aditivo (competência)");
          }
          // 5) Procedimentos padrão do form (lista vazia e profissão NÃO exige).
          if (codigosColetados.length === 0 && !sigtapReq.exige) {
            for (const c of procedimentosPadraoList) {
              addCodigo(c, "Padrão (form)");
            }
            if (codigosColetados.length === 0 && formData.procedimento_padrao) {
              addCodigo(formData.procedimento_padrao, "Padrão (form)");
            }
          }
          // 5.1) Fallback oficial: CBOs 223710 (Fisio), 223605 (Fono), 223810 (Nutri)
          // e 223236 (Cirurgião-Dentista / Odontopediatra) sem nenhum SIGTAP
          // coletado → usa 0301010048 (Consulta nível superior na atenção
          // especializada — exceto médico). Não altera fluxo: só preenche o
          // vazio antes do bloqueio por pendência.
          {
            const cboFallback = obterCboValido(prof);
            const CBOS_CONSULTA_PADRAO = new Set(["223710", "223605", "223810", "223236"]);
            if (codigosColetados.length === 0 && CBOS_CONSULTA_PADRAO.has(cboFallback)) {
              addCodigo("0301010048", "Padrão CBO (Consulta nível superior)");
            }
          }

          const consolidacao = consolidateBpaProcedureCandidates(codigosColetados, dedupeSomentePorCodigo);
          const codigosParaExportar = consolidacao.consolidated;
          resumoIntegridade.totalOcorrenciasBrutas += codigosColetados.length;
          resumoIntegridade.totalRepeticoesEntreFontes += consolidacao.repetitions.length;
          if (import.meta.env.DEV && consolidacao.repetitions.length > 0) {
            for (const repeticao of consolidacao.repetitions) {
              console.debug("[BPA deduplicação entre fontes]", {
                chave: `${pront.agendamento_id ? `agendamento:${pront.agendamento_id}` : `prontuario:${pront.id}`}|${repeticao.key}`,
                agendamento_id: pront.agendamento_id || null,
                prontuario_id: pront.id || null,
                paciente: pront.paciente_id || null,
                profissional: pront.profissional_id || null,
                unidade: pront.unidade_id || null,
                data: String(pront.data_atendimento || "").slice(0, 10),
                sigtap: repeticao.repeated.codigo,
                origem_mantida: repeticao.kept.origem,
                origem_repetida: repeticao.repeated.origem,
                motivo: repeticao.reason,
              });
            }
          }

          // Regra oficial: SIGTAP só é obrigatório para Psicóloga, Fonoaudióloga,
          // Fisioterapeuta e Nutricionista. Médico e demais perfis não bloqueiam.
          if (codigosParaExportar.length === 0 && sigtapReq.exige) {
            pendenciaPaciente = true;
            motivosPendencia.push("SIGTAP obrigatório ausente");
            stats.missingSigtap++;
            const fontesTxt = fontesConsultadas.length ? fontesConsultadas.join(" / ") : "Prontuário";
            const motivo = `Profissão "${sigtapReq.profissao || "indefinida"}" exige SIGTAP. Fontes consultadas: ${fontesTxt}. Nenhum código localizado em campo fixo, custom_data, seção dinâmica, prontuario_procedimentos ou sessão de tratamento realizada no dia.`;
            warnings.push(`${ident}: ${motivo}`);
            details.missingSigtap.push({
              ...itemDetail,
              pendencia: "Procedimento SIGTAP Ausente",
              valor_atual: "Vazio",
              profissao: sigtapReq.profissao || "indefinida",
              profissao_categoria: sigtapReq.categoria,
              sigtap_obrigatorio: "Sim",
              fontes_consultadas: fontesTxt,
              origem_sigtap: "—",
              prontuarios_encontrados: 1,
              pts_consultado: "Não — PTS isolado não comprova execução",
              pts_encontrados: 0,
              campo_origem: "—",
              motivo,
            });
          }
          if (codigosParaExportar.length === 0 && !sigtapReq.exige) stats.defaultProc++;

          const data_atend = formatarData(pront.data_atendimento);
          const idade = calcularIdade(raw_nasc, pront.data_atendimento);
          const nome_pac = limparTexto(pac?.nome || pront.paciente_nome || "");

          // ===== VALIDAÇÃO FINAL OBRIGATÓRIA (SIGTAP × CBO × competência) =====
          // Permissivo para encontrar/consolidar; rigoroso para exportar.
          // Nenhum procedimento entra no TXT sem passar por esta checagem — nem
          // os resolvidos pela sessão realizada ou pelo BPA-Produção.
          resumoIntegridade.totalAtendimentos++;
          resumoIntegridade.totalProcedimentosEncontrados += codigosParaExportar.length;
          if (municipio) {
            ibgeSet.add(municipio);
            if (munRes.fonte) municipiosSet.add(`${municipio} (${munRes.fonte})`);
          }

          const quantidadeValidacao = Number(
            somenteNumeros(pront.custom_data?.quantidade_bpa || pront.custom_data?.quantidade || 1),
          ) || 1;
          const servicoValidacao = somenteNumeros(
            pront.custom_data?.servico || pront.custom_data?.servico_codigo || "",
          ).slice(-3);
          const classificacaoValidacao = somenteNumeros(
            pront.custom_data?.classificacao || pront.custom_data?.classificacao_codigo || "",
          ).slice(-3);

          const validacaoCtxLinha = {
            ...validacaoCtxBase,
            cbo,
            cnes,
            cnsProfissional: cns_prof,
            municipioPaciente: municipio,
            sexoPaciente: sexo,
            idadePaciente: raw_nasc && /^\d{3}$/.test(idade) ? Number(idade) : null,
            idadePacienteMeses: calcularIdadeMeses(raw_nasc, pront.data_atendimento),
            quantidade: quantidadeValidacao,
            servico: servicoValidacao,
            classificacao: classificacaoValidacao,
          };
          // Recupera o CID do mesmo ciclo ANTES da validação SIGTAP × CBO.
          // Antes, a validação inicial recebia a linha sem CID e podia rejeitá-la
          // antes de o fallback por ciclo ser executado no momento da serialização.
          // O alvo e cada candidato continuam restritos ao mesmo ciclo/paciente/
          // profissional/unidade e ao mesmo código SIGTAP.
          const sessaoAtualParaCid = pront.agendamento_id
            ? sessaoMetaPorAgendamento.get(String(pront.agendamento_id))
            : undefined;
          const candidatosDoCicloAtual = sessaoAtualParaCid
            ? [...cidCandidatosPorCiclo.entries()]
                .filter(([key]) => key.startsWith(`${sessaoAtualParaCid.cycleId}|`))
                .flatMap(([, candidates]) => candidates)
            : [];
          const cidCicloPorCodigo = sessaoAtualParaCid
            ? resolveBpaTreatmentCycleCidsForProcedures(
                codigosParaExportar,
                candidatosDoCicloAtual,
                sessaoAtualParaCid,
              )
            : new Map();
          // Aplica o fallback de outro dia apenas quando paciente e SIGTAP coincidirem.
          const cidMesmoPacientePorCodigo = resolveBpaSamePatientProcedureCidsForProcedures(
            codigosParaExportar,
            cidCandidatosMesmoPaciente,
            {
              patientId: String(pront.paciente_id || ""),
              appointmentId: String(pront.agendamento_id || pront.id || ""),
              scheduledDate: String(pront.data_atendimento || "").slice(0, 10),
            },
          );
          const codigosParaValidar = codigosParaExportar.map((candidate) => {
            const codigo = somenteNumeros(candidate.codigo);
            const cidExistente = extrairCodigoCid(candidate.cid);
            if (cidExistente) return { ...candidate, cid: cidExistente };
            const cidCiclo = cidCicloPorCodigo.get(codigo);
            const cidMesmoPaciente = cidMesmoPacientePorCodigo.get(codigo);
            const cidReferencia = cidCiclo || cidMesmoPaciente;
            return cidReferencia?.cids?.[0]
              ? { ...candidate, cid: cidReferencia.cids[0] }
              : { ...candidate, cid: "" };
          });
          const validacaoProcs = validarListaProcedimentosBpaI(
            codigosParaValidar,
            validacaoCtxLinha,
          );

          const codigosValidados = validacaoProcs.validos.map((r) => {
            // Mantém no registro de origem a distinção entre CID já salvo e CID
            // recuperado do ciclo. O segundo é reaplicado no resolver final para
            // preservar também os CIDs adicionais da sessão de referência.
            const original = codigosParaExportar.find((c) =>
              c.codigo === r.codigo &&
              (
                extrairCodigoCid(c.cid) === r.cid ||
                (!extrairCodigoCid(c.cid) && (cidCicloPorCodigo.get(somenteNumeros(c.codigo))?.cids?.[0] === r.cid || cidMesmoPacientePorCodigo.get(somenteNumeros(c.codigo))?.cids?.[0] === r.cid))
              )
            );
            return original || { codigo: r.codigo, origem: r.origem, cid: r.cid };
          });
          resumoIntegridade.totalProcedimentosValidos += codigosValidados.length;

          for (const rej of validacaoProcs.rejeitados) {
            stats.rejectedProc++;
            if (conferenceEligible) registrarRejeicaoCid(rej, nome_pac || ident, String(pront.data_atendimento || "").slice(0, 10), extraRejeicao(pront, pac, cns_pac, data_nasc, sexo, data_atend));
            const motivo = rej.rejeicoes.join(" | ");
            resumoIntegridade.rejeitados.push({
              paciente: nome_pac || ident,
              data: String(pront.data_atendimento || "").slice(0, 10),
              codigo: rej.codigo || "—",
              cbo,
              motivo,
            });
            warnings.push(
              `${ident}: procedimento ${rej.codigo || "(vazio)"} NÃO exportado (CBO ${cbo}) — ${motivo}`,
            );
            details.rejectedProc.push({
              ...itemDetail,
              pendencia: "Procedimento incompatível — não exportado",
              valor_atual: `${rej.codigo || "vazio"} (origem: ${rej.origem}) → ${motivo}`,
              codigo_sigtap: rej.codigo,
              cbo,
              origem_sigtap: rej.origem,
              motivo,
            });
          }
          for (const item of validacaoProcs.todos) {
            for (const aviso of item.avisos) {
              resumoIntegridade.inconsistencias.push(`${ident}: ${item.codigo} — ${aviso}`);
            }
          }
          // Produção múltipla válida é INFORMATIVA — nunca pendência/erro.
          if (codigosValidados.length > 1) {
            resumoIntegridade.producaoMultipla.push(
              `${ident}: ${codigosValidados.length} procedimentos SIGTAP válidos — ${codigosValidados.length} linhas BPA-I (${codigosValidados
                .map((c) => c.codigo)
                .join(", ")})`,
            );
          }


          const pacCd = (pac?.custom_data as any) || {};
          const unidadeCd = unitCd || {};
          // CID: cada linha BPA-I pode carregar o CID vinculado ao procedimento.
          // Quando houver múltiplos procedimentos no mesmo atendimento, o CID não
          // deve ser reduzido ao primeiro item encontrado no prontuário.
          const cboEfetivo = obterCboValido(prof);
          const ehTecnicoEnfermagem = cboEfetivo === "322205";
          const ehMedico = profissionalEhMedico(prof) || ehTecnicoEnfermagem;
          const normalizarCidLinha = (cidBruto: any): { cid: string; cidBruto: any } => {
            const codigosCidEncontrados = extrairCodigosCid(cidBruto);
            if (codigosCidEncontrados.length > 1) {
              const cidEscolhido = codigosCidEncontrados[0];
              const descartados = codigosCidEncontrados.slice(1).join(", ");
              warnings.push(
                `${ident}: foram encontrados vários CIDs (${codigosCidEncontrados.join(", ")}). ` +
                  `O BPA-I aceita um CID por linha; foi usado ${cidEscolhido}. ` +
                  `Não usados nesta linha: ${descartados}.`,
              );
              stats.autoCorrected++;
              details.autoCorrected.push({
                ...itemDetail,
                pendencia: "Múltiplos CIDs normalizados",
                valor_atual: `${String(cidBruto)} → usado ${cidEscolhido}`,
              });
            } else if (
              codigosCidEncontrados.length === 1 &&
              String(cidBruto || "")
                .trim()
                .toUpperCase()
                .replace(/\./g, "") !== codigosCidEncontrados[0]
            ) {
              stats.autoCorrected++;
              details.autoCorrected.push({
                ...itemDetail,
                pendencia: "CID normalizado automaticamente",
                valor_atual: `${String(cidBruto)} → ${codigosCidEncontrados[0]}`,
              });
            }

            if (String(cidBruto || "").trim() === "") return { cid: "    ", cidBruto };
            const cidVal = validarCidBpa(cidBruto);
            if (cidVal.valido) return { cid: rpad(cidVal.codigo, 4), cidBruto };
            if (ehMedico) {
              warnings.push(`${ident}: CID médico opcional ignorado (${cidVal.motivo}). A linha foi exportada sem CID.`);
              return { cid: "    ", cidBruto };
            }
            warnings.push(`${ident}: CID inválido removido automaticamente (${cidVal.motivo}). A linha foi exportada sem CID.`);
            stats.autoCorrected++;
            details.autoCorrected.push({
              ...itemDetail,
              pendencia: "CID inválido removido",
              valor_atual: `${String(cidBruto)} → campo vazio`,
            });
            return { cid: "    ", cidBruto };
          };

          const quantidade = zfill(quantidadeValidacao, 6);
          const carater = zfill(pront.custom_data?.carater_atendimento || pront.custom_data?.carater || "01", 2);
          const autorizacao = rpad(
            somenteNumeros(pront.custom_data?.numero_autorizacao || pacCd.numero_autorizacao || ""),
            13,
          );
          // Raça/Cor — nunca emite 99. Quando ausente / "não declarada" / inválida,
          // aplica padrão do fluxo (04 — Amarelo) e marca correção automática.
          const racaRes = normalizeRacaCorBpa(pac?.raca_cor || pacCd.raca_cor || pacCd.racaCor);
          const raca = racaRes.codigo;
          if (racaRes.autoCorrigido) {
            stats.autoCorrected++;
            details.autoCorrected.push({
              ...itemDetail,
              pendencia: "Raça/Cor → padrão Amarelo",
              valor_atual: `${racaRes.valorOriginal || "Vazio"} → 04 (Amarelo). ${racaRes.motivo}`,
            });
          }

          // Nacionalidade: usar APENAS código oficial do cadastro do paciente. Sem fallback.
          const nacRes = nacionalidadeBpa(pac);
          let nacionalidade: string;
          if (nacRes.codigo) {
            nacionalidade = nacRes.codigo;
          } else {
            nacionalidade = "   ";
            pendenciaPaciente = true;
            motivosPendencia.push("Nacionalidade");
            stats.missingNacionalidade++;
            const valorAtual = pac?.nacionalidade || pacCd.nacionalidade_codigo || pacCd.nacionalidade || "Vazio";
            const motivo = nacRes.motivo || "Inválido";
            warnings.push(`${ident}: Nacionalidade inválida — ${motivo} (valor: ${valorAtual}).`);
            details.missingNacionalidade.push({
              ...itemDetail,
              pendencia: `Nacionalidade: ${motivo}`,
              valor_atual: String(valorAtual),
            });
          }

          // Etnia — contextual conforme raça/cor + nacionalidade
          const etniaRes = normalizeEtniaBpa({
            racaCodigo: raca,
            nacionalidadeCodigo: nacionalidade,
            etniaCadastro: pacCd.etnia_codigo || pacCd.etnia,
          });
          const etnia = etniaRes.etniaPadded;
          if (etniaRes.pendencia) {
            pendenciaPaciente = true;
            motivosPendencia.push("Etnia indígena");
            warnings.push(`${ident}: ${etniaRes.motivo}.`);
          }

          const servico = fixedDigits(servicoValidacao, 3);
          const classificacao = fixedDigits(classificacaoValidacao, 3);
          const sequenciaEquipe = fixedDigits(
            pront.custom_data?.sequencia_equipe || unidadeCd.sequencia_equipe || "",
            8,
          );
          const areaEquipe = fixedDigits(pront.custom_data?.area_equipe || unidadeCd.area_equipe || "", 4);
          const cnpj = fixedDigits(unidadeCd.cnpj || unit?.cnpj || pacCd.cnpj || "", 14);
          const cep = fixedDigits(pac?.cep || pacCd.cep, 8);

          // Endereço permanece estruturado. O campo legado `endereco` só é
          // fallback do logradouro e nunca preenche número, complemento/bairro.
          const logradouroEstruturado = primeiroValorPreenchido(pac?.logradouro, pacCd.logradouro);
          const enderecoOriginal = logradouroEstruturado || primeiroValorPreenchido(pac?.endereco, pacCd.endereco) || "";
          const complemento = primeiroValorPreenchido(pac?.complemento, pacCd.complemento) || "";
          const numeroOriginal = primeiroValorPreenchido(pac?.numero, pacCd.numero) || "S/N";
          const bairro = primeiroValorPreenchido(pac?.bairro, pacCd.bairro) || "";
          const telefone = normalizeBpaPhone(primeiroValorPreenchido(pac?.telefone, pacCd.telefone));
          const email = primeiroValorPreenchido(pac?.email, pacCd.email) || "";
          const ineEquipe = fixedDigits(unidadeCd.ine || pront.custom_data?.ine_equipe || "", 10);

          const enderecoBpa = normalizeBpaAddress({
            catalog: dneCatalog,
            savedCode: primeiroValorPreenchido(
              pacCd.codigo_logradouro,
              pacCd.tipo_logradouro_codigo,
              pacCd.tipoLogradouroCodigo,
              pacCd.tipo_logradouro_dne,
            ),
            structuredType: primeiroValorPreenchido(
              pac?.tipo_logradouro,
              pacCd.tipo_logradouro,
              pacCd.tipoLogradouro,
            ),
            street: enderecoOriginal,
            number: numeroOriginal,
          });
          const codigoLogradouro = enderecoBpa.codigoLogradouro;
          const endereco = enderecoBpa.logradouro;
          const numero = enderecoBpa.numero || "S/N";
          const temEndereco = !!String(enderecoOriginal).trim();
          for (const rj of rejeitadosCidRef.current) {
            if (rj.prontId && rj.prontId === pront.id) {
              rj.tipoLog = enderecoBpa.tipoLogradouro || rj.tipoLog;
              rj.logradouro = endereco || rj.logradouro;
              rj.numero = numero || rj.numero;
            }
          }

          if (!codigoLogradouro && temEndereco) {
            // Não inventar código DNE. A linha permanece na conferência,
            // mas fica fora do TXT até regularização do logradouro.
            stats.missingLogradouro++;
            const motivoDne = enderecoBpa.alerts.join(" ") || "Sem correspondência segura no catálogo DNE.";
            warnings.push(`${ident}: ${motivoDne} Linha mantida na conferência e fora do TXT até regularização do logradouro.`);
            resumoIntegridade.inconsistencias.push(`${ident}: ${motivoDne}`);
            details.missingLogradouro.push({
              ...itemDetail,
              pendencia: "Código de Logradouro indeterminado",
              valor_atual: String(enderecoOriginal),
              motivo: motivoDne,
            });
          } else if (enderecoBpa.alerts.length > 0) {
            enderecoBpa.alerts.forEach((alerta) => warnings.push(`${ident}: ${alerta}`));
            enderecoBpa.alerts.forEach((alerta) => resumoIntegridade.inconsistencias.push(`${ident}: ${alerta}`));
          }
          if (enderecoBpa.adjustments.length > 0) {
            stats.autoCorrected++;
            details.autoCorrected.push({
              ...itemDetail,
              pendencia: "Endereço normalizado somente no BPA-I",
              valor_atual: `${enderecoOriginal} → ${endereco}${numero ? `, ${numero}` : ""}`,
              motivo: enderecoBpa.adjustments.join(" "),
            });
          }

          if (pendenciaPaciente && !formData.exportar_com_pendencias) {
            criticalCount++;
            const motivosTxt = motivosPendencia.length ? motivosPendencia.join(" + ") : "Pendência";
            const apenasSigtap = motivosPendencia.length === 1 && motivosPendencia[0] === "SIGTAP obrigatório ausente";
            const apenasCadastro =
              motivosPendencia.length > 0 && !motivosPendencia.includes("SIGTAP obrigatório ausente");
            const rotulo = apenasSigtap
              ? "Pendência clínica: SIGTAP obrigatório ausente"
              : apenasCadastro
                ? `Pendência cadastral: ${motivosTxt}`
                : `Pendência mista: ${motivosTxt}`;
            details.critical.push({ ...itemDetail, pendencia: rotulo, valor_atual: motivosTxt });
          } else {
            // Emite UMA linha BPA-I por SIGTAP VÁLIDO do atendimento.
            // Procedimentos reprovados na validação final não geram Registro 03
            // e não contam como produção — o motivo já foi informado ao usuário.
            const fallbackPadrao =
              codigosParaExportar.length === 0 && !(sigtapReq.exige && !formData.exportar_com_pendencias)
                ? [
                    {
                      codigo: somenteNumeros(formData.procedimento_padrao) || "",
                      origem: formData.exportar_com_pendencias
                        ? "Padrão (form) — pendência ignorada"
                        : "Padrão (form)",
                      cid: "",
                    },
                  ]
                : [];
            let listaParaEmitir = codigosValidados;
            if (listaParaEmitir.length === 0 && fallbackPadrao.length > 0) {
              const valFallback = validarListaProcedimentosBpaI(fallbackPadrao, validacaoCtxLinha);
              resumoIntegridade.totalOcorrenciasBrutas += fallbackPadrao.length;
              resumoIntegridade.totalProcedimentosEncontrados += fallbackPadrao.length;
              listaParaEmitir = valFallback.validos.map((r) => ({
                codigo: r.codigo,
                origem: r.origem,
                cid: r.cid,
              }));
              resumoIntegridade.totalProcedimentosValidos += listaParaEmitir.length;
              for (const rej of valFallback.rejeitados) {
                stats.rejectedProc++;
                if (conferenceEligible) registrarRejeicaoCid(rej, nome_pac || ident, String(pront.data_atendimento || "").slice(0, 10), extraRejeicao(pront, pac, cns_pac, data_nasc, sexo, data_atend));
                const motivo = rej.rejeicoes.join(" | ");
                resumoIntegridade.rejeitados.push({
                  paciente: nome_pac || ident,
                  data: String(pront.data_atendimento || "").slice(0, 10),
                  codigo: rej.codigo || "—",
                  cbo,
                  motivo,
                });
                warnings.push(
                  `${ident}: procedimento padrão ${rej.codigo || "(vazio)"} NÃO exportado (CBO ${cbo}) — ${motivo}`,
                );
                details.rejectedProc.push({
                  ...itemDetail,
                  pendencia: "Procedimento incompatível — não exportado",
                  valor_atual: `${rej.codigo || "vazio"} (origem: ${rej.origem}) → ${motivo}`,
                  codigo_sigtap: rej.codigo,
                  cbo,
                  origem_sigtap: rej.origem,
                  motivo,
                });
              }
            }


            for (const procEntry of listaParaEmitir) {
              const proc = zfill(procEntry.codigo, 10);
              const resolucaoCid = sigtapReq.exige && !ehTecnicoEnfermagem
                ? producaoResolvidaList.find((ln) =>
                    somenteNumeros(ln.codigo_sigtap) === somenteNumeros(procEntry.codigo) &&
                    includeBpaProductionResolution(ln.fonte_procedimento, sigtapCodigoExibicao(procEntry.codigo), sigtapSessaoList) &&
                    (ln.fonte_cid !== "pts" || sigtapSessaoList.includes(sigtapCodigoExibicao(procEntry.codigo))),
                  )
                : undefined;
              const cidProducaoLinha = resolucaoCid?.cid || "";
              const codigoCidCiclo = somenteNumeros(procEntry.codigo);
              const cidCiclo = cidCicloPorCodigo.get(codigoCidCiclo) || cidMesmoPacientePorCodigo.get(codigoCidCiclo) || null;
              const cidInputBase = {
                procedureCid: sigtapVinculadoItens.filter(item => somenteNumeros(item.codigo) === somenteNumeros(procEntry.codigo)).map(item => item.cid).filter(Boolean).concat(procEntry.cid || []),
                productionCid: cidProducaoLinha,
                prontuario: pront,
                paciente: pac,
                ptsCid: cidPtsDoAtendimento(pront),
              };
              const cidAntesDoCiclo = ehTecnicoEnfermagem ? { cid: "", adicionais: [] as string[] } : resolveBpaCidDetails(cidInputBase);
              const cidResolvido = ehTecnicoEnfermagem
                ? { cid: "", adicionais: [] as string[] }
                : resolveBpaCidDetails({ ...cidInputBase, treatmentCycleCid: cidCiclo?.cids });
              if (cidCiclo && !String(cidAntesDoCiclo.cid || "").trim() && !ehTecnicoEnfermagem) {
                warnings.push(`${ident} (${data_atend}): CID aproveitado de outro atendimento do mesmo paciente e SIGTAP (${cidCiclo.scheduledDate}).`);
              }
              const cidBrutoLinha = cidResolvido.cid;
              let cidBrutoFinal = cidBrutoLinha;
              if (cidResolvido.adicionais.length) warnings.push(`${ident}: procedimento ${proc} possui múltiplos CIDs. CID selecionado: ${cidBrutoLinha}; adicionais: ${cidResolvido.adicionais.join(", ")}. Confira a indicação de principal no registro de origem.`);
              if (
                !ehTecnicoEnfermagem &&
                !String(cidBrutoLinha || "").trim() &&
                String(procEntry.origem || "").startsWith("Padrão (form)")
              ) {
                const cidCuringa = cidPadraoMap[somenteNumeros(procEntry.codigo)] || "";
                if (cidCuringa) cidBrutoFinal = cidCuringa;
              }
              const { cid } = normalizarCidLinha(cidBrutoFinal);

              // Revalida a combinação FINAL procedimento × CID que realmente iria
              // para o Registro 03. A validação anterior acontece antes dos
              // fallbacks de CID; portanto um CID herdado do prontuário/paciente
              // poderia tornar a linha incompatível somente nesta etapa.
              //
              // Regra: rejeitar SOMENTE esta linha/procedimento e continuar a
              // geração do restante do arquivo. Nunca bloquear todo o TXT por uma
              // incompatibilidade clínica localizada.
              const validacaoLinhaFinal = validarListaProcedimentosBpaI(
                [{ codigo: procEntry.codigo, origem: procEntry.origem, cid: cid.trim() }],
                validacaoCtxLinha,
              );
              const codigoAutorizavel = /^\d{10}$/.test(somenteNumeros(procEntry.codigo || ""));
              if (
                validacaoLinhaFinal.rejeitados.length > 0 &&
                formData.exportar_com_pendencias &&
                !validacaoLinhaFinal.rejeitados.some(r => r.rejeicoes.some(m => m.startsWith("CBO incompatível com o procedimento:"))) &&
                codigoAutorizavel
              ) {
                // Pendência clínica/SIGTAP autorizada manualmente: a linha É exportada
                // e fica registrada para auditoria (não é descartada).
                const motivoAut = validacaoLinhaFinal.rejeitados[0].rejeicoes.join(" | ");
                warnings.push(
                  `${ident}: Pendência autorizada (exportada): procedimento ${procEntry.codigo} / CID ${cid.trim() || "vazio"} — ${motivoAut}`,
                );
                details.critical.push({
                  ...itemDetail,
                  pendencia: "Pendência autorizada — linha exportada",
                  valor_atual: `${procEntry.codigo}${cid.trim() ? ` / CID ${cid.trim()}` : ""} → ${motivoAut}`,
                  codigo_sigtap: procEntry.codigo,
                  cbo,
                  motivo: motivoAut,
                });
              } else if (validacaoLinhaFinal.rejeitados.length > 0) {
                const rejFinal = validacaoLinhaFinal.rejeitados[0];
                if (conferenceEligible) registrarRejeicaoCid(rejFinal, nome_pac || ident, String(pront.data_atendimento || "").slice(0, 10), extraRejeicao(pront, pac, cns_pac, data_nasc, sexo, data_atend, cidResolvido.adicionais));
                const motivoFinal = rejFinal.rejeicoes.join(" | ");
                stats.rejectedProc++;
                resumoIntegridade.rejeitados.push({
                  paciente: nome_pac || ident,
                  data: String(pront.data_atendimento || "").slice(0, 10),
                  codigo: rejFinal.codigo || procEntry.codigo || "—",
                  cbo,
                  motivo: motivoFinal,
                });
                warnings.push(
                  `${ident}: linha BPA-I NÃO exportada — procedimento ${rejFinal.codigo || procEntry.codigo || "(vazio)"} / CID ${cid.trim() || "vazio"} — ${motivoFinal}`,
                );
                details.rejectedProc.push({
                  ...itemDetail,
                  pendencia: "Linha BPA-I incompatível — não exportada",
                  valor_atual: `${rejFinal.codigo || procEntry.codigo || "vazio"}${cid.trim() ? ` / CID ${cid.trim()}` : ""} → ${motivoFinal}`,
                  codigo_sigtap: rejFinal.codigo || procEntry.codigo,
                  cbo,
                  origem_sigtap: procEntry.origem,
                  motivo: motivoFinal,
                });
                resumoIntegridade.totalProcedimentosValidos = Math.max(
                  0,
                  resumoIntegridade.totalProcedimentosValidos - 1,
                );
                continue;
              }

              const chaveLinhaBpa = buildBpaProductionKey(
                {
                  agendamentoId: pront.agendamento_id,
                  prontuarioId: pront.id,
                  pacienteId: pront.paciente_id,
                  profissionalId: pront.profissional_id,
                  unidadeId: pront.unidade_id,
                  dataAtendimento: pront.data_atendimento,
                },
                { codigo: proc, cid },
                profissionalPermiteMultiplosSigtap(prof),
              );
              if (chavesLinhasBpa.has(chaveLinhaBpa)) {
                stats.autoCorrected++;
                resumoIntegridade.totalEliminacoesFinais++;
                if (import.meta.env.DEV) {
                  console.debug("[BPA eliminação final]", {
                    chave: chaveLinhaBpa,
                    agendamento_id: pront.agendamento_id || null,
                    prontuario_id: pront.id || null,
                    paciente: pront.paciente_id || null,
                    profissional: pront.profissional_id || null,
                    unidade: pront.unidade_id || null,
                    data: String(pront.data_atendimento || "").slice(0, 10),
                    sigtap: proc,
                    origem: procEntry.origem,
                    motivo: "Mesma linha de produção já emitida para o mesmo atendimento",
                  });
                }
                details.autoCorrected.push({
                  ...itemDetail,
                  pendencia: "Linha BPA-I duplicada removida",
                  valor_atual: `${proc}${cid ? ` / CID ${cid.trim()}` : ""}`,
                });
                continue;
              }

              chavesLinhasBpa.add(chaveLinhaBpa);
              const folhaBpa = Math.floor(exportedCount / 20) + 1;
              const sequenciaFolha = (exportedCount % 20) + 1;

              const registroFinal: BpaRegistroFinal = {
                tipoRegistro: "03", cnes, competencia, cnsProfissional: cns_prof, cbo,
                dataAtendimento: data_atend, folha: folhaBpa, sequencia: sequenciaFolha,
                procedimento: proc, cnsPaciente: cns_pac, sexo, municipioIbge: municipio,
                cid, idade, quantidade, caraterAtendimento: carater, autorizacao, origem: "BPA",
                nomePaciente: nome_pac, dataNascimento: data_nasc, racaCor: raca, etnia,
                nacionalidade, servico, classificacao, sequenciaEquipe, areaEquipe, cnpj,
                cep, codigoLogradouro, logradouro: endereco, complemento, numero, bairro,
                telefone, email, ineEquipe,
                cpfPaciente: primeiroValorPreenchido(pac?.cpf, pacCd.cpf) || "",
                situacaoRua: [true, "true", "S", "1"].includes(
                  pacCd.situacaoRua ?? pacCd.situacao_rua ?? pac?.situacao_rua,
                ) ? "S" : "N",
                semCpf: pacCd.semCpf === true || pacCd.sem_cpf === true
                  ? "S"
                  : pacCd.semCpf === false || pacCd.sem_cpf === false
                    ? "N"
                    : "",
                tipoLogradouro: enderecoBpa.tipoLogradouro,
                pacienteId: pront.paciente_id,
                profissionalNome: prof?.nome || "",
                unidadeNome: unit?.nome || "",
                origemAtendimento: pront.origem || "Prontuário",
                origemSigtap: procEntry.origem || (sigtapReq.exige ? "—" : "Padrão"),
                categoriaProfissional: sigtapReq.categoria || "",
              };
              // Cópia exclusiva do TXT: o registro original abaixo continua alimentando
              // Conferência/Excel sem receber as normalizações do arquivo magnético.
              const txtPrepared = prepareBpaTxtRecord({
                record: registroFinal,
                catalog: catalogoOficial,
                cidOriginal: cidBrutoFinal,
                cidRequired: !!validacaoCtxLinha.restricoes[proc]?.cidObrigatorio,
                allowPending: formData.exportar_com_pendencias,
                explicitProcedureCids: [procEntry.cid, ...sigtapVinculadoItens
                  .filter(item => somenteNumeros(item.codigo) === somenteNumeros(procEntry.codigo))
                  .map(item => item.cid)],
                declaredMunicipality: municipio,
                rawCep: pac?.cep || pacCd.cep || "",
                address: {
                  catalog: dneCatalog,
                  savedCode: primeiroValorPreenchido(pacCd.codigo_logradouro, pacCd.tipo_logradouro_codigo,
                    pacCd.tipoLogradouroCodigo, pacCd.tipo_logradouro_dne),
                  structuredType: primeiroValorPreenchido(pac?.tipo_logradouro, pacCd.tipo_logradouro, pacCd.tipoLogradouro),
                  street: enderecoOriginal, number: numeroOriginal,
                },
              });

              // Impedimento cadastral por linha: não altera os dados nem impede
              // a geração das demais linhas válidas. Não pode ser ignorado pela
              // opção de exportar pendências não estruturais.
              if (!codigoLogradouro && temEndereco) {
                txtPrepared.errors.push("Código de logradouro indeterminado; regularize o endereço do paciente.");
              } else if (!temEndereco) {
                txtPrepared.errors.push("Logradouro/endereço ausente no cadastro do paciente.");
              }

              const rowConf = {
                txt_exportado: false,
                pendencias: [...txtPrepared.errors],
                paciente_nome: String(registroFinal.nomePaciente || "").toUpperCase(),
                paciente_cns: String(registroFinal.cnsPaciente || ""),
                paciente_cpf: String(registroFinal.cpfPaciente || ""),
                data_nascimento: formatarDataBR(String(registroFinal.dataNascimento || "")),
                sexo: String(registroFinal.sexo || ""),
                tipo_logradouro: String(registroFinal.tipoLogradouro || ""),
                logradouro: String(registroFinal.logradouro || ""),
                numero: String(registroFinal.numero || ""),
                bairro: String(registroFinal.bairro || "").toUpperCase(),
                data_atendimento: formatarDataBR(String(registroFinal.dataAtendimento || "")),
                codigo_sigtap:
                  sigtapCodigoExibicao(registroFinal.procedimento) || String(registroFinal.procedimento || ""),
                tipo_procedimento: String(procEntry.origem || "").startsWith("Aditivo")
                  ? "Procedimento Aditivo"
                  : "Procedimento Clínico",
                cid_usado: cidExibicao(registroFinal.cid),
                cids_adicionais: cidResolvido.adicionais,
                _ctx: {
                  paciente_id: String(pront.paciente_id || ""),
                  profissional_nome: String(registroFinal.profissionalNome || ""),
                  cns_prof: String(registroFinal.cnsProfissional || ""),
                  cbo: String(registroFinal.cbo || ""),
                  unidade_nome: String(registroFinal.unidadeNome || ""),
                  cnes: String(registroFinal.cnes || ""),
                  cpf: String(registroFinal.cpfPaciente || ""),
                  usou_padrao: !procEntry.codigo || procEntry.origem === "Padrão (form)",
                  origem: String(registroFinal.origemAtendimento || ""),
                  origem_sigtap: String(registroFinal.origemSigtap || ""),
                  pront_id: String(pront?.id || ""),
                  origem_sigtap_real: procEntry.origem,
                  profissao_categoria: String(registroFinal.categoriaProfissional || ""),
                },
              };

              const conferenceRow = { ...rowConf, cid_usado: cidExibicao(txtPrepared.record.cid),
                pendencias: [...txtPrepared.errors, ...txtPrepared.warnings.filter(w => w.startsWith("CID ") || w.startsWith("Identificação — pendência autorizada:"))] };
              conferenceCandidatesRef.current.push(conferenceRow);
              if (conferenceEligible) {
                confRows.push(rowConf);
                conferenceCount++;
              }
              if (txtPrepared.errors.length) {
                // Somente impedimentos restantes após aplicar as exceções autorizadas.
                txtAudit.push({ paciente: ident, procedimento: proc, motivos: txtPrepared.errors });
                warnings.push(`${ident}: linha ${proc} bloqueada somente no TXT — ${txtPrepared.errors.join(" | ")}`);
                continue;
              }
              for (const warning of txtPrepared.warnings) warnings.push(`${ident}: TXT — ${warning}`);
              if (txtPrepared.adjustments.length) {
                stats.autoCorrected++;
                details.autoCorrected.push({ ...itemDetail, pendencia: "Ajustes exclusivos do TXT",
                  valor_atual: proc, motivo: txtPrepared.adjustments.join(" ") });
              }
              // Só as linhas aprovadas participam da numeração e do controle do TXT.
              const registro = buildRegistro03(txtPrepared.record);
              const l = registro.line;
              for (const issue of registro.errors) {
                errosEstruturais.push({ ...issue, paciente: ident, data: data_atend, linha: exportedCount + 2 });
              }
              for (const issue of registro.adjustments) {
                warnings.push(`${ident} (${data_atend}): campo ${issue.field} [${issue.start}-${issue.end}] foi limitado ao tamanho oficial.`);
              }
              for (const issue of auditRegistro03Serialization(txtPrepared.record, l, { allowValidCpfIdentification: true })) {
                if (issue.category === "missing-required-data" && formData.exportar_com_pendencias) {
                  warnings.push(`${ident}: ${issue.problem}. Linha emitida sem inventar o dado ausente.`);
                  continue;
                }
                errosEstruturais.push({ ...issue, paciente: ident, data: data_atend, linha: exportedCount + 2, procedimento: proc });
              }
              if (catalogoOficial.get(proc) && avaliarCboSigtap(catalogoOficial.get(proc)!, cbo) === "incompativel") {
                resumoIntegridade.cboDivergenciasExportadas.push(`${nome_pac || ident} (${data_atend}): ${proc} / CBO ${cbo}`);
              }
              linhasProducao.push(l);
              rowConf.txt_exportado = true;
              conferenceRow.txt_exportado = true;
              itensControle.push({ procedimento: proc, quantidade });
              exportedCount++;
            }
          }
        }
      });

      // Consolidar pendências por registro (Pendências tab)
      const pendMap = new Map<string, any>();
      const pushPend = (item: any, motivo: string) => {
        const key = item.id || `${item.paciente_nome}-${item.data_atendimento}`;
        const cur = pendMap.get(key) || { ...item, pendencias: [] as string[] };
        if (!cur.pendencias.includes(motivo)) cur.pendencias.push(motivo);
        pendMap.set(key, cur);
      };
      const pendCats: Array<[string, string]> = [
        ["missingCns", "CNS paciente ausente"],
        ["missingSexo", "Sexo ausente"],
        ["invalidNascimento", "Data nascimento inválida"],
        ["missingMunicipio", "Município ausente"],
        ["missingCbo", "CBO profissional ausente"],
        ["missingSigtap", "Procedimento SIGTAP ausente"],
        ["rejectedProc", "Procedimento incompatível (não exportado)"],
        ["missingNacionalidade", "Nacionalidade ausente/inválida"],
        ["missingLogradouro", "Código de logradouro ausente"],
        ["defaultProc", "Usando procedimento padrão"],
        ["critical", "Erro crítico"],
      ];
      const baseConferenceCategories = new Set(["missingCns", "missingSexo", "invalidNascimento", "missingMunicipio"]);
      pendCats.forEach(([k, lbl]) => {
        if (k === "missingCns" || k === "critical") conferenceOnlyCns.forEach((item) => pushPend(item, lbl));
        (details as any)[k]?.forEach((it: any) => {
          if (conferenceExcludedIds.has(String(it.id)) && !baseConferenceCategories.has(k)) return;
          pushPend(it, lbl);
        });
      });
      pendRows.push(...Array.from(pendMap.values()));

      if (hasError) {
        setResults({
          totalFound: prontuarios.length,
          exportedCount: conferenceCount,
          txtExportedCount: 0, txtAudit,
          warnings,
          criticalCount,
          stats,
          details,
          error:
            "O arquivo não foi gerado porque foram detectadas pendências críticas. Corrija os dados dos pacientes ou marque 'Exportar mesmo com pendências'.",
          fileName: "",
          blobUrl: null,
          confRows: [],
          pendRows: [],
          headerPreview: null,
          headerDetails: null,
        });
        setLoading(false);
        return;
      }

      if (exportedCount === 0) {
        const motivos = [...new Set([...txtAudit.flatMap(row => row.motivos), ...details.rejectedProc.map(row => row.motivo || row.pendencia), ...details.critical.map(row => row.pendencia)].filter(Boolean))].slice(0, 4);
        setResults({
          totalFound: prontuarios.length, exportedCount: conferenceCount,
          txtExportedCount: 0, txtAudit, warnings, criticalCount, stats, details,
          resumo: { ...resumoIntegridade, totalRegistros03: 0 },
          error: motivos.length ? `Nenhuma linha exportada. Motivos: ${motivos.join(" | ")}` : "Nenhum procedimento exportável encontrado na seleção. Confira a competência, o profissional e os procedimentos registrados.",
          fileName: "", blobUrl: null, confRows, pendRows, headerPreview: null, headerDetails: null,
        });
        setLoading(false);
        return;
      }

      // Geração do Cabeçalho oficial: Registro 01 com 130 caracteres antes do CRLF
      const qtdRegistros = zfill(exportedCount, 6);
      const totalFolhas = Math.max(1, Math.ceil(exportedCount / 20));
      if (errosEstruturais.length > 0) {
        hasError = true;
        criticalCount += errosEstruturais.length;
        for (const issue of errosEstruturais) {
          const valoresAuditados = issue.expected !== undefined || issue.found !== undefined
            ? ` Esperado: "${issue.expected || "vazio"}"; encontrado: "${issue.found || "vazio"}".`
            : "";
          const procedimentoAuditado = issue.procedimento ? ` Procedimento: ${issue.procedimento}.` : "";
          const motivo = `Linha ${issue.linha}, campo ${issue.field} [${issue.start}-${issue.end}]: ${issue.problem}.${procedimentoAuditado}${valoresAuditados} ${issue.correction}.`;
          warnings.push(`${issue.paciente} (${issue.data}): ${motivo}`);
          details.critical.push({
            paciente_nome: issue.paciente,
            data_atendimento: issue.data,
            pendencia: "Erro estrutural do TXT",
            valor_atual: issue.value || "Vazio",
            motivo,
          });
        }
      }

      if (hasError) {
        setResults({
          totalFound: prontuarios.length, exportedCount: conferenceCount, txtExportedCount: 0, txtAudit, warnings, criticalCount, stats, details,
          resumo: { ...resumoIntegridade, totalRegistros03: 0 },
          error: "O TXT foi bloqueado pela validação estrutural. Revise os campos indicados nas pendências.",
          fileName: "", blobUrl: null, confRows, pendRows: [], headerPreview: null, headerDetails: null,
        });
        setLoading(false);
        return;
      }

      const campoControle = calcularCampoControleBpa(itensControle);
      const unidadeHeader =
        formData.unidade_id !== "all" ? unidades.find((u) => u.id === formData.unidade_id) : unidades[0];
      const unidadeHeaderCd = (unidadeHeader?.custom_data as any) || {};
      const headerBuild = buildHeaderBpa({
        competencia: formData.competencia,
        totalRegistros: exportedCount,
        totalFolhas,
        campoControle,
        orgaoOrigem: unidadeHeader?.nome || "SECRETARIA MUNICIPAL DE SAUDE",
        siglaOrigem: unidadeHeaderCd.sigla || "SMS",
        documentoOrigem: resolveBpaHeaderDocument({
          unidadeCustomData: unidadeHeaderCd,
          unidade: unidadeHeader,
          bpaConfig: bpaConfigValue,
          systemConfig: systemConfigValue,
        }),
        orgaoDestino:
          unidadeHeaderCd.orgao_destino_bpa || unidadeHeaderCd.orgao_saude_destino || "SECRETARIA MUNICIPAL DE SAUDE",
        indicadorDestino: unidadeHeaderCd.indicador_destino_bpa || "M",
        versaoSistema: unidadeHeaderCd.versao_bpa || "SMSORIXI",
      });
      if (headerBuild.errors.length > 0) {
        const descricao = headerBuild.errors
          .map((issue) => `${issue.field} [${issue.start}-${issue.end}]: ${issue.problem}`)
          .join(" | ");
        throw new Error(`Cabeçalho BPA-I inválido: ${descricao}`);
      }
      const header = headerBuild.line;
      const headerBytes = toIsoBytes(header);

      // Arquivo ANSI/ISO-8859-1, sem BOM e com CRLF entre todas as linhas.
      const prodContent = linhasProducao.join("\r\n") + (linhasProducao.length ? "\r\n" : "");
      const prodBytes = toIsoBytes(prodContent);

      const total = new Uint8Array(headerBytes.length + CRLF_BYTES.length + prodBytes.length);
      total.set(headerBytes, 0);
      total.set(CRLF_BYTES, headerBytes.length);
      total.set(prodBytes, headerBytes.length + CRLF_BYTES.length);

      const serialized = new TextDecoder("iso-8859-1").decode(total);
      const auditErrors = auditBpaTxtFinal(serialized, competencia);
      const totalEstruturaisFinais = auditErrors.length;
      linhasProducao.forEach((line, index) => {
        const codigo = readRegistro03Field(line, "procedimento");
        const cboLinha = readRegistro03Field(line, "cbo");
        const meta = catalogoOficial.get(codigo);
        const label = `Registro 03 ${index + 1}`;
        if (!meta) {
          auditErrors.push(`${label}: procedimento não vigente no SIGTAP ${competencia}`);
          return;
        }

        if (!meta.instrumentos.has("02")) auditErrors.push(`${label}: instrumento de registro incompatível com BPA-I — ${instrumentoRotulo([...meta.instrumentos])}. Confira o procedimento no Resolver SIGTAP.`);
        if (!/^\d{6}$/.test(cboLinha) || /^0+$/.test(cboLinha)) {
          auditErrors.push(`${label}: CBO ausente ou inválido`);
        } else if (!formData.exportar_cbo_incompativel && avaliarCboSigtap(meta, cboLinha) === "incompativel") {
          auditErrors.push(`${label}: CBO incompatível com o procedimento`);
        }

        const nasc = readRegistro03Field(line, "dataNascimento");
        const atend = readRegistro03Field(line, "dataAtendimento");
        if (/^\d{8}$/.test(nasc) && /^\d{8}$/.test(atend)) {
          const ny = Number(nasc.slice(0, 4));
          const nm = Number(nasc.slice(4, 6));
          const nd = Number(nasc.slice(6, 8));
          const ay = Number(atend.slice(0, 4));
          const am = Number(atend.slice(4, 6));
          const ad = Number(atend.slice(6, 8));
          let idadeMeses = (ay - ny) * 12 + (am - nm);
          if (ad < nd) idadeMeses--;
          if (meta.idadeMinimaMeses != null && idadeMeses < meta.idadeMinimaMeses) {
            auditErrors.push(`${label}: idade abaixo do mínimo SIGTAP (${idadeMeses} < ${meta.idadeMinimaMeses} meses)`);
          }
          if (meta.idadeMaximaMeses != null && idadeMeses > meta.idadeMaximaMeses) {
            auditErrors.push(`${label}: idade acima do máximo SIGTAP (${idadeMeses} > ${meta.idadeMaximaMeses} meses)`);
          }
        }

        const quantidadeLinha = Number(readRegistro03Field(line, "quantidade"));
        if (
          meta.quantidadeMaxima != null &&
          Number.isFinite(quantidadeLinha) &&
          quantidadeLinha > meta.quantidadeMaxima
        ) {
          auditErrors.push(`${label}: quantidade acima do máximo SIGTAP (${quantidadeLinha} > ${meta.quantidadeMaxima})`);
        }

        const servicoLinha = readRegistro03Field(line, "servico").trim();
        const classificacaoLinha = readRegistro03Field(line, "classificacao").trim();
        if (
          meta.servicosClassificacoes.size > 0 &&
          /^\d{3}$/.test(servicoLinha) &&
          /^\d{3}$/.test(classificacaoLinha) &&
          !meta.servicosClassificacoes.has(`${servicoLinha}|${classificacaoLinha}`)
        ) {
          auditErrors.push(`${label}: serviço/classificação incompatível com o procedimento`);
        }

        const cidLinha = readRegistro03Field(line, "cid").trim().toUpperCase();
        if (cidLinha && meta.cids.size > 0 && !meta.cids.has(cidLinha)) {
          auditErrors.push(`${label}: CID incompatível com o procedimento`);
        }
      });
      // Estrutura do TXT (tamanho, cabeçalho, competência, folha/sequência, controle)
      // sempre bloqueia. Divergências SIGTAP por linha são pendências autorizáveis
      // pela opção "Exportar mesmo com pendências críticas" e ficam registradas.
      const estruturaisFinais = auditErrors.slice(0, totalEstruturaisFinais);
      const pendenciasSigtapFinais = auditErrors.slice(totalEstruturaisFinais);
      // A autorização geral não pode contrariar a escolha explícita sobre CBO.
      const cboEstritoFinal = pendenciasSigtapFinais.filter(pend => pend.endsWith(": CBO incompatível com o procedimento"));
      const bloqueiosFinais = formData.exportar_com_pendencias ? [...estruturaisFinais, ...cboEstritoFinal] : auditErrors;
      if (formData.exportar_com_pendencias) {
        for (const pend of pendenciasSigtapFinais) {
          if (cboEstritoFinal.includes(pend)) continue;
          warnings.push(`Pendência autorizada (exportada): ${pend}`);
          details.critical.push({
            paciente_nome: pend.split(":")[0],
            data_atendimento: "",
            pendencia: "Pendência autorizada na auditoria final",
            valor_atual: "Exportado por opção manual",
            motivo: pend,
          });
        }
        criticalCount += pendenciasSigtapFinais.length;
      }
      if (bloqueiosFinais.length) {
        setResults({
          totalFound: prontuarios.length, exportedCount: conferenceCount, txtExportedCount: 0, txtAudit, warnings, criticalCount, stats, details,
          error: `TXT bloqueado pela auditoria final: ${bloqueiosFinais.slice(0, 5).join(" | ")}${
            formData.exportar_com_pendencias ? "" : " — marque 'Exportar mesmo com pendências críticas' e gere novamente para exportar pendências não estruturais."
          }`,
          fileName: "", blobUrl: null, confRows, pendRows: [], headerPreview: null, headerDetails: null,
        });
        setLoading(false);
        return;
      }

      const blob = new Blob([total], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const fileName = `PA${formData.competencia}.TXT`;

      console.log("[BPA] Header len bytes:", headerBytes.length);
      console.log("[BPA] Header HEX (50):", bytesToHex(Array.from(headerBytes).slice(0, 50)));
      console.log("[BPA] Header texto:", header);

      resumoIntegridade.totalRegistros03 = exportedCount;
      resumoIntegridade.municipios = Array.from(municipiosSet).sort();
      resumoIntegridade.codigosIbge = Array.from(ibgeSet).sort();

      setResults({
        totalFound: prontuarios.length,
        exportedCount: conferenceCount,
        txtExportedCount: exportedCount, txtAudit,
        warnings,
        criticalCount,
        stats,
        details,
        resumo: { ...resumoIntegridade },
        error: null,

        fileName,
        blobUrl: url,
        confRows,
        pendRows,
        headerPreview: header,
        headerDetails: {
          tipo: header.substring(0, 2),
          identificacao: header.substring(2, 7),
          competencia: formData.competencia,
          registros: qtdRegistros,
          totalFolhas: zfill(totalFolhas, 6),
          campoControle,
          tamanho: header.length,
          recordLength: BPA_I_RECORD_LENGTH,
          headerHex: bytesToHex(Array.from(headerBytes).slice(0, 16)),
          crlf: true,
          bom: false,
          firstRecordPreview: linhasProducao[0] || "",
          firstRecordLength: linhasProducao[0]?.length || 0,
        },
      });

      toast.success("Exportação processada!");
    } catch (err: any) {
      console.error(err);
      setResults({
        totalFound: 0,
        exportedCount: 0,
        warnings: [],
        criticalCount: 0,
        stats,
        details,
        error: err.message || "Erro ao processar dados.",
        fileName: "",
        blobUrl: null,
        confRows: [],
        pendRows: [],
        headerPreview: null,
        headerDetails: null,
      });
    } finally {
      setLoading(false);
    }
  };

  // Abre a tela de correção em outra aba sem alterar nenhuma regra do TXT.
  const abrirPaginaParaCorrecao = (url: string) => {
    correcaoAbertaRef.current = {
      aberta: true,
      categoria: selectedCategory,
      scrollY: window.scrollY,
    };

    const novaAba = window.open(url, "_blank");
    if (!novaAba) {
      correcaoAbertaRef.current.aberta = false;
      toast.error("O navegador bloqueou a nova aba. Libere pop-ups para este sistema.");
      return;
    }

    novaAba.opener = null;
    toast.info("Faça a correção na nova aba. Ao retornar, a análise será atualizada.");
  };

  // Quando esta aba voltar a ficar visível, consulta novamente os dados e
  // restaura a categoria e a posição onde o usuário estava trabalhando.
  useEffect(() => {
    const atualizarAoRetornar = () => {
      const contexto = correcaoAbertaRef.current;
      if (!contexto.aberta || document.visibilityState !== "visible") return;

      correcaoAbertaRef.current.aberta = false;
      const categoriaAnterior = contexto.categoria;
      const posicaoAnterior = contexto.scrollY;

      void handleGerar().finally(() => {
        setSelectedCategory(categoriaAnterior);
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: posicaoAnterior, behavior: "auto" });
        });
      });
    };

    document.addEventListener("visibilitychange", atualizarAoRetornar);
    return () => document.removeEventListener("visibilitychange", atualizarAoRetornar);
  }, [formData.competencia, formData.unidade_id, formData.profissional_id]);

  // ============ Excel & Impressão (Conferência BPA-I) ============
  const obterContextoCabecalho = () => {
    const unid =
      formData.unidade_id !== "all"
        ? unidades.find((u) => u.id === formData.unidade_id)
        : results?.confRows?.[0]?._ctx
          ? { nome: results.confRows[0]._ctx.unidade_nome, custom_data: { cnes: results.confRows[0]._ctx.cnes } }
          : unidades[0];
    const prof =
      formData.profissional_id !== "all" ? profissionais.find((p) => p.id === formData.profissional_id) : null;
    const cd: any = unid?.custom_data || {};
    const competencia = formData.competencia
      ? `${formData.competencia.slice(4, 6)}/${formData.competencia.slice(0, 4)}`
      : "";
    return {
      unidade_nome: (unid?.nome || results?.confRows?.[0]?._ctx?.unidade_nome || "—").toUpperCase(),
      cnes: cd.cnes || (unid as any)?.cnes || results?.confRows?.[0]?._ctx?.cnes || "",
      competencia,
      profissional_nome: (prof?.nome || (formData.profissional_id === "all" ? "TODOS" : "—")).toUpperCase(),
      cns_prof: prof?.cns || (prof?.custom_data as any)?.cns || formData.cns_profissional || "",
      cbo: obterCboValido(prof) || formData.cbo || "",
    };
  };

  const handleBaixarExcel = () => {
    if (!results || !results.confRows.length) {
      toast.error("Gere a exportação BPA-I antes de baixar o Excel.");
      return;
    }
    try {
      const ctx = obterContextoCabecalho();
      const wb = XLSX.utils.book_new();

      // Ordenação alfabética estável
      const confSorted = [...results.confRows].sort(cmpAlfa);
      const pendSorted = [...results.pendRows].sort(cmpAlfa);

      // Aba BPA-I com cabeçalho institucional
      const headerLines = [
        ["SECRETARIA MUNICIPAL DE SAÚDE DE ORIXIMINÁ"],
        ["CONFERÊNCIA BPA-I (Boletim de Produção Ambulatorial Individualizado)"],
        [`UNIDADE DE SAÚDE: ${ctx.unidade_nome}    CNES: ${ctx.cnes}`],
        [`MÊS DE REFERÊNCIA: ${ctx.competencia}`],
        [`BLOCO DE ATENDIMENTO: ${generatedBlockLabel.current}`],
        [`PROFISSIONAL: ${ctx.profissional_nome}    CNS: ${ctx.cns_prof}    CBO: ${ctx.cbo}`],
        [`Gerado em ${new Date().toLocaleString("pt-BR")} por ${user?.nome || user?.usuario || "—"}`],
        [],
      ];
      const cols = [
        "paciente_nome",
        "paciente_cns",
        "paciente_cpf",
        "data_nascimento",
        "sexo",
        "tipo_logradouro",
        "logradouro",
        "numero",
        "bairro",
        "data_atendimento",
        "codigo_sigtap",
        "tipo_procedimento",
        "cid_usado",
      ];
      const colsLabels = [
        "PACIENTE",
        "CNS",
        "CPF",
        "NASCIMENTO",
        "SEXO",
        "TIPO LOG.",
        "LOGRADOURO",
        "Nº",
        "BAIRRO",
        "ATENDIMENTO",
        "SIGTAP",
        "TIPO",
        "CID",
      ];
      const dataRows = confSorted.map((r) =>
        cols.map((c) => {
          const v = (r as any)[c] ?? "";
          if (c === "paciente_nome" || c === "logradouro" || c === "bairro" || c === "tipo_logradouro") {
            return String(v).toUpperCase();
          }
          return v;
        }),
      );
      const headerRowIdx = headerLines.length; // índice (0-based) da linha do cabeçalho de colunas
      const aoa = [...headerLines, colsLabels, ...dataRows];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      // Largura
      ws["!cols"] = [
        { wch: 34 },
        { wch: 18 },
        { wch: 14 },
        { wch: 12 },
        { wch: 6 },
        { wch: 12 },
        { wch: 30 },
        { wch: 6 },
        { wch: 20 },
        { wch: 12 },
        { wch: 12 },
        { wch: 18 },
        { wch: 10 },
      ];
      // Mesclar as linhas institucionais para visual mais limpo
      (ws as any)["!merges"] = headerLines.slice(0, -1).map((_, i) => ({
        s: { c: 0, r: i },
        e: { c: cols.length - 1, r: i },
      }));
      // Congelar abaixo do cabeçalho de colunas
      (ws as any)["!freeze"] = { xSplit: 0, ySplit: headerRowIdx + 1 };
      (ws as any)["!autofilter"] = {
        ref: XLSX.utils.encode_range({
          s: { c: 0, r: headerRowIdx },
          e: { c: cols.length - 1, r: headerRowIdx + dataRows.length },
        }),
      };
      // Estilo cabeçalho institucional
      headerLines.forEach((_, r) => {
        const cell = ws[XLSX.utils.encode_cell({ c: 0, r })];
        if (cell) {
          (cell as any).s = {
            font: { bold: r === 0, sz: r === 0 ? 14 : 10, color: { rgb: r === 0 ? "FFFFFF" : "000000" } },
            fill: r === 0 ? { fgColor: { rgb: "2A6F97" } } : { fgColor: { rgb: "F2F6F9" } },
            alignment: { horizontal: r === 0 ? "center" : "left", vertical: "center" },
          };
        }
      });
      // Estilo cabeçalho de coluna
      colsLabels.forEach((_, i) => {
        const cell = ws[XLSX.utils.encode_cell({ c: i, r: headerRowIdx })];
        if (cell) {
          (cell as any).s = {
            font: { bold: true, color: { rgb: "FFFFFF" } },
            fill: { fgColor: { rgb: "2A6F97" } },
            alignment: { wrapText: true, horizontal: "center", vertical: "center" },
          };
        }
      });
      // Página A4 paisagem + repetir cabeçalho
      (ws as any)["!pageSetup"] = { orientation: "landscape", paperSize: 9, fitToWidth: 1, fitToHeight: 0 };
      (ws as any)["!printHeader"] = `${headerRowIdx + 1}:${headerRowIdx + 1}`;
      XLSX.utils.book_append_sheet(wb, ws, "BPA-I");

      // Aba Pendências (ordem alfabética)
      const pendHead = [
        "SEQ",
        "PACIENTE",
        "CNS",
        "CPF",
        "PROFISSIONAL",
        "PROFISSÃO",
        "CBO",
        "SIGTAP",
        "FONTES CONSULTADAS",
        "DATA",
        "PENDÊNCIAS",
      ];
      const pendData = pendSorted.map((p: any, i: number) => [
        i + 1,
        String(p.paciente_nome || "").toUpperCase(),
        p.cns_paciente || "",
        p.paciente_cpf || "",
        String(p.profissional_nome || "").toUpperCase(),
        String(p.profissao || "—").toUpperCase(),
        p.cbo || "",
        sigtapCodigoExibicao(p.codigo_sigtap ?? p.procedimento) || "—",
        String(p.fontes_consultadas || "—"),
        formatarDataBR(p.data_atendimento),
        (p.pendencias || [p.pendencia || ""]).join("; "),
      ]);
      const wsP = XLSX.utils.aoa_to_sheet([pendHead, ...pendData]);
      wsP["!cols"] = [
        { wch: 5 },
        { wch: 32 },
        { wch: 18 },
        { wch: 14 },
        { wch: 30 },
        { wch: 8 },
        { wch: 14 },
        { wch: 12 },
        { wch: 12 },
        { wch: 60 },
      ];
      (wsP as any)["!freeze"] = { xSplit: 0, ySplit: 1 };
      (wsP as any)["!autofilter"] = {
        ref: XLSX.utils.encode_range({ s: { c: 0, r: 0 }, e: { c: pendHead.length - 1, r: pendData.length } }),
      };
      pendHead.forEach((_, i) => {
        const cell = wsP[XLSX.utils.encode_cell({ c: i, r: 0 })];
        if (cell)
          (cell as any).s = {
            font: { bold: true, color: { rgb: "FFFFFF" } },
            fill: { fgColor: { rgb: "B91C1C" } },
            alignment: { wrapText: true, horizontal: "center", vertical: "center" },
          };
      });
      // Quebra de texto nas pendências
      pendData.forEach((_, r) => {
        const cell = wsP[XLSX.utils.encode_cell({ c: 10, r: r + 1 })];
        if (cell) (cell as any).s = { alignment: { wrapText: true, vertical: "top" } };
      });
      XLSX.utils.book_append_sheet(wb, wsP, "Pendências");

      // Aba Resumo
      const porProf = new Map<string, number>();
      const porProc = new Map<string, number>();
      const porUnid = new Map<string, number>();
      confSorted.forEach((r: any) => {
        porProf.set(r._ctx?.profissional_nome || "—", (porProf.get(r._ctx?.profissional_nome || "—") || 0) + 1);
        porProc.set(r.codigo_sigtap || "—", (porProc.get(r.codigo_sigtap || "—") || 0) + 1);
        porUnid.set(r._ctx?.unidade_nome || "—", (porUnid.get(r._ctx?.unidade_nome || "—") || 0) + 1);
      });
      const resumo: any[][] = [
        ["RESUMO DA PRODUÇÃO BPA-I"],
        [],
        ["MÉTRICAS GERAIS", ""],
        ["Competência", ctx.competencia],
        ["Unidade", ctx.unidade_nome],
        ["Profissional", ctx.profissional_nome],
        ["Data de geração", new Date().toLocaleString("pt-BR")],
        ["Total de linhas encontradas", results.totalFound],
        ["Válidas (exportadas)", results.exportedCount],
        ["Divergências de CBO (avisos)", results.resumo?.cboDivergenciasExportadas.length || 0],
        ["Pendentes", results.pendRows.length],
        ["Fonte Prontuário", results.confRows.length],
        ["Fonte PTS", 0],
        [],
        ["POR PROFISSIONAL", "QTD"],
        ...Array.from(porProf.entries()).sort((a, b) => a[0].localeCompare(b[0], "pt-BR")),
        [],
        ["POR PROCEDIMENTO SIGTAP", "QTD"],
        ...Array.from(porProc.entries()).sort((a, b) => a[0].localeCompare(b[0])),
        [],
        ["POR UNIDADE", "QTD"],
        ...Array.from(porUnid.entries()).sort((a, b) => a[0].localeCompare(b[0], "pt-BR")),
      ];
      const wsR = XLSX.utils.aoa_to_sheet(resumo);
      wsR["!cols"] = [{ wch: 40 }, { wch: 40 }];
      (wsR as any)["!merges"] = [{ s: { c: 0, r: 0 }, e: { c: 1, r: 0 } }];
      // Destacar títulos de seção
      [0, 2, 13, 13 + porProf.size + 2, 13 + porProf.size + 2 + porProc.size + 2].forEach((r) => {
        [0, 1].forEach((c) => {
          const cell = wsR[XLSX.utils.encode_cell({ c, r })];
          if (cell)
            (cell as any).s = {
              font: { bold: true, color: { rgb: "FFFFFF" } },
              fill: { fgColor: { rgb: "2A6F97" } },
              alignment: { horizontal: c === 0 ? "left" : "center" },
            };
        });
      });
      XLSX.utils.book_append_sheet(wb, wsR, "Resumo");

      const sufixo =
        formData.profissional_id !== "all"
          ? ctx.profissional_nome.split(" ").slice(0, 2).join("-") || "PROF"
          : ctx.unidade_nome.split(" ").slice(0, 2).join("-") || "UNID";
      const fname = `BPA-I_${formData.competencia}_${sufixo}.xlsx`.replace(/\s+/g, "_");
      XLSX.writeFile(wb, fname);
      toast.success("Planilha gerada.");
    } catch (e: any) {
      console.error(e);
      toast.error("Falha ao gerar Excel: " + (e.message || e));
    }
  };

  const auditoriaConferencia = useMemo(() => {
    if (!results) return null;
      // Auditoria visual dos rejeitados por CID × procedimento, separada do TXT.
      const linhasRejeitadas = rejeitadosCidRef.current.map((r) => ({
        paciente_nome: String(r.paciente || "").toUpperCase(),
        paciente_cns: r.cns || "",
        paciente_cpf: r.cpf || "",
        data_nascimento: formatarDataBR(String(r.nasc || "")),
        sexo: r.sexo || "",
        tipo_logradouro: r.tipoLog || "",
        logradouro: r.logradouro || "",
        numero: r.numero || "",
        bairro: String(r.bairro || "").toUpperCase(),
        data_atendimento: r.dataBpa ? formatarDataBR(r.dataBpa) : (/^\d{4}-\d{2}-\d{2}$/.test(r.data) ? r.data.split("-").reverse().join("/") : r.data),
        codigo_sigtap: sigtapCodigoExibicao(r.codigo) || r.codigo || "",
        cid_usado: cidExibicao(r.cid) || r.cid || "",
        cids_adicionais: r.cidsAdicionais || [],
        _ctx: { paciente_id: r.pacienteId || "", pront_id: r.prontId || "", origem_sigtap: r.origem || "" },
      }));
      const rejectedKeys = new Set(linhasRejeitadas.map(row => JSON.stringify([row._ctx.pront_id,String(row.codigo_sigtap).replace(/\D/g,"")])));
      const otherRejected = results.details.rejectedProc.filter((row:any) => row.codigo_sigtap &&
        !rejectedKeys.has(JSON.stringify([String(row.id || ""),String(row.codigo_sigtap).replace(/\D/g,"")]))).map((row:any) => ({
          paciente_nome:String(row.paciente_nome || "").toUpperCase(),paciente_cns:row.cns_paciente || "",paciente_cpf:row.paciente_cpf || "",
          data_nascimento:formatarDataBR(String(row.paciente_nascimento || "").slice(0,10)),sexo:row.sexo || "",
          data_atendimento:formatarDataBR(String(row.data_atendimento || "").slice(0,10)),codigo_sigtap:sigtapCodigoExibicao(row.codigo_sigtap),
          pendencias:[row.motivo || row.pendencia || "Procedimento não exportado"],_ctx:{pront_id:String(row.id || ""),paciente_id:row.paciente_id || ""},
        }));
      return buildBpaConferenceAudit({
        candidates:conferenceCandidatesRef.current,
        sources:results.details.all,
        pending:[...results.pendRows,...["missingCns","missingSexo","invalidNascimento","missingMunicipio","missingCbo","missingSigtap","missingNacionalidade","missingLogradouro","critical","rejectedProc"].flatMap(key=>(results.details as any)[key] || [])],
        rejected:[...linhasRejeitadas.map(row=>({...row,pendencias:["CID incompatível com o procedimento"]})),...otherRejected],
        txtAvailable:!!results.blobUrl,
      });
  }, [results]);

  const handleImprimirConferencia = async () => {
    if (!results || !(results.details.all.length || results.confRows.length)) {
      toast.error("Gere a exportação BPA-I antes de imprimir.");
      return;
    }
    try {
      const ctx = obterContextoCabecalho();
      const esc = (s: any) =>
        String(s ?? "").replace(/[&<>]/g, (c) => (({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }) as any)[c]);
      const audit = auditoriaConferencia;
      if (!audit) return;
      const confSorted = [...audit.rows].sort(cmpAlfa);
      const rowsHtml = buildBpaConferenceGroups(confSorted);

      // Bloco visual com metadados — fica ENTRE o cabeçalho institucional e a tabela.
      // Não é position:fixed, portanto não sobrepõe o conteúdo.
      const respo = esc(user?.nome || user?.usuario || "—");
      const body = `
<style>
  /* Sobrescreve o @page do shell institucional para paisagem */
  @page { size: A4 landscape; }
  /* Ajustes exclusivos desta impressão: o shell dos demais documentos é preservado. */
  .doc-header { padding-bottom:4px; margin-bottom:3px; }
  .doc-header .logo-slot img { height:32px !important; max-height:32px !important; max-width:100px !important; width:auto !important; }
  .doc-header .header-text { margin-top:2px; }
  .doc-header h1 { font-size:11pt; }
  .doc-header .subtitle { font-size:9pt; }
  .doc-title-bar { font-size:11pt; margin:2px 0 3px; padding:3px 0; }
  .doc-emit { margin-bottom:3px; }
  .bpa-meta {
    margin: 0 0 4px;
    padding: 4px 6px;
    border: 1px solid #D6E2EC;
    background: #F2F6F9;
    border-radius: 4px;
    font-size: 8.5pt;
    line-height: 1.2;
    color: #1f2937;
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
  }
  .bpa-meta b { color: #0c4a6e; }
  .bpa-meta > div { width:calc(50% - 6px); min-width:0; overflow-wrap:break-word; }
  .bpa-meta .full { width:100%; }
  ${BPA_CONFERENCE_CSS}
</style>
<div class="bpa-meta">
  <div><b>Unidade:</b> ${esc(ctx.unidade_nome)}</div>
  <div><b>Profissional:</b> ${esc(ctx.profissional_nome)}</div>
  <div><b>CNES:</b> ${esc(ctx.cnes || "—")} · <b>CNS:</b> ${esc(ctx.cns_prof || "—")}</div>
  <div><b>CBO:</b> ${esc(ctx.cbo || "—")} · <b>Competência:</b> ${esc(ctx.competencia)}</div>
  <div><b>Bloco de atendimento:</b> ${esc(generatedBlockLabel.current)}</div>
  <div><b>Atendimentos:</b> ${audit.totalAtendimentos} · <b>Linhas:</b> ${audit.totalRegistros} · <b>Fora do TXT:</b> ${audit.comPendencias}</div>
  <div class="full"><b>Responsável pela geração:</b> ${respo}</div>
</div>
<p class="bpa-print-legend">Cada atendimento pode conter mais de um procedimento. A conferência inclui todos os registros; o TXT segue a validação da exportação.</p>
<p class="bpa-print-legend">* Adicionais: exibe outros diagnósticos (CIDs secundários) do paciente quando houver mais de um registrado. “Sem CID” indica campo em branco no atendimento de origem.</p>
${rowsHtml}`;

      const config = await loadDocumentConfig();
      const title = `Conferência BPA-I — Competência ${ctx.competencia}`;
      const printConfig = { ...config, margens: { ...config.margens, superior: 12, esquerda: 10, direita: 10 } };
      const html = buildDocumentShell(title, body, printConfig);
      printViaIframe(html);
    } catch (e: any) {
      console.error(e);
      toast.error("Falha ao gerar impressão: " + (e?.message || e));
    }
  };

  return (
    <div className="space-y-3 min-w-0 pb-8">
      <header className="clinical-hub-hero flex flex-wrap items-center gap-3">
        <span className="clinical-patient-avatar flex items-center justify-center shrink-0"><FileSpreadsheet className="h-5 w-5" aria-hidden="true" /></span>
        <div className="flex-1 min-w-[9rem]"><p className="clinical-hub-eyebrow">Gestão de produção ambulatorial</p><h1 className="clinical-hub-name text-xl font-bold font-display">Exportar BPA-I Real</h1><p className="clinical-patient-sub text-xs mt-1">Processamento, conferência e exportação de atendimentos realizados</p></div>
      </header>
      {podeConsultarSigtap && (
        <nav aria-label="Seções de produção ambulatorial" className="clinical-hub clinical-hub-tabs">
          <Button type="button" variant="ghost" className="clinical-hub-tab flex-1 gap-2" aria-pressed={!sigtapAtivo} aria-controls="bpa-exportacao-painel" onClick={() => setAbaAtiva("bpa")}><FileSpreadsheet className="h-4 w-4 shrink-0" /> Exportação BPA-I</Button>
          <Button type="button" variant="ghost" className="clinical-hub-tab flex-1 gap-2" aria-pressed={sigtapAtivo} aria-controls="bpa-sigtap-painel" disabled={loading || resolverModal.open} onClick={() => { setSigtapVisitado(true); setAbaAtiva("sigtap"); }}><ClipboardList className="h-4 w-4 shrink-0" /> Consulta SIGTAP</Button>
        </nav>
      )}

      {/* Mantém a árvore e o estado da exportação ao alternar de seção. */}
      <div id="bpa-exportacao-painel" hidden={sigtapAtivo} className="space-y-3 min-w-0">
      <Card className="clinical-premium">
        <CardHeader className="p-3 pb-2"><div className="flex items-center gap-2"><span className="clinical-dock-icon clinical-tone-blue"><CalendarDays className="h-4 w-4" /></span><div><CardTitle className="text-sm">Seleção da produção</CardTitle><p className="text-xs text-muted-foreground">Competência, unidade e profissional</p></div></div></CardHeader>
        <CardContent className="p-3 pt-0 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-2">
              <Label htmlFor="competencia">Competência (AAAAMM) *</Label>
              <Input
                id="competencia"
                name="competencia"
                placeholder="202605"
                value={formData.competencia}
                onChange={handleChange}
                maxLength={6}
              />
            </div>

            <div className="space-y-2">
              <Label>Unidade</Label>
              <Select onValueChange={handleUnidadeChange} value={formData.unidade_id}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a unidade" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as Unidades</SelectItem>
                  {unidades.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Profissional</Label>
              <Select
                onValueChange={handleProfissionalChange}
                value={formData.profissional_id}
                disabled={
                  loadingProfissionais ||
                  somenteNumeros(formData.competencia).length !== 6 ||
                  profissionais.length === 0
                }
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      loadingProfissionais
                        ? "Carregando profissionais..."
                        : somenteNumeros(formData.competencia).length !== 6
                          ? "Informe a competência"
                          : "Nenhum profissional com atendimento"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {podeVerTodosProfissionais && <SelectItem value="all">Todos com atendimento</SelectItem>}
                  {profissionais.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Filtros avançados (opcionais) — apenas estreitam a seleção de
              atendimentos. Vazio/"todos" = comportamento atual. */}
          <details open className="clinical-inset rounded-lg border group">
            <summary className="flex items-center gap-2 p-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <span className="clinical-dock-icon clinical-tone-blue"><SlidersHorizontal className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1"><strong className="block text-sm">Filtros avançados (opcional)</strong><span className="block text-xs text-muted-foreground">Data, turno e blocos de atendimento{formData.data_especifica || formData.turno !== "todos" || formData.blocos.length ? " · Filtros ativos" : ""}</span></span>
              <ChevronDown className="h-4 w-4 shrink-0 group-open:rotate-180" />
            </summary>
            <div className="px-3 pb-3 space-y-2">
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleLimparFiltrosAvancados}
                disabled={loading || (!formData.data_especifica && formData.turno === "todos" && formData.blocos.length === 0)}
              >
                Limpar filtros
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="data_especifica">Data do atendimento</Label>
                <Input
                  id="data_especifica"
                  name="data_especifica"
                  type="date"
                  value={formData.data_especifica}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, data_especifica: e.target.value }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Vazio = competência inteira. A data deve pertencer à competência informada.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Turno</Label>
                <Select
                  value={formData.turno}
                  onValueChange={(v) => setFormData((prev) => ({ ...prev, turno: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os turnos</SelectItem>
                    <SelectItem value="manha">Manhã</SelectItem>
                    <SelectItem value="tarde">Tarde</SelectItem>
                    <SelectItem value="noite">Noite</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 min-w-0">
                <Label htmlFor="bloco_atendimento">Bloco de atendimento</Label>
                <BpaBlockMultiSelect value={formData.blocos}
                  onChange={blocos => setFormData(prev => ({ ...prev, blocos }))}
                  disabled={loading || blocksLoading || formData.profissional_id === "all" || blockData.scope !== blockScope}
                  options={blockOptions.map(b => ({ key: b.key, label: b.label + (formData.unidade_id === "all" ? ` · ${unidades.find(u => u.id === b.unit)?.nome || b.unit}` : "") }))} />
                <p className="text-xs text-muted-foreground">{blocksLoading ? "Carregando blocos…" : blocksError || (formData.profissional_id === "all" ? "Selecione um profissional para ver os blocos." : "Marque um ou mais blocos. “Todos os blocos” remove a seleção específica.")}</p>
              </div>
            </div>
          </div></details>

          <details className="clinical-inset rounded-lg border group">
            <summary className="flex items-center gap-2 p-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden"><span className="clinical-dock-icon clinical-tone-teal"><Settings className="h-4 w-4" /></span><span className="flex-1 min-w-0"><strong className="block text-sm">Configurações complementares</strong><span className="block text-xs text-muted-foreground">CNES, CNS, CBO e município padrão</span></span><ChevronDown className="h-4 w-4 shrink-0 group-open:rotate-180" /></summary>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-3 pb-3">
            <div className="space-y-2">
              <Label htmlFor="cnes">CNES (Fallback)</Label>
              <Input id="cnes" name="cnes" value={formData.cnes} onChange={handleChange} maxLength={7} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cns_profissional">CNS Profissional (Fallback)</Label>
              <Input
                id="cns_profissional"
                name="cns_profissional"
                value={formData.cns_profissional}
                onChange={handleChange}
                maxLength={15}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cbo">CBO (Fallback)</Label>
              <Input id="cbo" name="cbo" value={formData.cbo} onChange={handleChange} maxLength={6} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="municipio_padrao">Município Padrão (IBGE)</Label>
              <Input
                id="municipio_padrao"
                name="municipio_padrao"
                value={formData.municipio_padrao}
                onChange={handleChange}
                maxLength={6}
              />
            </div>
            </div>
          </details>
          <details className="clinical-inset rounded-lg border group">
            <summary className="flex items-center gap-2 p-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden"><span className="clinical-dock-icon clinical-tone-violet"><ClipboardList className="h-4 w-4" /></span><span className="min-w-0 flex-1"><strong className="block text-sm">Procedimentos padrão</strong><span className="block text-xs text-muted-foreground">Listas SIGTAP, CID e Técnico de Enfermagem</span></span><ChevronDown className="h-4 w-4 shrink-0 group-open:rotate-180" /></summary>
            <div className="px-3 pb-3 space-y-3">
            <div className="space-y-2">
              <Label>Procedimentos Padrão</Label>
              <p className="text-xs text-muted-foreground">
                Lista de SIGTAPs usada quando a profissão NÃO exige SIGTAP e o prontuário não traz código. Cada código gera 1 linha BPA-I. O CID ao lado só é usado quando o atendimento não tem nenhum CID registrado (prontuário/paciente).
              </p>
              <div className="space-y-2">
                {procedimentosPadraoList.map((cod, idx) => (
                  <div key={`pad-${idx}`} className="flex items-center gap-2">
                    <Input
                      value={cod}
                      maxLength={10}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, "").slice(0, 10);
                        setProcedimentosPadraoList((prev) => prev.map((p, i) => (i === idx ? v : p)));
                      }}
                      placeholder="0000000000"
                      className="font-mono max-w-[200px]"
                    />
                    <Input
                      value={cidPadraoMap[cod] || ""}
                      maxLength={5}
                      disabled={!cod}
                      onChange={(e) => {
                        const v = e.target.value.toUpperCase().replace(/[^A-Z0-9.]/g, "").slice(0, 5);
                        setCidPadraoMap((prev) => ({ ...prev, [cod]: v }));
                      }}
                      onBlur={() => {
                        const value = String(cidPadraoMap[cod] || "").trim().toUpperCase();
                        if (cod === "0211020036" && value === "ECG") {
                          setCidPadraoMap(prev => ({ ...prev, [cod]: "" }));
                          toast.info("ECG é o nome do exame. CID padrão mantido em branco.");
                        } else if (value && !/^[A-Z][0-9]{2}[A-Z0-9]?$/.test(value.replace(/\./g, ""))) {
                          toast.error("CID padrão inválido. Informe um código CID-10 válido ou deixe em branco quando permitido.");
                        }
                      }}
                      placeholder={cod === "0211020036" ? "CID opcional" : "CID (ex.: Z000)"}
                      aria-label="CID padrão"
                      className="font-mono max-w-[150px]"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setProcedimentosPadraoList((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remover"
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setProcedimentosPadraoList((prev) => [...prev, ""])}
                >
                  <Plus className="h-4 w-4 mr-1" /> Adicionar Procedimento
                </Button>
              </div>
            </div>
            <div className="space-y-2 md:col-span-2 lg:col-span-3">
              <Label>Procedimentos Padrão (Técnico de Enfermagem · CBO 322205)</Label>
              <p className="text-xs text-muted-foreground">
                Quando o profissional for Técnico de Enfermagem (CBO 322205), o sistema gera 1 linha BPA-I para cada procedimento desta lista.
              </p>
              <div className="space-y-2">
                {procedimentosTecnicoEnfList.map((cod, idx) => (
                  <div key={`tec-${idx}`} className="flex items-center gap-2">
                    <Input
                      value={cod}
                      maxLength={10}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, "").slice(0, 10);
                        setProcedimentosTecnicoEnfList((prev) => prev.map((p, i) => (i === idx ? v : p)));
                      }}
                      placeholder="0000000000"
                      className="font-mono max-w-[200px]"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setProcedimentosTecnicoEnfList((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remover"
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setProcedimentosTecnicoEnfList((prev) => [...prev, ""])}
                >
                  <Plus className="h-4 w-4 mr-1" /> Adicionar Procedimento
                </Button>
              </div>
            </div>
          </div></details>

          <details className="clinical-inset rounded-lg border group">
            <summary className="flex items-center gap-2 p-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden"><span className="clinical-dock-icon clinical-tone-slate"><ShieldAlert className="h-4 w-4" /></span><span className="flex-1 min-w-0"><strong className="block text-sm">Exceções de exportação</strong><span className="block text-xs text-muted-foreground">{[formData.exportar_cbo_incompativel, formData.exportar_com_pendencias, formData.incluir_agenda_sem_prontuario].filter(Boolean).length} opção(ões) ativa(s) · revise antes de gerar</span></span><ChevronDown className="h-4 w-4 shrink-0 group-open:rotate-180" /></summary>
            <div className="flex flex-col gap-2 px-3 pb-3">
            <div className="flex items-start gap-2 border border-amber-300 dark:border-amber-800 p-3 rounded-md bg-amber-50/60 dark:bg-amber-950/30">
              <input
                type="checkbox"
                id="exportar_cbo_incompativel"
                checked={formData.exportar_cbo_incompativel}
                onChange={(e) => setFormData((prev) => ({ ...prev, exportar_cbo_incompativel: e.target.checked }))}
                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
              />
              <div className="grid gap-1.5 leading-none">
                <label htmlFor="exportar_cbo_incompativel" className="text-sm font-medium leading-none">
                  Exportar com CBO incompatível com o procedimento
                </label>
                <p className="text-xs text-amber-900 dark:text-amber-200">
                  Ativa por padrão para permitir a exportação com o CBO válido registrado, mesmo quando ele não consta na relação SIGTAP do procedimento.
                  O relatório identifica essas linhas, que podem ser rejeitadas pelo SIA/SUS. Desmarque para excluir as incompatibilidades do TXT.
                  CBO ausente ou inválido, idade, instrumento BPA-I, CID e demais validações continuam sendo verificados.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2 border p-3 rounded-md bg-card">
              <input
                type="checkbox"
                id="exportar_com_pendencias"
                checked={formData.exportar_com_pendencias}
                onChange={(e) => setFormData((prev) => ({ ...prev, exportar_com_pendencias: e.target.checked }))}
                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
              />
              <div className="grid gap-1.5 leading-none">
                <label
                  htmlFor="exportar_com_pendencias"
                  className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  Exportar mesmo com pendências críticas
                </label>
                <p className="text-xs text-muted-foreground">
                  Marque esta opção para permitir o download mesmo que existam dados obrigatórios faltando (CNS, Sexo,
                  Nascimento, Município) ou divergências SIGTAP na auditoria final. As pendências exportadas ficam
                  registradas no relatório para auditoria. CNS/CPF sem identificação válida não são inventados; o arquivo pode ser rejeitado pelo BPA/SIA. Erros de tamanho ou deslocamento do TXT permanecem bloqueados.
                </p>
                {results && (
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                    Após marcar ou desmarcar, clique novamente em "Gerar Arquivo BPA-I" para aplicar.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-start gap-2 border p-3 rounded-md bg-amber-50/40 dark:bg-amber-950/30">
              <input
                type="checkbox"
                id="incluir_agenda_sem_prontuario"
                checked={formData.incluir_agenda_sem_prontuario}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, incluir_agenda_sem_prontuario: e.target.checked }))
                }
                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
              />
              <div className="grid gap-1.5 leading-none">
                <label htmlFor="incluir_agenda_sem_prontuario" className="text-sm font-medium leading-none">
                  Incluir pacientes da Agenda sem prontuário
                </label>
                <p className="text-xs text-muted-foreground">
                  Localiza atendimentos com presença confirmada que não possuem prontuário/PTS e permite cadastrar
                  SIGTAP/CID manualmente (origem: AGENDA_SEM_PRONTUARIO). Produções manuais já salvas sempre
                  são reaproveitadas automaticamente nas próximas exportações.
                </p>
              </div>
            </div>

            </div></details>

            <div className="flex flex-wrap items-center gap-2 justify-end border-t pt-3">
              <Button onClick={handleGerar} disabled={loading || loadingData} className="clinical-record-action clinical-action-main px-5">
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Gerando... {generationSeconds > 0 ? `${generationSeconds}s` : ""}
                  </>
                ) : (
                  <><FileSpreadsheet className="h-4 w-4" /> Gerar Arquivo BPA-I</>
                )}
              </Button>
              <Button variant="outline" className="clinical-record-action" onClick={handleLimpar} disabled={loading}>
                Limpar Filtros
              </Button>
              {loading && (
                <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
                  Consultando e validando os atendimentos. Competências com muitos registros podem levar até um minuto.
                </p>
              )}
            </div>
        </CardContent>
      </Card>

      {!results && !loading && <div className="clinical-premium p-4 flex items-center gap-3"><span className="clinical-dock-icon clinical-tone-slate"><FileSpreadsheet className="h-4 w-4" /></span><div><p className="text-sm font-semibold">Conferência da produção</p><p className="text-xs text-muted-foreground">Gere o arquivo para consultar os indicadores, pendências e relatórios.</p></div></div>}

      {results && (
        <div ref={resultsRef} className="scroll-mt-4 space-y-3 min-w-0">
          <p className="text-sm text-muted-foreground">Bloco da exportação: <strong>{generatedBlockLabel.current}</strong></p>
          {!!results.txtAudit?.length && user?.role?.toLowerCase().trim() === "master" && (
            <Alert variant="destructive">
              <AlertTitle>Linhas não incluídas no TXT ({results.txtAudit.length})</AlertTitle>
              <AlertDescription>
                <p>Conferência e Excel mantêm os dados de origem. Corrija as pendências abaixo e gere o TXT novamente.</p>
                <ul className="mt-2 list-disc pl-5 space-y-1">
                  {results.txtAudit.slice(0, 20).map((item, index) => (
                    <li key={index}>{item.paciente} · {item.procedimento}: {item.motivos.join(" ")}</li>
                  ))}
                </ul>
                {results.txtAudit.length > 20 && <p className="mt-2">Demais ocorrências disponíveis nos avisos da exportação.</p>}
              </AlertDescription>
            </Alert>
          )}
          {results.blobUrl && (
            <Alert className="border-primary/30 bg-card">
              <CheckCircle2 className="h-4 w-4 text-primary" />
              <AlertTitle>Arquivo BPA-I pronto</AlertTitle>
              <AlertDescription className="mt-3 flex flex-wrap items-center gap-3">
                <span>{(results.txtExportedCount ?? results.exportedCount)} Registros 03 foram gerados.</span>
                <a
                  href={results.blobUrl}
                  download={results.fileName}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Download className="mr-2 h-4 w-4" />
                  Baixar {results.fileName}
                </a>
              </AlertDescription>
            </Alert>
          )}
          {results.headerDetails && (
            <details className="clinical-premium group">
              <summary className="flex items-center gap-2 p-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span className="clinical-dock-icon clinical-tone-teal"><CheckCircle2 className="h-4 w-4" /></span>
                <span className="flex-1 min-w-0"><strong className="block text-sm">Diagnóstico Técnico do Cabeçalho (Registro 01)</strong><span className="block text-xs text-muted-foreground">Estrutura, controle e codificação do arquivo</span></span>
                <ChevronDown className="h-4 w-4 shrink-0 group-open:rotate-180" />
              </summary>
              <div className="space-y-3 px-3 pb-3">
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">Tipo</span>
                    <span className="font-mono text-sm">{results.headerDetails.tipo}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">Identificação</span>
                    <span className="font-mono text-sm">{results.headerDetails.identificacao}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">Registros</span>
                    <span className="font-mono text-sm">{results.headerDetails.registros}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">Folhas</span>
                    <span className="font-mono text-sm">{results.headerDetails.totalFolhas}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">Competência</span>
                    <span className="font-mono text-sm">{results.headerDetails.competencia}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">Controle</span>
                    <span className="font-mono text-sm">{results.headerDetails.campoControle}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">Cabeçalho sem CRLF</span>
                    <span className="font-mono text-sm">{results.headerDetails.tamanho}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">Registro sem CRLF</span>
                    <span className="font-mono text-sm">{results.headerDetails.firstRecordLength}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">CRLF</span>
                    <span className="font-mono text-sm">{results.headerDetails.crlf ? "SIM" : "NÃO"}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">BOM</span>
                    <span className="font-mono text-sm">{results.headerDetails.bom ? "SIM" : "NÃO"}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase text-muted-foreground">Início Registro</span>
                    <span className="font-mono text-sm">{results.headerDetails.firstRecordPreview.slice(0, 2)}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] uppercase text-muted-foreground">
                    Cabeçalho completo (ANSI / 130 caracteres sem CRLF)
                  </span>
                  <div className="bg-slate-900 text-slate-50 p-3 rounded font-mono text-[10px] break-all whitespace-pre overflow-x-auto">
                    {results.headerPreview}
                  </div>
                  <div className="flex flex-col md:flex-row md:justify-between gap-1 text-[10px] text-muted-foreground">
                    <span>Tamanho real: {results.headerDetails.tamanho} caracteres</span>
                    <span>Primeiros bytes (HEX): {results.headerDetails.headerHex}</span>
                    <span>Encoding: ISO-8859-1 (Sem BOM)</span>
                  </div>
                </div>
              </div>
            </details>
          )}

          <section aria-label="Indicadores da produção" className="space-y-2">
          <div className="flex items-center gap-2 px-1"><span className="clinical-dock-icon clinical-tone-blue"><ClipboardList className="h-4 w-4" /></span><div><h2 className="text-sm font-semibold">Indicadores da produção</h2><p className="text-xs text-muted-foreground">Selecione uma categoria para conferir seus registros</p></div></div>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
            <div className="clinical-premium p-2.5 flex items-center gap-2 min-w-0"><span className="clinical-dock-icon clinical-tone-blue"><Database className="h-4 w-4" /></span><div className="min-w-0"><span className="block clinical-field-label text-xs font-semibold">Registros encontrados</span><strong className="block text-xl tabular-nums text-[var(--cp-blue)]">{results.totalFound}</strong></div></div>

            {[
              { id: "all", label: "Todos os Registros", count: results.stats.all, color: "slate" },
              {
                id: "critical",
                label: formData.exportar_com_pendencias ? "Pendên. Autorizadas" : "Pendên. Críticas",
                count: results.criticalCount,
                color: formData.exportar_com_pendencias ? "amber" : "red",
              },
              { id: "missingCns", label: "Sem CNS Pac.", count: results.stats.missingCns, color: "amber" },

              { id: "missingSexo", label: "Sexo Indef.", count: results.stats.missingSexo, color: "amber" },
              {
                id: "invalidNascimento",
                label: "Nascimento Inv.",
                count: results.stats.invalidNascimento,
                color: "amber",
              },
              { id: "missingMunicipio", label: "Mun. Inválido", count: results.stats.missingMunicipio, color: "amber" },
              {
                id: "missingNacionalidade",
                label: "Sem Nacionalidade",
                count: results.stats.missingNacionalidade,
                color: "amber",
              },
              {
                id: "missingLogradouro",
                label: "Cód. Logradouro",
                count: results.stats.missingLogradouro,
                color: "amber",
              },
              { id: "missingSigtap", label: "SIGTAP Obrigatório", count: results.stats.missingSigtap, color: "red" },
              { id: "missingCbo", label: "Sem CBO Prof.", count: results.stats.missingCbo, color: "amber" },
              { id: "inferredSexo", label: "Sexo Inferido", count: results.stats.inferredSexo, color: "blue" },
              { id: "fallbackCbo", label: "CBO Fallback", count: results.stats.fallbackCbo, color: "blue" },
              {
                id: "autoCorrected",
                label: "Correções Automáticas",
                count: results.stats.autoCorrected,
                color: "emerald",
              },
            ].map((stat) => (
              <button key={stat.id} type="button" aria-pressed={selectedCategory === stat.id}
                className={`clinical-premium p-2.5 flex items-center gap-2 text-left min-w-0 focus-visible:ring-2 focus-visible:ring-ring ${selectedCategory === stat.id ? "clinical-record-expanded ring-1 ring-primary/30" : ""}`}
                onClick={() => setSelectedCategory(selectedCategory === stat.id ? null : stat.id)}>
                <span className={`clinical-dock-icon ${stat.color === "red" ? "bg-red-700" : stat.color === "amber" ? "bg-amber-700" : stat.color === "emerald" ? "clinical-tone-teal" : stat.color === "slate" ? "clinical-tone-slate" : "clinical-tone-blue"}`}>
                  {stat.color === "red" || stat.color === "amber" ? <AlertCircle className="h-4 w-4" /> : stat.color === "emerald" ? <CheckCircle2 className="h-4 w-4" /> : <ClipboardList className="h-4 w-4" />}
                </span>
                <span className="flex-1 min-w-0"><span className="block text-xs font-semibold clinical-field-label break-words">{stat.label}</span><strong className="block text-xl tabular-nums leading-tight text-[var(--cp-blue)]">{stat.count}</strong></span>
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 hidden sm:block" aria-hidden="true" />
              </button>
            ))}
          </div></section>

          {selectedCategory && results.details[selectedCategory as keyof typeof results.details] && (
            <Card className="clinical-premium border-primary/20">
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    Detalhes da pendência:{" "}
                    {selectedCategory === "all"
                      ? "Todos os Registros da Competência"
                      : selectedCategory === "critical"

                      ? formData.exportar_com_pendencias
                        ? "Pendências Autorizadas (Exportadas no TXT e na Conferência)"
                        : "Pendências Críticas (Bloqueantes)"
                      : selectedCategory === "missingCns"
                        ? "Sem CNS Paciente"
                        : selectedCategory === "missingSexo"
                          ? "Sexo Indefinido"
                          : selectedCategory === "inferredSexo"
                            ? "Sexo Inferido pelo Nome"
                            : selectedCategory === "missingCbo"
                              ? "Sem CBO Profissional"
                              : selectedCategory === "fallbackCbo"
                                ? "CBO Fallback Informado"
                                : selectedCategory === "invalidCbo"
                                  ? "CBO Inválido"
                                  : selectedCategory === "defaultProc"
                                    ? "Procedimento Padrão Utilizado"
                                    : selectedCategory === "invalidNascimento"
                                      ? "Data de Nascimento Inválida"
                                      : selectedCategory === "missingNacionalidade"
                                        ? "Nacionalidade Ausente ou Sem Código Oficial"
                                        : selectedCategory === "missingLogradouro"
                                          ? "Código do Logradouro Indeterminado"
                                          : selectedCategory === "missingSigtap"
                                            ? "Procedimento SIGTAP Obrigatório Ausente"
                                            : selectedCategory === "missingMunicipio"
                                              ? "Município Inválido ou Ausente"
                                              : selectedCategory === "autoCorrected"
                                                ? "Correções Automáticas Aplicadas (CNS / CEP / Município / Raça-Cor)"
                                                : ""}
                  </CardTitle>
                  <p className="text-sm text-muted-foreground mt-1">
                    Mostrando {results.details[selectedCategory as keyof typeof results.details].length} registros
                    afetados.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="default"
                    className="h-8"
                    title="Reprocessar a análise agora (após correções)"
                    disabled={loading}
                    onClick={() => {
                      const categoriaAnterior = selectedCategory;
                      const posicaoAnterior = window.scrollY;
                      void handleGerar().finally(() => {
                        setSelectedCategory(categoriaAnterior);
                        window.requestAnimationFrame(() => {
                          window.scrollTo({ top: posicaoAnterior, behavior: "auto" });
                        });
                      });
                    }}
                  >
                    <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                    Reprocessar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    onClick={() => {
                      const data = results.details[selectedCategory as keyof typeof results.details];
                      const headers = [
                        "Paciente",
                        "CPF",
                        "Nascimento",
                        "Data Atendimento",
                        "Profissional",
                        "Unidade",
                        "Procedimento",
                        "Pendência",
                        "Valor Atual",
                      ];
                      const csvContent = [
                        headers.join(","),
                        ...data.map((item) =>
                          [
                            `"${item.paciente_nome}"`,
                            `"${item.paciente_cpf || ""}"`,
                            `"${item.paciente_nascimento || ""}"`,
                            `"${item.data_atendimento}"`,
                            `"${item.profissional_nome}"`,
                            `"${item.unidade_nome}"`,
                            `"${item.procedimento || ""}"`,
                            `"${item.pendencia}"`,
                            `"${item.valor_atual || ""}"`,
                          ].join(","),
                        ),
                      ].join("\n");

                      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement("a");
                      link.setAttribute("href", url);
                      link.setAttribute("download", `pendencias_${selectedCategory}_${formData.competencia}.csv`);
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                    }}
                  >
                    <Download className="mr-2 h-4 w-4" />
                    Exportar CSV
                  </Button>
                  <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => setSelectedCategory(null)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg border overflow-x-auto">
                  <Table className="block md:table" role="table">
                    <TableHeader className="sr-only md:not-sr-only md:table-header-group clinical-inset" role="rowgroup">
                      <TableRow>
                        <TableHead>Paciente</TableHead>
                        <TableHead>Data Atendimento</TableHead>
                        <TableHead>Profissional</TableHead>
                        <TableHead>Unidade</TableHead>
                        <TableHead>Pendência / Valor</TableHead>
                        <TableHead className="text-right">Ação</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="block space-y-2 p-2 md:table-row-group md:space-y-0 md:p-0" role="rowgroup">
                      {results.details[selectedCategory as keyof typeof results.details].map((item, idx) => (
                        <TableRow key={`${item.id}-${idx}`} role="row" className="block rounded-lg border bg-card p-2 md:table-row md:rounded-none md:border-0 md:border-b md:p-0">
                          <TableCell role="cell" className="block h-auto min-w-0 whitespace-normal break-words py-1.5 px-2 md:table-cell md:p-4"><span className="block text-[10px] uppercase font-semibold text-muted-foreground mb-1 md:hidden">Paciente</span>
                            <div className="font-medium">{item.paciente_nome}</div>
                            <div className="text-xs text-muted-foreground">
                              {item.paciente_cpf ? `CPF: ${item.paciente_cpf}` : "Sem CPF"} |{" "}
                              {item.paciente_nascimento
                                ? `Nasc: ${formatarDataBR(item.paciente_nascimento)}`
                                : "Sem Nasc."}
                            </div>
                          </TableCell>
                          <TableCell role="cell" className="block h-auto min-w-0 whitespace-normal break-words py-1.5 px-2 md:table-cell md:p-4"><span className="block text-[10px] uppercase font-semibold text-muted-foreground mb-1 md:hidden">Data do atendimento</span>{formatarDataBR(item.data_atendimento)}</TableCell>
                          <TableCell role="cell" className="block h-auto min-w-0 whitespace-normal break-words py-1.5 px-2 md:table-cell md:p-4"><span className="block text-[10px] uppercase font-semibold text-muted-foreground mb-1 md:hidden">Profissional</span>
                            <div className="flex flex-col">
                              <span>{item.profissional_nome}</span>
                              <span className="text-xs text-muted-foreground">CBO: {item.cbo || "---"}</span>
                            </div>
                          </TableCell>
                          <TableCell role="cell" className="block h-auto min-w-0 whitespace-normal break-words py-1.5 px-2 md:table-cell md:p-4"><span className="block text-[10px] uppercase font-semibold text-muted-foreground mb-1 md:hidden">Unidade</span>{item.unidade_nome}</TableCell>
                          <TableCell role="cell" className="block h-auto min-w-0 whitespace-normal break-words py-1.5 px-2 md:table-cell md:p-4"><span className="block text-[10px] uppercase font-semibold text-muted-foreground mb-1 md:hidden">Pendência / valor</span>
                            <div className="flex flex-col">
                              <span className="text-xs font-semibold uppercase">{item.pendencia}</span>
                              <span className="text-xs text-muted-foreground">{item.valor_atual}</span>
                              {item.sugestao && (
                                <span className="text-xs text-primary italic">Sugestão: {item.sugestao}</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell role="cell" className="text-right block h-auto min-w-0 whitespace-normal break-words py-1.5 px-2 md:table-cell md:p-4"><span className="block text-[10px] uppercase font-semibold text-muted-foreground mb-1 md:hidden">Ações</span>
                            <div className="flex justify-end gap-2 flex-wrap">
                              {(selectedCategory === "missingSigtap" || selectedCategory === "all" || selectedCategory === "critical") &&
                                item.paciente_id &&
                                item.data_atendimento && (
                                <Button
                                  variant="default"
                                  size="sm"
                                  className="clinical-record-action min-h-8 h-auto whitespace-normal"
                                  title="Corrigir SIGTAP/CID ou adicionar Procedimento Aditivo por competência"
                                  onClick={() =>
                                    setResolverModal({
                                      open: true,
                                       item: {
                                         paciente_id: item.paciente_id,
                                         paciente_nome: item.paciente_nome,
                                         profissional_id: item.profissional_id,
                                         profissional_nome: item.profissional_nome,
                                         profissao: item.profissao,
                                         profissao_categoria: item.profissao_categoria,
                                         data_atendimento: item.data_atendimento,
                                         unidade_id: item.unidade_id,
                                         unidade_nome: item.unidade_nome,
                                         cbo: item.cbo,
                                         competencia: formData.competencia,
                                         origem: (item as any).origem === "AGENDA_SEM_PRONTUARIO"
                                           ? "agenda_sem_prontuario"
                                           : undefined,
                                         agendamento_id: (item as any).agendamento_id || undefined,
                                       },
                                    })
                                  }
                                >
                                  {(item as any).origem === "AGENDA_SEM_PRONTUARIO"
                                    ? "Corrigir Produção (Agenda)"
                                    : selectedCategory === "all"
                                      ? "Corrigir / Adicionar"
                                      : "Resolver SIGTAP"}
                                </Button>
                              )}

                              {(() => {
                                const pend = String(item.pendencia || "").toLowerCase();
                                const isPacienteCadCat =
                                  selectedCategory === "missingCns" ||
                                  selectedCategory === "missingSexo" ||
                                  selectedCategory === "inferredSexo" ||
                                  selectedCategory === "invalidNascimento" ||
                                  selectedCategory === "missingMunicipio" ||
                                  selectedCategory === "missingNacionalidade" ||
                                  selectedCategory === "missingLogradouro";
                                const isCboCat =
                                  selectedCategory === "missingCbo" ||
                                  selectedCategory === "fallbackCbo" ||
                                  selectedCategory === "invalidCbo";
                                const isAggregate =
                                  selectedCategory === "all" || selectedCategory === "critical";
                                const pendPaciente =
                                  /cns|sexo|nascimento|munic|nacionalidade|logradouro|raça|raca|etnia|cep/.test(pend);
                                const pendCbo = /cbo/.test(pend);
                                const showCadastro =
                                  item.paciente_id && (isPacienteCadCat || (isAggregate && pendPaciente));
                                const showCbo =
                                  item.profissional_id && (isCboCat || (isAggregate && pendCbo));
                                return (
                                  <>
                                    {showCadastro && (
                                      <Button
                                        variant="default"
                                        size="sm"
                                        className="clinical-record-action min-h-8 h-auto whitespace-normal"
                                        title="Abrir cadastro do paciente para corrigir o dado pendente"
                                        onClick={() =>
                                          abrirPaginaParaCorrecao(`/painel/pacientes?id=${item.paciente_id}`)
                                        }
                                      >
                                        Corrigir Cadastro
                                      </Button>
                                    )}
                                    {showCbo && (
                                      <Button
                                        variant="default"
                                        size="sm"
                                        className="clinical-record-action min-h-8 h-auto whitespace-normal"
                                        title="Abrir cadastro do profissional para corrigir o CBO"
                                        onClick={() =>
                                          abrirPaginaParaCorrecao(`/painel/funcionarios?id=${item.profissional_id}`)
                                        }
                                      >
                                        Corrigir CBO
                                      </Button>
                                    )}
                                  </>
                                );
                              })()}

                              {item.paciente_id && (
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="clinical-record-action h-8 w-8"
                                  title="Ver Paciente"
                                  onClick={() => abrirPaginaParaCorrecao(`/painel/pacientes?id=${item.paciente_id}`)}
                                >
                                  <User className="h-4 w-4" />
                                </Button>
                              )}
                              {item.profissional_id && (
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="clinical-record-action h-8 w-8"
                                  title="Ver Profissional"
                                  onClick={() =>
                                    abrirPaginaParaCorrecao(`/painel/funcionarios?id=${item.profissional_id}`)
                                  }
                                >
                                  <UserCog className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

              {!results.blobUrl && (results.details.all.length > 0 || results.confRows.length > 0) && (
                <div className="clinical-premium flex flex-wrap justify-center gap-2 p-3">
                  <Button type="button" variant="outline" className="clinical-record-action min-h-11 h-auto whitespace-normal px-4" onClick={handleBaixarExcel} disabled={!results.confRows.length}>
                    <FileSpreadsheet className="mr-2 h-5 w-5 text-emerald-600" />
                    Baixar Excel
                  </Button>
                  <Button type="button" variant="outline" className="clinical-record-action min-h-11 h-auto whitespace-normal px-4" onClick={handleImprimirConferencia}>
                    <Printer className="mr-2 h-5 w-5" />
                    Imprimir Conferência (para revisar pendências)
                  </Button>
                </div>
              )}


          {results.error ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Erro na Geração</AlertTitle>
              <AlertDescription>
                {results.error}
                {!!results.resumo?.rejeitados.some(r => r.motivo.includes("CBO incompatível com o procedimento:")) && (
                  <div className="mt-2">CBO incompatível: <b>{results.resumo.rejeitados.filter(r => r.motivo.includes("CBO incompatível com o procedimento:")).length}</b></div>
                )}
              </AlertDescription>
            </Alert>
          ) : (
            <>
              <Alert className="bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800">
                <CheckCircle2 className="h-4 w-4 text-green-600" />
                <AlertTitle className="text-green-800 dark:text-green-200">Processamento Concluído</AlertTitle>
                <AlertDescription className="text-green-700 dark:text-green-300">
                  {(results.txtExportedCount ?? results.exportedCount)} linhas geradas com sucesso. Verifique os avisos acima antes de baixar.
                </AlertDescription>
              </Alert>

              {results.blobUrl && (
                <Card className="clinical-premium border-primary/30">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                      Resumo Final da Exportação
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm space-y-2">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div>
                        <div className="text-xs text-muted-foreground">Total encontrado</div>
                        <div className="font-bold text-lg">{results.totalFound}</div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">Exportados no TXT</div>
                        <div className="font-bold text-lg text-green-700 dark:text-green-300">{(results.txtExportedCount ?? results.exportedCount)}</div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">
                          Fora do TXT (conferência)
                        </div>
                        <div className="font-bold text-lg text-red-700 dark:text-red-300">
                          {auditoriaConferencia?.comPendencias ?? 0}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">Folhas no cabeçalho</div>
                        <div className="font-bold text-lg">{results.headerDetails?.totalFolhas}</div>
                      </div>
                    </div>
                    {auditoriaConferencia && (
                      <div className="pt-2 border-t text-xs text-muted-foreground">
                        Linhas na conferência: <b>{auditoriaConferencia.totalRegistros}</b> · Linhas no TXT com advertências registradas na conferência: <b>{auditoriaConferencia.rows.filter(row => row.txt_exportado && row.pendencias?.length).length}</b>
                      </div>
                    )}
                    {(results.resumo?.totalEliminacoesFinais ?? 0) > 0 && (
                      <div className="pt-2 border-t text-xs text-muted-foreground">
                        Linhas repetidas consolidadas (mesmo paciente, data, procedimento e CID):{" "}
                        <b>{results.resumo?.totalEliminacoesFinais}</b> — por isso o total exportado pode ser menor que o
                        total de prontuários.
                      </div>
                    )}
                    {results.criticalCount > 0 && (
                      <div className="pt-2 border-t text-xs space-y-1">
                        <div className={`font-semibold ${formData.exportar_com_pendencias ? "text-amber-700 dark:text-amber-300" : "text-red-700 dark:text-red-300"}`}>
                          Ocorrências de validação ({results.criticalCount}) — consulte a situação de cada linha na conferência:
                        </div>
                        {results.stats.missingNacionalidade > 0 && (
                          <div>
                            • Nacionalidade inválida/ausente: <b>{results.stats.missingNacionalidade}</b>
                          </div>
                        )}
                        {results.stats.missingLogradouro > 0 && (
                          <div>
                            • Código de logradouro indeterminado: <b>{results.stats.missingLogradouro}</b>
                          </div>
                        )}
                        {results.stats.missingSigtap > 0 && (
                          <div>
                            • Procedimento SIGTAP obrigatório (Psicologia/Fono/Fisio/Nutrição) ausente:{" "}
                            <b>{results.stats.missingSigtap}</b>
                          </div>
                        )}
                        {results.stats.missingCns > 0 && (
                          <div>
                            • CNS ausente: <b>{results.stats.missingCns}</b>
                          </div>
                        )}
                        {results.stats.missingSexo > 0 && (
                          <div>
                            • Sexo indefinido: <b>{results.stats.missingSexo}</b>
                          </div>
                        )}
                        {results.stats.invalidNascimento > 0 && (
                          <div>
                            • Nascimento inválido: <b>{results.stats.invalidNascimento}</b>
                          </div>
                        )}
                        {results.stats.missingMunicipio > 0 && (
                          <div>
                            • Município inválido: <b>{results.stats.missingMunicipio}</b>
                          </div>
                        )}
                      </div>
                    )}
                    {results.stats.autoCorrected > 0 && (
                      <div className="pt-2 border-t text-xs space-y-1">
                        <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                          Correções automáticas aplicadas (auditável):
                        </div>
                        <div>
                          • Total de correções: <b>{results.stats.autoCorrected}</b>
                        </div>
                        <div className="text-muted-foreground">
                          Inclui: substituição de CNS inválido por CNS válido do cadastro, ajuste de Município pelo IBGE
                          do CEP (ViaCEP) e aplicação do padrão Amarelo quando raça/cor estiver ausente ou não
                          declarada. Veja detalhes em "Correções Automáticas" acima.
                        </div>
                      </div>
                    )}
                    <div className="pt-2 border-t text-xs text-muted-foreground">
                      ✓ Cabeçalho declara <b>{results.headerDetails?.registros}</b> registros — confere com{" "}
                      {(results.txtExportedCount ?? results.exportedCount)} linhas no arquivo.
                      {formData.exportar_com_pendencias
                        ? " Atendimentos com pendência autorizada estão incluídos nessas linhas."
                        : " Registros bloqueados não entram no TXT nem na contagem."}
                    </div>
                  </CardContent>
                </Card>
              )}

              {results.resumo && (
                <Card className="clinical-premium border-primary/30">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Validação final de integridade (antes do download)</CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm space-y-2">
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs pb-1 border-b mb-1">
                      <div>
                        Competência: <b>{formData.competencia || "—"}</b>
                      </div>
                      <div>
                        Data:{" "}
                        <b>
                          {formData.data_especifica
                            ? formatarDataBR(formData.data_especifica)
                            : "Competência inteira"}
                        </b>
                      </div>
                      <div>
                        Turno:{" "}
                        <b>
                          {formData.turno === "manha"
                            ? "Manhã"
                            : formData.turno === "tarde"
                              ? "Tarde"
                              : formData.turno === "noite"
                                ? "Noite"
                                : "Todos os turnos"}
                        </b>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs">
                      <div>
                        Atendimentos: <b>{results.resumo.totalAtendimentos}</b>
                      </div>
                      <div>
                        Ocorrências brutas: <b>{results.resumo.totalOcorrenciasBrutas}</b>
                      </div>
                      <div>
                        Repetições entre fontes: <b>{results.resumo.totalRepeticoesEntreFontes}</b>
                      </div>
                      <div>
                        Procedimentos consolidados: <b>{results.resumo.totalProcedimentosEncontrados}</b>
                      </div>
                      <div>
                        Procedimentos válidos: <b>{results.resumo.totalProcedimentosValidos}</b>
                      </div>
                      <div>
                        Registros 03 gerados: <b>{results.resumo.totalRegistros03}</b>
                      </div>
                      <div>
                        Eliminações finais reais: <b>{results.resumo.totalEliminacoesFinais}</b>
                      </div>
                      <div>
                        Rejeitados: <b className="text-destructive">{results.resumo.rejeitados.length}</b>
                      </div>
                      <div>
                        Fora da competência: <b>{results.resumo.rejeitados.filter((r) => r.motivo.includes("Atendimento fora da competência")).length}</b>
                      </div>
                      <div>
                        Procedimento de outro instrumento de registro em folha individual (BPA-I): <b>{results.resumo.rejeitados.filter((r) => isInstrumentRejection(r.motivo)).length}</b>
                      </div>
                      <div>
                        Divergências de CBO (avisos): <b className="text-amber-700 dark:text-amber-300">{results.resumo.cboDivergenciasExportadas.length}</b>
                      </div>
                      {results.resumo.rejeitados.some(r => r.motivo.includes("CBO incompatível com o procedimento:")) && (
                        <div>CBO incompatível: <b className="text-destructive">{results.resumo.rejeitados.filter(r => r.motivo.includes("CBO incompatível com o procedimento:")).length}</b></div>
                      )}
                      <div>
                        CBO ausente/inválido: <b>{results.resumo.rejeitados.filter((r) => r.motivo.includes("CBO do profissional inválido ou ausente")).length}</b>
                      </div>
                      <div>
                        Idade incompatível: <b>{results.resumo.rejeitados.filter((r) => r.motivo.includes("Idade incompatível")).length}</b>
                      </div>
                      <div>
                        Quantidade incompatível: <b>{results.resumo.rejeitados.filter((r) => r.motivo.includes("Quantidade incompatível")).length}</b>
                      </div>
                      <div>
                        Serviço/classificação incompatível: <b>{results.resumo.rejeitados.filter((r) => r.motivo.includes("Serviço/classificação incompatível")).length}</b>
                      </div>
                      <div>
                        CID incompatível: <b>{results.resumo.rejeitados.filter((r) => r.motivo.includes("CID incompatível")).length}</b>
                      </div>
                    </div>

                    {results.resumo.cboDivergenciasExportadas.length > 0 && (
                      <div className="pt-2 border-t text-xs space-y-1">
                        <div className="font-semibold text-amber-700 dark:text-amber-300">
                          Divergências de CBO nas linhas exportadas (aviso para conferência):
                        </div>
                        <div className="max-h-32 overflow-auto space-y-0.5">
                          {results.resumo.cboDivergenciasExportadas.map((item, index) => (
                            <div key={index} className="text-muted-foreground">• {item}</div>
                          ))}
                        </div>
                      </div>
                    )}

                    {results.resumo.producaoMultipla.length > 0 && (
                      <div className="pt-2 border-t text-xs space-y-1">
                        <div className="font-semibold text-sky-700">
                          Produção múltipla (informativo — não é pendência):
                        </div>
                        <div className="max-h-32 overflow-auto space-y-0.5">
                          {results.resumo.producaoMultipla.slice(0, 50).map((m, i) => (
                            <div key={i} className="text-muted-foreground">
                              • {m}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {results.resumo.rejeitados.length > 0 && (
                      <div className="pt-2 border-t text-xs space-y-1">
                        <div className="font-semibold text-destructive">
                          Procedimentos rejeitados (não entraram no TXT):
                        </div>
                        <div className="max-h-40 overflow-auto space-y-0.5">
                          {[
                            { titulo: 'Procedimento de registro coletivo/consolidado ou de outro instrumento em folha individual (BPA-I)', itens: results.resumo.rejeitados.filter(r => isInstrumentRejection(r.motivo)) },
                            { titulo: 'Outros motivos de rejeição', itens: results.resumo.rejeitados.filter(r => !isInstrumentRejection(r.motivo)) },
                          ].filter(grupo => grupo.itens.length > 0).map(grupo => (
                            <div key={grupo.titulo} className="space-y-1">
                              <p className="font-medium text-amber-700 dark:text-amber-300">{grupo.titulo} ({grupo.itens.length})</p>
                              {grupo.itens.slice(0, 100).map((r, i) => <div key={i} className="text-muted-foreground">
                                • {r.paciente} — {r.data} — {r.codigo} (CBO {r.cbo}): {r.motivo}
                              </div>)}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {results.resumo.inconsistencias.length > 0 && (
                      <div className="pt-2 border-t text-xs space-y-1">
                        <div className="font-semibold text-amber-700 dark:text-amber-300">Inconsistências (não bloqueiam):</div>
                        <div className="max-h-32 overflow-auto space-y-0.5">
                          {results.resumo.inconsistencias.slice(0, 50).map((m, i) => (
                            <div key={i} className="text-muted-foreground">
                              • {m}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="pt-2 border-t text-xs text-muted-foreground">
                      Municípios/IBGE utilizados ({results.resumo.codigosIbge.length}):{" "}
                      {results.resumo.codigosIbge.slice(0, 40).join(", ") || "—"}
                    </div>
                  </CardContent>
                </Card>
              )}

              {results.blobUrl && (

                <div className="clinical-premium flex flex-wrap justify-center gap-2 p-3">
                  <a
                    href={results.blobUrl}
                    download={results.fileName}
                    className="inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-11 px-8"
                  >
                    <Download className="mr-2 h-5 w-5" />
                    Baixar Arquivo {results.fileName}
                  </a>
                  <Button
                    type="button"
                    variant="outline"
                    className="clinical-record-action min-h-11 h-auto whitespace-normal px-4"
                    onClick={handleBaixarExcel}
                    disabled={!results.confRows?.length}
                  >
                    <FileSpreadsheet className="mr-2 h-5 w-5 text-emerald-600" />
                    Baixar Excel
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="clinical-record-action min-h-11 h-auto whitespace-normal px-4"
                    onClick={handleImprimirConferencia}
                    disabled={!(results.details.all.length || results.confRows.length)}
                  >
                    <Printer className="mr-2 h-5 w-5" />
                    Imprimir Conferência
                  </Button>
                </div>
              )}

              {results.warnings.length > 0 && !selectedCategory && (() => {
                const allItems = results.details.all || [];
                const byNome = new Map<string, any>();
                for (const it of allItems) {
                  const k = String(it.paciente_nome || "").trim().toLocaleUpperCase("pt-BR");
                  if (k && !byNome.has(k)) byNome.set(k, it);
                }
                const classify = (msg: string) => {
                  const m = msg.toLowerCase();
                  if (/duplicad/.test(m)) return "duplicate";
                  if (/desatualizad|nome do prontu/.test(m)) return "info";
                  if (/sigtap|procediment/.test(m)) return "sigtap";
                  if (/\bcbo\b/.test(m)) return "cbo";
                  if (/cns|sexo|nascimento|munic|nacionalidade|logradouro|raça|raca|etnia|cep/.test(m)) return "cadastro";
                  return "info";
                };
                const enriched = results.warnings.map((w, i) => {
                  const colon = w.indexOf(":");
                  const nome = colon > 0 ? w.slice(0, colon).trim() : "";
                  const item = nome ? byNome.get(nome.toLocaleUpperCase("pt-BR")) : undefined;
                  return { i, msg: w, nome, item, kind: classify(w) };
                });
                return (
                  <Card className="clinical-premium">
                    <CardHeader>
                      <CardTitle className="text-amber-700 dark:text-amber-300 flex items-center gap-2">
                        <AlertCircle className="h-5 w-5" />
                        Avisos e Pendências ({results.warnings.length})
                        <Button
                          variant="outline"
                          size="sm"
                          className="ml-auto h-8"
                          onClick={() => { void handleGerar(); }}
                          disabled={loading}
                        >
                          <RefreshCw className={`mr-2 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                          Reprocessar
                        </Button>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="max-h-80 overflow-auto rounded border bg-card">
                        <Table>
                          <TableHeader className="clinical-inset sticky top-0">
                            <TableRow>
                              <TableHead className="w-[55%]">Aviso</TableHead>
                              <TableHead>Tipo</TableHead>
                              <TableHead className="text-right">Ação</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {enriched.map(({ i, msg, item, kind }) => (
                              <TableRow key={i}>
                                <TableCell className="text-xs font-mono align-top py-2">{msg}</TableCell>
                                <TableCell className="text-xs uppercase align-top py-2">
                                  {kind === "duplicate" ? "Duplicata" :
                                   kind === "cadastro" ? "Cadastro" :
                                   kind === "cbo" ? "CBO" :
                                   kind === "sigtap" ? "SIGTAP" : "Informativo"}
                                </TableCell>
                                <TableCell className="text-right align-top py-2">
                                  <div className="flex justify-end gap-1 flex-wrap">
                                    {item?.paciente_id && (kind === "cadastro" || kind === "info" || kind === "duplicate") && (
                                      <Button
                                        size="sm"
                                        variant="default"
                                        className="h-7"
                                        onClick={() => abrirPaginaParaCorrecao(`/painel/pacientes?id=${item.paciente_id}`)}
                                      >
                                        Corrigir Cadastro
                                      </Button>
                                    )}
                                    {item?.profissional_id && kind === "cbo" && (
                                      <Button
                                        size="sm"
                                        variant="default"
                                        className="h-7"
                                        onClick={() => abrirPaginaParaCorrecao(`/painel/funcionarios?id=${item.profissional_id}`)}
                                      >
                                        Corrigir CBO
                                      </Button>
                                    )}
                                    {item?.paciente_id && item?.data_atendimento && (kind === "sigtap" || kind === "duplicate" || kind === "info") && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7"
                                        onClick={() =>
                                          setResolverModal({
                                            open: true,
                                            item: {
                                              paciente_id: item.paciente_id,
                                              paciente_nome: item.paciente_nome,
                                              profissional_id: item.profissional_id,
                                              profissional_nome: item.profissional_nome,
                                              profissao: item.profissao,
                                              profissao_categoria: item.profissao_categoria,
                                              data_atendimento: item.data_atendimento,
                                              unidade_id: item.unidade_id,
                                              unidade_nome: item.unidade_nome,
                                              cbo: item.cbo,
                                              competencia: formData.competencia,
                                            },
                                          })
                                        }
                                      >
                                        Resolver / Aditivos
                                      </Button>
                                    )}
                                    {item && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-7"
                                        title="Ver na lista de todos os registros"
                                        onClick={() => setSelectedCategory("all")}
                                      >
                                        Ver
                                      </Button>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>
                );
              })()}
            </>
          )}
        </div>
      )}

      <BpaResolverSigtapModal
        open={resolverModal.open}
        item={resolverModal.item}
        userId={(user as any)?.id}
        userNome={(user as any)?.nome || (user as any)?.usuario}
        onClose={() => setResolverModal({ open: false, item: null })}
        onResolved={() => {
          // Regenera análise para refletir a correção em tela, TXT, Excel e PDF
          setResolverModal({ open: false, item: null });
          void handleGerar();
        }}
      />
      </div>
      {podeConsultarSigtap && (
        <div id="bpa-sigtap-painel" hidden={!sigtapAtivo}>
          {sigtapVisitado && (
            <React.Suspense fallback={<div className="clinical-premium p-4 flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 className="h-4 w-4 animate-spin" /> Carregando Consulta SIGTAP…</div>}>
              <ConsultaSigtapIntegrada embedded />
            </React.Suspense>
          )}
        </div>
      )}
    </div>
  );
};

export default BpaExportar;
