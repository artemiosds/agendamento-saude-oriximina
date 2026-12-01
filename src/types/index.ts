export type UserRole = "master" | "coordenador" | "recepcao" | "profissional" | "gestao" | "tecnico" | "enfermagem";

export interface User {
  id: string;
  authUserId?: string;
  nome: string;
  usuario: string;
  email: string;
  senha?: string;
  cpf?: string;
  setor: string;
  unidadeId: string;
  salaId?: string;
  cargo: string;
  role: UserRole;
  ativo: boolean;
  criadoEm: string;
  criadoPor: string;
  tempoAtendimento?: number;
  profissao?: string;
  tipoConselho?: string;
  numeroConselho?: string;
  ufConselho?: string;
  podeAgendarRetorno?: boolean;
  coren?: string;
  customData?: Record<string, any>;
}

export interface TriagemRecord {
  id: string;
  agendamentoId: string;
  tecnicoId: string;
  peso?: number;
  altura?: number;
  imc?: number;
  pressaoArterial?: string;
  temperatura?: number;
  frequenciaCardiaca?: number;
  saturacaoOxigenio?: number;
  glicemia?: number;
  alergias: string[];
  medicamentos: string[];
  queixa?: string;
  iniciadoEm?: string;
  confirmadoEm?: string;
  criadoEm?: string;
}

export interface TriagemSettings {
  id: string;
  unidadeId?: string;
  profissionalId?: string;
  enabled: boolean;
}

