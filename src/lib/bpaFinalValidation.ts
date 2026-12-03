import { instrumentoRotulo } from './sigtapInstruments';
/**
 * Validação final obrigatória do BPA-I (Registro 03).
 *
 * Regra principal do fluxo:
 *   - PERMISSIVO para encontrar/consolidar (prontuário, PTS, histórico, aditivos);
 *   - RIGOROSO para exportar: nenhum procedimento entra no TXT sem passar por
 *     esta validação.
 *
 * Encontrar no prontuário/PTS não torna o procedimento válido para o BPA-I.
 * A consolidação (dedupe) acontece ANTES; esta validação acontece DEPOIS da
 * consolidação e ANTES da geração do TXT.
 *
 * Nada aqui usa first()/find() para escolher "um" procedimento: a função é
 * aplicada item a item sobre a lista consolidada inteira.
 */

import { isValidCnsAlgo } from "./bpaNormalization";
import type { BpaSigtapCatalog } from "./bpaSigtapCatalog";
import { avaliarCboSigtap, mensagemCboSigtap } from "./bpaSigtapCatalog";

const digits = (v: any) => String(v ?? "").replace(/\D/g, "");

export type BpaProcedimentoStatus =
  | "valido"
  | "incompativel"
  | "duplicado"
  | "ausente";

export interface SigtapRestricao {
  /** "M" | "F" — quando o procedimento é restrito a um sexo. */
  sexo?: string;
  idadeMin?: number;
  idadeMax?: number;
  /** true quando o SIGTAP exige CID na linha. */
  cidObrigatorio?: boolean;
  /** Instrumento de registro oficial: "BPA-I", "BPA-C", "APAC", "AIH"... */
  instrumento?: string;
}

export interface BpaValidacaoContexto {
  competencia: string;
  cbo: string;
  cnes: string;
  cnsProfissional: string;
  municipioPaciente: string;
  sexoPaciente: string;
  idadePaciente: number | null;
  /** Idade exata em meses na data do atendimento (SIGTAP armazena faixa etária em meses). */
  idadePacienteMeses?: number | null;
  /** Quantidade produzida nesta linha. */
  quantidade?: number | null;
  /** Serviço/classificação informados na linha, quando existentes. */
  servico?: string;
  classificacao?: string;
  /** Códigos ativos existentes em sigtap_procedimentos (quando carregado). */
  codigosConhecidos?: Set<string>;
  /** Tabela oficial do mês, incluindo instrumento e ocupações vinculadas. */
  catalogoOficial?: BpaSigtapCatalog;
  /** @deprecated Compatibilidade de chamadas antigas; divergência de CBO é sempre aviso. */
  permitirCboIncompativel?: boolean;
  /** codigo SIGTAP → CIDs vinculados (sigtap_procedimento_cids). */
  cidsVinculados?: Map<string, Set<string>>;
  /** Restrições declaradas pelo Master (sexo/idade/CID/instrumento). */
  restricoes?: Record<string, SigtapRestricao>;
  /** CBO → códigos/prefixos liberados explicitamente pelo Master. */
  permitidosPorCbo?: Record<string, string[]>;
  /** CBO → códigos/prefixos bloqueados explicitamente pelo Master. */
  bloqueadosPorCbo?: Record<string, string[]>;
  /** Switch Master "disponibilizar todos os procedimentos". */
  liberarTodos?: boolean;
}

export interface BpaProcedimentoEntrada {
  codigo: string;
  cid?: string;
  origem?: string;
}

export interface BpaValidacaoResultado {
  codigo: string;
  cid: string;
  origem: string;
  status: BpaProcedimentoStatus;
  valido: boolean;
  /** Motivos que impedem a exportação (bloqueantes). */
  rejeicoes: string[];
  /** Observações que NÃO impedem a exportação. */
  avisos: string[];
}

/** CBOs que podem lançar múltiplos procedimentos no mesmo atendimento. */
export const CBOS_MULTIPROCEDIMENTO = new Set(["223810", "251510", "223710"]);

/** Nível médio/técnico: famílias CBO que começam com 3 ou 5. */
const cboEhNivelTecnico = (cbo: string) => /^[35]/.test(cbo);

/** Subgrupos que exigem profissional de nível superior. */
const SUBGRUPOS_NIVEL_SUPERIOR = ["030101", "030104", "030105", "030106"];

