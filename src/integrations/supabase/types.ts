export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      action_logs: {
        Row: {
          acao: string
          acao_legivel: string | null
          after: Json | null
          agendamento_id: string | null
          before: Json | null
          campos_alterados: string[] | null
          changes: Json | null
          created_at: string
          detalhes: NonNullable<Json>
          dispositivo: string | null
          documento_id: string | null
          entidade: string
          entidade_id: string
          erro: string | null
          error_code: string | null
          error_message: string | null
          id: string
          ip: string | null
          metadata: Json | null
          modulo: string
          navegador: string | null
          origem: string | null
          paciente_id: string | null
          paciente_nome: string | null
          profissional_id: string | null
          profissional_nome: string | null
          prontuario_id: string | null
          resumo_alteracao: string | null
          role: string
          rota: string | null
          sistema_operacional: string | null
          status: string
          tipo_evento: string | null
          unidade_id: string
          unidade_nome: string | null
          user_agent: string | null
          user_id: string
          user_nome: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          acao_legivel?: string | null
          after?: Json | null
          agendamento_id?: string | null
          before?: Json | null
          campos_alterados?: string[] | null
          changes?: Json | null
          created_at?: string
          detalhes?: NonNullable<Json>
          dispositivo?: string | null
          documento_id?: string | null
          entidade: string
          entidade_id?: string
          erro?: string | null
          error_code?: string | null
          error_message?: string | null
          id?: string
          ip?: string | null
          metadata?: Json | null
          modulo?: string
          navegador?: string | null
          origem?: string | null
          paciente_id?: string | null
          paciente_nome?: string | null
          profissional_id?: string | null
          profissional_nome?: string | null
          prontuario_id?: string | null
          resumo_alteracao?: string | null
          role?: string
          rota?: string | null
          sistema_operacional?: string | null
          status?: string
          tipo_evento?: string | null
          unidade_id?: string
          unidade_nome?: string | null
          user_agent?: string | null
          user_id?: string
          user_nome?: string
        }
        Update: {
          acao?: string
          acao_legivel?: string | null
          after?: Json | null
          agendamento_id?: string | null
          before?: Json | null
          campos_alterados?: string[] | null
          changes?: Json | null
          created_at?: string
          detalhes?: NonNullable<Json>
          dispositivo?: string | null
          documento_id?: string | null
          entidade?: string
          entidade_id?: string
          erro?: string | null
          error_code?: string | null
          error_message?: string | null
          id?: string
          ip?: string | null
          metadata?: Json | null
          modulo?: string
          navegador?: string | null
          origem?: string | null
          paciente_id?: string | null
          paciente_nome?: string | null
          profissional_id?: string | null
          profissional_nome?: string | null
          prontuario_id?: string | null
          resumo_alteracao?: string | null
          role?: string
          rota?: string | null
          sistema_operacional?: string | null
          status?: string
          tipo_evento?: string | null
          unidade_id?: string
          unidade_nome?: string | null
          user_agent?: string | null
          user_id?: string
          user_nome?: string
        }
        Relationships: []
      }
      agendamentos: {
        Row: {
          agendado_por_externo: string | null
          atualizado_em: string
          cid_concluido: string | null
          concluido_em: string | null
          concluido_por_id: string | null
          concluido_por_master: boolean
          concluido_por_nome: string | null
          criado_em: string | null
          criado_por: string
          custom_data: NonNullable<Json>
          data: string
          falta_justificativa: string | null
          falta_liberada: boolean
          google_event_id: string | null
          hora: string
          id: string
          iniciado_em: string | null
          lembrete_24h_enviado_em: string | null
          lembrete_proximo_enviado_em: string | null
          liberada_em: string | null
          liberada_por: string | null
          motivo_liberacao: string | null
          nome_procedimento: string | null
          obs_conclusao: string | null
          observacoes: string
          origem: string
          paciente_id: string
          paciente_nome: string
          prioridade_perfil: string
          procedimento_concluido: string | null
          procedimento_sigtap: string | null
          profissional_id: string
          profissional_nome: string
          sala_id: string
          setor_id: string
          status: string
          sync_status: string | null
          tipo: string
          tipo_falta: string | null
          turno: string | null
          unidade_id: string
        }
        ComputedFields: never
        Insert: {
          agendado_por_externo?: string | null
          atualizado_em?: string
          cid_concluido?: string | null
          concluido_em?: string | null
          concluido_por_id?: string | null
          concluido_por_master?: boolean
          concluido_por_nome?: string | null
          criado_em?: string | null
          criado_por?: string
          custom_data?: NonNullable<Json>
          data?: string
          falta_justificativa?: string | null
          falta_liberada?: boolean
          google_event_id?: string | null
          hora?: string
          id: string
          iniciado_em?: string | null
          lembrete_24h_enviado_em?: string | null
          lembrete_proximo_enviado_em?: string | null
          liberada_em?: string | null
          liberada_por?: string | null
          motivo_liberacao?: string | null
          nome_procedimento?: string | null
          obs_conclusao?: string | null
          observacoes?: string
          origem?: string
          paciente_id?: string
          paciente_nome?: string
          prioridade_perfil?: string
          procedimento_concluido?: string | null
          procedimento_sigtap?: string | null
          profissional_id?: string
          profissional_nome?: string
          sala_id?: string
          setor_id?: string
          status?: string
          sync_status?: string | null
          tipo?: string
          tipo_falta?: string | null
          turno?: string | null
          unidade_id?: string
        }
        Update: {
          agendado_por_externo?: string | null
          atualizado_em?: string
          cid_concluido?: string | null
          concluido_em?: string | null
          concluido_por_id?: string | null
          concluido_por_master?: boolean
          concluido_por_nome?: string | null
          criado_em?: string | null
          criado_por?: string
          custom_data?: NonNullable<Json>
          data?: string
          falta_justificativa?: string | null
          falta_liberada?: boolean
          google_event_id?: string | null
          hora?: string
          id?: string
          iniciado_em?: string | null
          lembrete_24h_enviado_em?: string | null
          lembrete_proximo_enviado_em?: string | null
          liberada_em?: string | null
          liberada_por?: string | null
          motivo_liberacao?: string | null
          nome_procedimento?: string | null
          obs_conclusao?: string | null
          observacoes?: string
          origem?: string
          paciente_id?: string
          paciente_nome?: string
          prioridade_perfil?: string
          procedimento_concluido?: string | null
          procedimento_sigtap?: string | null
          profissional_id?: string
          profissional_nome?: string
          sala_id?: string
          setor_id?: string
          status?: string
          sync_status?: string | null
          tipo?: string
          tipo_falta?: string | null
          turno?: string | null
          unidade_id?: string
        }
        Relationships: []
      }
      agendamentos_externos: {
        Row: {
          atualizado_em: string | null
          cota_id: string | null
          criado_em: string | null
          data: string
          documento_url: string | null
          horario: string
          id: string
          observacoes: string | null
          paciente_id: string
          profissional_externo_id: string
          profissional_interno_id: string | null
          status: string
          turno: string
          unidade_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string | null
          cota_id?: string | null
          criado_em?: string | null
          data: string
          documento_url?: string | null
          horario: string
          id?: string
          observacoes?: string | null
          paciente_id: string
          profissional_externo_id: string
          profissional_interno_id?: string | null
          status?: string
          turno: string
          unidade_id: string
        }
        Update: {
          atualizado_em?: string | null
          cota_id?: string | null
          criado_em?: string | null
          data?: string
          documento_url?: string | null
          horario?: string
          id?: string
          observacoes?: string | null
          paciente_id?: string
          profissional_externo_id?: string
          profissional_interno_id?: string | null
          status?: string
          turno?: string
          unidade_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agendamentos_externos_cota_id_fkey"
            columns: ["cota_id"]
            isOneToOne: false
            referencedRelation: "quotas_externas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_externos_profissional_externo_id_fkey"
            columns: ["profissional_externo_id"]
            isOneToOne: false
            referencedRelation: "profissionais_externos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_externos_profissional_interno_id_fkey"
            columns: ["profissional_interno_id"]
            isOneToOne: false
            referencedRelation: "funcionarios"
            referencedColumns: ["id"]
          },
        ]
      }
      alta_recovery_drafts: {
        Row: {
          atualizado_em: string
          auth_user_id: string
          base_hash: string
          base_updated_at: string | null
          changes: NonNullable<Json>
          expira_em: string
          id: string
          modo: string
          paciente_id: string
          profissional_id: string
          report_id: string | null
          unidade_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          auth_user_id?: string
          base_hash: string
          base_updated_at?: string | null
          changes: NonNullable<Json>
          expira_em?: string
          id?: string
          modo: string
          paciente_id: string
          profissional_id: string
          report_id?: string | null
          unidade_id: string
        }
        Update: {
          atualizado_em?: string
          auth_user_id?: string
          base_hash?: string
          base_updated_at?: string | null
          changes?: NonNullable<Json>
          expira_em?: string
          id?: string
          modo?: string
          paciente_id?: string
          profissional_id?: string
          report_id?: string | null
          unidade_id?: string
        }
        Relationships: []
      }
      atendimentos: {
        Row: {
          agendamento_id: string
          criado_em: string | null
          custom_data: NonNullable<Json>
          data: string
          duracao_minutos: number | null
          hora_fim: string
          hora_inicio: string
          id: string
          observacoes: string
          paciente_id: string
          paciente_nome: string
          procedimento: string
          profissional_id: string
          profissional_nome: string
          sala_id: string
          setor: string
          status: string
          unidade_id: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string
          criado_em?: string | null
          custom_data?: NonNullable<Json>
          data?: string
          duracao_minutos?: number | null
          hora_fim?: string
          hora_inicio?: string
          id?: string
          observacoes?: string
          paciente_id: string
          paciente_nome: string
          procedimento?: string
          profissional_id: string
          profissional_nome: string
          sala_id?: string
          setor?: string
          status?: string
          unidade_id?: string
        }
        Update: {
          agendamento_id?: string
          criado_em?: string | null
          custom_data?: NonNullable<Json>
          data?: string
          duracao_minutos?: number | null
          hora_fim?: string
          hora_inicio?: string
          id?: string
          observacoes?: string
          paciente_id?: string
          paciente_nome?: string
          procedimento?: string
          profissional_id?: string
          profissional_nome?: string
          sala_id?: string
          setor?: string
          status?: string
          unidade_id?: string
        }
        Relationships: []
      }
      bloqueios: {
        Row: {
          criado_em: string | null
          criado_por: string
          data_fim: string
          data_inicio: string
          dia_inteiro: boolean | null
          hora_fim: string | null
          hora_inicio: string | null
          id: string
          profissional_id: string | null
          tipo: string
          titulo: string
          unidade_id: string | null
        }
        ComputedFields: never
        Insert: {
          criado_em?: string | null
          criado_por?: string
          data_fim: string
          data_inicio: string
          dia_inteiro?: boolean | null
          hora_fim?: string | null
          hora_inicio?: string | null
          id?: string
          profissional_id?: string | null
          tipo?: string
          titulo?: string
          unidade_id?: string | null
        }
        Update: {
          criado_em?: string | null
          criado_por?: string
          data_fim?: string
          data_inicio?: string
          dia_inteiro?: boolean | null
          hora_fim?: string | null
          hora_inicio?: string | null
          id?: string
          profissional_id?: string | null
          tipo?: string
          titulo?: string
          unidade_id?: string | null
        }
        Relationships: []
      }
      cbo_codigos: {
        Row: {
          ativo: boolean
          codigo: string
          created_at: string
          descricao: string
          id: string
          profissoes_relacionadas: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo: string
          created_at?: string
          descricao: string
          id?: string
          profissoes_relacionadas?: string[]
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          codigo?: string
          created_at?: string
          descricao?: string
          id?: string
          profissoes_relacionadas?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      cid10_codigos: {
        Row: {
          codigo: string
          created_at: string
          descricao: string
          especialidade: string
          id: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          created_at?: string
          descricao?: string
          especialidade?: string
          id?: string
        }
        Update: {
          codigo?: string
          created_at?: string
          descricao?: string
          especialidade?: string
          id?: string
        }
        Relationships: []
      }
      clinica_config: {
        Row: {
          created_at: string
          evolution_api_key: string
          evolution_base_url: string
          evolution_instance_name: string
          id: string
          logo_url: string
          nome_clinica: string
          telefone: string
          uazapi_admin_token: string
          uazapi_ativo: boolean
          uazapi_instance: string
          uazapi_server_url: string
          updated_at: string
          whatsapp_provider_active: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evolution_api_key?: string
          evolution_base_url?: string
          evolution_instance_name?: string
          id?: string
          logo_url?: string
          nome_clinica?: string
          telefone?: string
          uazapi_admin_token?: string
          uazapi_ativo?: boolean
          uazapi_instance?: string
          uazapi_server_url?: string
          updated_at?: string
          whatsapp_provider_active?: string
        }
        Update: {
          created_at?: string
          evolution_api_key?: string
          evolution_base_url?: string
          evolution_instance_name?: string
          id?: string
          logo_url?: string
          nome_clinica?: string
          telefone?: string
          uazapi_admin_token?: string
          uazapi_ativo?: boolean
          uazapi_instance?: string
          uazapi_server_url?: string
          updated_at?: string
          whatsapp_provider_active?: string
        }
        Relationships: []
      }
      disponibilidades: {
        Row: {
          criado_em: string | null
          data_fim: string
          data_inicio: string
          dias_semana: number[]
          duracao_consulta: number
          hora_fim: string
          hora_inicio: string
          id: string
          profissional_id: string
          sala_id: string | null
          unidade_id: string
          vagas_por_dia: number
          vagas_por_hora: number
        }
        ComputedFields: never
        Insert: {
          criado_em?: string | null
          data_fim: string
          data_inicio: string
          dias_semana?: number[]
          duracao_consulta?: number
          hora_fim?: string
          hora_inicio?: string
          id?: string
          profissional_id: string
          sala_id?: string | null
          unidade_id: string
          vagas_por_dia?: number
          vagas_por_hora?: number
        }
        Update: {
          criado_em?: string | null
          data_fim?: string
          data_inicio?: string
          dias_semana?: number[]
          duracao_consulta?: number
          hora_fim?: string
          hora_inicio?: string
          id?: string
          profissional_id?: string
          sala_id?: string | null
          unidade_id?: string
          vagas_por_dia?: number
          vagas_por_hora?: number
        }
        Relationships: []
      }
      document_templates: {
        Row: {
          ativo: boolean
          blocos_clinicos: NonNullable<Json>
          conteudo: string
          created_at: string
          criado_por: string
          criado_por_nome: string
          id: string
          nome: string
          perfis_permitidos: string[]
          tipo: string
          tipo_modelo: string
          unidade_id: string | null
          updated_at: string
          versoes: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          blocos_clinicos?: NonNullable<Json>
          conteudo?: string
          created_at?: string
          criado_por?: string
          criado_por_nome?: string
          id?: string
          nome?: string
          perfis_permitidos?: string[]
          tipo?: string
          tipo_modelo?: string
          unidade_id?: string | null
          updated_at?: string
          versoes?: NonNullable<Json>
        }
        Update: {
          ativo?: boolean
          blocos_clinicos?: NonNullable<Json>
          conteudo?: string
          created_at?: string
          criado_por?: string
          criado_por_nome?: string
          id?: string
          nome?: string
          perfis_permitidos?: string[]
          tipo?: string
          tipo_modelo?: string
          unidade_id?: string | null
          updated_at?: string
          versoes?: NonNullable<Json>
        }
        Relationships: []
      }
      documentos_gerados: {
        Row: {
          assinado_em: string | null
          campos_formulario: NonNullable<Json>
          cancelado_em: string | null
          cancelado_por: string
          conteudo_html: string
          conteudo_original: string
          created_at: string
          hash_assinatura: string
          id: string
          ip_assinatura: string
          modelo_id: string
          motivo_cancelamento: string
          paciente_id: string
          paciente_nome: string
          profissional_id: string
          profissional_nome: string
          status: string
          tipo_documento: string
          unidade_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assinado_em?: string | null
          campos_formulario?: NonNullable<Json>
          cancelado_em?: string | null
          cancelado_por?: string
          conteudo_html?: string
          conteudo_original?: string
          created_at?: string
          hash_assinatura?: string
          id?: string
          ip_assinatura?: string
          modelo_id?: string
          motivo_cancelamento?: string
          paciente_id?: string
          paciente_nome?: string
          profissional_id?: string
          profissional_nome?: string
          status?: string
          tipo_documento?: string
          unidade_id?: string
          updated_at?: string
        }
        Update: {
          assinado_em?: string | null
          campos_formulario?: NonNullable<Json>
          cancelado_em?: string | null
          cancelado_por?: string
          conteudo_html?: string
          conteudo_original?: string
          created_at?: string
          hash_assinatura?: string
          id?: string
          ip_assinatura?: string
          modelo_id?: string
          motivo_cancelamento?: string
          paciente_id?: string
          paciente_nome?: string
          profissional_id?: string
          profissional_nome?: string
          status?: string
          tipo_documento?: string
          unidade_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      episodios_clinicos: {
        Row: {
          atualizado_em: string
          criado_em: string
          data_fim: string | null
          data_inicio: string
          descricao: string
          id: string
          paciente_id: string
          profissional_id: string
          profissional_nome: string
          status: string
          tipo: string
          titulo: string
          unidade_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          criado_em?: string
          data_fim?: string | null
          data_inicio?: string
          descricao?: string
          id?: string
          paciente_id: string
          profissional_id: string
          profissional_nome?: string
          status?: string
          tipo?: string
          titulo: string
          unidade_id?: string
        }
        Update: {
          atualizado_em?: string
          criado_em?: string
          data_fim?: string | null
          data_inicio?: string
          descricao?: string
          id?: string
          paciente_id?: string
          profissional_id?: string
          profissional_nome?: string
          status?: string
          tipo?: string
          titulo?: string
          unidade_id?: string
        }
        Relationships: []
      }
      especialidades: {
        Row: {
          ativo: boolean
          cor: string
          created_at: string
          id: string
          nome: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cor?: string
          created_at?: string
          id?: string
          nome: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cor?: string
          created_at?: string
          id?: string
          nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      exam_types: {
        Row: {
          ativo: boolean
          categoria: string
          codigo_sus: string
          criado_em: string
          id: string
          is_global: boolean
          nome: string
          profissional_id: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria?: string
          codigo_sus?: string
          criado_em?: string
          id?: string
          is_global?: boolean
          nome: string
          profissional_id?: string | null
        }
        Update: {
          ativo?: boolean
          categoria?: string
          codigo_sus?: string
          criado_em?: string
          id?: string
          is_global?: boolean
          nome?: string
          profissional_id?: string | null
        }
        Relationships: []
      }
      fila_espera: {
        Row: {
          cid: string
          criado_em: string | null
          criado_por: string
          custom_data: NonNullable<Json>
          data_solicitacao_original: string
          descricao_clinica: string
          especialidade_destino: string
          hora_chamada: string | null
          hora_chegada: string
          id: string
          observacoes: string | null
          origem_cadastro: string
          paciente_id: string
          paciente_nome: string
          posicao: number
          prioridade: string
          prioridade_perfil: string
          profissional_id: string | null
          setor: string
          status: string
          unidade_id: string
        }
        ComputedFields: never
        Insert: {
          cid?: string
          criado_em?: string | null
          criado_por?: string
          custom_data?: NonNullable<Json>
          data_solicitacao_original?: string
          descricao_clinica?: string
          especialidade_destino?: string
          hora_chamada?: string | null
          hora_chegada?: string
          id: string
          observacoes?: string | null
          origem_cadastro?: string
          paciente_id?: string
          paciente_nome?: string
          posicao?: number
          prioridade?: string
          prioridade_perfil?: string
          profissional_id?: string | null
          setor?: string
          status?: string
          unidade_id?: string
        }
        Update: {
          cid?: string
          criado_em?: string | null
          criado_por?: string
          custom_data?: NonNullable<Json>
          data_solicitacao_original?: string
          descricao_clinica?: string
          especialidade_destino?: string
          hora_chamada?: string | null
          hora_chegada?: string
          id?: string
          observacoes?: string | null
          origem_cadastro?: string
          paciente_id?: string
          paciente_nome?: string
          posicao?: number
          prioridade?: string
          prioridade_perfil?: string
          profissional_id?: string | null
          setor?: string
          status?: string
          unidade_id?: string
        }
        Relationships: []
      }
      form_templates: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string
          descricao: string
          display_name: string
          form_slug: string
          id: string
          profissional_id: string
          schema: NonNullable<Json>
          unidade_id: string
          updated_at: string
          versao: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string
          descricao?: string
          display_name?: string
          form_slug: string
          id?: string
          profissional_id?: string
          schema?: NonNullable<Json>
          unidade_id?: string
          updated_at?: string
          versao?: number
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string
          descricao?: string
          display_name?: string
          form_slug?: string
          id?: string
          profissional_id?: string
          schema?: NonNullable<Json>
          unidade_id?: string
          updated_at?: string
          versao?: number
        }
        Relationships: []
      }
      funcionarios: {
        Row: {
          ativo: boolean | null
          auth_user_id: string | null
          cargo: string | null
          coren: string | null
          cpf: string
          criado_em: string | null
          criado_por: string | null
          custom_data: NonNullable<Json>
          email: string
          id: string
          nome: string
          numero_conselho: string
          pode_agendar_retorno: boolean
          profissao: string
          role: string
          sala_id: string | null
          setor: string | null
          tempo_atendimento: number
          tipo_conselho: string
          uf_conselho: string
          unidade_id: string | null
          usuario: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          auth_user_id?: string | null
          cargo?: string | null
          coren?: string | null
          cpf?: string
          criado_em?: string | null
          criado_por?: string | null
          custom_data?: NonNullable<Json>
          email: string
          id?: string
          nome: string
          numero_conselho?: string
          pode_agendar_retorno?: boolean
          profissao?: string
          role?: string
          sala_id?: string | null
          setor?: string | null
          tempo_atendimento?: number
          tipo_conselho?: string
          uf_conselho?: string
          unidade_id?: string | null
          usuario: string
        }
        Update: {
          ativo?: boolean | null
          auth_user_id?: string | null
          cargo?: string | null
          coren?: string | null
          cpf?: string
          criado_em?: string | null
          criado_por?: string | null
          custom_data?: NonNullable<Json>
          email?: string
          id?: string
          nome?: string
          numero_conselho?: string
          pode_agendar_retorno?: boolean
          profissao?: string
          role?: string
          sala_id?: string | null
          setor?: string | null
          tempo_atendimento?: number
          tipo_conselho?: string
          uf_conselho?: string
          unidade_id?: string | null
          usuario?: string
        }
        Relationships: []
      }
      google_calendar_tokens: {
        Row: {
          access_token: string
          calendar_id: string
          created_at: string
          expires_at: string
          id: string
          refresh_token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          calendar_id?: string
          created_at?: string
          expires_at: string
          id?: string
          refresh_token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          calendar_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          refresh_token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      horarios_funcionamento: {
        Row: {
          ativo: boolean
          created_at: string
          dia_semana: number
          hora_fim: string
          hora_inicio: string
          id: string
          intervalo_slots: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          dia_semana: number
          hora_fim?: string
          hora_inicio?: string
          id?: string
          intervalo_slots?: number
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          dia_semana?: number
          hora_fim?: string
          hora_inicio?: string
          id?: string
          intervalo_slots?: number
          updated_at?: string
        }
        Relationships: []
      }
      integracoes_log: {
        Row: {
          created_at: string
          direcao: string
          endpoint: string
          id: string
          identificador_origem: string
          ip: string
          mensagem: string
          payload: NonNullable<Json>
          sistema_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          direcao?: string
          endpoint?: string
          id?: string
          identificador_origem?: string
          ip?: string
          mensagem?: string
          payload?: NonNullable<Json>
          sistema_id?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          direcao?: string
          endpoint?: string
          id?: string
          identificador_origem?: string
          ip?: string
          mensagem?: string
          payload?: NonNullable<Json>
          sistema_id?: string | null
          status?: string
        }
        Relationships: []
      }
      logradouros_dne: {
        Row: {
          codigo: string
          descricao: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          descricao: string
        }
        Update: {
          codigo?: string
          descricao?: string
        }
        Relationships: []
      }
      medications: {
        Row: {
          apresentacao: string
          ativo: boolean
          classe_terapeutica: string
          codigo_rename: string | null
          concentracao: string
          created_at: string
          dosagem_padrao: string
          estoque_controlado: boolean
          estoque_localizacao: string
          estoque_minimo: number
          estoque_quantidade: number
          estoque_unidade: string
          forma_farmaceutica: string
          id: string
          is_global: boolean
          nome: string
          nome_comercial: string
          origem: string
          principio_ativo: string
          profissional_id: string | null
          tipo: string
          via_padrao: string
        }
        ComputedFields: never
        Insert: {
          apresentacao?: string
          ativo?: boolean
          classe_terapeutica?: string
          codigo_rename?: string | null
          concentracao?: string
          created_at?: string
          dosagem_padrao?: string
          estoque_controlado?: boolean
          estoque_localizacao?: string
          estoque_minimo?: number
          estoque_quantidade?: number
          estoque_unidade?: string
          forma_farmaceutica?: string
          id?: string
          is_global?: boolean
          nome: string
          nome_comercial?: string
          origem?: string
          principio_ativo?: string
          profissional_id?: string | null
          tipo?: string
          via_padrao?: string
        }
        Update: {
          apresentacao?: string
          ativo?: boolean
          classe_terapeutica?: string
          codigo_rename?: string | null
          concentracao?: string
          created_at?: string
          dosagem_padrao?: string
          estoque_controlado?: boolean
          estoque_localizacao?: string
          estoque_minimo?: number
          estoque_quantidade?: number
          estoque_unidade?: string
          forma_farmaceutica?: string
          id?: string
          is_global?: boolean
          nome?: string
          nome_comercial?: string
          origem?: string
          principio_ativo?: string
          profissional_id?: string | null
          tipo?: string
          via_padrao?: string
        }
        Relationships: []
      }
      multiprofessional_evaluations: {
        Row: {
          agendamento_id: string | null
          clinical_evaluation: string
          created_at: string
          custom_data: NonNullable<Json>
          evaluation_date: string
          id: string
          observations: string
          parecer: string
          patient_id: string
          professional_id: string
          professional_nome: string
          specialty: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          clinical_evaluation?: string
          created_at?: string
          custom_data?: NonNullable<Json>
          evaluation_date?: string
          id?: string
          observations?: string
          parecer?: string
          patient_id: string
          professional_id: string
          professional_nome?: string
          specialty?: string
          unit_id?: string
          updated_at?: string
        }
        Update: {
          agendamento_id?: string | null
          clinical_evaluation?: string
          created_at?: string
          custom_data?: NonNullable<Json>
          evaluation_date?: string
          id?: string
          observations?: string
          parecer?: string
          patient_id?: string
          professional_id?: string
          professional_nome?: string
          specialty?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      notification_logs: {
        Row: {
          agendamento_id: string | null
          canal: string
          category: string | null
          criado_em: string
          destinatario_email: string | null
          destinatario_telefone: string | null
          erro: string | null
          evento: string
          id: string
          opt_in_status: string | null
          payload: NonNullable<Json>
          prior_interaction: boolean | null
          provider: string
          resposta: string | null
          status: string
          template_id: string | null
          window_24h: boolean | null
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          canal?: string
          category?: string | null
          criado_em?: string
          destinatario_email?: string | null
          destinatario_telefone?: string | null
          erro?: string | null
          evento: string
          id?: string
          opt_in_status?: string | null
          payload?: NonNullable<Json>
          prior_interaction?: boolean | null
          provider?: string
          resposta?: string | null
          status?: string
          template_id?: string | null
          window_24h?: boolean | null
        }
        Update: {
          agendamento_id?: string | null
          canal?: string
          category?: string | null
          criado_em?: string
          destinatario_email?: string | null
          destinatario_telefone?: string | null
          erro?: string | null
          evento?: string
          id?: string
          opt_in_status?: string | null
          payload?: NonNullable<Json>
          prior_interaction?: boolean | null
          provider?: string
          resposta?: string | null
          status?: string
          template_id?: string | null
          window_24h?: boolean | null
        }
        Relationships: []
      }
      nursing_evaluations: {
        Row: {
          agendamento_id: string | null
          anamnese_resumida: string
          avaliacao_risco: string
          condicao_clinica: string
          created_at: string
          evaluation_date: string
          id: string
          motivo_inapto: string
          observacoes_clinicas: string
          patient_id: string
          prioridade: string
          professional_id: string
          resultado: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          anamnese_resumida?: string
          avaliacao_risco?: string
          condicao_clinica?: string
          created_at?: string
          evaluation_date?: string
          id?: string
          motivo_inapto?: string
          observacoes_clinicas?: string
          patient_id: string
          prioridade?: string
          professional_id: string
          resultado?: string
          unit_id?: string
          updated_at?: string
        }
        Update: {
          agendamento_id?: string | null
          anamnese_resumida?: string
          avaliacao_risco?: string
          condicao_clinica?: string
          created_at?: string
          evaluation_date?: string
          id?: string
          motivo_inapto?: string
          observacoes_clinicas?: string
          patient_id?: string
          prioridade?: string
          professional_id?: string
          resultado?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      paciente_profissional_status: {
        Row: {
          paciente_id: string
          profissional_id: string
          status_falta: string
          total_faltas: number
          ultima_falta: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          paciente_id: string
          profissional_id: string
          status_falta: string
          total_faltas?: number
          ultima_falta?: string | null
          updated_at?: string | null
        }
        Update: {
          paciente_id?: string
          profissional_id?: string
          status_falta?: string
          total_faltas?: number
          ultima_falta?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_pps_paciente"
            columns: ["paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_pps_profissional"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "funcionarios"
            referencedColumns: ["id"]
          },
        ]
      }
      pacientes: {
        Row: {
          auth_user_id: string | null
          bairro: string | null
          cep: string | null
          cid: string
          cns: string
          complemento: string | null
          comportamento: string
          comunicacao: string
          cpf: string
          cpf_responsavel: string
          criado_em: string | null
          custom_data: NonNullable<Json>
          data_encaminhamento: string
          data_marcacao_excecao: string | null
          data_nascimento: string
          descricao_clinica: string
          diagnostico_resumido: string
          documento_url: string
          email: string
          endereco: string
          equipamentos: string[]
          especialidade_destino: string
          faltas_consecutivas: number
          id: string
          is_autista: boolean
          is_gestante: boolean
          is_pne: boolean
          is_tfd: boolean
          justificativa: string
          logradouro: string | null
          marcado_por: string | null
          menor_idade: boolean
          mobilidade: string
          motivo_excecao_bloqueio: string | null
          municipio: string
          nacionalidade: string | null
          naturalidade: string
          naturalidade_uf: string
          nome: string
          nome_mae: string
          nome_responsavel: string
          numero: string | null
          observacao_equipamentos: string
          observacao_tfd_ordem_judicial: string | null
          observacoes: string
          outro_servico_sus: boolean
          possui_ordem_judicial: boolean
          profissional_solicitante: string
          raca_cor: string | null
          sexo: string | null
          situacao_rua: boolean | null
          status_falta: string
          telefone: string
          telefone_secundario: string | null
          tipo_condicao: string
          tipo_dispositivo: string
          tipo_encaminhamento: string
          tipo_logradouro: string | null
          total_faltas: number
          transporte: string
          turno_preferido: string
          ubs_origem: string
          uf: string | null
          unidade_id: string
          usa_dispositivo: boolean
          usa_equipamentos: boolean
          whatsapp_consent_proof: Json | null
          whatsapp_has_prior_interaction: boolean | null
          whatsapp_opt_in_marketing: boolean | null
          whatsapp_opt_in_waiting_list: boolean | null
        }
        ComputedFields: never
        Insert: {
          auth_user_id?: string | null
          bairro?: string | null
          cep?: string | null
          cid?: string
          cns?: string
          complemento?: string | null
          comportamento?: string
          comunicacao?: string
          cpf?: string
          cpf_responsavel?: string
          criado_em?: string | null
          custom_data?: NonNullable<Json>
          data_encaminhamento?: string
          data_marcacao_excecao?: string | null
          data_nascimento?: string
          descricao_clinica?: string
          diagnostico_resumido?: string
          documento_url?: string
          email?: string
          endereco?: string
          equipamentos?: string[]
          especialidade_destino?: string
          faltas_consecutivas?: number
          id: string
          is_autista?: boolean
          is_gestante?: boolean
          is_pne?: boolean
          is_tfd?: boolean
          justificativa?: string
          logradouro?: string | null
          marcado_por?: string | null
          menor_idade?: boolean
          mobilidade?: string
          motivo_excecao_bloqueio?: string | null
          municipio?: string
          nacionalidade?: string | null
          naturalidade?: string
          naturalidade_uf?: string
          nome: string
          nome_mae?: string
          nome_responsavel?: string
          numero?: string | null
          observacao_equipamentos?: string
          observacao_tfd_ordem_judicial?: string | null
          observacoes?: string
          outro_servico_sus?: boolean
          possui_ordem_judicial?: boolean
          profissional_solicitante?: string
          raca_cor?: string | null
          sexo?: string | null
          situacao_rua?: boolean | null
          status_falta?: string
          telefone?: string
          telefone_secundario?: string | null
          tipo_condicao?: string
          tipo_dispositivo?: string
          tipo_encaminhamento?: string
          tipo_logradouro?: string | null
          total_faltas?: number
          transporte?: string
          turno_preferido?: string
          ubs_origem?: string
          uf?: string | null
          unidade_id?: string
          usa_dispositivo?: boolean
          usa_equipamentos?: boolean
          whatsapp_consent_proof?: Json | null
          whatsapp_has_prior_interaction?: boolean | null
          whatsapp_opt_in_marketing?: boolean | null
          whatsapp_opt_in_waiting_list?: boolean | null
        }
        Update: {
          auth_user_id?: string | null
          bairro?: string | null
          cep?: string | null
          cid?: string
          cns?: string
          complemento?: string | null
          comportamento?: string
          comunicacao?: string
          cpf?: string
          cpf_responsavel?: string
          criado_em?: string | null
          custom_data?: NonNullable<Json>
          data_encaminhamento?: string
          data_marcacao_excecao?: string | null
          data_nascimento?: string
          descricao_clinica?: string
          diagnostico_resumido?: string
          documento_url?: string
          email?: string
          endereco?: string
          equipamentos?: string[]
          especialidade_destino?: string
          faltas_consecutivas?: number
          id?: string
          is_autista?: boolean
          is_gestante?: boolean
          is_pne?: boolean
          is_tfd?: boolean
          justificativa?: string
          logradouro?: string | null
          marcado_por?: string | null
          menor_idade?: boolean
          mobilidade?: string
          motivo_excecao_bloqueio?: string | null
          municipio?: string
          nacionalidade?: string | null
          naturalidade?: string
          naturalidade_uf?: string
          nome?: string
          nome_mae?: string
          nome_responsavel?: string
          numero?: string | null
          observacao_equipamentos?: string
          observacao_tfd_ordem_judicial?: string | null
          observacoes?: string
          outro_servico_sus?: boolean
          possui_ordem_judicial?: boolean
          profissional_solicitante?: string
          raca_cor?: string | null
          sexo?: string | null
          situacao_rua?: boolean | null
          status_falta?: string
          telefone?: string
          telefone_secundario?: string | null
          tipo_condicao?: string
          tipo_dispositivo?: string
          tipo_encaminhamento?: string
          tipo_logradouro?: string | null
          total_faltas?: number
          transporte?: string
          turno_preferido?: string
          ubs_origem?: string
          uf?: string | null
          unidade_id?: string
          usa_dispositivo?: boolean
          usa_equipamentos?: boolean
          whatsapp_consent_proof?: Json | null
          whatsapp_has_prior_interaction?: boolean | null
          whatsapp_opt_in_marketing?: boolean | null
          whatsapp_opt_in_waiting_list?: boolean | null
        }
        Relationships: []
      }
      patient_discharges: {
        Row: {
          created_at: string
          custom_data: NonNullable<Json>
          cycle_id: string
          discharge_date: string
          final_notes: string
          id: string
          patient_id: string
          professional_id: string
          reason: string
          tipo_alta: Database["public"]["Enums"]["tipo_alta"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custom_data?: NonNullable<Json>
          cycle_id: string
          discharge_date?: string
          final_notes?: string
          id?: string
          patient_id: string
          professional_id: string
          reason?: string
          tipo_alta?: Database["public"]["Enums"]["tipo_alta"]
        }
        Update: {
          created_at?: string
          custom_data?: NonNullable<Json>
          cycle_id?: string
          discharge_date?: string
          final_notes?: string
          id?: string
          patient_id?: string
          professional_id?: string
          reason?: string
          tipo_alta?: Database["public"]["Enums"]["tipo_alta"]
        }
        Relationships: [
          {
            foreignKeyName: "patient_discharges_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "treatment_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_documents: {
        Row: {
          ativo: boolean | null
          created_at: string | null
          deleted_at: string | null
          deleted_by: string | null
          descricao: string | null
          id: string
          mime_type: string | null
          nome_arquivo: string
          nome_original: string | null
          origem: string | null
          paciente_id: string
          storage_bucket: string | null
          storage_path: string
          tamanho_bytes: number | null
          tipo_documento: string | null
          unidade_id: string | null
          updated_at: string | null
          uploaded_by: string | null
          url_publica: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          created_at?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          descricao?: string | null
          id?: string
          mime_type?: string | null
          nome_arquivo: string
          nome_original?: string | null
          origem?: string | null
          paciente_id: string
          storage_bucket?: string | null
          storage_path: string
          tamanho_bytes?: number | null
          tipo_documento?: string | null
          unidade_id?: string | null
          updated_at?: string | null
          uploaded_by?: string | null
          url_publica?: string | null
        }
        Update: {
          ativo?: boolean | null
          created_at?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          descricao?: string | null
          id?: string
          mime_type?: string | null
          nome_arquivo?: string
          nome_original?: string | null
          origem?: string | null
          paciente_id?: string
          storage_bucket?: string | null
          storage_path?: string
          tamanho_bytes?: number | null
          tipo_documento?: string | null
          unidade_id?: string | null
          updated_at?: string | null
          uploaded_by?: string | null
          url_publica?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "patient_documents_paciente_id_fkey"
            columns: ["paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_evaluations: {
        Row: {
          clinical_notes: string
          created_at: string
          defined_procedures: string[]
          evaluation_date: string
          frequency: string
          id: string
          patient_id: string
          professional_id: string
          regulation_id: string | null
          rejection_reason: string
          sessions_planned: number
          status: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          clinical_notes?: string
          created_at?: string
          defined_procedures?: string[]
          evaluation_date?: string
          frequency?: string
          id?: string
          patient_id: string
          professional_id: string
          regulation_id?: string | null
          rejection_reason?: string
          sessions_planned?: number
          status?: string
          unit_id?: string
          updated_at?: string
        }
        Update: {
          clinical_notes?: string
          created_at?: string
          defined_procedures?: string[]
          evaluation_date?: string
          frequency?: string
          id?: string
          patient_id?: string
          professional_id?: string
          regulation_id?: string | null
          rejection_reason?: string
          sessions_planned?: number
          status?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_evaluations_regulation_id_fkey"
            columns: ["regulation_id"]
            isOneToOne: false
            referencedRelation: "patient_regulation"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_procedures: {
        Row: {
          cid: string | null
          created_at: string
          id: string
          patient_id: string
          procedimento_nome: string | null
          sigtap_codigo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cid?: string | null
          created_at?: string
          id?: string
          patient_id: string
          procedimento_nome?: string | null
          sigtap_codigo?: string | null
          updated_at?: string
        }
        Update: {
          cid?: string | null
          created_at?: string
          id?: string
          patient_id?: string
          procedimento_nome?: string | null
          sigtap_codigo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_procedures_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_profession_careness: {
        Row: {
          annulled_at: string | null
          created_at: string
          discharge_date: string
          discharge_id: string | null
          id: string
          patient_id: string
          profession_key: string
          profession_name: string
          release_date: string
          release_reason: string
          released_at: string | null
          scope: string
          source_professional_id: string
          source_unit_id: string
        }
        ComputedFields: never
        Insert: {
          annulled_at?: string | null
          created_at?: string
          discharge_date: string
          discharge_id?: string | null
          id?: string
          patient_id: string
          profession_key: string
          profession_name: string
          release_date: string
          release_reason?: string
          released_at?: string | null
          scope: string
          source_professional_id?: string
          source_unit_id?: string
        }
        Update: {
          annulled_at?: string | null
          created_at?: string
          discharge_date?: string
          discharge_id?: string | null
          id?: string
          patient_id?: string
          profession_key?: string
          profession_name?: string
          release_date?: string
          release_reason?: string
          released_at?: string | null
          scope?: string
          source_professional_id?: string
          source_unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_profession_careness_discharge_id_fkey"
            columns: ["discharge_id"]
            isOneToOne: true
            referencedRelation: "patient_discharges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_profession_careness_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_referrals: {
        Row: {
          cid: string | null
          created_at: string | null
          data_encaminhamento: string | null
          diagnostico_resumido: string | null
          especialidade_destino: string
          id: string
          justificativa: string | null
          observacoes: string | null
          patient_id: string
          professional_id: string | null
          profissional_solicitante: string | null
          status: string | null
          tipo_encaminhamento: string | null
          ubs_origem: string | null
          unidade_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          cid?: string | null
          created_at?: string | null
          data_encaminhamento?: string | null
          diagnostico_resumido?: string | null
          especialidade_destino: string
          id?: string
          justificativa?: string | null
          observacoes?: string | null
          patient_id: string
          professional_id?: string | null
          profissional_solicitante?: string | null
          status?: string | null
          tipo_encaminhamento?: string | null
          ubs_origem?: string | null
          unidade_id?: string | null
          updated_at?: string | null
        }
        Update: {
          cid?: string | null
          created_at?: string | null
          data_encaminhamento?: string | null
          diagnostico_resumido?: string | null
          especialidade_destino?: string
          id?: string
          justificativa?: string | null
          observacoes?: string | null
          patient_id?: string
          professional_id?: string | null
          profissional_solicitante?: string | null
          status?: string | null
          tipo_encaminhamento?: string | null
          ubs_origem?: string | null
          unidade_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "patient_referrals_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_regulation: {
        Row: {
          cid_code: string
          cns: string
          cpf: string
          created_at: string
          id: string
          mother_name: string
          name: string
          notes: string
          patient_id: string
          priority_level: string
          referral_source: string
          requires_specialty: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cid_code?: string
          cns?: string
          cpf?: string
          created_at?: string
          id?: string
          mother_name?: string
          name: string
          notes?: string
          patient_id: string
          priority_level?: string
          referral_source?: string
          requires_specialty?: string
          status?: string
          updated_at?: string
        }
        Update: {
          cid_code?: string
          cns?: string
          cpf?: string
          created_at?: string
          id?: string
          mother_name?: string
          name?: string
          notes?: string
          patient_id?: string
          priority_level?: string
          referral_source?: string
          requires_specialty?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      permissoes: {
        Row: {
          can_approve: boolean | null
          can_attach: boolean | null
          can_cancel: boolean | null
          can_configure: boolean | null
          can_create: boolean
          can_delete: boolean
          can_edit: boolean
          can_execute: boolean
          can_export: boolean | null
          can_print: boolean | null
          can_sign: boolean | null
          can_view: boolean
          created_at: string
          granular_actions: Json | null
          id: string
          modulo: string
          perfil: string
          unidade_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          can_approve?: boolean | null
          can_attach?: boolean | null
          can_cancel?: boolean | null
          can_configure?: boolean | null
          can_create?: boolean
          can_delete?: boolean
          can_edit?: boolean
          can_execute?: boolean
          can_export?: boolean | null
          can_print?: boolean | null
          can_sign?: boolean | null
          can_view?: boolean
          created_at?: string
          granular_actions?: Json | null
          id?: string
          modulo: string
          perfil: string
          unidade_id?: string
          updated_at?: string
        }
        Update: {
          can_approve?: boolean | null
          can_attach?: boolean | null
          can_cancel?: boolean | null
          can_configure?: boolean | null
          can_create?: boolean
          can_delete?: boolean
          can_edit?: boolean
          can_execute?: boolean
          can_export?: boolean | null
          can_print?: boolean | null
          can_sign?: boolean | null
          can_view?: boolean
          created_at?: string
          granular_actions?: Json | null
          id?: string
          modulo?: string
          perfil?: string
          unidade_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      permissoes_usuario: {
        Row: {
          can_approve: boolean | null
          can_attach: boolean | null
          can_cancel: boolean | null
          can_configure: boolean | null
          can_create: boolean | null
          can_delete: boolean | null
          can_edit: boolean | null
          can_execute: boolean | null
          can_export: boolean | null
          can_print: boolean | null
          can_sign: boolean | null
          can_view: boolean | null
          created_at: string
          granular_actions: Json | null
          id: string
          modulo: string
          unidade_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_approve?: boolean | null
          can_attach?: boolean | null
          can_cancel?: boolean | null
          can_configure?: boolean | null
          can_create?: boolean | null
          can_delete?: boolean | null
          can_edit?: boolean | null
          can_execute?: boolean | null
          can_export?: boolean | null
          can_print?: boolean | null
          can_sign?: boolean | null
          can_view?: boolean | null
          created_at?: string
          granular_actions?: Json | null
          id?: string
          modulo: string
          unidade_id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          can_approve?: boolean | null
          can_attach?: boolean | null
          can_cancel?: boolean | null
          can_configure?: boolean | null
          can_create?: boolean | null
          can_delete?: boolean | null
          can_edit?: boolean | null
          can_execute?: boolean | null
          can_export?: boolean | null
          can_print?: boolean | null
          can_sign?: boolean | null
          can_view?: boolean | null
          created_at?: string
          granular_actions?: Json | null
          id?: string
          modulo?: string
          unidade_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      procedimento_profissionais: {
        Row: {
          created_at: string
          id: string
          procedimento_codigo: string
          profissional_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          procedimento_codigo: string
          profissional_id: string
        }
        Update: {
          created_at?: string
          id?: string
          procedimento_codigo?: string
          profissional_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "procedimento_profissionais_procedimento_codigo_fkey"
            columns: ["procedimento_codigo"]
            isOneToOne: false
            referencedRelation: "sigtap_procedimentos"
            referencedColumns: ["codigo"]
          },
        ]
      }
      procedimentos: {
        Row: {
          ativo: boolean
          atualizado_em: string
          codigo_sigtap: string
          criado_em: string
          descricao: string
          especialidade: string
          id: string
          nome: string
          profissao: string
          profissionais_ids: string[] | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          codigo_sigtap?: string
          criado_em?: string
          descricao?: string
          especialidade?: string
          id?: string
          nome: string
          profissao?: string
          profissionais_ids?: string[] | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          codigo_sigtap?: string
          criado_em?: string
          descricao?: string
          especialidade?: string
          id?: string
          nome?: string
          profissao?: string
          profissionais_ids?: string[] | null
        }
        Relationships: []
      }
      procedimentos_realizados: {
        Row: {
          atualizado_em: string | null
          cids_selecionados: string[] | null
          criado_em: string | null
          data_atendimento: string
          id: string
          observacao: string | null
          paciente_id: string
          procedimento_id: string
          quantidade: number | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string | null
          cids_selecionados?: string[] | null
          criado_em?: string | null
          data_atendimento?: string
          id?: string
          observacao?: string | null
          paciente_id: string
          procedimento_id: string
          quantidade?: number | null
        }
        Update: {
          atualizado_em?: string | null
          cids_selecionados?: string[] | null
          criado_em?: string | null
          data_atendimento?: string
          id?: string
          observacao?: string | null
          paciente_id?: string
          procedimento_id?: string
          quantidade?: number | null
        }
        Relationships: []
      }
      profession_careness_mapping_state: {
        Row: {
          confirmed_at: string | null
          confirmed_by: string
          confirmed_signature: string
          id: boolean
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          confirmed_by?: string
          confirmed_signature?: string
          id?: boolean
        }
        Update: {
          confirmed_at?: string | null
          confirmed_by?: string
          confirmed_signature?: string
          id?: boolean
        }
        Relationships: []
      }
      profession_careness_rules: {
        Row: {
          duration_unit: string
          duration_value: number
          enabled: boolean
          profession_key: string
          profession_name: string
          scope: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          duration_unit?: string
          duration_value?: number
          enabled?: boolean
          profession_key: string
          profession_name: string
          scope?: string
          updated_at?: string
          updated_by?: string
        }
        Update: {
          duration_unit?: string
          duration_value?: number
          enabled?: boolean
          profession_key?: string
          profession_name?: string
          scope?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      professional_preferences: {
        Row: {
          criado_em: string
          desabilitado: boolean
          id: string
          item_id: string
          profissional_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          desabilitado?: boolean
          id?: string
          item_id: string
          profissional_id: string
          tipo?: string
        }
        Update: {
          criado_em?: string
          desabilitado?: boolean
          id?: string
          item_id?: string
          profissional_id?: string
          tipo?: string
        }
        Relationships: []
      }
      profissionais_carimbo: {
        Row: {
          cargo: string
          conselho: string
          created_at: string
          custom_data: NonNullable<Json>
          especialidade: string
          id: string
          imagem_url: string
          nome: string
          numero_registro: string
          profissional_id: string
          tipo: string
          uf: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cargo?: string
          conselho?: string
          created_at?: string
          custom_data?: NonNullable<Json>
          especialidade?: string
          id?: string
          imagem_url?: string
          nome?: string
          numero_registro?: string
          profissional_id: string
          tipo?: string
          uf?: string
          updated_at?: string
        }
        Update: {
          cargo?: string
          conselho?: string
          created_at?: string
          custom_data?: NonNullable<Json>
          especialidade?: string
          id?: string
          imagem_url?: string
          nome?: string
          numero_registro?: string
          profissional_id?: string
          tipo?: string
          uf?: string
          updated_at?: string
        }
        Relationships: []
      }
      profissionais_externos: {
        Row: {
          ativo: boolean
          auth_user_id: string | null
          criado_em: string
          criado_por: string
          data_validade: string | null
          documento: string | null
          email: string
          id: string
          nome: string
          observacoes: string | null
          orgao_origem: string | null
          permissoes: Json | null
          responsavel: string | null
          telefone: string | null
          unidade_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          auth_user_id?: string | null
          criado_em?: string
          criado_por?: string
          data_validade?: string | null
          documento?: string | null
          email: string
          id?: string
          nome: string
          observacoes?: string | null
          orgao_origem?: string | null
          permissoes?: Json | null
          responsavel?: string | null
          telefone?: string | null
          unidade_id?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          auth_user_id?: string | null
          criado_em?: string
          criado_por?: string
          data_validade?: string | null
          documento?: string | null
          email?: string
          id?: string
          nome?: string
          observacoes?: string | null
          orgao_origem?: string | null
          permissoes?: Json | null
          responsavel?: string | null
          telefone?: string | null
          unidade_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      prontuario_config: {
        Row: {
          config: NonNullable<Json>
          created_at: string | null
          id: string
          is_default: boolean | null
          profissional_id: string
          template_nome: string | null
          tipo_prontuario: string
          updated_at: string | null
          versao: number
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string | null
          id?: string
          is_default?: boolean | null
          profissional_id: string
          template_nome?: string | null
          tipo_prontuario?: string
          updated_at?: string | null
          versao?: number
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string | null
          id?: string
          is_default?: boolean | null
          profissional_id?: string
          template_nome?: string | null
          tipo_prontuario?: string
          updated_at?: string | null
          versao?: number
        }
        Relationships: []
      }
      prontuario_exames: {
        Row: {
          atendimento_id: string
          created_at: string
          created_by: string
          data_exame: string | null
          id: string
          interpretacao_profissional: string
          laboratorio: string
          medico_solicitante: string
          nome_exame: string
          observacoes_medicas: string
          paciente_id: string
          profissional_id: string
          profissional_nome: string
          prontuario_id: string
          resultado_descrito: string
          status: string
          tipo_atendimento_vinculado: string
          tipo_exame: string
          unidade_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          atendimento_id?: string
          created_at?: string
          created_by?: string
          data_exame?: string | null
          id?: string
          interpretacao_profissional?: string
          laboratorio?: string
          medico_solicitante?: string
          nome_exame?: string
          observacoes_medicas?: string
          paciente_id?: string
          profissional_id?: string
          profissional_nome?: string
          prontuario_id?: string
          resultado_descrito?: string
          status?: string
          tipo_atendimento_vinculado?: string
          tipo_exame?: string
          unidade_id?: string
          updated_at?: string
        }
        Update: {
          atendimento_id?: string
          created_at?: string
          created_by?: string
          data_exame?: string | null
          id?: string
          interpretacao_profissional?: string
          laboratorio?: string
          medico_solicitante?: string
          nome_exame?: string
          observacoes_medicas?: string
          paciente_id?: string
          profissional_id?: string
          profissional_nome?: string
          prontuario_id?: string
          resultado_descrito?: string
          status?: string
          tipo_atendimento_vinculado?: string
          tipo_exame?: string
          unidade_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      prontuario_procedimentos: {
        Row: {
          cids_selecionados: string[]
          criado_em: string
          id: string
          observacao: string
          procedimento_id: string
          prontuario_id: string
          quantidade: number | null
        }
        ComputedFields: never
        Insert: {
          cids_selecionados?: string[]
          criado_em?: string
          id?: string
          observacao?: string
          procedimento_id: string
          prontuario_id: string
          quantidade?: number | null
        }
        Update: {
          cids_selecionados?: string[]
          criado_em?: string
          id?: string
          observacao?: string
          procedimento_id?: string
          prontuario_id?: string
          quantidade?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "prontuario_procedimentos_prontuario_id_fkey"
            columns: ["prontuario_id"]
            isOneToOne: false
            referencedRelation: "prontuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      prontuarios: {
        Row: {
          agendamento_id: string | null
          anamnese: string | null
          atualizado_em: string | null
          conduta: string | null
          criado_em: string | null
          custom_data: NonNullable<Json>
          data_atendimento: string
          episodio_id: string | null
          evolucao: string | null
          exame_fisico: string | null
          hipotese: string | null
          hora_atendimento: string | null
          id: string
          indicacao_retorno: string
          meta_pts_id: string | null
          motivo_alteracao: string
          observacoes: string | null
          outro_procedimento: string
          paciente_id: string
          paciente_nome: string
          prescricao: string | null
          procedimentos_texto: string
          profissional_id: string
          profissional_nome: string
          pts_meta_id: string | null
          pts_meta_worked: boolean | null
          queixa_principal: string | null
          resultado_exame: string
          sala_id: string | null
          setor: string | null
          sinais_sintomas: string | null
          soap_avaliacao: string | null
          soap_objetivo: string | null
          soap_plano: string | null
          soap_subjetivo: string | null
          solicitacao_exames: string | null
          status: string | null
          tipo_registro: string
          unidade_id: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          anamnese?: string | null
          atualizado_em?: string | null
          conduta?: string | null
          criado_em?: string | null
          custom_data?: NonNullable<Json>
          data_atendimento?: string
          episodio_id?: string | null
          evolucao?: string | null
          exame_fisico?: string | null
          hipotese?: string | null
          hora_atendimento?: string | null
          id?: string
          indicacao_retorno?: string
          meta_pts_id?: string | null
          motivo_alteracao?: string
          observacoes?: string | null
          outro_procedimento?: string
          paciente_id: string
          paciente_nome: string
          prescricao?: string | null
          procedimentos_texto?: string
          profissional_id: string
          profissional_nome: string
          pts_meta_id?: string | null
          pts_meta_worked?: boolean | null
          queixa_principal?: string | null
          resultado_exame?: string
          sala_id?: string | null
          setor?: string | null
          sinais_sintomas?: string | null
          soap_avaliacao?: string | null
          soap_objetivo?: string | null
          soap_plano?: string | null
          soap_subjetivo?: string | null
          solicitacao_exames?: string | null
          status?: string | null
          tipo_registro?: string
          unidade_id: string
        }
        Update: {
          agendamento_id?: string | null
          anamnese?: string | null
          atualizado_em?: string | null
          conduta?: string | null
          criado_em?: string | null
          custom_data?: NonNullable<Json>
          data_atendimento?: string
          episodio_id?: string | null
          evolucao?: string | null
          exame_fisico?: string | null
          hipotese?: string | null
          hora_atendimento?: string | null
          id?: string
          indicacao_retorno?: string
          meta_pts_id?: string | null
          motivo_alteracao?: string
          observacoes?: string | null
          outro_procedimento?: string
          paciente_id?: string
          paciente_nome?: string
          prescricao?: string | null
          procedimentos_texto?: string
          profissional_id?: string
          profissional_nome?: string
          pts_meta_id?: string | null
          pts_meta_worked?: boolean | null
          queixa_principal?: string | null
          resultado_exame?: string
          sala_id?: string | null
          setor?: string | null
          sinais_sintomas?: string | null
          soap_avaliacao?: string | null
          soap_objetivo?: string | null
          soap_plano?: string | null
          soap_subjetivo?: string | null
          solicitacao_exames?: string | null
          status?: string | null
          tipo_registro?: string
          unidade_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prontuarios_pts_meta_id_fkey"
            columns: ["pts_meta_id"]
            isOneToOne: false
            referencedRelation: "pts_metas"
            referencedColumns: ["id"]
          },
        ]
      }
      pts: {
        Row: {
          acompanhamento_interdisciplinar: boolean | null
          barreiras: string | null
          ciencia_familia: boolean | null
          contextos_afetados: string[] | null
          created_at: string
          criterio_alta_atingido: boolean | null
          criterios_alta: string | null
          custom_data: NonNullable<Json>
          data_proxima_revisao: string | null
          data_ultima_revisao: string | null
          diagnostico_funcional: string
          encaminhamentos: string | null
          especialidades_envolvidas: string[]
          fatores_risco: string | null
          frequencia_planejada: string | null
          id: string
          justificativa_clinica: string | null
          metas_curto_prazo: string
          metas_longo_prazo: string
          metas_medio_prazo: string
          motivo_encaminhamento: string | null
          motivo_encerramento: string | null
          necessidade_interdisciplinar: boolean | null
          necessidade_revisao: boolean | null
          num_sessoes_previsto: number | null
          objetivo_geral: string | null
          objetivos_terapeuticos: string
          obs_revisao: string | null
          observacao_revisao: string | null
          orientacoes_finais: string | null
          patient_id: string
          plano_conduta: string | null
          potencialidades: string | null
          prioridade: string | null
          professional_id: string
          recursos_necessarios: string | null
          rede_apoio: string | null
          rede_apoio_presente: boolean | null
          resumo_desfecho: string | null
          revisao_obrigatoria: boolean | null
          status: string
          status_final: string | null
          tipo_atendimento: string | null
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acompanhamento_interdisciplinar?: boolean | null
          barreiras?: string | null
          ciencia_familia?: boolean | null
          contextos_afetados?: string[] | null
          created_at?: string
          criterio_alta_atingido?: boolean | null
          criterios_alta?: string | null
          custom_data?: NonNullable<Json>
          data_proxima_revisao?: string | null
          data_ultima_revisao?: string | null
          diagnostico_funcional?: string
          encaminhamentos?: string | null
          especialidades_envolvidas?: string[]
          fatores_risco?: string | null
          frequencia_planejada?: string | null
          id?: string
          justificativa_clinica?: string | null
          metas_curto_prazo?: string
          metas_longo_prazo?: string
          metas_medio_prazo?: string
          motivo_encaminhamento?: string | null
          motivo_encerramento?: string | null
          necessidade_interdisciplinar?: boolean | null
          necessidade_revisao?: boolean | null
          num_sessoes_previsto?: number | null
          objetivo_geral?: string | null
          objetivos_terapeuticos?: string
          obs_revisao?: string | null
          observacao_revisao?: string | null
          orientacoes_finais?: string | null
          patient_id: string
          plano_conduta?: string | null
          potencialidades?: string | null
          prioridade?: string | null
          professional_id: string
          recursos_necessarios?: string | null
          rede_apoio?: string | null
          rede_apoio_presente?: boolean | null
          resumo_desfecho?: string | null
          revisao_obrigatoria?: boolean | null
          status?: string
          status_final?: string | null
          tipo_atendimento?: string | null
          unit_id?: string
          updated_at?: string
        }
        Update: {
          acompanhamento_interdisciplinar?: boolean | null
          barreiras?: string | null
          ciencia_familia?: boolean | null
          contextos_afetados?: string[] | null
          created_at?: string
          criterio_alta_atingido?: boolean | null
          criterios_alta?: string | null
          custom_data?: NonNullable<Json>
          data_proxima_revisao?: string | null
          data_ultima_revisao?: string | null
          diagnostico_funcional?: string
          encaminhamentos?: string | null
          especialidades_envolvidas?: string[]
          fatores_risco?: string | null
          frequencia_planejada?: string | null
          id?: string
          justificativa_clinica?: string | null
          metas_curto_prazo?: string
          metas_longo_prazo?: string
          metas_medio_prazo?: string
          motivo_encaminhamento?: string | null
          motivo_encerramento?: string | null
          necessidade_interdisciplinar?: boolean | null
          necessidade_revisao?: boolean | null
          num_sessoes_previsto?: number | null
          objetivo_geral?: string | null
          objetivos_terapeuticos?: string
          obs_revisao?: string | null
          observacao_revisao?: string | null
          orientacoes_finais?: string | null
          patient_id?: string
          plano_conduta?: string | null
          potencialidades?: string | null
          prioridade?: string | null
          professional_id?: string
          recursos_necessarios?: string | null
          rede_apoio?: string | null
          rede_apoio_presente?: boolean | null
          resumo_desfecho?: string | null
          revisao_obrigatoria?: boolean | null
          status?: string
          status_final?: string | null
          tipo_atendimento?: string | null
          unit_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      pts_cid: {
        Row: {
          cid_codigo: string
          cid_descricao: string
          created_at: string
          id: string
          pts_id: string
        }
        ComputedFields: never
        Insert: {
          cid_codigo?: string
          cid_descricao?: string
          created_at?: string
          id?: string
          pts_id: string
        }
        Update: {
          cid_codigo?: string
          cid_descricao?: string
          created_at?: string
          id?: string
          pts_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pts_cid_pts_id_fkey"
            columns: ["pts_id"]
            isOneToOne: false
            referencedRelation: "pts"
            referencedColumns: ["id"]
          },
        ]
      }
      pts_import_log: {
        Row: {
          competencia: string
          detalhes: NonNullable<Json>
          especialidade: string
          id: string
          importado_em: string
          tipo: string
          total_cids: number
          total_procedimentos: number
        }
        ComputedFields: never
        Insert: {
          competencia?: string
          detalhes?: NonNullable<Json>
          especialidade?: string
          id?: string
          importado_em?: string
          tipo?: string
          total_cids?: number
          total_procedimentos?: number
        }
        Update: {
          competencia?: string
          detalhes?: NonNullable<Json>
          especialidade?: string
          id?: string
          importado_em?: string
          tipo?: string
          total_cids?: number
          total_procedimentos?: number
        }
        Relationships: []
      }
      pts_metas: {
        Row: {
          categoria: string | null
          created_at: string
          descricao: string | null
          especialidade: string | null
          id: string
          indicador_sucesso: string | null
          observacao: string | null
          prazo_estimado: string | null
          prioridade: string | null
          pts_id: string
          responsavel_id: string | null
          status: string | null
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          created_at?: string
          descricao?: string | null
          especialidade?: string | null
          id?: string
          indicador_sucesso?: string | null
          observacao?: string | null
          prazo_estimado?: string | null
          prioridade?: string | null
          pts_id: string
          responsavel_id?: string | null
          status?: string | null
          titulo: string
          updated_at?: string
        }
        Update: {
          categoria?: string | null
          created_at?: string
          descricao?: string | null
          especialidade?: string | null
          id?: string
          indicador_sucesso?: string | null
          observacao?: string | null
          prazo_estimado?: string | null
          prioridade?: string | null
          pts_id?: string
          responsavel_id?: string | null
          status?: string | null
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pts_metas_pts_id_fkey"
            columns: ["pts_id"]
            isOneToOne: false
            referencedRelation: "pts"
            referencedColumns: ["id"]
          },
        ]
      }
      pts_sigtap: {
        Row: {
          created_at: string
          especialidade: string
          id: string
          procedimento_codigo: string
          procedimento_nome: string
          pts_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          especialidade?: string
          id?: string
          procedimento_codigo?: string
          procedimento_nome?: string
          pts_id: string
        }
        Update: {
          created_at?: string
          especialidade?: string
          id?: string
          procedimento_codigo?: string
          procedimento_nome?: string
          pts_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pts_sigtap_pts_id_fkey"
            columns: ["pts_id"]
            isOneToOne: false
            referencedRelation: "pts"
            referencedColumns: ["id"]
          },
        ]
      }
      quotas_externas: {
        Row: {
          ativo: boolean | null
          criado_em: string
          dia_semana: number | null
          duracao_atendimento: number | null
          especialidade: string | null
          horario_fim: string | null
          horario_inicio: string | null
          id: string
          periodo_fim: string
          periodo_inicio: string
          profissional_externo_id: string
          profissional_interno_id: string
          turno: string | null
          unidade_id: string
          updated_at: string
          vagas_total: number
          vagas_usadas: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          criado_em?: string
          dia_semana?: number | null
          duracao_atendimento?: number | null
          especialidade?: string | null
          horario_fim?: string | null
          horario_inicio?: string | null
          id?: string
          periodo_fim?: string
          periodo_inicio?: string
          profissional_externo_id: string
          profissional_interno_id: string
          turno?: string | null
          unidade_id?: string
          updated_at?: string
          vagas_total?: number
          vagas_usadas?: number
        }
        Update: {
          ativo?: boolean | null
          criado_em?: string
          dia_semana?: number | null
          duracao_atendimento?: number | null
          especialidade?: string | null
          horario_fim?: string | null
          horario_inicio?: string | null
          id?: string
          periodo_fim?: string
          periodo_inicio?: string
          profissional_externo_id?: string
          profissional_interno_id?: string
          turno?: string | null
          unidade_id?: string
          updated_at?: string
          vagas_total?: number
          vagas_usadas?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotas_externas_profissional_externo_id_fkey"
            columns: ["profissional_externo_id"]
            isOneToOne: false
            referencedRelation: "profissionais_externos"
            referencedColumns: ["id"]
          },
        ]
      }
      referral_attachments: {
        Row: {
          created_at: string | null
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          referral_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          referral_id: string
        }
        Update: {
          created_at?: string | null
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          referral_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_attachments_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "patient_referrals"
            referencedColumns: ["id"]
          },
        ]
      }
      salas: {
        Row: {
          ativo: boolean
          criado_em: string | null
          id: string
          nome: string
          unidade_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          criado_em?: string | null
          id: string
          nome: string
          unidade_id: string
        }
        Update: {
          ativo?: boolean
          criado_em?: string | null
          id?: string
          nome?: string
          unidade_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salas_unidade_id_fkey"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      sigtap_procedimento_cids: {
        Row: {
          cid_codigo: string
          cid_descricao: string
          created_at: string
          id: string
          procedimento_codigo: string
        }
        ComputedFields: never
        Insert: {
          cid_codigo: string
          cid_descricao?: string
          created_at?: string
          id?: string
          procedimento_codigo: string
        }
        Update: {
          cid_codigo?: string
          cid_descricao?: string
          created_at?: string
          id?: string
          procedimento_codigo?: string
        }
        Relationships: [
          {
            foreignKeyName: "sigtap_procedimento_cids_procedimento_codigo_fkey"
            columns: ["procedimento_codigo"]
            isOneToOne: false
            referencedRelation: "sigtap_procedimentos"
            referencedColumns: ["codigo"]
          },
        ]
      }
      sigtap_procedimentos: {
        Row: {
          ativo: boolean
          codigo: string
          created_at: string
          criado_por: string
          descricao: string
          especialidade: string
          id: string
          nome: string
          origem: string
          total_cids: number
          updated_at: string
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo: string
          created_at?: string
          criado_por?: string
          descricao?: string
          especialidade?: string
          id?: string
          nome: string
          origem?: string
          total_cids?: number
          updated_at?: string
          valor?: number | null
        }
        Update: {
          ativo?: boolean
          codigo?: string
          created_at?: string
          criado_por?: string
          descricao?: string
          especialidade?: string
          id?: string
          nome?: string
          origem?: string
          total_cids?: number
          updated_at?: string
          valor?: number | null
        }
        Relationships: []
      }
      sistemas_integrados: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string
          id: string
          identificador: string
          nome: string
          pode_enviar: boolean
          pode_receber: boolean
          token_entrada_hash: string
          token_entrada_prefix: string
          token_saida: string
          ultimo_teste_em: string | null
          ultimo_teste_status: string
          unidade_id: string
          updated_at: string
          url_base: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string
          id?: string
          identificador: string
          nome: string
          pode_enviar?: boolean
          pode_receber?: boolean
          token_entrada_hash?: string
          token_entrada_prefix?: string
          token_saida?: string
          ultimo_teste_em?: string | null
          ultimo_teste_status?: string
          unidade_id?: string
          updated_at?: string
          url_base?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string
          id?: string
          identificador?: string
          nome?: string
          pode_enviar?: boolean
          pode_receber?: boolean
          token_entrada_hash?: string
          token_entrada_prefix?: string
          token_saida?: string
          ultimo_teste_em?: string | null
          ultimo_teste_status?: string
          unidade_id?: string
          updated_at?: string
          url_base?: string
        }
        Relationships: []
      }
      soap_custom_options: {
        Row: {
          campo: string
          created_at: string
          id: string
          opcao: string
          profissao: string
          profissional_id: string
        }
        ComputedFields: never
        Insert: {
          campo: string
          created_at?: string
          id?: string
          opcao: string
          profissao?: string
          profissional_id: string
        }
        Update: {
          campo?: string
          created_at?: string
          id?: string
          opcao?: string
          profissao?: string
          profissional_id?: string
        }
        Relationships: []
      }
      system_cleanup_logs: {
        Row: {
          cleanup_type: string
          created_at: string
          created_by: string | null
          details: Json | null
          error_message: string | null
          id: string
          items_count: number | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          cleanup_type: string
          created_at?: string
          created_by?: string | null
          details?: Json | null
          error_message?: string | null
          id?: string
          items_count?: number | null
          status?: string | null
        }
        Update: {
          cleanup_type?: string
          created_at?: string
          created_by?: string | null
          details?: Json | null
          error_message?: string | null
          id?: string
          items_count?: number | null
          status?: string | null
        }
        Relationships: []
      }
      system_config: {
        Row: {
          configuracoes: NonNullable<Json>
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          configuracoes?: NonNullable<Json>
          id?: string
          updated_at?: string
        }
        Update: {
          configuracoes?: NonNullable<Json>
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      system_monitoring_alerts: {
        Row: {
          created_at: string
          description: string | null
          id: string
          recommendation: string | null
          resolved: boolean | null
          resolved_at: string | null
          resolved_by: string | null
          severity: string
          source: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          recommendation?: string | null
          resolved?: boolean | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity: string
          source?: string | null
          title: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          recommendation?: string | null
          resolved?: boolean | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          source?: string | null
          title?: string
        }
        Relationships: []
      }
      system_monitoring_settings: {
        Row: {
          api_url: string | null
          config: Json | null
          coolify_url: string | null
          created_at: string
          hosting_type: string | null
          id: string
          monitoring_enabled: boolean | null
          public_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_url?: string | null
          config?: Json | null
          coolify_url?: string | null
          created_at?: string
          hosting_type?: string | null
          id?: string
          monitoring_enabled?: boolean | null
          public_url?: string | null
          updated_at?: string
        }
        Update: {
          api_url?: string | null
          config?: Json | null
          coolify_url?: string | null
          created_at?: string
          hosting_type?: string | null
          id?: string
          monitoring_enabled?: boolean | null
          public_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      system_monitoring_snapshots: {
        Row: {
          alertas_count: number | null
          created_at: string
          created_by: string | null
          db_status: string | null
          hosting_status: string | null
          id: string
          payload: Json | null
          status_geral: string
          storage_status: string | null
          total_arquivos: number | null
          total_registros: number | null
        }
        ComputedFields: never
        Insert: {
          alertas_count?: number | null
          created_at?: string
          created_by?: string | null
          db_status?: string | null
          hosting_status?: string | null
          id?: string
          payload?: Json | null
          status_geral: string
          storage_status?: string | null
          total_arquivos?: number | null
          total_registros?: number | null
        }
        Update: {
          alertas_count?: number | null
          created_at?: string
          created_by?: string | null
          db_status?: string | null
          hosting_status?: string | null
          id?: string
          payload?: Json | null
          status_geral?: string
          storage_status?: string | null
          total_arquivos?: number | null
          total_registros?: number | null
        }
        Relationships: []
      }
      team_evaluation_requests: {
        Row: {
          care_plan: string
          created_at: string
          id: string
          members: NonNullable<Json>
          opinions: NonNullable<Json>
          patient_id: string
          patient_name: string
          priority: string
          reason: string
          requested_by: string
          requested_name: string
          source_id: string
          source_snapshot: NonNullable<Json>
          status: string
          unit_id: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          care_plan?: string
          created_at?: string
          id: string
          members: NonNullable<Json>
          opinions?: NonNullable<Json>
          patient_id: string
          patient_name: string
          priority: string
          reason: string
          requested_by: string
          requested_name: string
          source_id: string
          source_snapshot: NonNullable<Json>
          status?: string
          unit_id: string
          updated_at?: string
          version?: number
        }
        Update: {
          care_plan?: string
          created_at?: string
          id?: string
          members?: NonNullable<Json>
          opinions?: NonNullable<Json>
          patient_id?: string
          patient_name?: string
          priority?: string
          reason?: string
          requested_by?: string
          requested_name?: string
          source_id?: string
          source_snapshot?: NonNullable<Json>
          status?: string
          unit_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "team_evaluation_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "funcionarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_evaluation_requests_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "prontuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      treatment_cycles: {
        Row: {
          clinical_notes: string
          created_at: string
          created_by: string
          custom_data: NonNullable<Json>
          end_date_predicted: string | null
          frequency: string
          id: string
          patient_id: string
          professional_id: string
          pts_id: string | null
          sessions_done: number
          specialty: string
          start_date: string
          status: string
          total_sessions: number
          treatment_type: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          clinical_notes?: string
          created_at?: string
          created_by?: string
          custom_data?: NonNullable<Json>
          end_date_predicted?: string | null
          frequency?: string
          id?: string
          patient_id: string
          professional_id: string
          pts_id?: string | null
          sessions_done?: number
          specialty?: string
          start_date?: string
          status?: string
          total_sessions?: number
          treatment_type?: string
          unit_id?: string
          updated_at?: string
        }
        Update: {
          clinical_notes?: string
          created_at?: string
          created_by?: string
          custom_data?: NonNullable<Json>
          end_date_predicted?: string | null
          frequency?: string
          id?: string
          patient_id?: string
          professional_id?: string
          pts_id?: string | null
          sessions_done?: number
          specialty?: string
          start_date?: string
          status?: string
          total_sessions?: number
          treatment_type?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "treatment_cycles_pts_id_fkey"
            columns: ["pts_id"]
            isOneToOne: false
            referencedRelation: "pts"
            referencedColumns: ["id"]
          },
        ]
      }
      treatment_extensions: {
        Row: {
          changed_at: string
          changed_by: string
          cycle_id: string
          id: string
          new_end_date: string | null
          new_sessions: number
          previous_end_date: string | null
          previous_sessions: number
          reason: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string
          cycle_id: string
          id?: string
          new_end_date?: string | null
          new_sessions: number
          previous_end_date?: string | null
          previous_sessions: number
          reason?: string
        }
        Update: {
          changed_at?: string
          changed_by?: string
          cycle_id?: string
          id?: string
          new_end_date?: string | null
          new_sessions?: number
          previous_end_date?: string | null
          previous_sessions?: number
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "treatment_extensions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "treatment_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      treatment_sessions: {
        Row: {
          absence_type: string | null
          appointment_id: string | null
          clinical_notes: string
          created_at: string
          cycle_id: string
          falta_justificativa: string | null
          falta_liberada: boolean
          id: string
          liberada_em: string | null
          liberada_por: string | null
          motivo_liberacao: string | null
          patient_id: string
          procedure_done: string
          professional_id: string
          scheduled_date: string | null
          session_number: number
          status: string
          tipo_falta: string | null
          total_sessions: number
        }
        ComputedFields: never
        Insert: {
          absence_type?: string | null
          appointment_id?: string | null
          clinical_notes?: string
          created_at?: string
          cycle_id: string
          falta_justificativa?: string | null
          falta_liberada?: boolean
          id?: string
          liberada_em?: string | null
          liberada_por?: string | null
          motivo_liberacao?: string | null
          patient_id: string
          procedure_done?: string
          professional_id: string
          scheduled_date?: string | null
          session_number?: number
          status?: string
          tipo_falta?: string | null
          total_sessions?: number
        }
        Update: {
          absence_type?: string | null
          appointment_id?: string | null
          clinical_notes?: string
          created_at?: string
          cycle_id?: string
          falta_justificativa?: string | null
          falta_liberada?: boolean
          id?: string
          liberada_em?: string | null
          liberada_por?: string | null
          motivo_liberacao?: string | null
          patient_id?: string
          procedure_done?: string
          professional_id?: string
          scheduled_date?: string | null
          session_number?: number
          status?: string
          tipo_falta?: string | null
          total_sessions?: number
        }
        Relationships: [
          {
            foreignKeyName: "treatment_sessions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "treatment_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      triage_records: {
        Row: {
          agendamento_id: string
          alergias: string[] | null
          altura: number | null
          classificacao_risco: string
          confirmado_em: string | null
          criado_em: string | null
          custom_data: NonNullable<Json>
          frequencia_cardiaca: number | null
          glicemia: number | null
          id: string
          imc: number | null
          iniciado_em: string | null
          medicamentos: string[] | null
          observacoes: string
          peso: number | null
          pressao_arterial: string | null
          queixa: string | null
          saturacao_oxigenio: number | null
          tecnico_id: string
          temperatura: number | null
        }
        ComputedFields: never
        Insert: {
          agendamento_id: string
          alergias?: string[] | null
          altura?: number | null
          classificacao_risco?: string
          confirmado_em?: string | null
          criado_em?: string | null
          custom_data?: NonNullable<Json>
          frequencia_cardiaca?: number | null
          glicemia?: number | null
          id?: string
          imc?: number | null
          iniciado_em?: string | null
          medicamentos?: string[] | null
          observacoes?: string
          peso?: number | null
          pressao_arterial?: string | null
          queixa?: string | null
          saturacao_oxigenio?: number | null
          tecnico_id: string
          temperatura?: number | null
        }
        Update: {
          agendamento_id?: string
          alergias?: string[] | null
          altura?: number | null
          classificacao_risco?: string
          confirmado_em?: string | null
          criado_em?: string | null
          custom_data?: NonNullable<Json>
          frequencia_cardiaca?: number | null
          glicemia?: number | null
          id?: string
          imc?: number | null
          iniciado_em?: string | null
          medicamentos?: string[] | null
          observacoes?: string
          peso?: number | null
          pressao_arterial?: string | null
          queixa?: string | null
          saturacao_oxigenio?: number | null
          tecnico_id?: string
          temperatura?: number | null
        }
        Relationships: []
      }
      triage_settings: {
        Row: {
          created_at: string | null
          enabled: boolean | null
          id: string
          profissional_id: string | null
          unidade_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          enabled?: boolean | null
          id?: string
          profissional_id?: string | null
          unidade_id?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          enabled?: boolean | null
          id?: string
          profissional_id?: string | null
          unidade_id?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      unidades: {
        Row: {
          ativo: boolean
          criado_em: string | null
          custom_data: NonNullable<Json>
          endereco: string
          id: string
          nome: string
          nome_exibicao: string
          telefone: string
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          criado_em?: string | null
          custom_data?: NonNullable<Json>
          endereco?: string
          id: string
          nome: string
          nome_exibicao?: string
          telefone?: string
          whatsapp?: string
        }
        Update: {
          ativo?: boolean
          criado_em?: string | null
          custom_data?: NonNullable<Json>
          endereco?: string
          id?: string
          nome?: string
          nome_exibicao?: string
          telefone?: string
          whatsapp?: string
        }
        Relationships: []
      }
      whatsapp_config: {
        Row: {
          bloquear_sem_interacao_previa: boolean
          created_at: string
          delay_aleatorio_max_seg: number
          delay_aleatorio_min_seg: number
          dias_permitidos: number[]
          horario_fim: string
          horario_inicio: string
          id: string
          intervalo_minimo_minutos: number
          limite_global_por_minuto: number
          max_msgs_paciente_dia: number
          max_msgs_paciente_semana: number
          modo_estrito: boolean
          respeitar_opt_out: boolean
          unidade_id: string
          updated_at: string
          whatsapp_ativo: boolean
        }
        ComputedFields: never
        Insert: {
          bloquear_sem_interacao_previa?: boolean
          created_at?: string
          delay_aleatorio_max_seg?: number
          delay_aleatorio_min_seg?: number
          dias_permitidos?: number[]
          horario_fim?: string
          horario_inicio?: string
          id?: string
          intervalo_minimo_minutos?: number
          limite_global_por_minuto?: number
          max_msgs_paciente_dia?: number
          max_msgs_paciente_semana?: number
          modo_estrito?: boolean
          respeitar_opt_out?: boolean
          unidade_id: string
          updated_at?: string
          whatsapp_ativo?: boolean
        }
        Update: {
          bloquear_sem_interacao_previa?: boolean
          created_at?: string
          delay_aleatorio_max_seg?: number
          delay_aleatorio_min_seg?: number
          dias_permitidos?: number[]
          horario_fim?: string
          horario_inicio?: string
          id?: string
          intervalo_minimo_minutos?: number
          limite_global_por_minuto?: number
          max_msgs_paciente_dia?: number
          max_msgs_paciente_semana?: number
          modo_estrito?: boolean
          respeitar_opt_out?: boolean
          unidade_id?: string
          updated_at?: string
          whatsapp_ativo?: boolean
        }
        Relationships: []
      }
      whatsapp_connection_status: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          fila_pausada_ate: string | null
          fila_pausada_motivo: string
          id: string
          instance_name: string
          last_check_at: string | null
          last_connected_at: string | null
          last_disconnected_at: string | null
          last_error: string
          last_error_at: string | null
          last_success_send_at: string | null
          reconnect_attempts: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          fila_pausada_ate?: string | null
          fila_pausada_motivo?: string
          id?: string
          instance_name?: string
          last_check_at?: string | null
          last_connected_at?: string | null
          last_disconnected_at?: string | null
          last_error?: string
          last_error_at?: string | null
          last_success_send_at?: string | null
          reconnect_attempts?: number
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          fila_pausada_ate?: string | null
          fila_pausada_motivo?: string
          id?: string
          instance_name?: string
          last_check_at?: string | null
          last_connected_at?: string | null
          last_disconnected_at?: string | null
          last_error?: string
          last_error_at?: string | null
          last_success_send_at?: string | null
          reconnect_attempts?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_consents: {
        Row: {
          criado_em: string
          criado_por: string
          detalhes: NonNullable<Json>
          id: string
          origem: string
          paciente_id: string
          telefone: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          criado_por?: string
          detalhes?: NonNullable<Json>
          id?: string
          origem?: string
          paciente_id: string
          telefone: string
          tipo: string
        }
        Update: {
          criado_em?: string
          criado_por?: string
          detalhes?: NonNullable<Json>
          id?: string
          origem?: string
          paciente_id?: string
          telefone?: string
          tipo?: string
        }
        Relationships: []
      }
      whatsapp_conversations: {
        Row: {
          created_at: string
          human_handoff: boolean
          human_handoff_at: string | null
          last_outbound_at: string | null
          last_patient_message_at: string | null
          opted_out: boolean
          opted_out_at: string | null
          opted_out_reason: string
          paciente_id: string
          phone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          human_handoff?: boolean
          human_handoff_at?: string | null
          last_outbound_at?: string | null
          last_patient_message_at?: string | null
          opted_out?: boolean
          opted_out_at?: string | null
          opted_out_reason?: string
          paciente_id?: string
          phone: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          human_handoff?: boolean
          human_handoff_at?: string | null
          last_outbound_at?: string | null
          last_patient_message_at?: string | null
          opted_out?: boolean
          opted_out_at?: string | null
          opted_out_reason?: string
          paciente_id?: string
          phone?: string
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_event_config: {
        Row: {
          antecedencia_minutos: number
          ativo: boolean
          created_at: string
          delay_envio_min: number
          evento: string
          exigir_confirmacao: boolean
          horario_personalizado: string
          id: string
          impedir_duplicidade: boolean
          limite_por_paciente: number
          prioridade: string
          template_id: string | null
          template_mensagem: string
          unidade_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          antecedencia_minutos?: number
          ativo?: boolean
          created_at?: string
          delay_envio_min?: number
          evento: string
          exigir_confirmacao?: boolean
          horario_personalizado?: string
          id?: string
          impedir_duplicidade?: boolean
          limite_por_paciente?: number
          prioridade?: string
          template_id?: string | null
          template_mensagem?: string
          unidade_id: string
          updated_at?: string
        }
        Update: {
          antecedencia_minutos?: number
          ativo?: boolean
          created_at?: string
          delay_envio_min?: number
          evento?: string
          exigir_confirmacao?: boolean
          horario_personalizado?: string
          id?: string
          impedir_duplicidade?: boolean
          limite_por_paciente?: number
          prioridade?: string
          template_id?: string | null
          template_mensagem?: string
          unidade_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_event_config_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_health_snapshots: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          entregues: number
          enviadas: number
          falhas: number
          id: string
          lidas: number
          pausadas: number
          pendentes: number
          provider: string
          rejeicoes_template: number
          respostas: number
          snapshot_date: string
          status_conexao: string
          taxa_confirmacao: number
          taxa_erro: number
          taxa_resposta: number
          unidade_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          entregues?: number
          enviadas?: number
          falhas?: number
          id?: string
          lidas?: number
          pausadas?: number
          pendentes?: number
          provider?: string
          rejeicoes_template?: number
          respostas?: number
          snapshot_date?: string
          status_conexao?: string
          taxa_confirmacao?: number
          taxa_erro?: number
          taxa_resposta?: number
          unidade_id?: string
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          entregues?: number
          enviadas?: number
          falhas?: number
          id?: string
          lidas?: number
          pausadas?: number
          pendentes?: number
          provider?: string
          rejeicoes_template?: number
          respostas?: number
          snapshot_date?: string
          status_conexao?: string
          taxa_confirmacao?: number
          taxa_erro?: number
          taxa_resposta?: number
          unidade_id?: string
        }
        Relationships: []
      }
      whatsapp_inbound_messages: {
        Row: {
          agendamento_id: string
          body: string
          created_at: string
          id: string
          intent: string
          paciente_id: string
          paciente_nome: string
          phone: string
          processed: boolean
          processed_at: string | null
          provider: string
          provider_message_id: string
          raw: NonNullable<Json>
          recebido_em: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string
          body?: string
          created_at?: string
          id?: string
          intent?: string
          paciente_id?: string
          paciente_nome?: string
          phone: string
          processed?: boolean
          processed_at?: string | null
          provider?: string
          provider_message_id?: string
          raw?: NonNullable<Json>
          recebido_em?: string
        }
        Update: {
          agendamento_id?: string
          body?: string
          created_at?: string
          id?: string
          intent?: string
          paciente_id?: string
          paciente_nome?: string
          phone?: string
          processed?: boolean
          processed_at?: string | null
          provider?: string
          provider_message_id?: string
          raw?: NonNullable<Json>
          recebido_em?: string
        }
        Relationships: []
      }
      whatsapp_queue: {
        Row: {
          agendado_para: string
          agendamento_id: string
          category: string | null
          criado_em: string
          delivered_at: string | null
          error_code: string
          evento: string
          id: string
          mensagem: string
          metadados: NonNullable<Json>
          motivo_bloqueio: string
          motivo_erro: string
          next_retry_at: string | null
          paciente_id: string
          paciente_nome: string
          payload_json: NonNullable<Json>
          prioridade: string
          priority: number
          processado_em: string | null
          provider: string
          provider_message_id: string
          read_at: string | null
          status: string
          telefone: string
          template_id: string | null
          tentativas: number
          unidade_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agendado_para?: string
          agendamento_id?: string
          category?: string | null
          criado_em?: string
          delivered_at?: string | null
          error_code?: string
          evento: string
          id?: string
          mensagem: string
          metadados?: NonNullable<Json>
          motivo_bloqueio?: string
          motivo_erro?: string
          next_retry_at?: string | null
          paciente_id?: string
          paciente_nome?: string
          payload_json?: NonNullable<Json>
          prioridade?: string
          priority?: number
          processado_em?: string | null
          provider?: string
          provider_message_id?: string
          read_at?: string | null
          status?: string
          telefone: string
          template_id?: string | null
          tentativas?: number
          unidade_id?: string
          updated_at?: string
        }
        Update: {
          agendado_para?: string
          agendamento_id?: string
          category?: string | null
          criado_em?: string
          delivered_at?: string | null
          error_code?: string
          evento?: string
          id?: string
          mensagem?: string
          metadados?: NonNullable<Json>
          motivo_bloqueio?: string
          motivo_erro?: string
          next_retry_at?: string | null
          paciente_id?: string
          paciente_nome?: string
          payload_json?: NonNullable<Json>
          prioridade?: string
          priority?: number
          processado_em?: string | null
          provider?: string
          provider_message_id?: string
          read_at?: string | null
          status?: string
          telefone?: string
          template_id?: string | null
          tentativas?: number
          unidade_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_queue_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_templates: {
        Row: {
          ativo: boolean
          categoria: string
          created_at: string
          evento: string
          id: string
          idioma: string
          mensagem: string
          nome_interno: string
          permite_envio_fora_24h: boolean
          provider: string
          provider_template_id: string
          status: string
          tipo: string
          unidade_id: string
          updated_at: string
          variaveis_permitidas: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria?: string
          created_at?: string
          evento?: string
          id?: string
          idioma?: string
          mensagem?: string
          nome_interno?: string
          permite_envio_fora_24h?: boolean
          provider?: string
          provider_template_id?: string
          status?: string
          tipo?: string
          unidade_id?: string
          updated_at?: string
          variaveis_permitidas?: NonNullable<Json>
        }
        Update: {
          ativo?: boolean
          categoria?: string
          created_at?: string
          evento?: string
          id?: string
          idioma?: string
          mensagem?: string
          nome_interno?: string
          permite_envio_fora_24h?: boolean
          provider?: string
          provider_template_id?: string
          status?: string
          tipo?: string
          unidade_id?: string
          updated_at?: string
          variaveis_permitidas?: NonNullable<Json>
        }
        Relationships: []
      }
    }
    Views: {
      clinica_config_safe: {
        Row: {
          created_at: string | null
          evolution_base_url: string | null
          evolution_instance_name: string | null
          id: string | null
          logo_url: string | null
          nome_clinica: string | null
          telefone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          evolution_base_url?: string | null
          evolution_instance_name?: string | null
          id?: string | null
          logo_url?: string | null
          nome_clinica?: string | null
          telefone?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          evolution_base_url?: string | null
          evolution_instance_name?: string | null
          id?: string | null
          logo_url?: string | null
          nome_clinica?: string | null
          telefone?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      align_treatment_session_to_agenda: {
        Args: {
          p_appointment_id: string
          p_expected_agenda_date: string
          p_expected_date: string
          p_session_id: string
        }
        Returns: Json
      }
      alta_recovery_scope_allowed: {
        Args: { p_auth: string; p_prof: string; p_unit: string }
        Returns: boolean
      }
      apply_profession_careness_for_discharge: {
        Args: { p_discharge_id: string; p_force?: boolean }
        Returns: Json
      }
      assert_care_flow_actor: {
        Args: { p_actor: string; p_module: string; p_unit: string }
        Returns: Json
      }
      assert_treatment_cycle_integrity: {
        Args: { p_cycle_id: string }
        Returns: undefined
      }
      assert_treatment_write_scope: {
        Args: {
          p_manage?: boolean
          p_professional_id: string
          p_unit_id: string
        }
        Returns: Json
      }
      atualizar_status_falta:
        | { Args: { p_paciente_id: string }; Returns: Json }
        | {
            Args: { p_paciente_id: string; p_profissional_id?: string }
            Returns: Json
          }
      auto_fix_invalid_treatment_sessions_batch: {
        Args: { p_after?: string; p_limit?: number }
        Returns: Json
      }
      bpa_profissionais_com_atendimento: {
        Args: { p_end: string; p_start: string; p_unidade_id?: string }
        Returns: {
          profissional_id: string
        }[]
      }
      can_manage_permission_unit: {
        Args: { p_unidade_id: string }
        Returns: boolean
      }
      can_manage_permission_user: {
        Args: { p_unidade_id: string; p_user_id: string }
        Returns: boolean
      }
      can_read_permission_profile: {
        Args: { p_perfil: string; p_unidade_id: string }
        Returns: boolean
      }
      can_read_permission_user: {
        Args: { p_unidade_id: string; p_user_id: string }
        Returns: boolean
      }
      cancel_external_appointment: {
        Args: { p_agendamento_id: string; p_motivo: string }
        Returns: Json
      }
      cancel_portal_appointment: {
        Args: { p_agendamento_id: string; p_motivo?: string }
        Returns: Json
      }
      careness_release_date: {
        Args: { p_date: string; p_unit: string; p_value: number }
        Returns: string
      }
      check_internal_slot_availability: {
        Args: {
          p_data: string
          p_exclude_agendamento_id?: string
          p_hora: string
          p_profissional_id: string
          p_unidade_id: string
        }
        Returns: Json
      }
      check_patient_profession_careness: {
        Args: {
          p_patient_id: string
          p_professional_id: string
          p_unit_id?: string
        }
        Returns: Json
      }
      check_slot_availability: {
        Args: {
          p_data: string
          p_hora: string
          p_profissional_id: string
          p_unidade_id: string
        }
        Returns: Json
      }
      clear_duplicate_treatment_session_date: {
        Args: {
          p_confirmed: boolean
          p_expected_date: string
          p_reason: string
          p_session_id: string
        }
        Returns: Json
      }
      complete_clinical_attendance: {
        Args: {
          p_agendamento_id: string
          p_duracao_minutos: number
          p_hora_fim: string
          p_profissional_id: string
          p_unidade_id: string
        }
        Returns: Json
      }
      concluir_atendimento_master: {
        Args: {
          p_agendamento_id: string
          p_cid: string
          p_hora_termino: string
          p_is_master?: boolean
          p_obs?: string
          p_procedimento: string
          p_user_id: string
          p_user_nome: string
        }
        Returns: Json
      }
      concluir_triagem_atendimento: {
        Args: {
          p_agendamento_id: string
          p_dados_triagem: Json
          p_encaminhar_enfermagem?: boolean
          p_tecnico_id: string
        }
        Returns: Json
      }
      confirm_profession_careness_mapping: {
        Args: { p_signature: string }
        Returns: Json
      }
      confirmar_chegada_atendimento: {
        Args: {
          p_agendamento_id: string
          p_hora_chegada: string
          p_paciente_id_esperado?: string
          p_reconciliar?: boolean
          p_unidade_id: string
          p_usuario_id: string
          p_usuario_nome: string
        }
        Returns: Json
      }
      create_external_appointment: {
        Args: {
          p_cota_id: string
          p_data: string
          p_hora: string
          p_paciente_id: string
        }
        Returns: Json
      }
      create_internal_appointment_with_override: {
        Args: { p_motivo_alteracao: string; p_payload: Json }
        Returns: Json
      }
      create_internal_appointment_with_policy_override: {
        Args: {
          p_bypass_careness: boolean
          p_capacity_override?: boolean
          p_override_reason: string
          p_payload: Json
        }
        Returns: Json
      }
      current_user_cbo_codigo: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      delete_treatment_cycle_with_appointments: {
        Args: { p_cycle_id: string; p_reason: string }
        Returns: Json
      }
      desbloquear_paciente_faltas: {
        Args: {
          p_paciente_id: string
          p_user_id?: string
          p_user_nome?: string
        }
        Returns: undefined
      }
      encerrar_escala_personalizada: {
        Args: { p_id: string; p_primeiro_dia_sem_escala: string }
        Returns: undefined
      }
      enqueue_whatsapp_message: {
        Args: {
          p_agendado_para?: string
          p_agendamento_id?: string
          p_evento: string
          p_paciente_id: string
          p_paciente_nome: string
          p_payload: Json
          p_priority?: number
          p_provider?: string
          p_telefone: string
          p_template_id: string
          p_unidade_id?: string
        }
        Returns: Json
      }
      external_create_patient: {
        Args: {
          p_cns?: string
          p_cpf?: string
          p_data_nascimento?: string
          p_email?: string
          p_endereco?: string
          p_municipio?: string
          p_nome: string
          p_nome_mae?: string
          p_telefone?: string
          p_unidade_id: string
        }
        Returns: Json
      }
      external_patient_receipt_details: {
        Args: { p_agendamento_id: string }
        Returns: Json
      }
      external_patient_search: {
        Args: { p_query: string; p_unidade_id: string }
        Returns: {
          can_edit: boolean
          cns: string
          cpf: string
          data_nascimento: string
          email: string
          endereco: string
          id: string
          municipio: string
          nome: string
          nome_mae: string
          telefone: string
        }[]
      }
      external_update_patient: {
        Args: {
          p_cns?: string
          p_cpf?: string
          p_data_nascimento?: string
          p_endereco?: string
          p_municipio?: string
          p_nome: string
          p_nome_mae?: string
          p_paciente_id: string
          p_telefone?: string
          p_unidade_id: string
        }
        Returns: Json
      }
      get_atendimentos_pendentes_master: {
        Args: { p_minutos?: number; p_unidade_id?: string }
        Returns: {
          data: string
          hora: string
          id: string
          iniciado_em: string
          minutos_aberto: number
          paciente_id: string
          paciente_nome: string
          profissional_id: string
          profissional_nome: string
          unidade_id: string
        }[]
      }
      get_atendimentos_pendentes_master_page: {
        Args: { p_pagina: number; p_periodo: string }
        Returns: Json
      }
      get_portal_patient_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_portal_queue_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_procedures_for_cid: {
        Args: { lim?: number; p_cid: string }
        Returns: Json
      }
      get_system_monitoring_usage: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_tables_info: {
        Args: Record<PropertyKey, never>
        Returns: {
          record_count: number
          table_name: string
        }[]
      }
      get_treatment_cycles_paginated: {
        Args: {
          p_only_own_professional?: boolean
          p_page?: number
          p_page_size?: number
          p_professional_id?: string
          p_search?: string
          p_status?: string
          p_unit_id?: string
        }
        Returns: Json
      }
      get_treatment_cycles_scoped: {
        Args: {
          p_integrity_only?: boolean
          p_only_own_professional?: boolean
          p_page?: number
          p_page_size?: number
          p_professional_id?: string
          p_search?: string
          p_status?: string
          p_unit_id?: string
        }
        Returns: Json
      }
      get_treatment_integrity_pending: {
        Args: { p_limit?: number; p_page?: number }
        Returns: Json
      }
      gravar_triagem_atendimento: {
        Args: {
          p_agendamento_id: string
          p_confirmar: boolean
          p_dados: Json
          p_enfermagem: boolean
          p_tecnico_id: string
        }
        Returns: Json
      }
      has_staff_role: { Args: { _role: string }; Returns: boolean }
      iniciar_atendimento: {
        Args: { p_agendamento_id: string; p_profissional_id: string }
        Returns: undefined
      }
      iniciar_triagem_atendimento: {
        Args: {
          p_agendamento_id: string
          p_paciente_id_esperado?: string
          p_tecnico_id: string
        }
        Returns: Json
      }
      is_date_blocked: {
        Args: {
          p_date: string
          p_profissional_id: string
          p_unidade_id: string
        }
        Returns: boolean
      }
      is_external_professional: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_global_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_master_for_careness: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_staff_member: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_whatsapp_24h_window_open: {
        Args: { p_phone: string }
        Returns: boolean
      }
      liberar_falta:
        | {
            Args: {
              p_agendamento_id?: string
              p_all?: boolean
              p_motivo?: string
              p_paciente_id: string
              p_session_id?: string
              p_user_id?: string
              p_user_nome?: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_agendamento_id?: string
              p_all?: boolean
              p_motivo?: string
              p_paciente_id: string
              p_profissional_id?: string
              p_session_id?: string
              p_user_id?: string
              p_user_nome?: string
            }
            Returns: Json
          }
      link_existing_treatment_session_appointment: {
        Args: {
          p_appointment_id: string
          p_cycle_id: string
          p_expected_session_date: string
          p_session_id: string
        }
        Returns: Json
      }
      link_treatment_session_checked: {
        Args: {
          p_appointment_id: string
          p_cycle_id: string
          p_expected_session_date: string
          p_reason: string
          p_session_id: string
        }
        Returns: Json
      }
      list_active_profession_careness: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      list_patient_profession_careness: {
        Args: { p_patient_id: string }
        Returns: Json
      }
      list_profession_careness_setup: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      listar_escalas_personalizadas: {
        Args: { p_fim: string; p_inicio: string }
        Returns: Json
      }
      manage_external_quota: {
        Args: {
          p_action: string
          p_motivo_alteracao?: string
          p_payload: Json
          p_quota_id: string
        }
        Returns: Json
      }
      manage_external_quotas: { Args: { p_payloads: Json }; Returns: Json }
      normalize_profession: { Args: { p_value: string }; Returns: string }
      preview_profession_careness_retroactive: {
        Args: {
          p_duration_unit: string
          p_duration_value: number
          p_profession_key: string
        }
        Returns: Json
      }
      profession_careness_catalog: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      profession_careness_mapping_is_current: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      reavaliar_todos_status_falta: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      recover_missing_treatment_appointments: {
        Args: { p_cycle_id: string }
        Returns: Json
      }
      refresh_paciente_profissional_status: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      register_treatment_discharge: {
        Args: {
          p_cycle_id: string
          p_escopo?: string
          p_final_notes?: string
          p_reason: string
          p_tipo_alta: Database["public"]["Enums"]["tipo_alta"]
        }
        Returns: Json
      }
      register_whatsapp_inbound: {
        Args: {
          p_body: string
          p_phone: string
          p_provider?: string
          p_provider_message_id?: string
          p_raw?: Json
        }
        Returns: Json
      }
      regularizar_atendimentos_anteriores_master: {
        Args: {
          p_data_referencia: string
          p_justificativa: string
          p_total_confirmado: number
        }
        Returns: number
      }
      release_profession_careness_for_medical_referral: {
        Args: {
          p_patient_id: string
          p_source?: string
          p_source_id?: string
          p_specialty: string
        }
        Returns: Json
      }
      release_treatment_session_for_booking: {
        Args: {
          p_expected_appointment_id: string
          p_expected_date: string
          p_session_id: string
        }
        Returns: Json
      }
      remover_escala_personalizada: {
        Args: { p_id: string }
        Returns: undefined
      }
      reschedule_treatment_session: {
        Args: {
          p_check_patient_conflict?: boolean
          p_cycle_id: string
          p_expected_appointment_id: string
          p_expected_session_date: string
          p_new_date: string
          p_new_time?: string
          p_session_id: string
        }
        Returns: Json
      }
      reschedule_treatment_session_checked: {
        Args: {
          p_check_patient_conflict: boolean
          p_cycle_id: string
          p_expected_appointment_id: string
          p_expected_session_date: string
          p_manual_capacity: boolean
          p_new_date: string
          p_new_time: string
          p_reason: string
          p_session_id: string
        }
        Returns: Json
      }
      reschedule_treatment_session_manual_capacity: {
        Args: {
          p_check_patient_conflict: boolean
          p_cycle_id: string
          p_expected_appointment_id: string
          p_expected_session_date: string
          p_new_date: string
          p_new_time: string
          p_session_id: string
        }
        Returns: Json
      }
      reschedule_treatment_session_with_room: {
        Args: {
          p_check_patient_conflict: boolean
          p_cycle_id: string
          p_expected_appointment_id: string
          p_expected_session_date: string
          p_manual_capacity: boolean
          p_new_date: string
          p_new_room_id: string
          p_new_time: string
          p_reason: string
          p_session_id: string
        }
        Returns: Json
      }
      resetar_faltas_paciente: {
        Args: { p_paciente_id: string }
        Returns: undefined
      }
      resolve_form_template: {
        Args: {
          p_form_slug: string
          p_profissional_id?: string
          p_unidade_id?: string
        }
        Returns: Json
      }
      restore_missing_treatment_session: {
        Args: {
          p_confirmed: boolean
          p_cycle_id: string
          p_date: string
          p_reason: string
          p_session_number: number
        }
        Returns: Json
      }
      revert_completed_treatment_session: {
        Args: { p_justificativa: string; p_session_id: string }
        Returns: Json
      }
      review_treatment_session_date: {
        Args: {
          p_date: string
          p_expected_date: string
          p_reason: string
          p_session_id: string
        }
        Returns: Json
      }
      salvar_escala_informativa: {
        Args: {
          p_data: string
          p_fim: string
          p_inicio: string
          p_origem?: string
          p_profissional: string
          p_sala: string
          p_semanal: boolean
          p_unidade: string
        }
        Returns: undefined
      }
      salvar_escalas_personalizadas: {
        Args: {
          p_datas: string[]
          p_duracao: number
          p_inicio: string
          p_local: string
          p_origem: string
          p_profissional: string
          p_semanal: boolean
          p_setor: string
          p_unidade: string
        }
        Returns: number
      }
      salvar_estrutura_unidade: {
        Args: {
          p_action: string
          p_data: Json
          p_expected: Json
          p_id: string
          p_unit: string
        }
        Returns: string
      }
      salvar_rascunho_triagem_atendimento: {
        Args: {
          p_agendamento_id: string
          p_dados_triagem: Json
          p_tecnico_id: string
        }
        Returns: Json
      }
      save_availability_group: {
        Args: {
          p_data_fim: string
          p_data_inicio: string
          p_previous_ids: string[]
          p_profissional_id: string
          p_slots: Json
          p_unidade_id: string
        }
        Returns: number
      }
      save_document_template: {
        Args: {
          p_ativo?: boolean
          p_blocos_clinicos?: Json
          p_conteudo?: string
          p_nome?: string
          p_perfis_permitidos?: string[]
          p_template_id?: string
          p_tipo?: string
          p_tipo_modelo?: string
          p_unidade_id?: string
          p_versoes?: Json
        }
        Returns: {
          ativo: boolean
          blocos_clinicos: NonNullable<Json>
          conteudo: string
          created_at: string
          criado_por: string
          criado_por_nome: string
          id: string
          nome: string
          perfis_permitidos: string[]
          tipo: string
          tipo_modelo: string
          unidade_id: string | null
          updated_at: string
          versoes: NonNullable<Json>
        }
        SetofOptions: {
          from: "*"
          to: "document_templates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_profession_careness_rule: {
        Args: {
          p_apply_retroactive?: boolean
          p_duration_unit: string
          p_duration_value: number
          p_enabled: boolean
          p_profession_key: string
          p_profession_name: string
          p_scope: string
        }
        Returns: Json
      }
      save_treatment_cycle_plan: {
        Args: {
          p_cycle: Json
          p_dates: string[]
          p_expected_total: number
          p_reason: string
        }
        Returns: Json
      }
      schedule_treatment_session: {
        Args: {
          p_appointment: Json
          p_check_patient_conflict: boolean
          p_cycle_id: string
          p_expected_session_date: string
          p_session_id: string
        }
        Returns: Json
      }
      schedule_treatment_session_batch: {
        Args: {
          p_appointment: Json
          p_check_patient_conflict: boolean
          p_cycle_id: string
          p_expected_session_date: string
          p_session_id: string
        }
        Returns: Json
      }
      schedule_treatment_session_checked: {
        Args: {
          p_appointment: Json
          p_check_patient_conflict: boolean
          p_cycle_id: string
          p_expected_session_date: string
          p_manual_capacity: boolean
          p_reason: string
          p_session_id: string
        }
        Returns: Json
      }
      schedule_treatment_session_manual_capacity: {
        Args: {
          p_appointment: Json
          p_check_patient_conflict: boolean
          p_cycle_id: string
          p_expected_session_date: string
          p_session_id: string
        }
        Returns: Json
      }
      search_patients: {
        Args: { p_limit?: number; p_search: string; p_unit_id?: string }
        Returns: {
          auth_user_id: string | null
          bairro: string | null
          cep: string | null
          cid: string
          cns: string
          complemento: string | null
          comportamento: string
          comunicacao: string
          cpf: string
          cpf_responsavel: string
          criado_em: string | null
          custom_data: NonNullable<Json>
          data_encaminhamento: string
          data_marcacao_excecao: string | null
          data_nascimento: string
          descricao_clinica: string
          diagnostico_resumido: string
          documento_url: string
          email: string
          endereco: string
          equipamentos: string[]
          especialidade_destino: string
          faltas_consecutivas: number
          id: string
          is_autista: boolean
          is_gestante: boolean
          is_pne: boolean
          is_tfd: boolean
          justificativa: string
          logradouro: string | null
          marcado_por: string | null
          menor_idade: boolean
          mobilidade: string
          motivo_excecao_bloqueio: string | null
          municipio: string
          nacionalidade: string | null
          naturalidade: string
          naturalidade_uf: string
          nome: string
          nome_mae: string
          nome_responsavel: string
          numero: string | null
          observacao_equipamentos: string
          observacao_tfd_ordem_judicial: string | null
          observacoes: string
          outro_servico_sus: boolean
          possui_ordem_judicial: boolean
          profissional_solicitante: string
          raca_cor: string | null
          sexo: string | null
          situacao_rua: boolean | null
          status_falta: string
          telefone: string
          telefone_secundario: string | null
          tipo_condicao: string
          tipo_dispositivo: string
          tipo_encaminhamento: string
          tipo_logradouro: string | null
          total_faltas: number
          transporte: string
          turno_preferido: string
          ubs_origem: string
          uf: string | null
          unidade_id: string
          usa_dispositivo: boolean
          usa_equipamentos: boolean
          whatsapp_consent_proof: Json | null
          whatsapp_has_prior_interaction: boolean | null
          whatsapp_opt_in_marketing: boolean | null
          whatsapp_opt_in_waiting_list: boolean | null
        }[]
        SetofOptions: {
          from: "*"
          to: "pacientes"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      search_sigtap_and_cid: {
        Args: { lim?: number; q: string }
        Returns: Json
      }
      set_excecao_bloqueio: {
        Args: {
          p_is_tfd: boolean
          p_motivo?: string
          p_observacao?: string
          p_ordem_judicial: boolean
          p_paciente_id: string
          p_user_id?: string
          p_user_nome?: string
        }
        Returns: Json
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      start_clinical_attendance: {
        Args: {
          p_agendamento_id: string
          p_patient_id: string
          p_room_id?: string
        }
        Returns: Json
      }
      team_evaluation_command: {
        Args: { p_action: string; p_payload: Json }
        Returns: Json
      }
      treatment_cycle_integrity_issues: {
        Args: { p_cycle_id: string }
        Returns: string[]
      }
      treatment_manual_capacity_override_matches: {
        Args: {
          p_appointment_id: string
          p_origin: string
          p_patient_id: string
          p_professional_id: string
          p_type: string
          p_unit_id: string
        }
        Returns: boolean
      }
      unaccent: { Args: { "": string }; Returns: string }
      unschedule_treatment_session: {
        Args: {
          p_cycle_id: string
          p_expected_appointment_id: string
          p_expected_session_date: string
          p_session_id: string
        }
        Returns: Json
      }
      update_agenda_treatment_appointment: {
        Args: { p_expected?: Json; p_id: string; p_patch: Json }
        Returns: Json
      }
      validar_sinais_triagem: { Args: { p_data: Json }; Returns: Json }
    }
    Enums: {
      tipo_alta: "conclusao" | "outro"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      tipo_alta: ["conclusao", "outro"],
    },
  },
} as const
