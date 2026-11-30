import type { legalPriorityKey } from "@/lib/queuePriority";
import type { ExameAgendado } from "@/lib/agendamentoSigtap";

export interface TriageQueueItem {
  id: string;
  filaId: string;
  procedimentosAgendados?:ExameAgendado[];
  filaStatus: string;
  filaCriadoEm?: string;
  filaHoraChegada?: string;
  pacienteId: string;
  pacienteNome: string;
  pacienteDataNascimento?: string;
  pacienteIdade?: number | null;
  pacienteIsGestante?: boolean;
  pacienteIsPne?: boolean;
  pacienteIsAutista?: boolean;
  pacienteTipoCondicao?: string;
  pacienteMobilidade?: string;
  prioridadeLegal?: ReturnType<typeof legalPriorityKey>;
  unidadeId: string;
  profissionalId: string;
  profissionalNome: string;
  data: string;
  hora: string;
  status: string;
  tipo: string;
  cid?: string;
  descricaoClinica?: string;
  observacoes?: string;
}

export interface TriagePatientInfo {
  id: string;
  nome: string;
  cid?: string;
  descricaoClinica?: string;
  diagnostico_resumido?: string;
  justificativa?: string;
}

export interface TriagemForm {
  peso: string;
  altura: string;
  pressaoArterial: string;
  temperatura: string;
  frequenciaCardiaca: string;
  saturacaoOxigenio: string;
  glicemia: string;
  dor: number;
  classificacaoRisco: string;
  queixaPrincipal: string;
  historicoQueixa: string;
  alergias: string[];
  medicamentos: string[];
  comorbidades: string[];
  sintomas30Dias: string[];
  observacoes: string;
}