/** Grupos/subgrupos cujo instrumento de registro não é BPA (APAC/AIH). */
const GRUPOS_NAO_BPA = ["04", "05"];
const SUBGRUPOS_NAO_BPA = ["0304", "0305", "0306", "0505"];

const combina = (codigo: string, regra: string) => {
  const r = digits(regra);
  if (!r) return false;
  return codigo === r || codigo.startsWith(r);
};

export function validarProcedimentoBpaI(
  entrada: BpaProcedimentoEntrada,
  ctx: BpaValidacaoContexto,
): BpaValidacaoResultado {
  const codigo = digits(entrada.codigo);
  const cid = String(entrada.cid || "").trim().toUpperCase().replace(/\./g, "");
  const origem = entrada.origem || "—";
  const rejeicoes: string[] = [];
  const avisos: string[] = [];

  const cbo = digits(ctx.cbo);
  const competencia = digits(ctx.competencia);
  const cnes = digits(ctx.cnes);
  const cnsProf = digits(ctx.cnsProfissional);
  const municipio = digits(ctx.municipioPaciente);
  const sexo = String(ctx.sexoPaciente || "").trim().toUpperCase();
  const idade = ctx.idadePaciente;
  const idadeMeses = ctx.idadePacienteMeses;
  const quantidade = ctx.quantidade;
  const servico = digits(ctx.servico);
  const classificacao = digits(ctx.classificacao);

  // 1) Código SIGTAP
  if (!codigo) {
    rejeicoes.push("Código SIGTAP ausente");
  } else if (codigo.length !== 10) {
    rejeicoes.push(`Código SIGTAP com ${codigo.length} dígitos (o BPA-I exige 10): ${codigo}`);
  } else if (/^0+$/.test(codigo)) {
    rejeicoes.push("Código SIGTAP zerado");
  } else if (!ctx.catalogoOficial && ctx.codigosConhecidos && ctx.codigosConhecidos.size > 0 && !ctx.codigosConhecidos.has(codigo)) {
    rejeicoes.push(`Código ${codigo} não encontrado na tabela SIGTAP ativa do sistema`);
  }

  // 2) Competência AAAAMM
  if (competencia.length !== 6) {
    rejeicoes.push(`Competência inválida (${ctx.competencia || "vazia"}) — esperado AAAAMM`);
  } else {
    const ano = Number(competencia.slice(0, 4));
    const mes = Number(competencia.slice(4, 6));
    if (ano < 2000 || ano > 2100 || mes < 1 || mes > 12) {
      rejeicoes.push(`Competência fora do intervalo válido (${competencia})`);
    }
  }

  // 3) CBO do profissional
  if (cbo.length !== 6 || /^0+$/.test(cbo)) {
    rejeicoes.push(`CBO do profissional inválido ou ausente (${ctx.cbo || "vazio"})`);
  }

  // 4) CNES
  if (cnes.length !== 7 || /^0+$/.test(cnes)) {
    rejeicoes.push(`CNES inválido ou ausente (${ctx.cnes || "vazio"})`);
  }

  // 5) CNS do profissional
  if (!cnsProf) {
    rejeicoes.push("CNS do profissional ausente");
  } else if (!isValidCnsAlgo(cnsProf)) {
    rejeicoes.push(`CNS do profissional reprovado na validação oficial (${cnsProf})`);
  }

  // 6) Município de residência do paciente
  if (municipio.length !== 6 || /^0+$/.test(municipio)) {
    rejeicoes.push(`Município de residência (IBGE) inválido ou ausente (${ctx.municipioPaciente || "vazio"})`);
  }

  const restricao = (ctx.restricoes || {})[codigo];
  const oficial = ctx.catalogoOficial?.get(codigo);
  if (ctx.catalogoOficial && !oficial && codigo.length === 10) {
    rejeicoes.push(`Procedimento ${codigo} não vigente no SIGTAP da competência ${competencia}`);
  }
  if (oficial && ["M", "F"].includes(oficial.sexo) && sexo !== oficial.sexo) {
    rejeicoes.push(`Procedimento ${codigo} restrito ao sexo ${oficial.sexo} no SIGTAP da competência ${competencia}`);
  }

  // 7) Sexo, quando houver restrição
  if (restricao?.sexo) {
    const exigido = restricao.sexo.trim().toUpperCase().slice(0, 1);
    if (!sexo) {
      rejeicoes.push(`Procedimento ${codigo} restrito ao sexo ${exigido} e o paciente está sem sexo definido`);
    } else if (sexo !== exigido) {
      rejeicoes.push(`Procedimento ${codigo} restrito ao sexo ${exigido} (paciente ${sexo})`);
    }
  }

  // 8) Idade / faixa etária.
  // O SIGTAP oficial guarda VL_IDADE_MINIMA/VL_IDADE_MAXIMA em MESES.
  if (oficial && (oficial.idadeMinimaMeses != null || oficial.idadeMaximaMeses != null)) {
    if (idadeMeses == null || Number.isNaN(idadeMeses)) {
      rejeicoes.push(`Procedimento ${codigo} tem restrição etária no SIGTAP e a idade em meses não pôde ser apurada`);
    } else {
      if (oficial.idadeMinimaMeses != null && idadeMeses < oficial.idadeMinimaMeses) {
        rejeicoes.push(
          `Idade incompatível com o procedimento: ${codigo}, mínimo ${oficial.idadeMinimaMeses} meses, paciente ${idadeMeses} meses, competência ${competencia}`,
        );
      }
      if (oficial.idadeMaximaMeses != null && idadeMeses > oficial.idadeMaximaMeses) {
        rejeicoes.push(
          `Idade incompatível com o procedimento: ${codigo}, máximo ${oficial.idadeMaximaMeses} meses, paciente ${idadeMeses} meses, competência ${competencia}`,
        );
      }
    }
  } else if (restricao && (restricao.idadeMin != null || restricao.idadeMax != null)) {
    // Compatibilidade com regras locais antigas somente quando a tabela oficial
    // não define faixa etária.
    if (idade == null || Number.isNaN(idade)) {
      rejeicoes.push(`Procedimento ${codigo} tem restrição de faixa etária e a idade do paciente não foi apurada`);
    } else {
      if (restricao.idadeMin != null && idade < restricao.idadeMin) {
        rejeicoes.push(`Procedimento ${codigo} exige idade mínima ${restricao.idadeMin} (paciente ${idade})`);
      }
      if (restricao.idadeMax != null && idade > restricao.idadeMax) {
        rejeicoes.push(`Procedimento ${codigo} exige idade máxima ${restricao.idadeMax} (paciente ${idade})`);
      }
    }
  }

  // 8.1) Quantidade máxima oficial do procedimento.
  if (
    oficial?.quantidadeMaxima != null &&
    quantidade != null &&
    Number.isFinite(quantidade) &&
    quantidade > oficial.quantidadeMaxima
  ) {
    rejeicoes.push(
      `Quantidade incompatível com o procedimento: ${codigo}, máximo ${oficial.quantidadeMaxima}, informado ${quantidade}, competência ${competencia}`,
    );
  }

  // 8.2) Serviço/classificação: quando a linha informar os dois campos,
  // valida o par contra a relação oficial. Ausência não é inventada nem
  // bloqueada automaticamente, pois a obrigatoriedade depende do contexto CNES.
  if (
    oficial &&
    oficial.servicosClassificacoes.size > 0 &&
    servico.length === 3 &&
    classificacao.length === 3 &&
    !oficial.servicosClassificacoes.has(`${servico}|${classificacao}`)
  ) {
    rejeicoes.push(
      `Serviço/classificação incompatível com o procedimento: ${codigo}, ${servico}/${classificacao}, competência ${competencia}`,
    );
  }

  // 9) Instrumento de registro
  if (ctx.catalogoOficial) {
    if (oficial && !oficial.instrumentos.has("02")) {
      rejeicoes.push(`Instrumento de registro incompatível com BPA-I: o procedimento ${codigo} pertence a ${instrumentoRotulo([...oficial.instrumentos])} (SIGTAP ${competencia}). Para um atendimento individual, confira o procedimento de consulta/sessão individual adequado no botão "Resolver SIGTAP". Preserve o registro clínico da ação efetivamente realizada.`);
    }
  } else if (restricao?.instrumento) {
    const inst = restricao.instrumento.toUpperCase().replace(/[\s-]/g, "");
    if (!inst.includes("BPAI") && !inst.includes("BPAINDIVIDUALIZADO")) {
      rejeicoes.push(`Instrumento de registro do procedimento ${codigo} é ${restricao.instrumento} — não é BPA-I`);
    }
  } else if (codigo.length === 10) {
    const grupo = codigo.slice(0, 2);
    const subgrupo = codigo.slice(0, 4);
    if (GRUPOS_NAO_BPA.includes(grupo) || SUBGRUPOS_NAO_BPA.includes(subgrupo)) {
      rejeicoes.push(`Procedimento ${codigo} pertence ao grupo ${grupo} — instrumento de registro incompatível com BPA-I`);
    }
  }

  // 10) Compatibilidade CBO × SIGTAP
  const bloqueados = (ctx.bloqueadosPorCbo || {})[cbo] || [];
  const permitidos = (ctx.permitidosPorCbo || {})[cbo] || [];
  const bloqueadoExplicito = bloqueados.some((r) => combina(codigo, r));
  const permitidoExplicito = permitidos.some((r) => combina(codigo, r));

  // CBO ausente/inválido já foi rejeitado acima. Não o classifique também como
  // incompatibilidade SIGTAP, que pressupõe um CBO válido para comparação.
  if (oficial && cbo.length === 6 && !/^0+$/.test(cbo) && avaliarCboSigtap(oficial, cbo) === "nao_confirmavel") {
    avisos.push(mensagemCboSigtap("nao_confirmavel", codigo, cbo, competencia));
  }
  if (oficial && cbo.length === 6 && !/^0+$/.test(cbo) && avaliarCboSigtap(oficial, cbo) === "incompativel") {
    const motivo = `CBO incompatível com o procedimento: ${codigo}, CBO ${cbo}, competência ${competencia}`;
    // Preserve os códigos reais. O confronto da relação CBO × procedimento
    // informa a conferência, sem exigir intervenção do operador para exportar.
    // Instrumento, vigência, CBO inválido e demais impedimentos são independentes.
    avisos.push(`${motivo}. Códigos de origem preservados no TXT; confira a divergência antes de transmitir ao SIA/SUS`);
  }
  if (bloqueadoExplicito) {
    rejeicoes.push(`Procedimento ${codigo} bloqueado para o CBO ${cbo} na configuração do Master`);
  } else if (!ctx.catalogoOficial && (permitidoExplicito || ctx.liberarTodos)) {
    if (ctx.liberarTodos && !permitidoExplicito) {
      avisos.push("Compatibilidade CBO × SIGTAP liberada pelo switch Master (disponibilizar todos)");
    }
  } else if (!ctx.catalogoOficial && permitidos.length > 0) {
    rejeicoes.push(
      `Procedimento ${codigo} não consta na lista de procedimentos liberados para o CBO ${cbo} na competência ${competencia}`,
    );
  } else if (!ctx.catalogoOficial &&
    cbo.length === 6 &&
    cboEhNivelTecnico(cbo) &&
    SUBGRUPOS_NIVEL_SUPERIOR.some((s) => codigo.startsWith(s))
  ) {
    rejeicoes.push(
      `Procedimento ${codigo} exige profissional de nível superior e o CBO ${cbo} é de nível médio/técnico — incompatível na competência ${competencia}`,
    );
  }

  // 11) CID, quando exigido ou aplicável
  const cidsDoProc = oficial?.cids?.size ? oficial.cids : ctx.cidsVinculados?.get(codigo);
  if (restricao?.cidObrigatorio && !cid) {
    rejeicoes.push(`Procedimento ${codigo} exige CID e a linha está sem CID`);
  } else if (cid && cidsDoProc && cidsDoProc.size > 0 && !cidsDoProc.has(cid)) {
    rejeicoes.push(
      `CID incompatível com o procedimento: ${codigo}, CID ${cid}, competência ${competencia}`,
    );
  }

  const valido = rejeicoes.length === 0;
  return {
    codigo,
    cid,
    origem,
    status: valido ? "valido" : codigo ? "incompativel" : "ausente",
    valido,
    rejeicoes,
    avisos,
  };
}

/**
 * Aplica a validação final na lista JÁ consolidada. Não descarta itens antes da
 * validação: percorre todos e devolve válidos + rejeitados separadamente.
 */
export function validarListaProcedimentosBpaI(
  lista: BpaProcedimentoEntrada[],
  ctx: BpaValidacaoContexto,
): { validos: BpaValidacaoResultado[]; rejeitados: BpaValidacaoResultado[]; todos: BpaValidacaoResultado[] } {
  const todos = lista.map((item) => validarProcedimentoBpaI(item, ctx));
  return {
    validos: todos.filter((r) => r.valido),
    rejeitados: todos.filter((r) => !r.valido),
    todos,
  };
}

export interface ResumoIntegridadeBpa {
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
}