export interface Prontuario {
  id: string;
  pacienteId: string;
  pacienteNome: string;
  profissionalId: string;
  profissionalNome: string;
  unidadeId: string;
  salaId?: string;
  setor?: string;
  agendamentoId?: string;
  dataAtendimento: string;
  horaAtendimento?: string;
  queixaPrincipal: string;
  anamnese: string;
  sinaisSintomas: string;
  exameFisico: string;
  hipotese: string;
  conduta: string;
  prescricao: string;
  solicitacaoExames: string;
  evolucao: string;
  observacoes: string;
  indicacaoRetorno: string;
  motivoAlteracao: string;
  episodioId?: string;
  procedimentosTexto: string;
  outroProcedimento: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Unidade {
  id: string;
  nome: string;
  nomeExibicao?: string;
  endereco: string;
  telefone: string;
  whatsapp: string;
  ativo: boolean;
}

export interface Sala {
  id: string;
  nome: string;
  unidadeId: string;
  ativo: boolean;
}

export interface Setor {
  id: string;
  nome: string;
}

export interface Paciente {
  id: string;
  nome: string;
  nome_completo?: string;
  cpf: string;
  cns: string;
  nomeMae: string;
  nomePai?: string;
  telefone: string;
  dataNascimento: string;
  email: string;
  endereco: string;
  observacoes: string;
  descricaoClinica: string;
  cid: string;
  criadoEm: string;
  unidadeId?: string;
  isGestante?: boolean;
  isPne?: boolean;
  isAutista?: boolean;
  naturalidade?: string;
  naturalidade_uf?: string;
  municipio?: string;
  menor_idade?: boolean;
  nome_responsavel?: string;
  cpf_responsavel?: string;
  ubs_origem?: string;
  profissional_solicitante?: string;
  tipo_encaminhamento?: string;
  diagnostico_resumido?: string;
  justificativa?: string;
  data_encaminhamento?: string;
  documento_url?: string;
  tipo_condicao?: string;
  mobilidade?: string;
  usa_dispositivo?: boolean;
  tipo_dispositivo?: string;
  comunicacao?: string;
  comportamento?: string;
  usa_equipamentos?: boolean;
  equipamentos?: string[];
  observacao_equipamentos?: string;
  outro_servico_sus?: boolean;
  transporte?: string;
  turno_preferido?: string;
  especialidade_destino?: string;
  custom_data?: Record<string, any>;
}


export interface Agendamento {
  prioridadePerfil?: string;
  procedimentoSigtap?: string;
  nomeProcedimento?: string;
  id: string;
  pacienteId: string;
  pacienteNome: string;
  unidadeId: string;
  salaId: string;
  setorId: string;
  profissionalId: string;
  profissionalNome: string;
  data: string;
  hora: string;
  status:
    | "pendente"
    | "confirmado"
    | "confirmado_chegada"
    | "cancelado"
    | "concluido"
    | "falta"
    | "atraso"
    | "remarcado"
    | "em_atendimento"
    | "aguardando_triagem"
    | "aguardando_atendimento"
    | "aguardando_enfermagem"
    | "apto_atendimento";
  tipo: string;
  observacoes: string;
  origem: "online" | "recepcao" | "profissional" | "externo";
  agendadoPorExterno?: string;
  googleEventId?: string;
  syncStatus?: "ok" | "pendente" | "erro";
  criadoEm: string;
  criadoPor: string;
  horaChegada?: string;
  customData?: Record<string, any>;
  // Campos para agendamento online com anexo
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  aprovadoPor?: string;
  aprovadoEm?: string;
  rejeitadoMotivo?: string;
}

export interface FilaEspera {
  id: string;
  pacienteId: string;
  pacienteNome: string;
  unidadeId: string;
  setor: string;
  profissionalId?: string;
  prioridade: "normal" | "alta" | "urgente";
  status:
    | "aguardando"
    | "encaixado"
    | "chamado"
    | "em_atendimento"
    | "atendido"
    | "falta"
    | "cancelado"
    | "chegada_confirmada"
    | "aguardando_triagem"
    | "aguardando_enfermagem"
    | "aguardando_atendimento"
    | "apto_atendimento";
  posicao: number;
  horaChegada: string;
  horaChamada?: string;
  observacoes?: string;
  descricaoClinica?: string;
  cid?: string;
  criadoPor?: string;
  criadoEm?: string;
  dataSolicitacaoOriginal?: string;
  origemCadastro?: "normal" | "demanda_reprimida";
  especialidadeDestino?: string;
  customData?: Record<string, unknown> | null;
}

export interface Atendimento {
  id: string;
  agendamentoId: string;
  pacienteId: string;
  pacienteNome: string;
  profissionalId: string;
  profissionalNome: string;
  unidadeId: string;
  salaId: string;
  setor: string;
  procedimento: string;
  observacoes: string;
  data: string;
  horaInicio: string;
  horaFim: string;
  duracaoMinutos?: number;
  status: "em_atendimento" | "finalizado";
}

export interface Disponibilidade {
  id: string;
  profissionalId: string;
  unidadeId: string;
  salaId?: string;
  dataInicio: string;
  dataFim: string;
  horaInicio: string;
  horaFim: string;
  vagasPorHora: number;
  vagasPorDia: number;
  diasSemana: number[];
  duracaoConsulta?: number;
}

export interface Configuracoes {
  whatsapp: {
    ativo: boolean;
    provedor: string;
    token: string;
    numero: string;
    notificacoes: {
      confirmacao: boolean;
      lembrete24h: boolean;
      lembrete2h: boolean;
      remarcacao: boolean;
      cancelamento: boolean;
    };
  };
  googleCalendar: {
    conectado: boolean;
    criarEvento: boolean;
    atualizarRemarcar: boolean;
    removerCancelar: boolean;
    enviarEmail: boolean;
  };
  filaEspera: {
    modoEncaixe: "automatico" | "assistido";
  };
  templates: {
    confirmacao: string;
    lembrete: string;
  };
  webhook: {
    ativo: boolean;
    url: string;
    status: "ativo" | "inativo" | "erro";
  };
  gmail?: {
    ativo: boolean;
    email: string;
    senhaApp: string;
    smtpHost: string;
    smtpPort: number;
  };
  canalNotificacao?: "webhook" | "gmail" | "ambos";
  portalPaciente?: {
    permitirPortal: boolean;
    enviarSenhaAutomaticamente: boolean;
    enviarLinkAcesso: boolean;
    pacientesBloqueados: string[];
    /** O que o paciente pode ver/fazer no portal (ausente = permitido) */
    permissoes?: PortalPermissoes;
  };
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  acao: string;
  entidade: string;
  entidadeId: string;
  detalhes: string;
  data: string;
}

export interface Procedimento {
  id: string;
  nome: string;
  descricao: string;
  profissao: string;
  especialidade: string;
  profissionalId?: string;
  ativo: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface EpisodioClinico {
  id: string;
  pacienteId: string;
  profissionalId: string;
  profissionalNome: string;
  unidadeId: string;
  titulo: string;
  descricao: string;
  tipo: string;
  status: string;
  dataInicio: string;
  dataFim?: string;
  criadoEm: string;
  atualizadoEm: string;
}
export interface PortalPermissoes {
  verProximas: boolean;
  cancelar: boolean;
  verHistorico: boolean;
  verFila: boolean;
  editarDados: boolean;
  imprimirComprovante: boolean;
}

export const PORTAL_PERMISSOES_PADRAO: PortalPermissoes = {
  verProximas: true,
  cancelar: true,
  verHistorico: true,
  verFila: true,
  editarDados: true,
  imprimirComprovante: true,
};
