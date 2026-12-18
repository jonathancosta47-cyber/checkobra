export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      assinaturas: {
        Row: {
          ciclo: string;
          created_at: string;
          empresa_id: string;
          fim_teste: string | null;
          gateway: string;
          id: string;
          id_assinatura_gateway: string;
          id_cliente_gateway: string;
          inicio: string;
          observacoes: string;
          plano_id: string;
          status: string;
          updated_at: string;
          vence_em: string | null;
        };
        ComputedFields: never;
        Insert: {
          ciclo?: string;
          created_at?: string;
          empresa_id: string;
          fim_teste?: string | null;
          gateway?: string;
          id?: string;
          id_assinatura_gateway?: string;
          id_cliente_gateway?: string;
          inicio?: string;
          observacoes?: string;
          plano_id: string;
          status?: string;
          updated_at?: string;
          vence_em?: string | null;
        };
        Update: {
          ciclo?: string;
          created_at?: string;
          empresa_id?: string;
          fim_teste?: string | null;
          gateway?: string;
          id?: string;
          id_assinatura_gateway?: string;
          id_cliente_gateway?: string;
          inicio?: string;
          observacoes?: string;
          plano_id?: string;
          status?: string;
          updated_at?: string;
          vence_em?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "assinaturas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: true;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "assinaturas_plano_id_fkey";
            columns: ["plano_id"];
            isOneToOne: false;
            referencedRelation: "planos";
            referencedColumns: ["id"];
          },
        ];
      };
      at_chamados: {
        Row: {
          aberto_em: string;
          abertura_assinatura: string | null;
          abertura_nome: string;
          aceite_assinatura: string | null;
          aceite_em: string | null;
          aceite_nome: string;
          canal: string;
          causa: string | null;
          checklist: NonNullable<Json>;
          codigo_sequencia: string;
          concluido_em: string | null;
          created_at: string;
          criado_por: string | null;
          dados_legado: Json | null;
          data_entrega_origem: string | null;
          data_entrega_unidade: string | null;
          descricao: string;
          empreendimento_id: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          encerrado_em: string | null;
          execucao_inicio: string | null;
          execucao_por: string | null;
          fvs_verificacao_id: string | null;
          garantia: string;
          garantia_ate: string | null;
          garantia_prazo_anos: number | null;
          id: string;
          justificativa: string;
          local_id: string;
          numero: number;
          origem_os_id: string | null;
          parecer: string | null;
          parecer_texto: string;
          prioridade: string;
          responsavel_id: string | null;
          responsavel_nome: string;
          sistema_id: string | null;
          sistema_nome: string;
          solicitante_documento: string;
          solicitante_email: string;
          solicitante_nome: string;
          solicitante_relacao: string;
          solicitante_telefone: string;
          solucao: string;
          status: string;
          tecnico_assinatura: string | null;
          tecnico_nome: string;
          token_publico: string;
          triagem_em: string | null;
          updated_at: string;
          visita_agendada_para: string | null;
          vistoriado_em: string | null;
        };
        ComputedFields: never;
        Insert: {
          aberto_em?: string;
          abertura_assinatura?: string | null;
          abertura_nome?: string;
          aceite_assinatura?: string | null;
          aceite_em?: string | null;
          aceite_nome?: string;
          canal?: string;
          causa?: string | null;
          checklist?: NonNullable<Json>;
          codigo_sequencia?: string;
          concluido_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          dados_legado?: Json | null;
          data_entrega_origem?: string | null;
          data_entrega_unidade?: string | null;
          descricao?: string;
          empreendimento_id: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          encerrado_em?: string | null;
          execucao_inicio?: string | null;
          execucao_por?: string | null;
          fvs_verificacao_id?: string | null;
          garantia?: string;
          garantia_ate?: string | null;
          garantia_prazo_anos?: number | null;
          id?: string;
          justificativa?: string;
          local_id: string;
          numero?: number;
          origem_os_id?: string | null;
          parecer?: string | null;
          parecer_texto?: string;
          prioridade?: string;
          responsavel_id?: string | null;
          responsavel_nome?: string;
          sistema_id?: string | null;
          sistema_nome?: string;
          solicitante_documento?: string;
          solicitante_email?: string;
          solicitante_nome?: string;
          solicitante_relacao?: string;
          solicitante_telefone?: string;
          solucao?: string;
          status?: string;
          tecnico_assinatura?: string | null;
          tecnico_nome?: string;
          token_publico?: string;
          triagem_em?: string | null;
          updated_at?: string;
          visita_agendada_para?: string | null;
          vistoriado_em?: string | null;
        };
        Update: {
          aberto_em?: string;
          abertura_assinatura?: string | null;
          abertura_nome?: string;
          aceite_assinatura?: string | null;
          aceite_em?: string | null;
          aceite_nome?: string;
          canal?: string;
          causa?: string | null;
          checklist?: NonNullable<Json>;
          codigo_sequencia?: string;
          concluido_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          dados_legado?: Json | null;
          data_entrega_origem?: string | null;
          data_entrega_unidade?: string | null;
          descricao?: string;
          empreendimento_id?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          encerrado_em?: string | null;
          execucao_inicio?: string | null;
          execucao_por?: string | null;
          fvs_verificacao_id?: string | null;
          garantia?: string;
          garantia_ate?: string | null;
          garantia_prazo_anos?: number | null;
          id?: string;
          justificativa?: string;
          local_id?: string;
          numero?: number;
          origem_os_id?: string | null;
          parecer?: string | null;
          parecer_texto?: string;
          prioridade?: string;
          responsavel_id?: string | null;
          responsavel_nome?: string;
          sistema_id?: string | null;
          sistema_nome?: string;
          solicitante_documento?: string;
          solicitante_email?: string;
          solicitante_nome?: string;
          solicitante_relacao?: string;
          solicitante_telefone?: string;
          solucao?: string;
          status?: string;
          tecnico_assinatura?: string | null;
          tecnico_nome?: string;
          token_publico?: string;
          triagem_em?: string | null;
          updated_at?: string;
          visita_agendada_para?: string | null;
          vistoriado_em?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "at_chamados_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "at_chamados_empresa_id_empreendimento_id_local_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "local_id"];
            isOneToOne: false;
            referencedRelation: "locais";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "at_chamados_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "at_chamados_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "at_chamados_empresa_id_sistema_id_fkey";
            columns: ["empresa_id", "sistema_id"];
            isOneToOne: false;
            referencedRelation: "at_sistemas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "at_chamados_fvs_verificacao_id_fkey";
            columns: ["fvs_verificacao_id"];
            isOneToOne: false;
            referencedRelation: "inspecoes";
            referencedColumns: ["id"];
          },
        ];
      };
      at_cobrancas: {
        Row: {
          aprovada_em: string | null;
          aprovada_por: string | null;
          chamado_id: string;
          contrato_id: string;
          created_at: string;
          criado_por: string | null;
          descricao: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          medicao_id: string | null;
          status: string;
          updated_at: string;
          valor: number;
        };
        ComputedFields: never;
        Insert: {
          aprovada_em?: string | null;
          aprovada_por?: string | null;
          chamado_id: string;
          contrato_id: string;
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          medicao_id?: string | null;
          status?: string;
          updated_at?: string;
          valor: number;
        };
        Update: {
          aprovada_em?: string | null;
          aprovada_por?: string | null;
          chamado_id?: string;
          contrato_id?: string;
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          medicao_id?: string | null;
          status?: string;
          updated_at?: string;
          valor?: number;
        };
        Relationships: [
          {
            foreignKeyName: "at_cobrancas_empresa_id_chamado_id_fkey";
            columns: ["empresa_id", "chamado_id"];
            isOneToOne: false;
            referencedRelation: "at_chamados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "at_cobrancas_empresa_id_contrato_id_fkey";
            columns: ["empresa_id", "contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "at_cobrancas_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "at_cobrancas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "at_cobrancas_empresa_id_medicao_id_fkey";
            columns: ["empresa_id", "medicao_id"];
            isOneToOne: false;
            referencedRelation: "medicoes";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      at_custos: {
        Row: {
          chamado_id: string;
          empreiteiro: number;
          empresa_id: string;
          mao_de_obra: number;
          materiais: NonNullable<Json>;
          material: number;
          observacao: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          chamado_id: string;
          empreiteiro?: number;
          empresa_id?: string;
          mao_de_obra?: number;
          materiais?: NonNullable<Json>;
          material?: number;
          observacao?: string;
          updated_at?: string;
        };
        Update: {
          chamado_id?: string;
          empreiteiro?: number;
          empresa_id?: string;
          mao_de_obra?: number;
          materiais?: NonNullable<Json>;
          material?: number;
          observacao?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "at_custos_empresa_id_chamado_id_fkey";
            columns: ["empresa_id", "chamado_id"];
            isOneToOne: false;
            referencedRelation: "at_chamados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "at_custos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      at_eventos: {
        Row: {
          autor_id: string | null;
          chamado_id: string;
          comentario: string;
          created_at: string;
          empresa_id: string;
          id: string;
          publico: boolean;
          status_de: string | null;
          status_para: string | null;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          autor_id?: string | null;
          chamado_id: string;
          comentario?: string;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          publico?: boolean;
          status_de?: string | null;
          status_para?: string | null;
          tipo?: string;
        };
        Update: {
          autor_id?: string | null;
          chamado_id?: string;
          comentario?: string;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          publico?: boolean;
          status_de?: string | null;
          status_para?: string | null;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "at_eventos_empresa_id_chamado_id_fkey";
            columns: ["empresa_id", "chamado_id"];
            isOneToOne: false;
            referencedRelation: "at_chamados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "at_eventos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      at_feriados: {
        Row: {
          data: string;
          empresa_id: string;
          nome: string;
        };
        ComputedFields: never;
        Insert: {
          data: string;
          empresa_id?: string;
          nome: string;
        };
        Update: {
          data?: string;
          empresa_id?: string;
          nome?: string;
        };
        Relationships: [
          {
            foreignKeyName: "at_feriados_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      at_fotos: {
        Row: {
          caminho: string;
          chamado_id: string;
          created_at: string;
          empresa_id: string;
          enviado_por: string | null;
          evento_id: string | null;
          fase: string;
          id: string;
          legenda: string;
        };
        ComputedFields: never;
        Insert: {
          caminho: string;
          chamado_id: string;
          created_at?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          evento_id?: string | null;
          fase?: string;
          id?: string;
          legenda?: string;
        };
        Update: {
          caminho?: string;
          chamado_id?: string;
          created_at?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          evento_id?: string | null;
          fase?: string;
          id?: string;
          legenda?: string;
        };
        Relationships: [
          {
            foreignKeyName: "at_fotos_empresa_id_chamado_id_fkey";
            columns: ["empresa_id", "chamado_id"];
            isOneToOne: false;
            referencedRelation: "at_chamados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "at_fotos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "at_fotos_evento_id_fkey";
            columns: ["evento_id"];
            isOneToOne: false;
            referencedRelation: "at_eventos";
            referencedColumns: ["id"];
          },
        ];
      };
      at_prazos_empreendimento: {
        Row: {
          empreendimento_id: string;
          empresa_id: string;
          prazo_anos: number;
          sistema_id: string;
        };
        ComputedFields: never;
        Insert: {
          empreendimento_id: string;
          empresa_id?: string;
          prazo_anos: number;
          sistema_id: string;
        };
        Update: {
          empreendimento_id?: string;
          empresa_id?: string;
          prazo_anos?: number;
          sistema_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "at_prazos_empreendimento_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "at_prazos_empreendimento_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "at_prazos_empreendimento_empresa_id_sistema_id_fkey";
            columns: ["empresa_id", "sistema_id"];
            isOneToOne: false;
            referencedRelation: "at_sistemas";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      at_sistemas: {
        Row: {
          ativo: boolean;
          codigos_sequencia: string[];
          created_at: string;
          empresa_id: string;
          id: string;
          nome: string;
          ordem: number;
          prazo_anos: number;
          revisado: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          codigos_sequencia?: string[];
          created_at?: string;
          empresa_id?: string;
          id?: string;
          nome: string;
          ordem?: number;
          prazo_anos: number;
          revisado?: boolean;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          codigos_sequencia?: string[];
          created_at?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
          ordem?: number;
          prazo_anos?: number;
          revisado?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "at_sistemas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      at_sla: {
        Row: {
          atendimento_unidade: string;
          atendimento_valor: number;
          empresa_id: string;
          prioridade: string;
          solucao_unidade: string;
          solucao_valor: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          atendimento_unidade: string;
          atendimento_valor: number;
          empresa_id?: string;
          prioridade: string;
          solucao_unidade: string;
          solucao_valor: number;
          updated_at?: string;
        };
        Update: {
          atendimento_unidade?: string;
          atendimento_valor?: number;
          empresa_id?: string;
          prioridade?: string;
          solucao_unidade?: string;
          solucao_valor?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "at_sla_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      bim_mapa_categorias: {
        Row: {
          atividade_codigo: string;
          categoria_ifc: string;
          empresa_id: string;
          id: string;
          ordem: number;
          palavras: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          atividade_codigo: string;
          categoria_ifc: string;
          empresa_id?: string;
          id?: string;
          ordem?: number;
          palavras?: string;
          updated_at?: string;
        };
        Update: {
          atividade_codigo?: string;
          categoria_ifc?: string;
          empresa_id?: string;
          id?: string;
          ordem?: number;
          palavras?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bim_mapa_categorias_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      bim_modelos: {
        Row: {
          arquivo_frag_path: string | null;
          arquivo_ifc_path: string | null;
          created_at: string;
          disciplina: string;
          empreendimento_id: string;
          empresa_id: string;
          enviado_por: string | null;
          grupo_id: string;
          id: string;
          mensagem_erro: string;
          nome: string;
          revisao: string;
          schema_ifc: string | null;
          status: string;
          tamanho: number;
          tamanho_frag: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          arquivo_frag_path?: string | null;
          arquivo_ifc_path?: string | null;
          created_at?: string;
          disciplina?: string;
          empreendimento_id: string;
          empresa_id?: string;
          enviado_por?: string | null;
          grupo_id: string;
          id?: string;
          mensagem_erro?: string;
          nome: string;
          revisao?: string;
          schema_ifc?: string | null;
          status?: string;
          tamanho?: number;
          tamanho_frag?: number | null;
          updated_at?: string;
        };
        Update: {
          arquivo_frag_path?: string | null;
          arquivo_ifc_path?: string | null;
          created_at?: string;
          disciplina?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          grupo_id?: string;
          id?: string;
          mensagem_erro?: string;
          nome?: string;
          revisao?: string;
          schema_ifc?: string | null;
          status?: string;
          tamanho?: number;
          tamanho_frag?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bim_modelos_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "bim_modelos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      bim_pavimentos: {
        Row: {
          elevacao: number | null;
          empresa_id: string;
          global_id: string;
          id: string;
          local_id: string | null;
          modelo_id: string;
          nome_ifc: string;
          storey_local_id: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          elevacao?: number | null;
          empresa_id?: string;
          global_id?: string;
          id?: string;
          local_id?: string | null;
          modelo_id: string;
          nome_ifc?: string;
          storey_local_id: number;
          updated_at?: string;
        };
        Update: {
          elevacao?: number | null;
          empresa_id?: string;
          global_id?: string;
          id?: string;
          local_id?: string | null;
          modelo_id?: string;
          nome_ifc?: string;
          storey_local_id?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bim_pavimentos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bim_pavimentos_empresa_id_modelo_id_fkey";
            columns: ["empresa_id", "modelo_id"];
            isOneToOne: false;
            referencedRelation: "bim_modelos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "bim_pavimentos_local_id_fkey";
            columns: ["local_id"];
            isOneToOne: false;
            referencedRelation: "locais";
            referencedColumns: ["id"];
          },
        ];
      };
      bim_vinculos: {
        Row: {
          created_at: string;
          criado_por: string | null;
          empresa_id: string;
          global_id: string;
          id: string;
          modelo_id: string;
          ref_id: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          global_id: string;
          id?: string;
          modelo_id: string;
          ref_id: string;
          tipo: string;
        };
        Update: {
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          global_id?: string;
          id?: string;
          modelo_id?: string;
          ref_id?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bim_vinculos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bim_vinculos_empresa_id_modelo_id_fkey";
            columns: ["empresa_id", "modelo_id"];
            isOneToOne: false;
            referencedRelation: "bim_modelos";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      clima_cache: {
        Row: {
          chave: string;
          dados: NonNullable<Json>;
          data: string | null;
          empreendimento_id: string;
          empresa_id: string;
          latitude: number;
          longitude: number;
          obtido_em: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          chave: string;
          dados: NonNullable<Json>;
          data?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          latitude: number;
          longitude: number;
          obtido_em?: string;
          tipo: string;
        };
        Update: {
          chave?: string;
          dados?: NonNullable<Json>;
          data?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          latitude?: number;
          longitude?: number;
          obtido_em?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clima_cache_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "clima_cache_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      composicao_itens_empresa: {
        Row: {
          coeficiente: number;
          composicao_id: string;
          empresa_id: string;
          id: string;
          ordem: number;
          origem: string;
          proprio_id: string | null;
          sinapi_codigo: string;
        };
        ComputedFields: never;
        Insert: {
          coeficiente: number;
          composicao_id: string;
          empresa_id?: string;
          id?: string;
          ordem?: number;
          origem: string;
          proprio_id?: string | null;
          sinapi_codigo?: string;
        };
        Update: {
          coeficiente?: number;
          composicao_id?: string;
          empresa_id?: string;
          id?: string;
          ordem?: number;
          origem?: string;
          proprio_id?: string | null;
          sinapi_codigo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "composicao_itens_empresa_empresa_id_composicao_id_fkey";
            columns: ["empresa_id", "composicao_id"];
            isOneToOne: false;
            referencedRelation: "insumos_empresa";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "composicao_itens_empresa_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "composicao_itens_empresa_empresa_id_proprio_id_fkey";
            columns: ["empresa_id", "proprio_id"];
            isOneToOne: false;
            referencedRelation: "insumos_empresa";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      contrato_aditivo_itens: {
        Row: {
          aditivo_id: string;
          empresa_id: string;
          id: string;
          orcamento_item_id: string;
          preco_anterior: number | null;
          preco_novo: number;
          quantidade_anterior: number | null;
          quantidade_nova: number;
        };
        ComputedFields: never;
        Insert: {
          aditivo_id: string;
          empresa_id?: string;
          id?: string;
          orcamento_item_id: string;
          preco_anterior?: number | null;
          preco_novo: number;
          quantidade_anterior?: number | null;
          quantidade_nova: number;
        };
        Update: {
          aditivo_id?: string;
          empresa_id?: string;
          id?: string;
          orcamento_item_id?: string;
          preco_anterior?: number | null;
          preco_novo?: number;
          quantidade_anterior?: number | null;
          quantidade_nova?: number;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_aditivo_itens_empresa_id_aditivo_id_fkey";
            columns: ["empresa_id", "aditivo_id"];
            isOneToOne: false;
            referencedRelation: "contrato_aditivos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "contrato_aditivo_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_aditivo_itens_orcamento_item_id_fkey";
            columns: ["orcamento_item_id"];
            isOneToOne: false;
            referencedRelation: "orcamento_itens";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato_aditivos: {
        Row: {
          aplicado_em: string | null;
          aplicado_por: string | null;
          contrato_id: string;
          created_at: string;
          criado_por: string | null;
          data: string;
          empresa_id: string;
          id: string;
          motivo: string;
          novo_termino: string | null;
          numero: number;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          aplicado_em?: string | null;
          aplicado_por?: string | null;
          contrato_id: string;
          created_at?: string;
          criado_por?: string | null;
          data?: string;
          empresa_id?: string;
          id?: string;
          motivo: string;
          novo_termino?: string | null;
          numero: number;
          status?: string;
        };
        Update: {
          aplicado_em?: string | null;
          aplicado_por?: string | null;
          contrato_id?: string;
          created_at?: string;
          criado_por?: string | null;
          data?: string;
          empresa_id?: string;
          id?: string;
          motivo?: string;
          novo_termino?: string | null;
          numero?: number;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_aditivos_empresa_id_contrato_id_fkey";
            columns: ["empresa_id", "contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "contrato_aditivos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato_itens: {
        Row: {
          contrato_id: string;
          created_at: string;
          empresa_id: string;
          id: string;
          orcamento_item_id: string;
          preco_unitario: number;
          quantidade: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          contrato_id: string;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          orcamento_item_id: string;
          preco_unitario: number;
          quantidade: number;
          updated_at?: string;
        };
        Update: {
          contrato_id?: string;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          orcamento_item_id?: string;
          preco_unitario?: number;
          quantidade?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_itens_empresa_id_contrato_id_fkey";
            columns: ["empresa_id", "contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "contrato_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_itens_orcamento_item_id_fkey";
            columns: ["orcamento_item_id"];
            isOneToOne: false;
            referencedRelation: "orcamento_itens";
            referencedColumns: ["id"];
          },
        ];
      };
      contratos: {
        Row: {
          ativado_em: string | null;
          created_at: string;
          criado_por: string | null;
          empreendimento_id: string;
          empreiteiro_id: string;
          empresa_id: string;
          id: string;
          inicio: string | null;
          numero: string;
          objeto: string;
          observacoes: string;
          orcamento_id: string;
          retencao_percentual: number;
          status: string;
          sup_pedido_id: string | null;
          termino: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativado_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id: string;
          empreiteiro_id: string;
          empresa_id?: string;
          id?: string;
          inicio?: string | null;
          numero: string;
          objeto: string;
          observacoes?: string;
          orcamento_id: string;
          retencao_percentual?: number;
          status?: string;
          sup_pedido_id?: string | null;
          termino?: string | null;
          updated_at?: string;
        };
        Update: {
          ativado_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id?: string;
          empreiteiro_id?: string;
          empresa_id?: string;
          id?: string;
          inicio?: string | null;
          numero?: string;
          objeto?: string;
          observacoes?: string;
          orcamento_id?: string;
          retencao_percentual?: number;
          status?: string;
          sup_pedido_id?: string | null;
          termino?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contratos_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "contratos_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "contratos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contratos_empresa_id_orcamento_id_fkey";
            columns: ["empresa_id", "orcamento_id"];
            isOneToOne: false;
            referencedRelation: "orcamentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "contratos_sup_pedido_id_fkey";
            columns: ["sup_pedido_id"];
            isOneToOne: false;
            referencedRelation: "sup_pedidos";
            referencedColumns: ["id"];
          },
        ];
      };
      convites: {
        Row: {
          aceito_em: string | null;
          created_at: string;
          criado_por: string | null;
          email: string;
          empresa_id: string;
          id: string;
          papel: Database["public"]["Enums"]["papel_usuario"];
        };
        ComputedFields: never;
        Insert: {
          aceito_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          email: string;
          empresa_id?: string;
          id?: string;
          papel?: Database["public"]["Enums"]["papel_usuario"];
        };
        Update: {
          aceito_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          email?: string;
          empresa_id?: string;
          id?: string;
          papel?: Database["public"]["Enums"]["papel_usuario"];
        };
        Relationships: [
          {
            foreignKeyName: "convites_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      delivery_inspections: {
        Row: {
          created_at: string;
          data: NonNullable<Json>;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          local_id: string | null;
          owner_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          data: NonNullable<Json>;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          local_id?: string | null;
          owner_id?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          data?: NonNullable<Json>;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          local_id?: string | null;
          owner_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_inspections_empreendimento_fk";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "delivery_inspections_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "delivery_inspections_local_fk";
            columns: ["empresa_id", "empreendimento_id", "local_id"];
            isOneToOne: false;
            referencedRelation: "locais";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
        ];
      };
      empreendimento_membros: {
        Row: {
          created_at: string;
          empreendimento_id: string;
          empresa_id: string;
          liberado_por: string | null;
          perfil_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          empreendimento_id: string;
          empresa_id?: string;
          liberado_por?: string | null;
          perfil_id: string;
        };
        Update: {
          created_at?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          liberado_por?: string | null;
          perfil_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "empreendimento_membros_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "empreendimento_membros_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "empreendimento_membros_empresa_id_perfil_id_fkey";
            columns: ["empresa_id", "perfil_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      empreendimentos: {
        Row: {
          area_construida: number | null;
          cidade: string;
          created_at: string;
          empresa_id: string;
          endereco: string;
          entrega_areas_comuns: string | null;
          foto_path: string | null;
          id: string;
          latitude: number | null;
          longitude: number | null;
          nome: string;
          status: Database["public"]["Enums"]["status_obra"];
          uf: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          area_construida?: number | null;
          cidade?: string;
          created_at?: string;
          empresa_id?: string;
          endereco?: string;
          entrega_areas_comuns?: string | null;
          foto_path?: string | null;
          id?: string;
          latitude?: number | null;
          longitude?: number | null;
          nome: string;
          status?: Database["public"]["Enums"]["status_obra"];
          uf?: string;
          updated_at?: string;
        };
        Update: {
          area_construida?: number | null;
          cidade?: string;
          created_at?: string;
          empresa_id?: string;
          endereco?: string;
          entrega_areas_comuns?: string | null;
          foto_path?: string | null;
          id?: string;
          latitude?: number | null;
          longitude?: number | null;
          nome?: string;
          status?: Database["public"]["Enums"]["status_obra"];
          uf?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "obras_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      empreiteiros: {
        Row: {
          ativo: boolean;
          cnpj: string | null;
          contato_nome: string;
          created_at: string;
          email: string;
          empresa_id: string;
          id: string;
          nome: string;
          servicos: string[];
          telefone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          cnpj?: string | null;
          contato_nome?: string;
          created_at?: string;
          email?: string;
          empresa_id?: string;
          id?: string;
          nome: string;
          servicos?: string[];
          telefone?: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          cnpj?: string | null;
          contato_nome?: string;
          created_at?: string;
          email?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
          servicos?: string[];
          telefone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "empreiteiros_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      empresa_limites: {
        Row: {
          armazenamento_gb: number | null;
          empresa_id: string;
          max_empreendimentos: number | null;
          max_modelos_bim: number | null;
          max_usuarios: number | null;
          motivo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          armazenamento_gb?: number | null;
          empresa_id: string;
          max_empreendimentos?: number | null;
          max_modelos_bim?: number | null;
          max_usuarios?: number | null;
          motivo?: string;
          updated_at?: string;
        };
        Update: {
          armazenamento_gb?: number | null;
          empresa_id?: string;
          max_empreendimentos?: number | null;
          max_modelos_bim?: number | null;
          max_usuarios?: number | null;
          motivo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "empresa_limites_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: true;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      empresa_modulos: {
        Row: {
          created_at: string;
          empresa_id: string;
          id: string;
          liberado: boolean;
          modulo_chave: string;
          motivo: string;
          valido_ate: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          empresa_id: string;
          id?: string;
          liberado: boolean;
          modulo_chave: string;
          motivo?: string;
          valido_ate?: string | null;
        };
        Update: {
          created_at?: string;
          empresa_id?: string;
          id?: string;
          liberado?: boolean;
          modulo_chave?: string;
          motivo?: string;
          valido_ate?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "empresa_modulos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "empresa_modulos_modulo_chave_fkey";
            columns: ["modulo_chave"];
            isOneToOne: false;
            referencedRelation: "modulos";
            referencedColumns: ["chave"];
          },
        ];
      };
      empresas: {
        Row: {
          cnpj: string | null;
          created_at: string;
          id: string;
          nome: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cnpj?: string | null;
          created_at?: string;
          id?: string;
          nome: string;
          updated_at?: string;
        };
        Update: {
          cnpj?: string | null;
          created_at?: string;
          id?: string;
          nome?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      est_almoxarifados: {
        Row: {
          ativo: boolean;
          created_at: string;
          empreendimento_id: string | null;
          empresa_id: string;
          id: string;
          nome: string;
          padrao: boolean;
          responsavel_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          created_at?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          id?: string;
          nome: string;
          padrao?: boolean;
          responsavel_id?: string | null;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          id?: string;
          nome?: string;
          padrao?: boolean;
          responsavel_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "est_almoxarifados_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_almoxarifados_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_almoxarifados_responsavel_id_fkey";
            columns: ["responsavel_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
        ];
      };
      est_config: {
        Row: {
          empreendimento_id: string;
          empresa_id: string;
          exige_aprovacao_requisicao: boolean;
          permite_saldo_negativo: boolean;
          reposicao: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          empreendimento_id: string;
          empresa_id?: string;
          exige_aprovacao_requisicao?: boolean;
          permite_saldo_negativo?: boolean;
          reposicao?: string;
          updated_at?: string;
        };
        Update: {
          empreendimento_id?: string;
          empresa_id?: string;
          exige_aprovacao_requisicao?: boolean;
          permite_saldo_negativo?: boolean;
          reposicao?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "est_config_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_config_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      est_inventario_itens: {
        Row: {
          contado_em: string | null;
          contado_por: string | null;
          empresa_id: string;
          id: string;
          inventario_id: string;
          item_id: string;
          justificativa: string;
          lote: string;
          quantidade_contada: number | null;
          quantidade_sistema: number;
          validade: string | null;
        };
        ComputedFields: never;
        Insert: {
          contado_em?: string | null;
          contado_por?: string | null;
          empresa_id?: string;
          id?: string;
          inventario_id: string;
          item_id: string;
          justificativa?: string;
          lote?: string;
          quantidade_contada?: number | null;
          quantidade_sistema?: number;
          validade?: string | null;
        };
        Update: {
          contado_em?: string | null;
          contado_por?: string | null;
          empresa_id?: string;
          id?: string;
          inventario_id?: string;
          item_id?: string;
          justificativa?: string;
          lote?: string;
          quantidade_contada?: number | null;
          quantidade_sistema?: number;
          validade?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "est_inventario_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_inventario_itens_empresa_id_inventario_id_fkey";
            columns: ["empresa_id", "inventario_id"];
            isOneToOne: false;
            referencedRelation: "est_inventarios";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_inventario_itens_empresa_id_item_id_fkey";
            columns: ["empresa_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "est_itens";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      est_inventarios: {
        Row: {
          almoxarifado_id: string;
          aprovado_em: string | null;
          aprovado_por: string | null;
          contado_em: string | null;
          created_at: string;
          criado_por: string | null;
          empresa_id: string;
          escopo: string;
          filtro: string;
          id: string;
          observacao: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          almoxarifado_id: string;
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          contado_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          escopo?: string;
          filtro?: string;
          id?: string;
          observacao?: string;
          status?: string;
        };
        Update: {
          almoxarifado_id?: string;
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          contado_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          escopo?: string;
          filtro?: string;
          id?: string;
          observacao?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "est_inventarios_empresa_id_almoxarifado_id_fkey";
            columns: ["empresa_id", "almoxarifado_id"];
            isOneToOne: false;
            referencedRelation: "est_almoxarifados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_inventarios_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      est_itens: {
        Row: {
          ativo: boolean;
          categoria: string;
          codigo: string;
          codigo_barras: string;
          controla_lote: boolean;
          controla_validade: boolean;
          created_at: string;
          empresa_id: string;
          id: string;
          insumo_id: string | null;
          nome: string;
          unidade: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          categoria?: string;
          codigo?: string;
          codigo_barras?: string;
          controla_lote?: boolean;
          controla_validade?: boolean;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          insumo_id?: string | null;
          nome: string;
          unidade?: string;
        };
        Update: {
          ativo?: boolean;
          categoria?: string;
          codigo?: string;
          codigo_barras?: string;
          controla_lote?: boolean;
          controla_validade?: boolean;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          insumo_id?: string | null;
          nome?: string;
          unidade?: string;
        };
        Relationships: [
          {
            foreignKeyName: "est_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_itens_insumo_id_fkey";
            columns: ["insumo_id"];
            isOneToOne: false;
            referencedRelation: "insumos_empresa";
            referencedColumns: ["id"];
          },
        ];
      };
      est_locais: {
        Row: {
          almoxarifado_id: string;
          ativo: boolean;
          created_at: string;
          empresa_id: string;
          id: string;
          nome: string;
        };
        ComputedFields: never;
        Insert: {
          almoxarifado_id: string;
          ativo?: boolean;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          nome: string;
        };
        Update: {
          almoxarifado_id?: string;
          ativo?: boolean;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
        };
        Relationships: [
          {
            foreignKeyName: "est_locais_empresa_id_almoxarifado_id_fkey";
            columns: ["empresa_id", "almoxarifado_id"];
            isOneToOne: false;
            referencedRelation: "est_almoxarifados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_locais_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      est_lotes: {
        Row: {
          almoxarifado_id: string;
          created_at: string;
          empresa_id: string;
          id: string;
          item_id: string;
          lote: string;
          quantidade: number;
          validade: string | null;
        };
        ComputedFields: never;
        Insert: {
          almoxarifado_id: string;
          created_at?: string;
          empresa_id: string;
          id?: string;
          item_id: string;
          lote?: string;
          quantidade?: number;
          validade?: string | null;
        };
        Update: {
          almoxarifado_id?: string;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          item_id?: string;
          lote?: string;
          quantidade?: number;
          validade?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "est_lotes_empresa_id_almoxarifado_id_fkey";
            columns: ["empresa_id", "almoxarifado_id"];
            isOneToOne: false;
            referencedRelation: "est_almoxarifados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_lotes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_lotes_empresa_id_item_id_fkey";
            columns: ["empresa_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "est_itens";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      est_movimentos: {
        Row: {
          almoxarifado_id: string;
          assinatura_path: string | null;
          codigo_sequencia: string;
          created_at: string;
          custo_unitario: number;
          data: string;
          demanda_id: string | null;
          demanda_item_id: string | null;
          empreendimento_id: string | null;
          empreiteiro_id: string | null;
          empresa_id: string;
          estorna_id: string | null;
          fornecedor: string;
          foto_nf_path: string | null;
          id: string;
          inventario_id: string | null;
          item_id: string;
          local_id: string | null;
          local_obra_id: string | null;
          lote: string;
          nota_fiscal: string;
          observacao: string;
          oc_id: string | null;
          pavimento: string;
          quantidade: number;
          requisicao_id: string | null;
          retirado_por: string;
          sinal: number;
          tarefa_id: string | null;
          tipo: string;
          transferencia_id: string | null;
          usuario_id: string | null;
          validade: string | null;
        };
        ComputedFields: never;
        Insert: {
          almoxarifado_id: string;
          assinatura_path?: string | null;
          codigo_sequencia?: string;
          created_at?: string;
          custo_unitario?: number;
          data: string;
          demanda_id?: string | null;
          demanda_item_id?: string | null;
          empreendimento_id?: string | null;
          empreiteiro_id?: string | null;
          empresa_id: string;
          estorna_id?: string | null;
          fornecedor?: string;
          foto_nf_path?: string | null;
          id?: string;
          inventario_id?: string | null;
          item_id: string;
          local_id?: string | null;
          local_obra_id?: string | null;
          lote?: string;
          nota_fiscal?: string;
          observacao?: string;
          oc_id?: string | null;
          pavimento?: string;
          quantidade: number;
          requisicao_id?: string | null;
          retirado_por?: string;
          sinal: number;
          tarefa_id?: string | null;
          tipo: string;
          transferencia_id?: string | null;
          usuario_id?: string | null;
          validade?: string | null;
        };
        Update: {
          almoxarifado_id?: string;
          assinatura_path?: string | null;
          codigo_sequencia?: string;
          created_at?: string;
          custo_unitario?: number;
          data?: string;
          demanda_id?: string | null;
          demanda_item_id?: string | null;
          empreendimento_id?: string | null;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          estorna_id?: string | null;
          fornecedor?: string;
          foto_nf_path?: string | null;
          id?: string;
          inventario_id?: string | null;
          item_id?: string;
          local_id?: string | null;
          local_obra_id?: string | null;
          lote?: string;
          nota_fiscal?: string;
          observacao?: string;
          oc_id?: string | null;
          pavimento?: string;
          quantidade?: number;
          requisicao_id?: string | null;
          retirado_por?: string;
          sinal?: number;
          tarefa_id?: string | null;
          tipo?: string;
          transferencia_id?: string | null;
          usuario_id?: string | null;
          validade?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "est_movimentos_empresa_id_almoxarifado_id_fkey";
            columns: ["empresa_id", "almoxarifado_id"];
            isOneToOne: false;
            referencedRelation: "est_almoxarifados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_movimentos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_movimentos_empresa_id_item_id_fkey";
            columns: ["empresa_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "est_itens";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_movimentos_estorna_id_fkey";
            columns: ["estorna_id"];
            isOneToOne: false;
            referencedRelation: "est_movimentos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_movimentos_inventario_id_fkey";
            columns: ["inventario_id"];
            isOneToOne: false;
            referencedRelation: "est_inventarios";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_movimentos_requisicao_id_fkey";
            columns: ["requisicao_id"];
            isOneToOne: false;
            referencedRelation: "est_requisicoes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_movimentos_transferencia_id_fkey";
            columns: ["transferencia_id"];
            isOneToOne: false;
            referencedRelation: "est_transferencias";
            referencedColumns: ["id"];
          },
        ];
      };
      est_parametros: {
        Row: {
          almoxarifado_id: string;
          empresa_id: string;
          estoque_minimo: number;
          item_id: string;
          local_id: string | null;
          ponto_de_pedido: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          almoxarifado_id: string;
          empresa_id?: string;
          estoque_minimo?: number;
          item_id: string;
          local_id?: string | null;
          ponto_de_pedido?: number;
          updated_at?: string;
        };
        Update: {
          almoxarifado_id?: string;
          empresa_id?: string;
          estoque_minimo?: number;
          item_id?: string;
          local_id?: string | null;
          ponto_de_pedido?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "est_parametros_empresa_id_almoxarifado_id_fkey";
            columns: ["empresa_id", "almoxarifado_id"];
            isOneToOne: false;
            referencedRelation: "est_almoxarifados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_parametros_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_parametros_empresa_id_item_id_fkey";
            columns: ["empresa_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "est_itens";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_parametros_local_id_fkey";
            columns: ["local_id"];
            isOneToOne: false;
            referencedRelation: "est_locais";
            referencedColumns: ["id"];
          },
        ];
      };
      est_requisicao_itens: {
        Row: {
          empresa_id: string;
          id: string;
          item_id: string;
          quantidade: number;
          quantidade_atendida: number;
          requisicao_id: string;
        };
        ComputedFields: never;
        Insert: {
          empresa_id?: string;
          id?: string;
          item_id: string;
          quantidade: number;
          quantidade_atendida?: number;
          requisicao_id: string;
        };
        Update: {
          empresa_id?: string;
          id?: string;
          item_id?: string;
          quantidade?: number;
          quantidade_atendida?: number;
          requisicao_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "est_requisicao_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_requisicao_itens_empresa_id_item_id_fkey";
            columns: ["empresa_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "est_itens";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_requisicao_itens_empresa_id_requisicao_id_fkey";
            columns: ["empresa_id", "requisicao_id"];
            isOneToOne: false;
            referencedRelation: "est_requisicoes";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      est_requisicoes: {
        Row: {
          almoxarifado_id: string;
          atendido_em: string | null;
          codigo_sequencia: string;
          created_at: string;
          decidido_em: string | null;
          decidido_por: string | null;
          empreiteiro_id: string | null;
          empresa_id: string;
          id: string;
          motivo: string;
          necessaria_em: string | null;
          numero: number;
          observacao: string;
          pavimento: string;
          solicitante_id: string | null;
          status: string;
          tarefa_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          almoxarifado_id: string;
          atendido_em?: string | null;
          codigo_sequencia?: string;
          created_at?: string;
          decidido_em?: string | null;
          decidido_por?: string | null;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          id?: string;
          motivo?: string;
          necessaria_em?: string | null;
          numero?: number;
          observacao?: string;
          pavimento?: string;
          solicitante_id?: string | null;
          status?: string;
          tarefa_id?: string | null;
        };
        Update: {
          almoxarifado_id?: string;
          atendido_em?: string | null;
          codigo_sequencia?: string;
          created_at?: string;
          decidido_em?: string | null;
          decidido_por?: string | null;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          id?: string;
          motivo?: string;
          necessaria_em?: string | null;
          numero?: number;
          observacao?: string;
          pavimento?: string;
          solicitante_id?: string | null;
          status?: string;
          tarefa_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "est_requisicoes_empresa_id_almoxarifado_id_fkey";
            columns: ["empresa_id", "almoxarifado_id"];
            isOneToOne: false;
            referencedRelation: "est_almoxarifados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_requisicoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      est_saldos: {
        Row: {
          almoxarifado_id: string;
          custo_medio: number;
          empresa_id: string;
          item_id: string;
          quantidade: number;
          ultima_entrada: string | null;
          ultima_saida: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          almoxarifado_id: string;
          custo_medio?: number;
          empresa_id: string;
          item_id: string;
          quantidade?: number;
          ultima_entrada?: string | null;
          ultima_saida?: string | null;
          updated_at?: string;
        };
        Update: {
          almoxarifado_id?: string;
          custo_medio?: number;
          empresa_id?: string;
          item_id?: string;
          quantidade?: number;
          ultima_entrada?: string | null;
          ultima_saida?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "est_saldos_empresa_id_almoxarifado_id_fkey";
            columns: ["empresa_id", "almoxarifado_id"];
            isOneToOne: false;
            referencedRelation: "est_almoxarifados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_saldos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_saldos_empresa_id_item_id_fkey";
            columns: ["empresa_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "est_itens";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      est_transferencias: {
        Row: {
          destino_id: string;
          empresa_id: string;
          enviado_em: string;
          enviado_por: string | null;
          id: string;
          observacao: string;
          origem_id: string;
          recebido_em: string | null;
          recebido_por: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          destino_id: string;
          empresa_id?: string;
          enviado_em?: string;
          enviado_por?: string | null;
          id?: string;
          observacao?: string;
          origem_id: string;
          recebido_em?: string | null;
          recebido_por?: string | null;
          status?: string;
        };
        Update: {
          destino_id?: string;
          empresa_id?: string;
          enviado_em?: string;
          enviado_por?: string | null;
          id?: string;
          observacao?: string;
          origem_id?: string;
          recebido_em?: string | null;
          recebido_por?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "est_transferencias_empresa_id_destino_id_fkey";
            columns: ["empresa_id", "destino_id"];
            isOneToOne: false;
            referencedRelation: "est_almoxarifados";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "est_transferencias_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "est_transferencias_empresa_id_origem_id_fkey";
            columns: ["empresa_id", "origem_id"];
            isOneToOne: false;
            referencedRelation: "est_almoxarifados";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      fornecedores: {
        Row: {
          ativo: boolean;
          categorias: string[];
          cidade: string;
          contato: string;
          created_at: string;
          documento: string | null;
          email: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          id: string;
          nome_fantasia: string;
          observacoes: string;
          razao_social: string;
          telefone: string;
          tipo: string;
          uf: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          categorias?: string[];
          cidade?: string;
          contato?: string;
          created_at?: string;
          documento?: string | null;
          email?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          id?: string;
          nome_fantasia?: string;
          observacoes?: string;
          razao_social: string;
          telefone?: string;
          tipo?: string;
          uf?: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          categorias?: string[];
          cidade?: string;
          contato?: string;
          created_at?: string;
          documento?: string | null;
          email?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          id?: string;
          nome_fantasia?: string;
          observacoes?: string;
          razao_social?: string;
          telefone?: string;
          tipo?: string;
          uf?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fornecedores_empreiteiro_id_fkey";
            columns: ["empreiteiro_id"];
            isOneToOne: true;
            referencedRelation: "empreiteiros";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fornecedores_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      fvs_fotos: {
        Row: {
          created_at: string;
          empreendimento_id: string;
          empresa_id: string;
          enviada_por: string | null;
          id: string;
          inspecao_id: string;
          legenda: string;
          nao_conformidade_id: string | null;
          ordem: number;
          resposta_id: string;
          storage_path: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          empreendimento_id: string;
          empresa_id?: string;
          enviada_por?: string | null;
          id?: string;
          inspecao_id: string;
          legenda?: string;
          nao_conformidade_id?: string | null;
          ordem?: number;
          resposta_id: string;
          storage_path: string;
        };
        Update: {
          created_at?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          enviada_por?: string | null;
          id?: string;
          inspecao_id?: string;
          legenda?: string;
          nao_conformidade_id?: string | null;
          ordem?: number;
          resposta_id?: string;
          storage_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fotos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fotos_empresa_id_inspecao_id_fkey";
            columns: ["empresa_id", "inspecao_id"];
            isOneToOne: false;
            referencedRelation: "inspecoes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "fotos_empresa_id_nao_conformidade_id_fkey";
            columns: ["empresa_id", "nao_conformidade_id"];
            isOneToOne: false;
            referencedRelation: "nao_conformidades";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "fotos_empresa_id_resposta_id_fkey";
            columns: ["empresa_id", "resposta_id"];
            isOneToOne: false;
            referencedRelation: "respostas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "fvs_fotos_empreendimento_fk";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      gp_acessos: {
        Row: {
          cno_id: string | null;
          data_hora: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          motivo: string;
          permitido: boolean;
          pessoa_id: string;
          registrado_por: string | null;
          tipo: string;
          totem_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          cno_id?: string | null;
          data_hora?: string;
          empreendimento_id: string;
          empresa_id: string;
          id?: string;
          motivo?: string;
          permitido: boolean;
          pessoa_id: string;
          registrado_por?: string | null;
          tipo: string;
          totem_id?: string | null;
        };
        Update: {
          cno_id?: string | null;
          data_hora?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          motivo?: string;
          permitido?: boolean;
          pessoa_id?: string;
          registrado_por?: string | null;
          tipo?: string;
          totem_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "gp_acessos_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_acessos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_acessos_pessoa_id_fkey";
            columns: ["pessoa_id"];
            isOneToOne: false;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_acessos_totem_id_fkey";
            columns: ["totem_id"];
            isOneToOne: false;
            referencedRelation: "gp_totens";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_alocacoes: {
        Row: {
          autor_id: string | null;
          cno_id: string | null;
          codigo_sequencia: string;
          created_at: string;
          data: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          minutos: number;
          motivo: string;
          pessoa_id: string;
          tarefa_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          autor_id?: string | null;
          cno_id?: string | null;
          codigo_sequencia?: string;
          created_at?: string;
          data: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          minutos: number;
          motivo?: string;
          pessoa_id: string;
          tarefa_id?: string | null;
        };
        Update: {
          autor_id?: string | null;
          cno_id?: string | null;
          codigo_sequencia?: string;
          created_at?: string;
          data?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          minutos?: number;
          motivo?: string;
          pessoa_id?: string;
          tarefa_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "gp_alocacoes_empresa_id_cno_id_fkey";
            columns: ["empresa_id", "cno_id"];
            isOneToOne: false;
            referencedRelation: "gp_cnos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_alocacoes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_alocacoes_empresa_id_empreendimento_id_tarefa_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "gp_alocacoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_alocacoes_pessoa_id_fkey";
            columns: ["pessoa_id"];
            isOneToOne: false;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_banco_horas: {
        Row: {
          autor_id: string | null;
          competencia: string;
          created_at: string;
          empresa_id: string;
          fechamento_id: string | null;
          id: string;
          minutos: number;
          motivo: string;
          pessoa_id: string;
          vencimento: string | null;
        };
        ComputedFields: never;
        Insert: {
          autor_id?: string | null;
          competencia: string;
          created_at?: string;
          empresa_id?: string;
          fechamento_id?: string | null;
          id?: string;
          minutos: number;
          motivo?: string;
          pessoa_id: string;
          vencimento?: string | null;
        };
        Update: {
          autor_id?: string | null;
          competencia?: string;
          created_at?: string;
          empresa_id?: string;
          fechamento_id?: string | null;
          id?: string;
          minutos?: number;
          motivo?: string;
          pessoa_id?: string;
          vencimento?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "gp_banco_horas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_banco_horas_fechamento_id_fkey";
            columns: ["fechamento_id"];
            isOneToOne: false;
            referencedRelation: "gp_fechamentos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_banco_horas_pessoa_id_fkey";
            columns: ["pessoa_id"];
            isOneToOne: false;
            referencedRelation: "gp_pessoas";
            referencedColumns: ["trabalhador_id"];
          },
        ];
      };
      gp_cercas: {
        Row: {
          ativa: boolean;
          cno_id: string | null;
          created_at: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          lat: number | null;
          lng: number | null;
          nome: string;
          poligono: NonNullable<Json>;
          raio_m: number | null;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          ativa?: boolean;
          cno_id?: string | null;
          created_at?: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          nome?: string;
          poligono?: NonNullable<Json>;
          raio_m?: number | null;
          tipo?: string;
        };
        Update: {
          ativa?: boolean;
          cno_id?: string | null;
          created_at?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          nome?: string;
          poligono?: NonNullable<Json>;
          raio_m?: number | null;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gp_cercas_empresa_id_cno_id_fkey";
            columns: ["empresa_id", "cno_id"];
            isOneToOne: false;
            referencedRelation: "gp_cnos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_cercas_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_cercas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_cnos: {
        Row: {
          ativo: boolean;
          cno: string;
          created_at: string;
          descricao: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          cno: string;
          created_at?: string;
          descricao?: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
        };
        Update: {
          ativo?: boolean;
          cno?: string;
          created_at?: string;
          descricao?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gp_cnos_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_cnos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_config: {
        Row: {
          adicional_noturno_pct: number;
          banco_horas: boolean;
          banco_horas_meses: number;
          dia_fechamento: number;
          empresa_id: string;
          extra_pct_folga: number;
          extra_pct_util: number;
          fora_da_cerca: string;
          foto: string;
          hora_noturna_reduzida: boolean;
          interjornada_min_h: number;
          intervalo_minimo_min: number;
          noturno_fim: string;
          noturno_inicio: string;
          offline_max_horas: number;
          ponto_oficial_liberado: boolean;
          rep_inpi: string;
          retencao_meses: number;
          termo_texto: string;
          termo_versao: number;
          tolerancia_diaria_min: number;
          tolerancia_marcacao_min: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          adicional_noturno_pct?: number;
          banco_horas?: boolean;
          banco_horas_meses?: number;
          dia_fechamento?: number;
          empresa_id?: string;
          extra_pct_folga?: number;
          extra_pct_util?: number;
          fora_da_cerca?: string;
          foto?: string;
          hora_noturna_reduzida?: boolean;
          interjornada_min_h?: number;
          intervalo_minimo_min?: number;
          noturno_fim?: string;
          noturno_inicio?: string;
          offline_max_horas?: number;
          ponto_oficial_liberado?: boolean;
          rep_inpi?: string;
          retencao_meses?: number;
          termo_texto?: string;
          termo_versao?: number;
          tolerancia_diaria_min?: number;
          tolerancia_marcacao_min?: number;
          updated_at?: string;
        };
        Update: {
          adicional_noturno_pct?: number;
          banco_horas?: boolean;
          banco_horas_meses?: number;
          dia_fechamento?: number;
          empresa_id?: string;
          extra_pct_folga?: number;
          extra_pct_util?: number;
          fora_da_cerca?: string;
          foto?: string;
          hora_noturna_reduzida?: boolean;
          interjornada_min_h?: number;
          intervalo_minimo_min?: number;
          noturno_fim?: string;
          noturno_inicio?: string;
          offline_max_horas?: number;
          ponto_oficial_liberado?: boolean;
          rep_inpi?: string;
          retencao_meses?: number;
          termo_texto?: string;
          termo_versao?: number;
          tolerancia_diaria_min?: number;
          tolerancia_marcacao_min?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gp_config_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: true;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_escalas: {
        Row: {
          ativa: boolean;
          created_at: string;
          empresa_id: string;
          escala: NonNullable<Json>;
          id: string;
          nome: string;
        };
        ComputedFields: never;
        Insert: {
          ativa?: boolean;
          created_at?: string;
          empresa_id?: string;
          escala: NonNullable<Json>;
          id?: string;
          nome: string;
        };
        Update: {
          ativa?: boolean;
          created_at?: string;
          empresa_id?: string;
          escala?: NonNullable<Json>;
          id?: string;
          nome?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gp_escalas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_eventos_rep: {
        Row: {
          cpf: string;
          data_hora: string;
          empresa_id: string;
          evento: string;
          id: string;
          nome: string;
          nsr: number;
          operacao: string;
          pessoa_id: string | null;
          responsavel: string | null;
          tipo: number;
        };
        ComputedFields: never;
        Insert: {
          cpf?: string;
          data_hora?: string;
          empresa_id: string;
          evento?: string;
          id?: string;
          nome?: string;
          nsr: number;
          operacao?: string;
          pessoa_id?: string | null;
          responsavel?: string | null;
          tipo: number;
        };
        Update: {
          cpf?: string;
          data_hora?: string;
          empresa_id?: string;
          evento?: string;
          id?: string;
          nome?: string;
          nsr?: number;
          operacao?: string;
          pessoa_id?: string | null;
          responsavel?: string | null;
          tipo?: number;
        };
        Relationships: [
          {
            foreignKeyName: "gp_eventos_rep_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_eventos_rep_pessoa_id_fkey";
            columns: ["pessoa_id"];
            isOneToOne: false;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_fechamento_historico: {
        Row: {
          autor_id: string | null;
          de: string;
          em: string;
          empresa_id: string;
          fechamento_id: string;
          id: string;
          motivo: string;
          para: string;
        };
        ComputedFields: never;
        Insert: {
          autor_id?: string | null;
          de: string;
          em?: string;
          empresa_id: string;
          fechamento_id: string;
          id?: string;
          motivo?: string;
          para: string;
        };
        Update: {
          autor_id?: string | null;
          de?: string;
          em?: string;
          empresa_id?: string;
          fechamento_id?: string;
          id?: string;
          motivo?: string;
          para?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gp_fechamento_historico_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_fechamento_historico_fechamento_id_fkey";
            columns: ["fechamento_id"];
            isOneToOne: false;
            referencedRelation: "gp_fechamentos";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_fechamentos: {
        Row: {
          aprovado_em: string | null;
          aprovado_por: string | null;
          ciencia_em: string | null;
          comentario_trabalhador: string;
          created_at: string;
          empresa_id: string;
          fechado_em: string | null;
          fechado_por: string | null;
          fim: string;
          id: string;
          inicio: string;
          pessoa_id: string;
          status: string;
          totais: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          ciencia_em?: string | null;
          comentario_trabalhador?: string;
          created_at?: string;
          empresa_id?: string;
          fechado_em?: string | null;
          fechado_por?: string | null;
          fim: string;
          id?: string;
          inicio: string;
          pessoa_id: string;
          status?: string;
          totais?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          ciencia_em?: string | null;
          comentario_trabalhador?: string;
          created_at?: string;
          empresa_id?: string;
          fechado_em?: string | null;
          fechado_por?: string | null;
          fim?: string;
          id?: string;
          inicio?: string;
          pessoa_id?: string;
          status?: string;
          totais?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gp_fechamentos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_fechamentos_pessoa_id_fkey";
            columns: ["pessoa_id"];
            isOneToOne: false;
            referencedRelation: "gp_pessoas";
            referencedColumns: ["trabalhador_id"];
          },
        ];
      };
      gp_marcacoes: {
        Row: {
          cno_id: string | null;
          data_hora: string;
          dentro_cerca: boolean | null;
          dispositivo: string;
          empreendimento_id: string | null;
          empresa_id: string;
          foto_path: string | null;
          hash: string;
          hash_anterior: string;
          id: string;
          justificativa: string;
          lat: number | null;
          lng: number | null;
          nsr: number;
          offline: boolean;
          origem: string;
          pessoa_id: string;
          precisao_m: number | null;
          recebida_em: string;
          registrado_por: string | null;
          tipo_sugerido: string;
          totem_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          cno_id?: string | null;
          data_hora: string;
          dentro_cerca?: boolean | null;
          dispositivo?: string;
          empreendimento_id?: string | null;
          empresa_id: string;
          foto_path?: string | null;
          hash: string;
          hash_anterior: string;
          id?: string;
          justificativa?: string;
          lat?: number | null;
          lng?: number | null;
          nsr: number;
          offline?: boolean;
          origem: string;
          pessoa_id: string;
          precisao_m?: number | null;
          recebida_em?: string;
          registrado_por?: string | null;
          tipo_sugerido?: string;
          totem_id?: string | null;
        };
        Update: {
          cno_id?: string | null;
          data_hora?: string;
          dentro_cerca?: boolean | null;
          dispositivo?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          foto_path?: string | null;
          hash?: string;
          hash_anterior?: string;
          id?: string;
          justificativa?: string;
          lat?: number | null;
          lng?: number | null;
          nsr?: number;
          offline?: boolean;
          origem?: string;
          pessoa_id?: string;
          precisao_m?: number | null;
          recebida_em?: string;
          registrado_por?: string | null;
          tipo_sugerido?: string;
          totem_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "gp_marcacoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_marcacoes_pessoa_id_fkey";
            columns: ["pessoa_id"];
            isOneToOne: false;
            referencedRelation: "gp_pessoas";
            referencedColumns: ["trabalhador_id"];
          },
          {
            foreignKeyName: "gp_marcacoes_totem_id_fkey";
            columns: ["totem_id"];
            isOneToOne: false;
            referencedRelation: "gp_totens";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_nsr: {
        Row: {
          empresa_id: string;
          ultimo: number;
          ultimo_hash: string;
        };
        ComputedFields: never;
        Insert: {
          empresa_id: string;
          ultimo?: number;
          ultimo_hash?: string;
        };
        Update: {
          empresa_id?: string;
          ultimo?: number;
          ultimo_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gp_nsr_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: true;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_obras: {
        Row: {
          abertura: string;
          cno_padrao_id: string | null;
          empreendimento_id: string;
          empresa_id: string;
          fechamento: string;
          fuso: string;
        };
        ComputedFields: never;
        Insert: {
          abertura?: string;
          cno_padrao_id?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          fechamento?: string;
          fuso?: string;
        };
        Update: {
          abertura?: string;
          cno_padrao_id?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          fechamento?: string;
          fuso?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gp_obras_empresa_id_cno_padrao_id_fkey";
            columns: ["empresa_id", "cno_padrao_id"];
            isOneToOne: false;
            referencedRelation: "gp_cnos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_obras_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_obras_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_pessoas: {
        Row: {
          admissao: string | null;
          cbo: string;
          cno_padrao_id: string | null;
          created_at: string;
          desligamento: string | null;
          email_comprovante: boolean;
          empresa_id: string;
          escala_id: string | null;
          matricula: string | null;
          perfil_id: string | null;
          pin_hash: string | null;
          situacao: string;
          trabalhador_id: string;
          updated_at: string;
          vinculo: string;
        };
        ComputedFields: never;
        Insert: {
          admissao?: string | null;
          cbo?: string;
          cno_padrao_id?: string | null;
          created_at?: string;
          desligamento?: string | null;
          email_comprovante?: boolean;
          empresa_id?: string;
          escala_id?: string | null;
          matricula?: string | null;
          perfil_id?: string | null;
          pin_hash?: string | null;
          situacao?: string;
          trabalhador_id: string;
          updated_at?: string;
          vinculo?: string;
        };
        Update: {
          admissao?: string | null;
          cbo?: string;
          cno_padrao_id?: string | null;
          created_at?: string;
          desligamento?: string | null;
          email_comprovante?: boolean;
          empresa_id?: string;
          escala_id?: string | null;
          matricula?: string | null;
          perfil_id?: string | null;
          pin_hash?: string | null;
          situacao?: string;
          trabalhador_id?: string;
          updated_at?: string;
          vinculo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gp_pessoas_empresa_id_cno_padrao_id_fkey";
            columns: ["empresa_id", "cno_padrao_id"];
            isOneToOne: false;
            referencedRelation: "gp_cnos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_pessoas_empresa_id_escala_id_fkey";
            columns: ["empresa_id", "escala_id"];
            isOneToOne: false;
            referencedRelation: "gp_escalas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_pessoas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_pessoas_perfil_id_fkey";
            columns: ["perfil_id"];
            isOneToOne: true;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_pessoas_trabalhador_id_fkey";
            columns: ["trabalhador_id"];
            isOneToOne: true;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_termos: {
        Row: {
          aceito_em: string;
          aceito_por: string | null;
          empresa_id: string;
          origem: string;
          pessoa_id: string;
          versao: number;
        };
        ComputedFields: never;
        Insert: {
          aceito_em?: string;
          aceito_por?: string | null;
          empresa_id?: string;
          origem?: string;
          pessoa_id: string;
          versao: number;
        };
        Update: {
          aceito_em?: string;
          aceito_por?: string | null;
          empresa_id?: string;
          origem?: string;
          pessoa_id?: string;
          versao?: number;
        };
        Relationships: [
          {
            foreignKeyName: "gp_termos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_termos_pessoa_id_fkey";
            columns: ["pessoa_id"];
            isOneToOne: false;
            referencedRelation: "gp_pessoas";
            referencedColumns: ["trabalhador_id"];
          },
        ];
      };
      gp_totens: {
        Row: {
          ativo: boolean;
          cno_id: string | null;
          created_at: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          nome: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          cno_id?: string | null;
          created_at?: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          nome: string;
        };
        Update: {
          ativo?: boolean;
          cno_id?: string | null;
          created_at?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gp_totens_empresa_id_cno_id_fkey";
            columns: ["empresa_id", "cno_id"];
            isOneToOne: false;
            referencedRelation: "gp_cnos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_totens_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gp_totens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      gp_tratamentos: {
        Row: {
          autor_id: string | null;
          categoria: string;
          created_at: string;
          data: string;
          data_hora: string | null;
          empresa_id: string;
          id: string;
          marcacao_id: string | null;
          minutos: number | null;
          motivo: string;
          pessoa_id: string;
          tipo: string;
          tratamento_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          autor_id?: string | null;
          categoria?: string;
          created_at?: string;
          data: string;
          data_hora?: string | null;
          empresa_id?: string;
          id?: string;
          marcacao_id?: string | null;
          minutos?: number | null;
          motivo: string;
          pessoa_id: string;
          tipo: string;
          tratamento_id?: string | null;
        };
        Update: {
          autor_id?: string | null;
          categoria?: string;
          created_at?: string;
          data?: string;
          data_hora?: string | null;
          empresa_id?: string;
          id?: string;
          marcacao_id?: string | null;
          minutos?: number | null;
          motivo?: string;
          pessoa_id?: string;
          tipo?: string;
          tratamento_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "gp_tratamentos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_tratamentos_marcacao_id_fkey";
            columns: ["marcacao_id"];
            isOneToOne: false;
            referencedRelation: "gp_marcacoes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gp_tratamentos_pessoa_id_fkey";
            columns: ["pessoa_id"];
            isOneToOne: false;
            referencedRelation: "gp_pessoas";
            referencedColumns: ["trabalhador_id"];
          },
          {
            foreignKeyName: "gp_tratamentos_tratamento_id_fkey";
            columns: ["tratamento_id"];
            isOneToOne: false;
            referencedRelation: "gp_tratamentos";
            referencedColumns: ["id"];
          },
        ];
      };
      gv_links: {
        Row: {
          created_at: string;
          criado_por: string | null;
          empreendimento_id: string;
          empresa_id: string;
          expira_em: string | null;
          id: string;
          nome: string;
          revogado_em: string | null;
          token: string;
          torre: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          expira_em?: string | null;
          id?: string;
          nome?: string;
          revogado_em?: string | null;
          token?: string;
          torre?: string;
        };
        Update: {
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          expira_em?: string | null;
          id?: string;
          nome?: string;
          revogado_em?: string | null;
          token?: string;
          torre?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gv_links_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "gv_links_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      importacoes: {
        Row: {
          arquivo: string;
          created_at: string;
          empreendimento_id: string | null;
          empresa_id: string;
          formato: string;
          id: string;
          importado_por: string | null;
          orcamento_id: string | null;
          tipo: string;
          totais: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          arquivo?: string;
          created_at?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          formato?: string;
          id?: string;
          importado_por?: string | null;
          orcamento_id?: string | null;
          tipo: string;
          totais?: NonNullable<Json>;
        };
        Update: {
          arquivo?: string;
          created_at?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          formato?: string;
          id?: string;
          importado_por?: string | null;
          orcamento_id?: string | null;
          tipo?: string;
          totais?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "importacoes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "importacoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "importacoes_empresa_id_orcamento_id_fkey";
            columns: ["empresa_id", "orcamento_id"];
            isOneToOne: false;
            referencedRelation: "orcamentos";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      inspecoes: {
        Row: {
          assinaturas: NonNullable<Json>;
          concluida_em: string | null;
          created_at: string;
          empreendimento_id: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          id: string;
          iniciada_em: string;
          inspetor_id: string;
          local_id: string;
          modelo_id: string;
          numero: number;
          observacoes: string;
          pdf_gerado_em: string | null;
          pdf_path: string | null;
          status: Database["public"]["Enums"]["status_inspecao"];
          tarefa_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          assinaturas?: NonNullable<Json>;
          concluida_em?: string | null;
          created_at?: string;
          empreendimento_id: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          id?: string;
          iniciada_em?: string;
          inspetor_id?: string;
          local_id: string;
          modelo_id: string;
          numero: number;
          observacoes?: string;
          pdf_gerado_em?: string | null;
          pdf_path?: string | null;
          status?: Database["public"]["Enums"]["status_inspecao"];
          tarefa_id?: string | null;
          updated_at?: string;
        };
        Update: {
          assinaturas?: NonNullable<Json>;
          concluida_em?: string | null;
          created_at?: string;
          empreendimento_id?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          id?: string;
          iniciada_em?: string;
          inspetor_id?: string;
          local_id?: string;
          modelo_id?: string;
          numero?: number;
          observacoes?: string;
          pdf_gerado_em?: string | null;
          pdf_path?: string | null;
          status?: Database["public"]["Enums"]["status_inspecao"];
          tarefa_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inspecoes_empreiteiro_fk";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "inspecoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inspecoes_empresa_id_inspetor_id_fkey";
            columns: ["empresa_id", "inspetor_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "inspecoes_empresa_id_obra_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "inspecoes_empresa_id_obra_id_local_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "local_id"];
            isOneToOne: false;
            referencedRelation: "locais";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "inspecoes_modelo_fk";
            columns: ["modelo_id"];
            isOneToOne: false;
            referencedRelation: "modelos_fvs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inspecoes_tarefa_fk";
            columns: ["empresa_id", "empreendimento_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
        ];
      };
      insumos_empresa: {
        Row: {
          ativo: boolean;
          categoria: string;
          classe: string;
          codigo: string;
          created_at: string;
          criado_por: string | null;
          data_preco: string | null;
          descricao: string;
          empresa_id: string;
          fonte: string;
          grupo: string;
          id: string;
          importacao_id: string | null;
          observacao: string;
          preco: number | null;
          referencia_sinapi_id: string | null;
          tipo: string;
          unidade: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          categoria?: string;
          classe?: string;
          codigo: string;
          created_at?: string;
          criado_por?: string | null;
          data_preco?: string | null;
          descricao: string;
          empresa_id?: string;
          fonte?: string;
          grupo?: string;
          id?: string;
          importacao_id?: string | null;
          observacao?: string;
          preco?: number | null;
          referencia_sinapi_id?: string | null;
          tipo?: string;
          unidade?: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          categoria?: string;
          classe?: string;
          codigo?: string;
          created_at?: string;
          criado_por?: string | null;
          data_preco?: string | null;
          descricao?: string;
          empresa_id?: string;
          fonte?: string;
          grupo?: string;
          id?: string;
          importacao_id?: string | null;
          observacao?: string;
          preco?: number | null;
          referencia_sinapi_id?: string | null;
          tipo?: string;
          unidade?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "insumos_empresa_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "insumos_empresa_importacao_fk";
            columns: ["empresa_id", "importacao_id"];
            isOneToOne: false;
            referencedRelation: "importacoes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "insumos_empresa_referencia_sinapi_id_fkey";
            columns: ["referencia_sinapi_id"];
            isOneToOne: false;
            referencedRelation: "sinapi_referencias";
            referencedColumns: ["id"];
          },
        ];
      };
      locais: {
        Row: {
          created_at: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          nome: string;
          ordem: number;
          pai_id: string | null;
          tipo: Database["public"]["Enums"]["tipo_local"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          nome: string;
          ordem?: number;
          pai_id?: string | null;
          tipo: Database["public"]["Enums"]["tipo_local"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
          ordem?: number;
          pai_id?: string | null;
          tipo?: Database["public"]["Enums"]["tipo_local"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "locais_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "locais_empresa_id_obra_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "locais_empresa_id_obra_id_pai_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "pai_id"];
            isOneToOne: false;
            referencedRelation: "locais";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
        ];
      };
      lp_avancos: {
        Row: {
          created_at: string;
          data: string;
          empreendimento_id: string;
          empresa_id: string;
          executado: number;
          id: string;
          registrado_por: string | null;
          tarefa_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          data?: string;
          empreendimento_id: string;
          empresa_id?: string;
          executado: number;
          id?: string;
          registrado_por?: string | null;
          tarefa_id: string;
        };
        Update: {
          created_at?: string;
          data?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          executado?: number;
          id?: string;
          registrado_por?: string | null;
          tarefa_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_avancos_empresa_id_empreendimento_id_tarefa_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "lp_avancos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      lp_calendarios: {
        Row: {
          dias_trabalho: number[];
          empreendimento_id: string;
          empresa_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          dias_trabalho?: number[];
          empreendimento_id: string;
          empresa_id?: string;
          updated_at?: string;
        };
        Update: {
          dias_trabalho?: number[];
          empreendimento_id?: string;
          empresa_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_calendarios_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: true;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "lp_calendarios_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      lp_causas: {
        Row: {
          ativo: boolean;
          empresa_id: string;
          id: string;
          nome: string;
          ordem: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          empresa_id?: string;
          id?: string;
          nome: string;
          ordem?: number;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          empresa_id?: string;
          id?: string;
          nome?: string;
          ordem?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_causas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      lp_configuracoes: {
        Row: {
          empreendimento_id: string;
          empresa_id: string;
          gv_ordem_colunas: NonNullable<Json>;
          orcamento_peso_id: string | null;
          pesos_anteriores: NonNullable<Json>;
          pesos_aplicados_em: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          empreendimento_id: string;
          empresa_id?: string;
          gv_ordem_colunas?: NonNullable<Json>;
          orcamento_peso_id?: string | null;
          pesos_anteriores?: NonNullable<Json>;
          pesos_aplicados_em?: string | null;
          updated_at?: string;
        };
        Update: {
          empreendimento_id?: string;
          empresa_id?: string;
          gv_ordem_colunas?: NonNullable<Json>;
          orcamento_peso_id?: string | null;
          pesos_anteriores?: NonNullable<Json>;
          pesos_aplicados_em?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_configuracoes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "lp_configuracoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lp_configuracoes_empresa_id_orcamento_peso_id_fkey";
            columns: ["empresa_id", "orcamento_peso_id"];
            isOneToOne: false;
            referencedRelation: "orcamentos";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      lp_dependencias: {
        Row: {
          antecessora_id: string;
          created_at: string;
          defasagem_dias: number;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          sucessora_id: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          antecessora_id: string;
          created_at?: string;
          defasagem_dias?: number;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          sucessora_id: string;
          tipo?: string;
        };
        Update: {
          antecessora_id?: string;
          created_at?: string;
          defasagem_dias?: number;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          sucessora_id?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_dependencias_empresa_id_empreendimento_id_antecessora_i_fkey";
            columns: ["empresa_id", "empreendimento_id", "antecessora_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "lp_dependencias_empresa_id_empreendimento_id_sucessora_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "sucessora_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "lp_dependencias_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      lp_importacoes: {
        Row: {
          arquivo: string;
          created_at: string;
          criado_por: string | null;
          empreendimento_id: string;
          empresa_id: string;
          formato: string;
          id: string;
          importadas: number;
          total: number;
        };
        ComputedFields: never;
        Insert: {
          arquivo?: string;
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          formato: string;
          id?: string;
          importadas?: number;
          total?: number;
        };
        Update: {
          arquivo?: string;
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          formato?: string;
          id?: string;
          importadas?: number;
          total?: number;
        };
        Relationships: [
          {
            foreignKeyName: "lp_importacoes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "lp_importacoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      lp_linha_base_tarefas: {
        Row: {
          duracao: number;
          empresa_id: string;
          fim: string;
          inicio: string;
          linha_base_id: string;
          tarefa_id: string;
        };
        ComputedFields: never;
        Insert: {
          duracao?: number;
          empresa_id?: string;
          fim: string;
          inicio: string;
          linha_base_id: string;
          tarefa_id: string;
        };
        Update: {
          duracao?: number;
          empresa_id?: string;
          fim?: string;
          inicio?: string;
          linha_base_id?: string;
          tarefa_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_linha_base_tarefas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lp_linha_base_tarefas_empresa_id_linha_base_id_fkey";
            columns: ["empresa_id", "linha_base_id"];
            isOneToOne: false;
            referencedRelation: "lp_linhas_base";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "lp_linha_base_tarefas_tarefa_id_fkey";
            columns: ["tarefa_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["id"];
          },
        ];
      };
      lp_linhas_base: {
        Row: {
          criada_em: string;
          criada_por: string | null;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          nome: string;
        };
        ComputedFields: never;
        Insert: {
          criada_em?: string;
          criada_por?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          nome: string;
        };
        Update: {
          criada_em?: string;
          criada_por?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_linhas_base_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "lp_linhas_base_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      lp_paralisacoes: {
        Row: {
          data: string;
          descricao: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          data: string;
          descricao?: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
        };
        Update: {
          data?: string;
          descricao?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_paralisacoes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "lp_paralisacoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      lp_restricoes: {
        Row: {
          concluida_em: string | null;
          created_at: string;
          criado_por: string | null;
          data_limite: string | null;
          descricao: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          responsavel: string;
          sst_paralisacao_id: string | null;
          sup_demanda_id: string | null;
          tarefa_id: string;
          tipo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          concluida_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          data_limite?: string | null;
          descricao: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          responsavel?: string;
          sst_paralisacao_id?: string | null;
          sup_demanda_id?: string | null;
          tarefa_id: string;
          tipo?: string;
          updated_at?: string;
        };
        Update: {
          concluida_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          data_limite?: string | null;
          descricao?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          responsavel?: string;
          sst_paralisacao_id?: string | null;
          sup_demanda_id?: string | null;
          tarefa_id?: string;
          tipo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_restricoes_empresa_id_empreendimento_id_tarefa_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "lp_restricoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lp_restricoes_sst_paralisacao_id_fkey";
            columns: ["sst_paralisacao_id"];
            isOneToOne: false;
            referencedRelation: "sst_paralisacoes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lp_restricoes_sup_demanda_id_fkey";
            columns: ["sup_demanda_id"];
            isOneToOne: true;
            referencedRelation: "sup_demandas";
            referencedColumns: ["id"];
          },
        ];
      };
      lp_reunioes: {
        Row: {
          created_at: string;
          criado_por: string | null;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          observacoes: string;
          participantes: string;
          realizada_em: string;
          semana_inicio: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          observacoes?: string;
          participantes?: string;
          realizada_em?: string;
          semana_inicio: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          observacoes?: string;
          participantes?: string;
          realizada_em?: string;
          semana_inicio?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_reunioes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "lp_reunioes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      lp_tarefas: {
        Row: {
          acao_corretiva: string;
          agrupador: string;
          atividade_chave: string;
          causa_nao_cumprimento: string;
          chave_manual: boolean;
          codigo_sequencia: string;
          concluida_em: string | null;
          created_at: string;
          criado_por: string | null;
          duracao_dias: number | null;
          empreendimento_id: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          executado: number;
          fora_do_cronograma_em: string | null;
          id: string;
          importacao_id: string | null;
          inicio: string;
          local_id: string | null;
          local_texto: string;
          nome: string;
          observacao: string;
          ordem_eap: number | null;
          origem: string;
          pacote: string;
          pai_id: string | null;
          pavimento: string;
          peso: number | null;
          responsavel_empreiteiro_id: string | null;
          responsavel_nome: string;
          responsavel_usuario_id: string | null;
          termino: string;
          tipo: string;
          torre: string;
          uid_externo: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          acao_corretiva?: string;
          agrupador?: string;
          atividade_chave?: string;
          causa_nao_cumprimento?: string;
          chave_manual?: boolean;
          codigo_sequencia?: string;
          concluida_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          duracao_dias?: number | null;
          empreendimento_id: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          executado?: number;
          fora_do_cronograma_em?: string | null;
          id?: string;
          importacao_id?: string | null;
          inicio: string;
          local_id?: string | null;
          local_texto?: string;
          nome: string;
          observacao?: string;
          ordem_eap?: number | null;
          origem?: string;
          pacote?: string;
          pai_id?: string | null;
          pavimento?: string;
          peso?: number | null;
          responsavel_empreiteiro_id?: string | null;
          responsavel_nome?: string;
          responsavel_usuario_id?: string | null;
          termino: string;
          tipo?: string;
          torre?: string;
          uid_externo?: string | null;
          updated_at?: string;
        };
        Update: {
          acao_corretiva?: string;
          agrupador?: string;
          atividade_chave?: string;
          causa_nao_cumprimento?: string;
          chave_manual?: boolean;
          codigo_sequencia?: string;
          concluida_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          duracao_dias?: number | null;
          empreendimento_id?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          executado?: number;
          fora_do_cronograma_em?: string | null;
          id?: string;
          importacao_id?: string | null;
          inicio?: string;
          local_id?: string | null;
          local_texto?: string;
          nome?: string;
          observacao?: string;
          ordem_eap?: number | null;
          origem?: string;
          pacote?: string;
          pai_id?: string | null;
          pavimento?: string;
          peso?: number | null;
          responsavel_empreiteiro_id?: string | null;
          responsavel_nome?: string;
          responsavel_usuario_id?: string | null;
          termino?: string;
          tipo?: string;
          torre?: string;
          uid_externo?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_tarefas_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "lp_tarefas_empresa_id_empreendimento_id_local_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "local_id"];
            isOneToOne: false;
            referencedRelation: "locais";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "lp_tarefas_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "lp_tarefas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lp_tarefas_importacao_fk";
            columns: ["empresa_id", "empreendimento_id", "importacao_id"];
            isOneToOne: false;
            referencedRelation: "lp_importacoes";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "lp_tarefas_pai_fk";
            columns: ["empresa_id", "empreendimento_id", "pai_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "lp_tarefas_responsavel_empreiteiro";
            columns: ["empresa_id", "responsavel_empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      lp_vinculo_regras: {
        Row: {
          created_at: string;
          criada_por: string | null;
          de: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          para: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          criada_por?: string | null;
          de: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          para: string;
          tipo: string;
        };
        Update: {
          created_at?: string;
          criada_por?: string | null;
          de?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          para?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lp_vinculo_regras_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "lp_vinculo_regras_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      medicao_anexos: {
        Row: {
          caminho: string;
          created_at: string;
          criado_por: string | null;
          empresa_id: string;
          id: string;
          legenda: string;
          medicao_id: string;
          medicao_item_id: string | null;
          nome: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          caminho: string;
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          id?: string;
          legenda?: string;
          medicao_id: string;
          medicao_item_id?: string | null;
          nome?: string;
          tipo?: string;
        };
        Update: {
          caminho?: string;
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          id?: string;
          legenda?: string;
          medicao_id?: string;
          medicao_item_id?: string | null;
          nome?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "medicao_anexos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "medicao_anexos_empresa_id_medicao_id_fkey";
            columns: ["empresa_id", "medicao_id"];
            isOneToOne: false;
            referencedRelation: "medicoes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "medicao_anexos_medicao_item_id_fkey";
            columns: ["medicao_item_id"];
            isOneToOne: false;
            referencedRelation: "medicao_itens";
            referencedColumns: ["id"];
          },
        ];
      };
      medicao_itens: {
        Row: {
          contrato_item_id: string;
          created_at: string;
          empresa_id: string;
          id: string;
          justificativa: string;
          medicao_id: string;
          observacao: string;
          quantidade: number;
          quantidade_sugerida: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          contrato_item_id: string;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          justificativa?: string;
          medicao_id: string;
          observacao?: string;
          quantidade?: number;
          quantidade_sugerida?: number | null;
          updated_at?: string;
        };
        Update: {
          contrato_item_id?: string;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          justificativa?: string;
          medicao_id?: string;
          observacao?: string;
          quantidade?: number;
          quantidade_sugerida?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "medicao_itens_contrato_item_id_fkey";
            columns: ["contrato_item_id"];
            isOneToOne: false;
            referencedRelation: "contrato_itens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "medicao_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "medicao_itens_empresa_id_medicao_id_fkey";
            columns: ["empresa_id", "medicao_id"];
            isOneToOne: false;
            referencedRelation: "medicoes";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      medicoes: {
        Row: {
          aprovada_em: string | null;
          aprovada_por: string | null;
          contrato_id: string;
          created_at: string;
          criado_por: string | null;
          descontos: number;
          descricao_descontos: string;
          empreendimento_id: string;
          empresa_id: string;
          enviada_em: string | null;
          enviada_por: string | null;
          id: string;
          motivo_rejeicao: string;
          numero: number;
          observacoes: string;
          periodo_fim: string;
          periodo_inicio: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          aprovada_em?: string | null;
          aprovada_por?: string | null;
          contrato_id: string;
          created_at?: string;
          criado_por?: string | null;
          descontos?: number;
          descricao_descontos?: string;
          empreendimento_id: string;
          empresa_id?: string;
          enviada_em?: string | null;
          enviada_por?: string | null;
          id?: string;
          motivo_rejeicao?: string;
          numero: number;
          observacoes?: string;
          periodo_fim: string;
          periodo_inicio: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          aprovada_em?: string | null;
          aprovada_por?: string | null;
          contrato_id?: string;
          created_at?: string;
          criado_por?: string | null;
          descontos?: number;
          descricao_descontos?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          enviada_em?: string | null;
          enviada_por?: string | null;
          id?: string;
          motivo_rejeicao?: string;
          numero?: number;
          observacoes?: string;
          periodo_fim?: string;
          periodo_inicio?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "medicoes_empresa_id_contrato_id_fkey";
            columns: ["empresa_id", "contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "medicoes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "medicoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      modelo_itens: {
        Row: {
          created_at: string;
          criterio: string;
          empresa_id: string | null;
          exige_foto: boolean;
          id: string;
          modelo_id: string;
          ordem: number;
          texto: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          criterio?: string;
          empresa_id?: string | null;
          exige_foto?: boolean;
          id?: string;
          modelo_id: string;
          ordem?: number;
          texto: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          criterio?: string;
          empresa_id?: string | null;
          exige_foto?: boolean;
          id?: string;
          modelo_id?: string;
          ordem?: number;
          texto?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "modelo_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "modelo_itens_modelo_fk";
            columns: ["modelo_id"];
            isOneToOne: false;
            referencedRelation: "modelos_fvs";
            referencedColumns: ["id"];
          },
        ];
      };
      modelos_fvs: {
        Row: {
          ativo: boolean;
          atual: boolean;
          codigos_sequencia: string[];
          created_at: string;
          criado_por: string | null;
          descricao: string;
          empresa_id: string | null;
          grupo_id: string;
          id: string;
          nome: string;
          servico: string;
          updated_at: string;
          versao: number;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          atual?: boolean;
          codigos_sequencia?: string[];
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          empresa_id?: string | null;
          grupo_id: string;
          id?: string;
          nome: string;
          servico?: string;
          updated_at?: string;
          versao?: number;
        };
        Update: {
          ativo?: boolean;
          atual?: boolean;
          codigos_sequencia?: string[];
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          empresa_id?: string | null;
          grupo_id?: string;
          id?: string;
          nome?: string;
          servico?: string;
          updated_at?: string;
          versao?: number;
        };
        Relationships: [
          {
            foreignKeyName: "modelos_fvs_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      modulos: {
        Row: {
          ativo_na_plataforma: boolean;
          chave: string;
          descricao: string;
          essencial: boolean;
          grupo: string;
          nome: string;
          ordem: number;
        };
        ComputedFields: never;
        Insert: {
          ativo_na_plataforma?: boolean;
          chave: string;
          descricao?: string;
          essencial?: boolean;
          grupo?: string;
          nome: string;
          ordem?: number;
        };
        Update: {
          ativo_na_plataforma?: boolean;
          chave?: string;
          descricao?: string;
          essencial?: boolean;
          grupo?: string;
          nome?: string;
          ordem?: number;
        };
        Relationships: [];
      };
      nao_conformidades: {
        Row: {
          aberta_por: string | null;
          created_at: string;
          descricao: string;
          empresa_id: string;
          id: string;
          inspecao_id: string;
          prazo: string | null;
          resolvida_em: string | null;
          responsavel: string;
          resposta_id: string | null;
          status: Database["public"]["Enums"]["status_nc"];
          updated_at: string;
          verificada_em: string | null;
          verificada_por: string | null;
        };
        ComputedFields: never;
        Insert: {
          aberta_por?: string | null;
          created_at?: string;
          descricao: string;
          empresa_id?: string;
          id?: string;
          inspecao_id: string;
          prazo?: string | null;
          resolvida_em?: string | null;
          responsavel?: string;
          resposta_id?: string | null;
          status?: Database["public"]["Enums"]["status_nc"];
          updated_at?: string;
          verificada_em?: string | null;
          verificada_por?: string | null;
        };
        Update: {
          aberta_por?: string | null;
          created_at?: string;
          descricao?: string;
          empresa_id?: string;
          id?: string;
          inspecao_id?: string;
          prazo?: string | null;
          resolvida_em?: string | null;
          responsavel?: string;
          resposta_id?: string | null;
          status?: Database["public"]["Enums"]["status_nc"];
          updated_at?: string;
          verificada_em?: string | null;
          verificada_por?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "nao_conformidades_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "nao_conformidades_empresa_id_inspecao_id_fkey";
            columns: ["empresa_id", "inspecao_id"];
            isOneToOne: false;
            referencedRelation: "inspecoes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "nao_conformidades_empresa_id_resposta_id_fkey";
            columns: ["empresa_id", "resposta_id"];
            isOneToOne: false;
            referencedRelation: "respostas";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      orcamento_itens: {
        Row: {
          agrupador: string;
          bdi_percentual: number | null;
          codigo: string;
          codigo_sequencia: string;
          created_at: string;
          custo_unitario: number;
          descricao: string;
          empresa_id: string;
          fonte: string;
          id: string;
          nivel: number;
          numero: string;
          observacao: string;
          orcamento_id: string;
          ordem: number;
          pai_id: string | null;
          quantidade: number;
          tipo: string;
          unidade: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          agrupador?: string;
          bdi_percentual?: number | null;
          codigo?: string;
          codigo_sequencia?: string;
          created_at?: string;
          custo_unitario?: number;
          descricao: string;
          empresa_id?: string;
          fonte?: string;
          id?: string;
          nivel?: number;
          numero?: string;
          observacao?: string;
          orcamento_id: string;
          ordem?: number;
          pai_id?: string | null;
          quantidade?: number;
          tipo?: string;
          unidade?: string;
          updated_at?: string;
        };
        Update: {
          agrupador?: string;
          bdi_percentual?: number | null;
          codigo?: string;
          codigo_sequencia?: string;
          created_at?: string;
          custo_unitario?: number;
          descricao?: string;
          empresa_id?: string;
          fonte?: string;
          id?: string;
          nivel?: number;
          numero?: string;
          observacao?: string;
          orcamento_id?: string;
          ordem?: number;
          pai_id?: string | null;
          quantidade?: number;
          tipo?: string;
          unidade?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "orcamento_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orcamento_itens_empresa_id_orcamento_id_fkey";
            columns: ["empresa_id", "orcamento_id"];
            isOneToOne: false;
            referencedRelation: "orcamentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "orcamento_itens_pai_id_fkey";
            columns: ["pai_id"];
            isOneToOne: false;
            referencedRelation: "orcamento_itens";
            referencedColumns: ["id"];
          },
        ];
      };
      orcamentos: {
        Row: {
          aprovado_em: string | null;
          bdi_percentual: number;
          created_at: string;
          criado_por: string | null;
          empreendimento_id: string;
          empresa_id: string;
          encargos: string;
          id: string;
          nome: string;
          observacoes: string;
          origem_id: string | null;
          referencia_sinapi_id: string | null;
          status: string;
          substituido: boolean;
          updated_at: string;
          versao: number;
        };
        ComputedFields: never;
        Insert: {
          aprovado_em?: string | null;
          bdi_percentual?: number;
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          encargos?: string;
          id?: string;
          nome: string;
          observacoes?: string;
          origem_id?: string | null;
          referencia_sinapi_id?: string | null;
          status?: string;
          substituido?: boolean;
          updated_at?: string;
          versao?: number;
        };
        Update: {
          aprovado_em?: string | null;
          bdi_percentual?: number;
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          encargos?: string;
          id?: string;
          nome?: string;
          observacoes?: string;
          origem_id?: string | null;
          referencia_sinapi_id?: string | null;
          status?: string;
          substituido?: boolean;
          updated_at?: string;
          versao?: number;
        };
        Relationships: [
          {
            foreignKeyName: "orcamentos_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "orcamentos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orcamentos_origem_id_fkey";
            columns: ["origem_id"];
            isOneToOne: false;
            referencedRelation: "orcamentos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orcamentos_referencia_sinapi_id_fkey";
            columns: ["referencia_sinapi_id"];
            isOneToOne: false;
            referencedRelation: "sinapi_referencias";
            referencedColumns: ["id"];
          },
        ];
      };
      pagamentos: {
        Row: {
          comprovante_caminho: string | null;
          contrato_id: string;
          created_at: string;
          criado_por: string | null;
          empreendimento_id: string;
          empresa_id: string;
          forma: string;
          id: string;
          medicao_id: string | null;
          observacao: string;
          pago_em: string | null;
          parcela: number;
          status: string;
          tipo: string;
          updated_at: string;
          valor: number;
          valor_pago: number | null;
          vencimento: string;
        };
        ComputedFields: never;
        Insert: {
          comprovante_caminho?: string | null;
          contrato_id: string;
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          forma?: string;
          id?: string;
          medicao_id?: string | null;
          observacao?: string;
          pago_em?: string | null;
          parcela?: number;
          status?: string;
          tipo?: string;
          updated_at?: string;
          valor: number;
          valor_pago?: number | null;
          vencimento: string;
        };
        Update: {
          comprovante_caminho?: string | null;
          contrato_id?: string;
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          forma?: string;
          id?: string;
          medicao_id?: string | null;
          observacao?: string;
          pago_em?: string | null;
          parcela?: number;
          status?: string;
          tipo?: string;
          updated_at?: string;
          valor?: number;
          valor_pago?: number | null;
          vencimento?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pagamentos_empresa_id_contrato_id_fkey";
            columns: ["empresa_id", "contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "pagamentos_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "pagamentos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pagamentos_empresa_id_medicao_id_fkey";
            columns: ["empresa_id", "medicao_id"];
            isOneToOne: false;
            referencedRelation: "medicoes";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      perfis: {
        Row: {
          ativo: boolean;
          created_at: string;
          empresa_id: string;
          id: string;
          nome: string;
          papel: Database["public"]["Enums"]["papel_usuario"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          created_at?: string;
          empresa_id: string;
          id: string;
          nome?: string;
          papel?: Database["public"]["Enums"]["papel_usuario"];
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
          papel?: Database["public"]["Enums"]["papel_usuario"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "perfis_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      plano_modulos: {
        Row: {
          modulo_chave: string;
          plano_id: string;
        };
        ComputedFields: never;
        Insert: {
          modulo_chave: string;
          plano_id: string;
        };
        Update: {
          modulo_chave?: string;
          plano_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "plano_modulos_modulo_chave_fkey";
            columns: ["modulo_chave"];
            isOneToOne: false;
            referencedRelation: "modulos";
            referencedColumns: ["chave"];
          },
          {
            foreignKeyName: "plano_modulos_plano_id_fkey";
            columns: ["plano_id"];
            isOneToOne: false;
            referencedRelation: "planos";
            referencedColumns: ["id"];
          },
        ];
      };
      planos: {
        Row: {
          armazenamento_gb: number | null;
          ativo: boolean;
          created_at: string;
          descricao: string;
          id: string;
          max_empreendimentos: number | null;
          max_modelos_bim: number | null;
          max_usuarios: number | null;
          nome: string;
          ordem: number;
          preco_anual: number | null;
          preco_mensal: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          armazenamento_gb?: number | null;
          ativo?: boolean;
          created_at?: string;
          descricao?: string;
          id?: string;
          max_empreendimentos?: number | null;
          max_modelos_bim?: number | null;
          max_usuarios?: number | null;
          nome: string;
          ordem?: number;
          preco_anual?: number | null;
          preco_mensal?: number | null;
          updated_at?: string;
        };
        Update: {
          armazenamento_gb?: number | null;
          ativo?: boolean;
          created_at?: string;
          descricao?: string;
          id?: string;
          max_empreendimentos?: number | null;
          max_modelos_bim?: number | null;
          max_usuarios?: number | null;
          nome?: string;
          ordem?: number;
          preco_anual?: number | null;
          preco_mensal?: number | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      plataforma_admins: {
        Row: {
          ativo: boolean;
          criado_em: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          criado_em?: string;
          user_id: string;
        };
        Update: {
          ativo?: boolean;
          criado_em?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      plataforma_auditoria: {
        Row: {
          acao: string;
          antes: Json | null;
          depois: Json | null;
          em: string;
          empresa_id: string | null;
          id: string;
          tabela: string;
          usuario_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          acao: string;
          antes?: Json | null;
          depois?: Json | null;
          em?: string;
          empresa_id?: string | null;
          id?: string;
          tabela: string;
          usuario_id?: string | null;
        };
        Update: {
          acao?: string;
          antes?: Json | null;
          depois?: Json | null;
          em?: string;
          empresa_id?: string | null;
          id?: string;
          tabela?: string;
          usuario_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "plataforma_auditoria_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      plataforma_config: {
        Row: {
          carencia_dias: number;
          dias_teste_padrao: number;
          email_comercial: string;
          id: boolean;
          plano_padrao_id: string | null;
          updated_at: string;
          whatsapp_comercial: string;
        };
        ComputedFields: never;
        Insert: {
          carencia_dias?: number;
          dias_teste_padrao?: number;
          email_comercial?: string;
          id?: boolean;
          plano_padrao_id?: string | null;
          updated_at?: string;
          whatsapp_comercial?: string;
        };
        Update: {
          carencia_dias?: number;
          dias_teste_padrao?: number;
          email_comercial?: string;
          id?: boolean;
          plano_padrao_id?: string | null;
          updated_at?: string;
          whatsapp_comercial?: string;
        };
        Relationships: [
          {
            foreignKeyName: "plataforma_config_plano_padrao_id_fkey";
            columns: ["plano_padrao_id"];
            isOneToOne: false;
            referencedRelation: "planos";
            referencedColumns: ["id"];
          },
        ];
      };
      proj_anexos: {
        Row: {
          caminho: string;
          cartao_id: string;
          created_at: string;
          empresa_id: string;
          enviado_por: string | null;
          id: string;
          nome: string;
          tamanho: number;
          tipo_mime: string;
        };
        ComputedFields: never;
        Insert: {
          caminho: string;
          cartao_id: string;
          created_at?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          nome: string;
          tamanho?: number;
          tipo_mime?: string;
        };
        Update: {
          caminho?: string;
          cartao_id?: string;
          created_at?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          nome?: string;
          tamanho?: number;
          tipo_mime?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proj_anexos_empresa_id_cartao_id_fkey";
            columns: ["empresa_id", "cartao_id"];
            isOneToOne: false;
            referencedRelation: "proj_cartoes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "proj_anexos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      proj_cartoes: {
        Row: {
          arquivado: boolean;
          codigo_sequencia: string;
          concluido_em: string | null;
          created_at: string;
          criado_por: string | null;
          descricao: string;
          disciplina_id: string | null;
          empreendimento_id: string;
          empresa_id: string;
          etiquetas: string[];
          id: string;
          ifc_guid: string;
          lista_id: string;
          local_id: string | null;
          modelo_bim_id: string | null;
          ordem: number;
          pdf_marcacao_id: string | null;
          pdf_pagina: number | null;
          pdf_revisao_id: string | null;
          prazo: string | null;
          prioridade: string;
          quadro_id: string;
          responsavel_id: string | null;
          tarefa_id: string | null;
          tipo: string;
          titulo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          arquivado?: boolean;
          codigo_sequencia?: string;
          concluido_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          disciplina_id?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          etiquetas?: string[];
          id?: string;
          ifc_guid?: string;
          lista_id: string;
          local_id?: string | null;
          modelo_bim_id?: string | null;
          ordem?: number;
          pdf_marcacao_id?: string | null;
          pdf_pagina?: number | null;
          pdf_revisao_id?: string | null;
          prazo?: string | null;
          prioridade?: string;
          quadro_id: string;
          responsavel_id?: string | null;
          tarefa_id?: string | null;
          tipo?: string;
          titulo: string;
          updated_at?: string;
        };
        Update: {
          arquivado?: boolean;
          codigo_sequencia?: string;
          concluido_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          disciplina_id?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          etiquetas?: string[];
          id?: string;
          ifc_guid?: string;
          lista_id?: string;
          local_id?: string | null;
          modelo_bim_id?: string | null;
          ordem?: number;
          pdf_marcacao_id?: string | null;
          pdf_pagina?: number | null;
          pdf_revisao_id?: string | null;
          prazo?: string | null;
          prioridade?: string;
          quadro_id?: string;
          responsavel_id?: string | null;
          tarefa_id?: string | null;
          tipo?: string;
          titulo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proj_cartoes_empresa_id_empreendimento_id_disciplina_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "disciplina_id"];
            isOneToOne: false;
            referencedRelation: "proj_disciplinas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "proj_cartoes_empresa_id_empreendimento_id_local_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "local_id"];
            isOneToOne: false;
            referencedRelation: "locais";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "proj_cartoes_empresa_id_empreendimento_id_pdf_marcacao_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "pdf_marcacao_id"];
            isOneToOne: false;
            referencedRelation: "proj_pdf_marcacoes";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "proj_cartoes_empresa_id_empreendimento_id_pdf_revisao_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "pdf_revisao_id"];
            isOneToOne: false;
            referencedRelation: "proj_revisoes";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "proj_cartoes_empresa_id_empreendimento_id_quadro_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "quadro_id"];
            isOneToOne: false;
            referencedRelation: "proj_quadros";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "proj_cartoes_empresa_id_empreendimento_id_tarefa_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "proj_cartoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "proj_cartoes_empresa_id_modelo_bim_id_fkey";
            columns: ["empresa_id", "modelo_bim_id"];
            isOneToOne: false;
            referencedRelation: "bim_modelos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "proj_cartoes_empresa_id_quadro_id_lista_id_fkey";
            columns: ["empresa_id", "quadro_id", "lista_id"];
            isOneToOne: false;
            referencedRelation: "proj_listas";
            referencedColumns: ["empresa_id", "quadro_id", "id"];
          },
          {
            foreignKeyName: "proj_cartoes_responsavel_id_fkey";
            columns: ["responsavel_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
        ];
      };
      proj_checklist_itens: {
        Row: {
          cartao_id: string;
          created_at: string;
          criado_por: string | null;
          empresa_id: string;
          feito: boolean;
          id: string;
          ordem: number;
          texto: string;
        };
        ComputedFields: never;
        Insert: {
          cartao_id: string;
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          feito?: boolean;
          id?: string;
          ordem?: number;
          texto: string;
        };
        Update: {
          cartao_id?: string;
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          feito?: boolean;
          id?: string;
          ordem?: number;
          texto?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proj_checklist_itens_empresa_id_cartao_id_fkey";
            columns: ["empresa_id", "cartao_id"];
            isOneToOne: false;
            referencedRelation: "proj_cartoes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "proj_checklist_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      proj_comentarios: {
        Row: {
          autor_id: string | null;
          cartao_id: string;
          created_at: string;
          editado_em: string | null;
          empresa_id: string;
          id: string;
          mencoes: string[];
          texto: string;
        };
        ComputedFields: never;
        Insert: {
          autor_id?: string | null;
          cartao_id: string;
          created_at?: string;
          editado_em?: string | null;
          empresa_id?: string;
          id?: string;
          mencoes?: string[];
          texto: string;
        };
        Update: {
          autor_id?: string | null;
          cartao_id?: string;
          created_at?: string;
          editado_em?: string | null;
          empresa_id?: string;
          id?: string;
          mencoes?: string[];
          texto?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proj_comentarios_empresa_id_cartao_id_fkey";
            columns: ["empresa_id", "cartao_id"];
            isOneToOne: false;
            referencedRelation: "proj_cartoes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "proj_comentarios_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      proj_disciplinas: {
        Row: {
          cor: string;
          created_at: string;
          email: string;
          empreendimento_id: string;
          empresa_id: string;
          empresa_projetista: string;
          id: string;
          nome: string;
          ordem: number;
          responsavel: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cor?: string;
          created_at?: string;
          email?: string;
          empreendimento_id: string;
          empresa_id?: string;
          empresa_projetista?: string;
          id?: string;
          nome: string;
          ordem?: number;
          responsavel?: string;
          updated_at?: string;
        };
        Update: {
          cor?: string;
          created_at?: string;
          email?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          empresa_projetista?: string;
          id?: string;
          nome?: string;
          ordem?: number;
          responsavel?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proj_disciplinas_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "proj_disciplinas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      proj_historico: {
        Row: {
          cartao_id: string;
          de_lista_id: string | null;
          de_nome: string;
          em: string;
          empresa_id: string;
          id: string;
          para_lista_id: string | null;
          para_nome: string;
          usuario_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          cartao_id: string;
          de_lista_id?: string | null;
          de_nome?: string;
          em?: string;
          empresa_id: string;
          id?: string;
          para_lista_id?: string | null;
          para_nome?: string;
          usuario_id?: string | null;
        };
        Update: {
          cartao_id?: string;
          de_lista_id?: string | null;
          de_nome?: string;
          em?: string;
          empresa_id?: string;
          id?: string;
          para_lista_id?: string | null;
          para_nome?: string;
          usuario_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "proj_historico_empresa_id_cartao_id_fkey";
            columns: ["empresa_id", "cartao_id"];
            isOneToOne: false;
            referencedRelation: "proj_cartoes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "proj_historico_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      proj_listas: {
        Row: {
          conclusao: boolean;
          created_at: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          limite_wip: number | null;
          nome: string;
          ordem: number;
          quadro_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          conclusao?: boolean;
          created_at?: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          limite_wip?: number | null;
          nome: string;
          ordem?: number;
          quadro_id: string;
          updated_at?: string;
        };
        Update: {
          conclusao?: boolean;
          created_at?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          limite_wip?: number | null;
          nome?: string;
          ordem?: number;
          quadro_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proj_listas_empresa_id_empreendimento_id_quadro_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "quadro_id"];
            isOneToOne: false;
            referencedRelation: "proj_quadros";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "proj_listas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      proj_pdf_marcacoes: {
        Row: {
          autor_id: string | null;
          cor: string;
          created_at: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          pagina: number;
          pontos: NonNullable<Json>;
          revisao_id: string;
          texto: string;
          tipo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          autor_id?: string | null;
          cor?: string;
          created_at?: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          pagina: number;
          pontos: NonNullable<Json>;
          revisao_id: string;
          texto?: string;
          tipo: string;
          updated_at?: string;
        };
        Update: {
          autor_id?: string | null;
          cor?: string;
          created_at?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          pagina?: number;
          pontos?: NonNullable<Json>;
          revisao_id?: string;
          texto?: string;
          tipo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proj_pdf_marcacoes_empresa_id_empreendimento_id_revisao_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "revisao_id"];
            isOneToOne: false;
            referencedRelation: "proj_revisoes";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "proj_pdf_marcacoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      proj_quadros: {
        Row: {
          arquivado: boolean;
          created_at: string;
          criado_por: string | null;
          descricao: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          modelo: string;
          nome: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          arquivado?: boolean;
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          modelo?: string;
          nome: string;
          updated_at?: string;
        };
        Update: {
          arquivado?: boolean;
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          modelo?: string;
          nome?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proj_quadros_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "proj_quadros_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      proj_revisoes: {
        Row: {
          arquivo_nome: string;
          arquivo_path: string | null;
          arquivo_sha256: string | null;
          codigo: string;
          created_at: string;
          data: string;
          disciplina_id: string | null;
          empreendimento_id: string;
          empresa_id: string;
          enviado_por: string | null;
          id: string;
          miniatura_path: string | null;
          observacao: string;
          paginas: number | null;
          revisao: string;
          status: string;
          tamanho: number;
          titulo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          arquivo_nome?: string;
          arquivo_path?: string | null;
          arquivo_sha256?: string | null;
          codigo: string;
          created_at?: string;
          data?: string;
          disciplina_id?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          miniatura_path?: string | null;
          observacao?: string;
          paginas?: number | null;
          revisao?: string;
          status?: string;
          tamanho?: number;
          titulo?: string;
          updated_at?: string;
        };
        Update: {
          arquivo_nome?: string;
          arquivo_path?: string | null;
          arquivo_sha256?: string | null;
          codigo?: string;
          created_at?: string;
          data?: string;
          disciplina_id?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          miniatura_path?: string | null;
          observacao?: string;
          paginas?: number | null;
          revisao?: string;
          status?: string;
          tamanho?: number;
          titulo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proj_revisoes_empresa_id_empreendimento_id_disciplina_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "disciplina_id"];
            isOneToOne: false;
            referencedRelation: "proj_disciplinas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "proj_revisoes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "proj_revisoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      rdo_assinaturas: {
        Row: {
          assinado_em: string;
          assinatura: string;
          cargo: string;
          diario_id: string;
          empresa_id: string;
          id: string;
          nome: string;
          papel: string;
        };
        ComputedFields: never;
        Insert: {
          assinado_em?: string;
          assinatura: string;
          cargo?: string;
          diario_id: string;
          empresa_id?: string;
          id?: string;
          nome: string;
          papel: string;
        };
        Update: {
          assinado_em?: string;
          assinatura?: string;
          cargo?: string;
          diario_id?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
          papel?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rdo_assinaturas_empresa_id_diario_id_fkey";
            columns: ["empresa_id", "diario_id"];
            isOneToOne: false;
            referencedRelation: "rdo_diarios";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_assinaturas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      rdo_atividades: {
        Row: {
          avanco_no_dia: number | null;
          codigo_sequencia: string;
          descricao: string;
          diario_id: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          executou: boolean;
          id: string;
          local_id: string | null;
          observacao: string;
          ordem: number;
          tarefa_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          avanco_no_dia?: number | null;
          codigo_sequencia?: string;
          descricao: string;
          diario_id: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          executou?: boolean;
          id?: string;
          local_id?: string | null;
          observacao?: string;
          ordem?: number;
          tarefa_id?: string | null;
        };
        Update: {
          avanco_no_dia?: number | null;
          codigo_sequencia?: string;
          descricao?: string;
          diario_id?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          executou?: boolean;
          id?: string;
          local_id?: string | null;
          observacao?: string;
          ordem?: number;
          tarefa_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "rdo_atividades_empresa_id_diario_id_fkey";
            columns: ["empresa_id", "diario_id"];
            isOneToOne: false;
            referencedRelation: "rdo_diarios";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_atividades_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_atividades_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rdo_atividades_local_id_fkey";
            columns: ["local_id"];
            isOneToOne: false;
            referencedRelation: "locais";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rdo_atividades_tarefa_id_fkey";
            columns: ["tarefa_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["id"];
          },
        ];
      };
      rdo_configuracoes: {
        Row: {
          agenda_tarefas: boolean;
          chuva_impraticavel_mm: number;
          empresa_id: string;
          frentes_externas: string[];
          tempestade_impraticavel: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          agenda_tarefas?: boolean;
          chuva_impraticavel_mm?: number;
          empresa_id?: string;
          frentes_externas?: string[];
          tempestade_impraticavel?: boolean;
          updated_at?: string;
        };
        Update: {
          agenda_tarefas?: boolean;
          chuva_impraticavel_mm?: number;
          empresa_id?: string;
          frentes_externas?: string[];
          tempestade_impraticavel?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rdo_configuracoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: true;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      rdo_diarios: {
        Row: {
          clima: NonNullable<Json>;
          comentario_fiscal: string;
          created_at: string;
          criado_por: string | null;
          data: string;
          empreendimento_id: string;
          empresa_id: string;
          fechado_em: string | null;
          fechado_por: string | null;
          horario_fim: string | null;
          horario_inicio: string | null;
          id: string;
          justificativa_sem_efetivo: string;
          numero: number;
          observacoes_gerais: string;
          status: string;
          temp_max: number | null;
          temp_min: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          clima?: NonNullable<Json>;
          comentario_fiscal?: string;
          created_at?: string;
          criado_por?: string | null;
          data: string;
          empreendimento_id: string;
          empresa_id?: string;
          fechado_em?: string | null;
          fechado_por?: string | null;
          horario_fim?: string | null;
          horario_inicio?: string | null;
          id?: string;
          justificativa_sem_efetivo?: string;
          numero?: number;
          observacoes_gerais?: string;
          status?: string;
          temp_max?: number | null;
          temp_min?: number | null;
          updated_at?: string;
        };
        Update: {
          clima?: NonNullable<Json>;
          comentario_fiscal?: string;
          created_at?: string;
          criado_por?: string | null;
          data?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          fechado_em?: string | null;
          fechado_por?: string | null;
          horario_fim?: string | null;
          horario_inicio?: string | null;
          id?: string;
          justificativa_sem_efetivo?: string;
          numero?: number;
          observacoes_gerais?: string;
          status?: string;
          temp_max?: number | null;
          temp_min?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rdo_diarios_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_diarios_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      rdo_efetivo: {
        Row: {
          diario_id: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          funcao: string;
          horas: number | null;
          id: string;
          origem: string;
          quantidade: number;
        };
        ComputedFields: never;
        Insert: {
          diario_id: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          funcao: string;
          horas?: number | null;
          id?: string;
          origem?: string;
          quantidade: number;
        };
        Update: {
          diario_id?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          funcao?: string;
          horas?: number | null;
          id?: string;
          origem?: string;
          quantidade?: number;
        };
        Relationships: [
          {
            foreignKeyName: "rdo_efetivo_empresa_id_diario_id_fkey";
            columns: ["empresa_id", "diario_id"];
            isOneToOne: false;
            referencedRelation: "rdo_diarios";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_efetivo_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_efetivo_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      rdo_equipamentos: {
        Row: {
          descricao: string;
          diario_id: string;
          empresa_id: string;
          id: string;
          quantidade: number;
          situacao: string;
        };
        ComputedFields: never;
        Insert: {
          descricao: string;
          diario_id: string;
          empresa_id?: string;
          id?: string;
          quantidade?: number;
          situacao?: string;
        };
        Update: {
          descricao?: string;
          diario_id?: string;
          empresa_id?: string;
          id?: string;
          quantidade?: number;
          situacao?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rdo_equipamentos_empresa_id_diario_id_fkey";
            columns: ["empresa_id", "diario_id"];
            isOneToOne: false;
            referencedRelation: "rdo_diarios";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_equipamentos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      rdo_fotos: {
        Row: {
          atividade_id: string | null;
          caminho: string;
          created_at: string;
          diario_id: string;
          empresa_id: string;
          enviado_por: string | null;
          id: string;
          legenda: string;
          local_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          atividade_id?: string | null;
          caminho: string;
          created_at?: string;
          diario_id: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          legenda?: string;
          local_id?: string | null;
        };
        Update: {
          atividade_id?: string | null;
          caminho?: string;
          created_at?: string;
          diario_id?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          legenda?: string;
          local_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "rdo_fotos_atividade_id_fkey";
            columns: ["atividade_id"];
            isOneToOne: false;
            referencedRelation: "rdo_atividades";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rdo_fotos_empresa_id_diario_id_fkey";
            columns: ["empresa_id", "diario_id"];
            isOneToOne: false;
            referencedRelation: "rdo_diarios";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_fotos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rdo_fotos_local_id_fkey";
            columns: ["local_id"];
            isOneToOne: false;
            referencedRelation: "locais";
            referencedColumns: ["id"];
          },
        ];
      };
      rdo_materiais: {
        Row: {
          descricao: string;
          diario_id: string;
          empresa_id: string;
          fornecedor: string;
          id: string;
          nota_fiscal: string;
          quantidade: number | null;
          unidade: string;
        };
        ComputedFields: never;
        Insert: {
          descricao: string;
          diario_id: string;
          empresa_id?: string;
          fornecedor?: string;
          id?: string;
          nota_fiscal?: string;
          quantidade?: number | null;
          unidade?: string;
        };
        Update: {
          descricao?: string;
          diario_id?: string;
          empresa_id?: string;
          fornecedor?: string;
          id?: string;
          nota_fiscal?: string;
          quantidade?: number | null;
          unidade?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rdo_materiais_empresa_id_diario_id_fkey";
            columns: ["empresa_id", "diario_id"];
            isOneToOne: false;
            referencedRelation: "rdo_diarios";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_materiais_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      rdo_ocorrencias: {
        Row: {
          descricao: string;
          diario_id: string;
          empresa_id: string;
          horario: string | null;
          id: string;
          impacto: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          descricao: string;
          diario_id: string;
          empresa_id?: string;
          horario?: string | null;
          id?: string;
          impacto?: string;
          tipo: string;
        };
        Update: {
          descricao?: string;
          diario_id?: string;
          empresa_id?: string;
          horario?: string | null;
          id?: string;
          impacto?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rdo_ocorrencias_empresa_id_diario_id_fkey";
            columns: ["empresa_id", "diario_id"];
            isOneToOne: false;
            referencedRelation: "rdo_diarios";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_ocorrencias_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      rdo_reaberturas: {
        Row: {
          created_at: string;
          diario_id: string;
          empresa_id: string;
          id: string;
          motivo: string;
          reaberto_por: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          diario_id: string;
          empresa_id?: string;
          id?: string;
          motivo: string;
          reaberto_por?: string | null;
        };
        Update: {
          created_at?: string;
          diario_id?: string;
          empresa_id?: string;
          id?: string;
          motivo?: string;
          reaberto_por?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "rdo_reaberturas_empresa_id_diario_id_fkey";
            columns: ["empresa_id", "diario_id"];
            isOneToOne: false;
            referencedRelation: "rdo_diarios";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "rdo_reaberturas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      respostas: {
        Row: {
          created_at: string;
          criterio: string;
          empresa_id: string;
          exige_foto: boolean;
          id: string;
          inspecao_id: string;
          item_id: string | null;
          observacao: string;
          ordem: number;
          resultado: Database["public"]["Enums"]["resultado_item"] | null;
          texto: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          criterio?: string;
          empresa_id?: string;
          exige_foto?: boolean;
          id?: string;
          inspecao_id: string;
          item_id?: string | null;
          observacao?: string;
          ordem?: number;
          resultado?: Database["public"]["Enums"]["resultado_item"] | null;
          texto: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          criterio?: string;
          empresa_id?: string;
          exige_foto?: boolean;
          id?: string;
          inspecao_id?: string;
          item_id?: string | null;
          observacao?: string;
          ordem?: number;
          resultado?: Database["public"]["Enums"]["resultado_item"] | null;
          texto?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "respostas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "respostas_empresa_id_inspecao_id_fkey";
            columns: ["empresa_id", "inspecao_id"];
            isOneToOne: false;
            referencedRelation: "inspecoes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "respostas_item_fk";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "modelo_itens";
            referencedColumns: ["id"];
          },
        ];
      };
      seq_atividades: {
        Row: {
          ativo: boolean;
          codigo: string;
          depende: string[];
          dias: number;
          empresa_id: string;
          frente: string;
          nome: string;
          nota: string;
          ordem: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          codigo: string;
          depende?: string[];
          dias?: number;
          empresa_id?: string;
          frente: string;
          nome: string;
          nota?: string;
          ordem?: number;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          codigo?: string;
          depende?: string[];
          dias?: number;
          empresa_id?: string;
          frente?: string;
          nome?: string;
          nota?: string;
          ordem?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "seq_atividades_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "seq_atividades_empresa_id_frente_fkey";
            columns: ["empresa_id", "frente"];
            isOneToOne: false;
            referencedRelation: "seq_frentes";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      seq_frentes: {
        Row: {
          ativo: boolean;
          descricao: string;
          empresa_id: string;
          id: string;
          nome: string;
          ordem: number;
          por_pavimento: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          descricao?: string;
          empresa_id?: string;
          id: string;
          nome: string;
          ordem?: number;
          por_pavimento?: boolean;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          descricao?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
          ordem?: number;
          por_pavimento?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "seq_frentes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      seq_padrao_depende: {
        Row: {
          codigo: string;
          depende: string[];
        };
        ComputedFields: never;
        Insert: {
          codigo: string;
          depende?: string[];
        };
        Update: {
          codigo?: string;
          depende?: string[];
        };
        Relationships: [];
      };
      sinapi_composicao_itens: {
        Row: {
          coeficiente: number;
          composicao_codigo: string;
          custo_unitario: number | null;
          id: number;
          item_codigo: string;
          referencia_id: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          coeficiente: number;
          composicao_codigo: string;
          custo_unitario?: number | null;
          id?: never;
          item_codigo: string;
          referencia_id: string;
          tipo: string;
        };
        Update: {
          coeficiente?: number;
          composicao_codigo?: string;
          custo_unitario?: number | null;
          id?: never;
          item_codigo?: string;
          referencia_id?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sinapi_composicao_itens_referencia_id_fkey";
            columns: ["referencia_id"];
            isOneToOne: false;
            referencedRelation: "sinapi_referencias";
            referencedColumns: ["id"];
          },
        ];
      };
      sinapi_composicoes: {
        Row: {
          codigo: string;
          custo_equipamento: number | null;
          custo_mao_obra: number | null;
          custo_material: number | null;
          custo_total: number | null;
          descricao: string;
          grupo: string;
          id: number;
          referencia_id: string;
          unidade: string;
        };
        ComputedFields: never;
        Insert: {
          codigo: string;
          custo_equipamento?: number | null;
          custo_mao_obra?: number | null;
          custo_material?: number | null;
          custo_total?: number | null;
          descricao: string;
          grupo?: string;
          id?: never;
          referencia_id: string;
          unidade?: string;
        };
        Update: {
          codigo?: string;
          custo_equipamento?: number | null;
          custo_mao_obra?: number | null;
          custo_material?: number | null;
          custo_total?: number | null;
          descricao?: string;
          grupo?: string;
          id?: never;
          referencia_id?: string;
          unidade?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sinapi_composicoes_referencia_id_fkey";
            columns: ["referencia_id"];
            isOneToOne: false;
            referencedRelation: "sinapi_referencias";
            referencedColumns: ["id"];
          },
        ];
      };
      sinapi_insumos: {
        Row: {
          classe: string;
          codigo: string;
          descricao: string;
          id: number;
          origem_preco: string;
          preco: number | null;
          referencia_id: string;
          unidade: string;
        };
        ComputedFields: never;
        Insert: {
          classe?: string;
          codigo: string;
          descricao: string;
          id?: never;
          origem_preco?: string;
          preco?: number | null;
          referencia_id: string;
          unidade?: string;
        };
        Update: {
          classe?: string;
          codigo?: string;
          descricao?: string;
          id?: never;
          origem_preco?: string;
          preco?: number | null;
          referencia_id?: string;
          unidade?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sinapi_insumos_referencia_id_fkey";
            columns: ["referencia_id"];
            isOneToOne: false;
            referencedRelation: "sinapi_referencias";
            referencedColumns: ["id"];
          },
        ];
      };
      sinapi_referencias: {
        Row: {
          arquivo: string;
          desonerado: boolean;
          id: string;
          importado_em: string;
          importado_por: string | null;
          mes_referencia: string;
          total_composicoes: number;
          total_insumos: number;
          total_itens: number;
          uf: string;
        };
        ComputedFields: never;
        Insert: {
          arquivo?: string;
          desonerado: boolean;
          id?: string;
          importado_em?: string;
          importado_por?: string | null;
          mes_referencia: string;
          total_composicoes?: number;
          total_insumos?: number;
          total_itens?: number;
          uf: string;
        };
        Update: {
          arquivo?: string;
          desonerado?: boolean;
          id?: string;
          importado_em?: string;
          importado_por?: string | null;
          mes_referencia?: string;
          total_composicoes?: number;
          total_insumos?: number;
          total_itens?: number;
          uf?: string;
        };
        Relationships: [];
      };
      sst_acoes: {
        Row: {
          correcao: string;
          correcao_fotos: string[];
          corrigida_em: string | null;
          corrigida_por: string | null;
          created_at: string;
          criado_por: string | null;
          descricao: string;
          empreendimento_id: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          gravidade: string | null;
          id: string;
          notificada_em: string | null;
          numero: number;
          ocorrencia_id: string | null;
          origem: string;
          prazo: string | null;
          responsavel_id: string | null;
          responsavel_texto: string;
          resposta_id: string | null;
          risco_id: string | null;
          status: string;
          updated_at: string;
          verificada_em: string | null;
          verificada_por: string | null;
        };
        ComputedFields: never;
        Insert: {
          correcao?: string;
          correcao_fotos?: string[];
          corrigida_em?: string | null;
          corrigida_por?: string | null;
          created_at?: string;
          criado_por?: string | null;
          descricao: string;
          empreendimento_id: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          gravidade?: string | null;
          id?: string;
          notificada_em?: string | null;
          numero?: number;
          ocorrencia_id?: string | null;
          origem?: string;
          prazo?: string | null;
          responsavel_id?: string | null;
          responsavel_texto?: string;
          resposta_id?: string | null;
          risco_id?: string | null;
          status?: string;
          updated_at?: string;
          verificada_em?: string | null;
          verificada_por?: string | null;
        };
        Update: {
          correcao?: string;
          correcao_fotos?: string[];
          corrigida_em?: string | null;
          corrigida_por?: string | null;
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          empreendimento_id?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          gravidade?: string | null;
          id?: string;
          notificada_em?: string | null;
          numero?: number;
          ocorrencia_id?: string | null;
          origem?: string;
          prazo?: string | null;
          responsavel_id?: string | null;
          responsavel_texto?: string;
          resposta_id?: string | null;
          risco_id?: string | null;
          status?: string;
          updated_at?: string;
          verificada_em?: string | null;
          verificada_por?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sst_acoes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_acoes_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_acoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_acoes_ocorrencia";
            columns: ["ocorrencia_id"];
            isOneToOne: false;
            referencedRelation: "sst_ocorrencias";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_acoes_resposta_id_fkey";
            columns: ["resposta_id"];
            isOneToOne: false;
            referencedRelation: "sst_respostas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_acoes_risco_id_fkey";
            columns: ["risco_id"];
            isOneToOne: false;
            referencedRelation: "sst_riscos";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_base_modelos: {
        Row: {
          gravidade: string;
          nome: string;
          ordem: number;
          referencia_nr: string;
          tema: string;
          texto: string;
        };
        ComputedFields: never;
        Insert: {
          gravidade?: string;
          nome: string;
          ordem: number;
          referencia_nr: string;
          tema: string;
          texto: string;
        };
        Update: {
          gravidade?: string;
          nome?: string;
          ordem?: number;
          referencia_nr?: string;
          tema?: string;
          texto?: string;
        };
        Relationships: [];
      };
      sst_base_requisitos: {
        Row: {
          funcao: string;
          requisito: string;
        };
        ComputedFields: never;
        Insert: {
          funcao: string;
          requisito: string;
        };
        Update: {
          funcao?: string;
          requisito?: string;
        };
        Relationships: [];
      };
      sst_base_temas: {
        Row: {
          conteudo: string;
          nr: string;
          titulo: string;
        };
        ComputedFields: never;
        Insert: {
          conteudo: string;
          nr: string;
          titulo: string;
        };
        Update: {
          conteudo?: string;
          nr?: string;
          titulo?: string;
        };
        Relationships: [];
      };
      sst_config: {
        Row: {
          aviso_dias: number;
          empresa_id: string;
          horas_por_dia: number;
          inicio_contagem: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          aviso_dias?: number;
          empresa_id?: string;
          horas_por_dia?: number;
          inicio_contagem?: string | null;
          updated_at?: string;
        };
        Update: {
          aviso_dias?: number;
          empresa_id?: string;
          horas_por_dia?: number;
          inicio_contagem?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_config_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: true;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_dds: {
        Row: {
          conteudo: string;
          created_at: string;
          data: string;
          duracao_min: number;
          empreendimento_id: string;
          empresa_id: string;
          foto_path: string | null;
          id: string;
          observacao: string;
          responsavel_id: string | null;
          tema: string;
          tema_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          conteudo?: string;
          created_at?: string;
          data?: string;
          duracao_min?: number;
          empreendimento_id: string;
          empresa_id?: string;
          foto_path?: string | null;
          id?: string;
          observacao?: string;
          responsavel_id?: string | null;
          tema: string;
          tema_id?: string | null;
        };
        Update: {
          conteudo?: string;
          created_at?: string;
          data?: string;
          duracao_min?: number;
          empreendimento_id?: string;
          empresa_id?: string;
          foto_path?: string | null;
          id?: string;
          observacao?: string;
          responsavel_id?: string | null;
          tema?: string;
          tema_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sst_dds_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_dds_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_dds_tema_id_fkey";
            columns: ["tema_id"];
            isOneToOne: false;
            referencedRelation: "sst_temas_dds";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_dds_presencas: {
        Row: {
          dds_id: string;
          empresa_id: string;
          trabalhador_id: string;
        };
        ComputedFields: never;
        Insert: {
          dds_id: string;
          empresa_id?: string;
          trabalhador_id: string;
        };
        Update: {
          dds_id?: string;
          empresa_id?: string;
          trabalhador_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_dds_presencas_dds_id_fkey";
            columns: ["dds_id"];
            isOneToOne: false;
            referencedRelation: "sst_dds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_dds_presencas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_dds_presencas_trabalhador_id_fkey";
            columns: ["trabalhador_id"];
            isOneToOne: false;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_docs_empreiteira: {
        Row: {
          arquivo_path: string | null;
          created_at: string;
          emissao: string | null;
          empreiteiro_id: string;
          empresa_id: string;
          id: string;
          numero: string;
          observacao: string;
          tipo: string;
          validade: string | null;
        };
        ComputedFields: never;
        Insert: {
          arquivo_path?: string | null;
          created_at?: string;
          emissao?: string | null;
          empreiteiro_id: string;
          empresa_id?: string;
          id?: string;
          numero?: string;
          observacao?: string;
          tipo: string;
          validade?: string | null;
        };
        Update: {
          arquivo_path?: string | null;
          created_at?: string;
          emissao?: string | null;
          empreiteiro_id?: string;
          empresa_id?: string;
          id?: string;
          numero?: string;
          observacao?: string;
          tipo?: string;
          validade?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sst_docs_empreiteira_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_docs_empreiteira_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_docs_obra: {
        Row: {
          arquivo_path: string | null;
          art_rrt: string;
          created_at: string;
          criado_por: string | null;
          emissao: string | null;
          empreendimento_id: string;
          empresa_id: string;
          fase: string | null;
          id: string;
          observacao: string;
          responsavel: string;
          tipo: string;
          titulo: string;
          validade: string | null;
          versao: number;
        };
        ComputedFields: never;
        Insert: {
          arquivo_path?: string | null;
          art_rrt?: string;
          created_at?: string;
          criado_por?: string | null;
          emissao?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          fase?: string | null;
          id?: string;
          observacao?: string;
          responsavel?: string;
          tipo: string;
          titulo?: string;
          validade?: string | null;
          versao?: number;
        };
        Update: {
          arquivo_path?: string | null;
          art_rrt?: string;
          created_at?: string;
          criado_por?: string | null;
          emissao?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          fase?: string | null;
          id?: string;
          observacao?: string;
          responsavel?: string;
          tipo?: string;
          titulo?: string;
          validade?: string | null;
          versao?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sst_docs_obra_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_docs_obra_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_docs_trabalhador: {
        Row: {
          arquivo_path: string | null;
          created_at: string;
          criado_por: string | null;
          emissao: string | null;
          empresa_id: string;
          id: string;
          observacao: string;
          tipo: string;
          trabalhador_id: string;
          validade: string | null;
        };
        ComputedFields: never;
        Insert: {
          arquivo_path?: string | null;
          created_at?: string;
          criado_por?: string | null;
          emissao?: string | null;
          empresa_id?: string;
          id?: string;
          observacao?: string;
          tipo: string;
          trabalhador_id: string;
          validade?: string | null;
        };
        Update: {
          arquivo_path?: string | null;
          created_at?: string;
          criado_por?: string | null;
          emissao?: string | null;
          empresa_id?: string;
          id?: string;
          observacao?: string;
          tipo?: string;
          trabalhador_id?: string;
          validade?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sst_docs_trabalhador_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_docs_trabalhador_trabalhador_id_fkey";
            columns: ["trabalhador_id"];
            isOneToOne: false;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_epi_movs: {
        Row: {
          assinatura: string | null;
          ca: string;
          ca_validade: string | null;
          created_at: string;
          data: string;
          empreendimento_id: string;
          empresa_id: string;
          epi_id: string;
          est_movimento_id: string | null;
          foto_path: string | null;
          id: string;
          observacao: string;
          quantidade: number;
          registrado_por: string | null;
          tipo: string;
          trabalhador_id: string;
        };
        ComputedFields: never;
        Insert: {
          assinatura?: string | null;
          ca?: string;
          ca_validade?: string | null;
          created_at?: string;
          data?: string;
          empreendimento_id: string;
          empresa_id?: string;
          epi_id: string;
          est_movimento_id?: string | null;
          foto_path?: string | null;
          id?: string;
          observacao?: string;
          quantidade?: number;
          registrado_por?: string | null;
          tipo?: string;
          trabalhador_id: string;
        };
        Update: {
          assinatura?: string | null;
          ca?: string;
          ca_validade?: string | null;
          created_at?: string;
          data?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          epi_id?: string;
          est_movimento_id?: string | null;
          foto_path?: string | null;
          id?: string;
          observacao?: string;
          quantidade?: number;
          registrado_por?: string | null;
          tipo?: string;
          trabalhador_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_epi_movs_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_epi_movs_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_epi_movs_epi_id_fkey";
            columns: ["epi_id"];
            isOneToOne: false;
            referencedRelation: "sst_epis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_epi_movs_trabalhador_id_fkey";
            columns: ["trabalhador_id"];
            isOneToOne: false;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_epis: {
        Row: {
          ativo: boolean;
          ca: string;
          ca_validade: string | null;
          created_at: string;
          empresa_id: string;
          est_item_id: string | null;
          id: string;
          nome: string;
          troca_dias: number | null;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          ca?: string;
          ca_validade?: string | null;
          created_at?: string;
          empresa_id?: string;
          est_item_id?: string | null;
          id?: string;
          nome: string;
          troca_dias?: number | null;
        };
        Update: {
          ativo?: boolean;
          ca?: string;
          ca_validade?: string | null;
          created_at?: string;
          empresa_id?: string;
          est_item_id?: string | null;
          id?: string;
          nome?: string;
          troca_dias?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "sst_epis_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_epis_est_item_id_fkey";
            columns: ["est_item_id"];
            isOneToOne: false;
            referencedRelation: "est_itens";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_inspecoes: {
        Row: {
          aprovada_em: string | null;
          aprovada_por: string | null;
          assinatura: string | null;
          concluida_em: string | null;
          created_at: string;
          data: string;
          empreendimento_id: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          id: string;
          inspetor_id: string | null;
          local_id: string | null;
          local_texto: string;
          modelo_id: string | null;
          modelo_nome: string;
          nota: number | null;
          numero: number;
          observacoes: string;
          status: string;
          tema: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          aprovada_em?: string | null;
          aprovada_por?: string | null;
          assinatura?: string | null;
          concluida_em?: string | null;
          created_at?: string;
          data?: string;
          empreendimento_id: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          id?: string;
          inspetor_id?: string | null;
          local_id?: string | null;
          local_texto?: string;
          modelo_id?: string | null;
          modelo_nome?: string;
          nota?: number | null;
          numero?: number;
          observacoes?: string;
          status?: string;
          tema?: string;
          updated_at?: string;
        };
        Update: {
          aprovada_em?: string | null;
          aprovada_por?: string | null;
          assinatura?: string | null;
          concluida_em?: string | null;
          created_at?: string;
          data?: string;
          empreendimento_id?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          id?: string;
          inspetor_id?: string | null;
          local_id?: string | null;
          local_texto?: string;
          modelo_id?: string | null;
          modelo_nome?: string;
          nota?: number | null;
          numero?: number;
          observacoes?: string;
          status?: string;
          tema?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_inspecoes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_inspecoes_empresa_id_empreendimento_id_local_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "local_id"];
            isOneToOne: false;
            referencedRelation: "locais";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "sst_inspecoes_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_inspecoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_inspecoes_modelo_id_fkey";
            columns: ["modelo_id"];
            isOneToOne: false;
            referencedRelation: "sst_modelos";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_modelo_itens: {
        Row: {
          empresa_id: string;
          gravidade_padrao: string;
          id: string;
          modelo_id: string;
          ordem: number;
          referencia_nr: string;
          texto: string;
        };
        ComputedFields: never;
        Insert: {
          empresa_id?: string;
          gravidade_padrao?: string;
          id?: string;
          modelo_id: string;
          ordem?: number;
          referencia_nr?: string;
          texto: string;
        };
        Update: {
          empresa_id?: string;
          gravidade_padrao?: string;
          id?: string;
          modelo_id?: string;
          ordem?: number;
          referencia_nr?: string;
          texto?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_modelo_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_modelo_itens_empresa_id_modelo_id_fkey";
            columns: ["empresa_id", "modelo_id"];
            isOneToOne: false;
            referencedRelation: "sst_modelos";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      sst_modelos: {
        Row: {
          ativo: boolean;
          created_at: string;
          descricao: string;
          empresa_id: string;
          id: string;
          nome: string;
          semeado: boolean;
          tema: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          created_at?: string;
          descricao?: string;
          empresa_id?: string;
          id?: string;
          nome: string;
          semeado?: boolean;
          tema: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          descricao?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
          semeado?: boolean;
          tema?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_modelos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_ocorrencias: {
        Row: {
          cat_emitida: boolean;
          cat_numero: string;
          created_at: string;
          data: string;
          descricao: string;
          dias_debitados: number;
          dias_perdidos: number;
          empreendimento_id: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          encerrada_em: string | null;
          encerrada_por: string | null;
          fotos: string[];
          gravidade: string;
          hora: string | null;
          id: string;
          investigacao: NonNullable<Json>;
          licoes: string;
          local_id: string | null;
          local_texto: string;
          numero: number;
          parte_corpo: string;
          registrado_por: string | null;
          status: string;
          testemunhas: string;
          tipo: string;
          trabalhador_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cat_emitida?: boolean;
          cat_numero?: string;
          created_at?: string;
          data?: string;
          descricao: string;
          dias_debitados?: number;
          dias_perdidos?: number;
          empreendimento_id: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          encerrada_em?: string | null;
          encerrada_por?: string | null;
          fotos?: string[];
          gravidade?: string;
          hora?: string | null;
          id?: string;
          investigacao?: NonNullable<Json>;
          licoes?: string;
          local_id?: string | null;
          local_texto?: string;
          numero?: number;
          parte_corpo?: string;
          registrado_por?: string | null;
          status?: string;
          testemunhas?: string;
          tipo: string;
          trabalhador_id?: string | null;
          updated_at?: string;
        };
        Update: {
          cat_emitida?: boolean;
          cat_numero?: string;
          created_at?: string;
          data?: string;
          descricao?: string;
          dias_debitados?: number;
          dias_perdidos?: number;
          empreendimento_id?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          encerrada_em?: string | null;
          encerrada_por?: string | null;
          fotos?: string[];
          gravidade?: string;
          hora?: string | null;
          id?: string;
          investigacao?: NonNullable<Json>;
          licoes?: string;
          local_id?: string | null;
          local_texto?: string;
          numero?: number;
          parte_corpo?: string;
          registrado_por?: string | null;
          status?: string;
          testemunhas?: string;
          tipo?: string;
          trabalhador_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_ocorrencias_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_ocorrencias_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_ocorrencias_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_ocorrencias_trabalhador_id_fkey";
            columns: ["trabalhador_id"];
            isOneToOne: false;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_paralisacoes: {
        Row: {
          descricao: string;
          empreendimento_id: string;
          empresa_id: string;
          id: string;
          inicio: string;
          inspecao_id: string | null;
          liberada_em: string | null;
          liberada_por: string | null;
          local_id: string | null;
          obs_liberacao: string;
          registrada_por: string | null;
          resposta_id: string | null;
          tarefa_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          descricao: string;
          empreendimento_id: string;
          empresa_id?: string;
          id?: string;
          inicio?: string;
          inspecao_id?: string | null;
          liberada_em?: string | null;
          liberada_por?: string | null;
          local_id?: string | null;
          obs_liberacao?: string;
          registrada_por?: string | null;
          resposta_id?: string | null;
          tarefa_id?: string | null;
        };
        Update: {
          descricao?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          id?: string;
          inicio?: string;
          inspecao_id?: string | null;
          liberada_em?: string | null;
          liberada_por?: string | null;
          local_id?: string | null;
          obs_liberacao?: string;
          registrada_por?: string | null;
          resposta_id?: string | null;
          tarefa_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sst_paralisacoes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_paralisacoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_paralisacoes_inspecao_id_fkey";
            columns: ["inspecao_id"];
            isOneToOne: false;
            referencedRelation: "sst_inspecoes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_paralisacoes_resposta_id_fkey";
            columns: ["resposta_id"];
            isOneToOne: false;
            referencedRelation: "sst_respostas";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_pt_equipe: {
        Row: {
          empresa_id: string;
          papel: string;
          pt_id: string;
          trabalhador_id: string;
        };
        ComputedFields: never;
        Insert: {
          empresa_id?: string;
          papel?: string;
          pt_id: string;
          trabalhador_id: string;
        };
        Update: {
          empresa_id?: string;
          papel?: string;
          pt_id?: string;
          trabalhador_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_pt_equipe_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_pt_equipe_pt_id_fkey";
            columns: ["pt_id"];
            isOneToOne: false;
            referencedRelation: "sst_pts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_pt_equipe_trabalhador_id_fkey";
            columns: ["trabalhador_id"];
            isOneToOne: false;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_pts: {
        Row: {
          apr: NonNullable<Json>;
          assinaturas: NonNullable<Json>;
          checklist: NonNullable<Json>;
          created_at: string;
          emitente_id: string | null;
          emitida_em: string | null;
          empreendimento_id: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          encerrada_em: string | null;
          encerramento: string;
          fim: string;
          id: string;
          inicio: string;
          local_id: string | null;
          local_texto: string;
          motivo_cancelamento: string;
          numero: number;
          servico: string;
          status: string;
          tipo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          apr?: NonNullable<Json>;
          assinaturas?: NonNullable<Json>;
          checklist?: NonNullable<Json>;
          created_at?: string;
          emitente_id?: string | null;
          emitida_em?: string | null;
          empreendimento_id: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          encerrada_em?: string | null;
          encerramento?: string;
          fim: string;
          id?: string;
          inicio: string;
          local_id?: string | null;
          local_texto?: string;
          motivo_cancelamento?: string;
          numero?: number;
          servico: string;
          status?: string;
          tipo: string;
          updated_at?: string;
        };
        Update: {
          apr?: NonNullable<Json>;
          assinaturas?: NonNullable<Json>;
          checklist?: NonNullable<Json>;
          created_at?: string;
          emitente_id?: string | null;
          emitida_em?: string | null;
          empreendimento_id?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          encerrada_em?: string | null;
          encerramento?: string;
          fim?: string;
          id?: string;
          inicio?: string;
          local_id?: string | null;
          local_texto?: string;
          motivo_cancelamento?: string;
          numero?: number;
          servico?: string;
          status?: string;
          tipo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_pts_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_pts_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_pts_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_requisitos_funcao: {
        Row: {
          empresa_id: string;
          funcao: string;
          id: string;
          requisito: string;
        };
        ComputedFields: never;
        Insert: {
          empresa_id?: string;
          funcao: string;
          id?: string;
          requisito: string;
        };
        Update: {
          empresa_id?: string;
          funcao?: string;
          id?: string;
          requisito?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_requisitos_funcao_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_respostas: {
        Row: {
          empreiteiro_id: string | null;
          empresa_id: string;
          fotos: string[];
          gravidade: string | null;
          id: string;
          inspecao_id: string;
          observacao: string;
          ordem: number;
          referencia_nr: string;
          resultado: string | null;
          texto: string;
        };
        ComputedFields: never;
        Insert: {
          empreiteiro_id?: string | null;
          empresa_id?: string;
          fotos?: string[];
          gravidade?: string | null;
          id?: string;
          inspecao_id: string;
          observacao?: string;
          ordem?: number;
          referencia_nr?: string;
          resultado?: string | null;
          texto: string;
        };
        Update: {
          empreiteiro_id?: string | null;
          empresa_id?: string;
          fotos?: string[];
          gravidade?: string | null;
          id?: string;
          inspecao_id?: string;
          observacao?: string;
          ordem?: number;
          referencia_nr?: string;
          resultado?: string | null;
          texto?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_respostas_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_respostas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_respostas_inspecao_id_fkey";
            columns: ["inspecao_id"];
            isOneToOne: false;
            referencedRelation: "sst_inspecoes";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_riscos: {
        Row: {
          created_at: string;
          empreendimento_id: string;
          empresa_id: string;
          etapa: string;
          fonte: string;
          id: string;
          medidas: string;
          ordem: number;
          perigo: string;
          probabilidade: number;
          risco: string;
          severidade: number;
          tipo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          empreendimento_id: string;
          empresa_id?: string;
          etapa?: string;
          fonte?: string;
          id?: string;
          medidas?: string;
          ordem?: number;
          perigo: string;
          probabilidade?: number;
          risco?: string;
          severidade?: number;
          tipo?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          etapa?: string;
          fonte?: string;
          id?: string;
          medidas?: string;
          ordem?: number;
          perigo?: string;
          probabilidade?: number;
          risco?: string;
          severidade?: number;
          tipo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_riscos_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_riscos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_temas_dds: {
        Row: {
          ativo: boolean;
          conteudo: string;
          empresa_id: string;
          id: string;
          nr: string;
          titulo: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          conteudo?: string;
          empresa_id?: string;
          id?: string;
          nr?: string;
          titulo: string;
        };
        Update: {
          ativo?: boolean;
          conteudo?: string;
          empresa_id?: string;
          id?: string;
          nr?: string;
          titulo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_temas_dds_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_trabalhador_obras: {
        Row: {
          empreendimento_id: string;
          empresa_id: string;
          trabalhador_id: string;
        };
        ComputedFields: never;
        Insert: {
          empreendimento_id: string;
          empresa_id?: string;
          trabalhador_id: string;
        };
        Update: {
          empreendimento_id?: string;
          empresa_id?: string;
          trabalhador_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_trabalhador_obras_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_trabalhador_obras_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_trabalhador_obras_trabalhador_id_fkey";
            columns: ["trabalhador_id"];
            isOneToOne: false;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_trabalhador_sigilo: {
        Row: {
          cpf: string | null;
          empresa_id: string;
          nascimento: string | null;
          trabalhador_id: string;
        };
        ComputedFields: never;
        Insert: {
          cpf?: string | null;
          empresa_id?: string;
          nascimento?: string | null;
          trabalhador_id: string;
        };
        Update: {
          cpf?: string | null;
          empresa_id?: string;
          nascimento?: string | null;
          trabalhador_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_trabalhador_sigilo_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sst_trabalhador_sigilo_trabalhador_id_fkey";
            columns: ["trabalhador_id"];
            isOneToOne: true;
            referencedRelation: "sst_trabalhadores";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_trabalhadores: {
        Row: {
          ativo: boolean;
          created_at: string;
          empreiteiro_id: string | null;
          empresa_id: string;
          foto_path: string | null;
          funcao: string;
          id: string;
          nome: string;
          observacao: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          created_at?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          foto_path?: string | null;
          funcao?: string;
          id?: string;
          nome: string;
          observacao?: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          empreiteiro_id?: string | null;
          empresa_id?: string;
          foto_path?: string | null;
          funcao?: string;
          id?: string;
          nome?: string;
          observacao?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_trabalhadores_empresa_id_empreiteiro_id_fkey";
            columns: ["empresa_id", "empreiteiro_id"];
            isOneToOne: false;
            referencedRelation: "empreiteiros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_trabalhadores_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sst_tv_links: {
        Row: {
          created_at: string;
          criado_por: string | null;
          empreendimento_id: string;
          empresa_id: string;
          expira_em: string | null;
          id: string;
          nome: string;
          revogado_em: string | null;
          token: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          expira_em?: string | null;
          id?: string;
          nome?: string;
          revogado_em?: string | null;
          token?: string;
        };
        Update: {
          created_at?: string;
          criado_por?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          expira_em?: string | null;
          id?: string;
          nome?: string;
          revogado_em?: string | null;
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sst_tv_links_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sst_tv_links_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_anexos: {
        Row: {
          caminho: string;
          categoria: string;
          created_at: string;
          demanda_id: string;
          empresa_id: string;
          enviado_por: string | null;
          id: string;
          nome: string;
          tamanho: number;
          tipo_mime: string;
        };
        ComputedFields: never;
        Insert: {
          caminho: string;
          categoria?: string;
          created_at?: string;
          demanda_id: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          nome: string;
          tamanho?: number;
          tipo_mime?: string;
        };
        Update: {
          caminho?: string;
          categoria?: string;
          created_at?: string;
          demanda_id?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          nome?: string;
          tamanho?: number;
          tipo_mime?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_anexos_empresa_id_demanda_id_fkey";
            columns: ["empresa_id", "demanda_id"];
            isOneToOne: false;
            referencedRelation: "sup_demandas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_anexos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_comentarios: {
        Row: {
          autor_id: string | null;
          created_at: string;
          demanda_id: string;
          empresa_id: string;
          id: string;
          mencoes: string[];
          texto: string;
        };
        ComputedFields: never;
        Insert: {
          autor_id?: string | null;
          created_at?: string;
          demanda_id: string;
          empresa_id?: string;
          id?: string;
          mencoes?: string[];
          texto: string;
        };
        Update: {
          autor_id?: string | null;
          created_at?: string;
          demanda_id?: string;
          empresa_id?: string;
          id?: string;
          mencoes?: string[];
          texto?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_comentarios_empresa_id_demanda_id_fkey";
            columns: ["empresa_id", "demanda_id"];
            isOneToOne: false;
            referencedRelation: "sup_demandas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_comentarios_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_config: {
        Row: {
          alcada_comprador: number;
          alcada_engenheiro: number;
          aprovacao_obra_acima: number | null;
          aviso_diario: boolean;
          aviso_entregue: boolean;
          aviso_pedido_emitido: boolean;
          dias_uteis: boolean;
          email_setor: string;
          empresa_id: string;
          folga_dias: number;
          lead_time_padrao: number;
          limite_pedido_avulso: number;
          updated_at: string;
          validade_link_dias: number;
        };
        ComputedFields: never;
        Insert: {
          alcada_comprador?: number;
          alcada_engenheiro?: number;
          aprovacao_obra_acima?: number | null;
          aviso_diario?: boolean;
          aviso_entregue?: boolean;
          aviso_pedido_emitido?: boolean;
          dias_uteis?: boolean;
          email_setor?: string;
          empresa_id?: string;
          folga_dias?: number;
          lead_time_padrao?: number;
          limite_pedido_avulso?: number;
          updated_at?: string;
          validade_link_dias?: number;
        };
        Update: {
          alcada_comprador?: number;
          alcada_engenheiro?: number;
          aprovacao_obra_acima?: number | null;
          aviso_diario?: boolean;
          aviso_entregue?: boolean;
          aviso_pedido_emitido?: boolean;
          dias_uteis?: boolean;
          email_setor?: string;
          empresa_id?: string;
          folga_dias?: number;
          lead_time_padrao?: number;
          limite_pedido_avulso?: number;
          updated_at?: string;
          validade_link_dias?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sup_config_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: true;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_cotacao_item_origens: {
        Row: {
          demanda_item_id: string;
          empresa_id: string;
          item_id: string;
          quantidade: number;
        };
        ComputedFields: never;
        Insert: {
          demanda_item_id: string;
          empresa_id?: string;
          item_id: string;
          quantidade: number;
        };
        Update: {
          demanda_item_id?: string;
          empresa_id?: string;
          item_id?: string;
          quantidade?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sup_cotacao_item_origens_demanda_item_id_fkey";
            columns: ["demanda_item_id"];
            isOneToOne: false;
            referencedRelation: "sup_demanda_itens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_cotacao_item_origens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_cotacao_item_origens_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "sup_pedido_itens";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_cotacao_links: {
        Row: {
          created_at: string;
          criado_por: string | null;
          empresa_id: string;
          expira_em: string;
          id: string;
          proposta_id: string;
          revogado: boolean;
          token: string;
          ultimo_acesso: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          criado_por?: string | null;
          empresa_id: string;
          expira_em: string;
          id?: string;
          proposta_id: string;
          revogado?: boolean;
          token: string;
          ultimo_acesso?: string | null;
        };
        Update: {
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          expira_em?: string;
          id?: string;
          proposta_id?: string;
          revogado?: boolean;
          token?: string;
          ultimo_acesso?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sup_cotacao_links_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_cotacao_links_empresa_id_proposta_id_fkey";
            columns: ["empresa_id", "proposta_id"];
            isOneToOne: false;
            referencedRelation: "sup_propostas";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      sup_cotacoes: {
        Row: {
          anexo_nome: string;
          anexo_path: string | null;
          condicao_pagamento: string;
          created_at: string;
          criado_por: string | null;
          demanda_id: string;
          empresa_id: string;
          escolhida: boolean;
          fornecedor: string;
          id: string;
          observacao: string;
          prazo_entrega_dias: number | null;
          valor: number | null;
        };
        ComputedFields: never;
        Insert: {
          anexo_nome?: string;
          anexo_path?: string | null;
          condicao_pagamento?: string;
          created_at?: string;
          criado_por?: string | null;
          demanda_id: string;
          empresa_id?: string;
          escolhida?: boolean;
          fornecedor: string;
          id?: string;
          observacao?: string;
          prazo_entrega_dias?: number | null;
          valor?: number | null;
        };
        Update: {
          anexo_nome?: string;
          anexo_path?: string | null;
          condicao_pagamento?: string;
          created_at?: string;
          criado_por?: string | null;
          demanda_id?: string;
          empresa_id?: string;
          escolhida?: boolean;
          fornecedor?: string;
          id?: string;
          observacao?: string;
          prazo_entrega_dias?: number | null;
          valor?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "sup_cotacoes_empresa_id_demanda_id_fkey";
            columns: ["empresa_id", "demanda_id"];
            isOneToOne: false;
            referencedRelation: "sup_demandas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_cotacoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_demanda_itens: {
        Row: {
          created_at: string;
          demanda_id: string;
          descricao: string;
          empresa_id: string;
          especificacao: string;
          est_item_id: string | null;
          id: string;
          insumo_codigo: string;
          ordem: number;
          quantidade: number;
          quantidade_entregue: number;
          tipo_linha: string;
          unidade: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          demanda_id: string;
          descricao: string;
          empresa_id?: string;
          especificacao?: string;
          est_item_id?: string | null;
          id?: string;
          insumo_codigo?: string;
          ordem?: number;
          quantidade: number;
          quantidade_entregue?: number;
          tipo_linha?: string;
          unidade?: string;
        };
        Update: {
          created_at?: string;
          demanda_id?: string;
          descricao?: string;
          empresa_id?: string;
          especificacao?: string;
          est_item_id?: string | null;
          id?: string;
          insumo_codigo?: string;
          ordem?: number;
          quantidade?: number;
          quantidade_entregue?: number;
          tipo_linha?: string;
          unidade?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_demanda_itens_empresa_id_demanda_id_fkey";
            columns: ["empresa_id", "demanda_id"];
            isOneToOne: false;
            referencedRelation: "sup_demandas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_demanda_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_demanda_itens_est_item_id_fkey";
            columns: ["est_item_id"];
            isOneToOne: false;
            referencedRelation: "est_itens";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_demandas: {
        Row: {
          aprovado_obra_em: string | null;
          aprovado_obra_por: string | null;
          arquivado: boolean;
          categoria: string;
          codigo_sequencia: string;
          concluido_em: string | null;
          created_at: string;
          data_entrega_real: string | null;
          data_limite_pedido: string | null;
          data_necessaria: string | null;
          data_pedido: string | null;
          data_prevista_entrega: string | null;
          descricao: string;
          empreendimento_id: string;
          empresa_id: string;
          fornecedor: string;
          id: string;
          lead_time_dias: number | null;
          lista_id: string;
          local_entrega: string;
          motivo_recusa: string;
          numero: number;
          numero_pedido: string;
          observacoes: string;
          orcamento_item_id: string | null;
          ordem: number;
          origem: string;
          prioridade: string;
          quadro_id: string;
          recebida_em: string | null;
          responsavel_id: string | null;
          solicitante_id: string | null;
          status: string;
          tarefa_id: string | null;
          titulo: string;
          updated_at: string;
          valor_comprado: number | null;
          valor_estimado: number | null;
        };
        ComputedFields: never;
        Insert: {
          aprovado_obra_em?: string | null;
          aprovado_obra_por?: string | null;
          arquivado?: boolean;
          categoria?: string;
          codigo_sequencia?: string;
          concluido_em?: string | null;
          created_at?: string;
          data_entrega_real?: string | null;
          data_limite_pedido?: string | null;
          data_necessaria?: string | null;
          data_pedido?: string | null;
          data_prevista_entrega?: string | null;
          descricao?: string;
          empreendimento_id: string;
          empresa_id?: string;
          fornecedor?: string;
          id?: string;
          lead_time_dias?: number | null;
          lista_id: string;
          local_entrega?: string;
          motivo_recusa?: string;
          numero?: number;
          numero_pedido?: string;
          observacoes?: string;
          orcamento_item_id?: string | null;
          ordem?: number;
          origem?: string;
          prioridade?: string;
          quadro_id: string;
          recebida_em?: string | null;
          responsavel_id?: string | null;
          solicitante_id?: string | null;
          status?: string;
          tarefa_id?: string | null;
          titulo: string;
          updated_at?: string;
          valor_comprado?: number | null;
          valor_estimado?: number | null;
        };
        Update: {
          aprovado_obra_em?: string | null;
          aprovado_obra_por?: string | null;
          arquivado?: boolean;
          categoria?: string;
          codigo_sequencia?: string;
          concluido_em?: string | null;
          created_at?: string;
          data_entrega_real?: string | null;
          data_limite_pedido?: string | null;
          data_necessaria?: string | null;
          data_pedido?: string | null;
          data_prevista_entrega?: string | null;
          descricao?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          fornecedor?: string;
          id?: string;
          lead_time_dias?: number | null;
          lista_id?: string;
          local_entrega?: string;
          motivo_recusa?: string;
          numero?: number;
          numero_pedido?: string;
          observacoes?: string;
          orcamento_item_id?: string | null;
          ordem?: number;
          origem?: string;
          prioridade?: string;
          quadro_id?: string;
          recebida_em?: string | null;
          responsavel_id?: string | null;
          solicitante_id?: string | null;
          status?: string;
          tarefa_id?: string | null;
          titulo?: string;
          updated_at?: string;
          valor_comprado?: number | null;
          valor_estimado?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "sup_demandas_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_demandas_empresa_id_empreendimento_id_tarefa_id_fkey";
            columns: ["empresa_id", "empreendimento_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "lp_tarefas";
            referencedColumns: ["empresa_id", "empreendimento_id", "id"];
          },
          {
            foreignKeyName: "sup_demandas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_demandas_empresa_id_quadro_id_lista_id_fkey";
            columns: ["empresa_id", "quadro_id", "lista_id"];
            isOneToOne: false;
            referencedRelation: "sup_listas";
            referencedColumns: ["empresa_id", "quadro_id", "id"];
          },
          {
            foreignKeyName: "sup_demandas_orcamento_item_id_fkey";
            columns: ["orcamento_item_id"];
            isOneToOne: false;
            referencedRelation: "orcamento_itens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_demandas_responsavel_id_fkey";
            columns: ["responsavel_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_demandas_solicitante_id_fkey";
            columns: ["solicitante_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_divergencias: {
        Row: {
          created_at: string;
          empresa_id: string;
          id: string;
          observacao: string;
          oc_id: string;
          oc_item_id: string;
          quantidade: number;
          recebimento_id: string;
          resolvida: boolean;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          empresa_id?: string;
          id?: string;
          observacao?: string;
          oc_id: string;
          oc_item_id: string;
          quantidade?: number;
          recebimento_id: string;
          resolvida?: boolean;
          tipo: string;
        };
        Update: {
          created_at?: string;
          empresa_id?: string;
          id?: string;
          observacao?: string;
          oc_id?: string;
          oc_item_id?: string;
          quantidade?: number;
          recebimento_id?: string;
          resolvida?: boolean;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_divergencias_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_divergencias_empresa_id_oc_id_fkey";
            columns: ["empresa_id", "oc_id"];
            isOneToOne: false;
            referencedRelation: "sup_ordens_compra";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_divergencias_oc_item_id_fkey";
            columns: ["oc_item_id"];
            isOneToOne: false;
            referencedRelation: "sup_oc_itens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_divergencias_recebimento_id_fkey";
            columns: ["recebimento_id"];
            isOneToOne: false;
            referencedRelation: "sup_recebimentos";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_envios_email: {
        Row: {
          assunto: string;
          demanda_id: string | null;
          destinatarios: string[];
          empresa_id: string;
          enviado_em: string;
          enviado_por: string | null;
          erro: string;
          id: string;
          status: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          assunto?: string;
          demanda_id?: string | null;
          destinatarios?: string[];
          empresa_id: string;
          enviado_em?: string;
          enviado_por?: string | null;
          erro?: string;
          id?: string;
          status: string;
          tipo?: string;
        };
        Update: {
          assunto?: string;
          demanda_id?: string | null;
          destinatarios?: string[];
          empresa_id?: string;
          enviado_em?: string;
          enviado_por?: string | null;
          erro?: string;
          id?: string;
          status?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_envios_email_empresa_id_demanda_id_fkey";
            columns: ["empresa_id", "demanda_id"];
            isOneToOne: false;
            referencedRelation: "sup_demandas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_envios_email_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_equalizacoes: {
        Row: {
          aprovado_em: string | null;
          aprovado_por: string | null;
          comentario: string;
          criterio: string;
          empresa_id: string;
          enviado_em: string;
          enviado_por: string | null;
          excecao_justificativa: string;
          excecao_motivo: string | null;
          id: string;
          justificativa: string;
          nivel_aprovacao: string;
          pedido_id: string;
          status: string;
          valor_referencia: number | null;
          valor_total: number;
          vencedores: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          comentario?: string;
          criterio: string;
          empresa_id?: string;
          enviado_em?: string;
          enviado_por?: string | null;
          excecao_justificativa?: string;
          excecao_motivo?: string | null;
          id?: string;
          justificativa?: string;
          nivel_aprovacao: string;
          pedido_id: string;
          status?: string;
          valor_referencia?: number | null;
          valor_total: number;
          vencedores: NonNullable<Json>;
        };
        Update: {
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          comentario?: string;
          criterio?: string;
          empresa_id?: string;
          enviado_em?: string;
          enviado_por?: string | null;
          excecao_justificativa?: string;
          excecao_motivo?: string | null;
          id?: string;
          justificativa?: string;
          nivel_aprovacao?: string;
          pedido_id?: string;
          status?: string;
          valor_referencia?: number | null;
          valor_total?: number;
          vencedores?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "sup_equalizacoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_equalizacoes_empresa_id_pedido_id_fkey";
            columns: ["empresa_id", "pedido_id"];
            isOneToOne: false;
            referencedRelation: "sup_pedidos";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      sup_historico: {
        Row: {
          de_lista_id: string | null;
          de_nome: string;
          demanda_id: string;
          em: string;
          empresa_id: string;
          id: string;
          para_lista_id: string | null;
          para_nome: string;
          usuario_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          de_lista_id?: string | null;
          de_nome?: string;
          demanda_id: string;
          em?: string;
          empresa_id: string;
          id?: string;
          para_lista_id?: string | null;
          para_nome?: string;
          usuario_id?: string | null;
        };
        Update: {
          de_lista_id?: string | null;
          de_nome?: string;
          demanda_id?: string;
          em?: string;
          empresa_id?: string;
          id?: string;
          para_lista_id?: string | null;
          para_nome?: string;
          usuario_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sup_historico_empresa_id_demanda_id_fkey";
            columns: ["empresa_id", "demanda_id"];
            isOneToOne: false;
            referencedRelation: "sup_demandas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_historico_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_lead_times: {
        Row: {
          categoria: string;
          empresa_id: string;
          id: string;
          insumo_codigo: string;
          insumo_descricao: string;
          palavras: string;
          prazo_aprovacao: number;
          prazo_cotacao: number;
          prazo_entrega: number;
          total: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          categoria: string;
          empresa_id?: string;
          id?: string;
          insumo_codigo?: string;
          insumo_descricao?: string;
          palavras?: string;
          prazo_aprovacao?: number;
          prazo_cotacao?: number;
          prazo_entrega?: number;
          total?: never;
          updated_at?: string;
        };
        Update: {
          categoria?: string;
          empresa_id?: string;
          id?: string;
          insumo_codigo?: string;
          insumo_descricao?: string;
          palavras?: string;
          prazo_aprovacao?: number;
          prazo_cotacao?: number;
          prazo_entrega?: number;
          total?: never;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_lead_times_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_listas: {
        Row: {
          conclusao: boolean;
          created_at: string;
          empresa_id: string;
          etapa: string | null;
          id: string;
          limite_wip: number | null;
          nome: string;
          ordem: number;
          quadro_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          conclusao?: boolean;
          created_at?: string;
          empresa_id?: string;
          etapa?: string | null;
          id?: string;
          limite_wip?: number | null;
          nome: string;
          ordem?: number;
          quadro_id: string;
          updated_at?: string;
        };
        Update: {
          conclusao?: boolean;
          created_at?: string;
          empresa_id?: string;
          etapa?: string | null;
          id?: string;
          limite_wip?: number | null;
          nome?: string;
          ordem?: number;
          quadro_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_listas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_listas_empresa_id_quadro_id_fkey";
            columns: ["empresa_id", "quadro_id"];
            isOneToOne: false;
            referencedRelation: "sup_quadros";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      sup_oc_itens: {
        Row: {
          cotacao_item_id: string | null;
          demanda_item_id: string | null;
          descricao: string;
          empresa_id: string;
          est_item_id: string | null;
          id: string;
          marca: string;
          oc_id: string;
          ordem: number;
          quantidade: number;
          quantidade_recebida: number;
          unidade: string;
          valor_unitario: number;
        };
        ComputedFields: never;
        Insert: {
          cotacao_item_id?: string | null;
          demanda_item_id?: string | null;
          descricao: string;
          empresa_id?: string;
          est_item_id?: string | null;
          id?: string;
          marca?: string;
          oc_id: string;
          ordem?: number;
          quantidade: number;
          quantidade_recebida?: number;
          unidade?: string;
          valor_unitario?: number;
        };
        Update: {
          cotacao_item_id?: string | null;
          demanda_item_id?: string | null;
          descricao?: string;
          empresa_id?: string;
          est_item_id?: string | null;
          id?: string;
          marca?: string;
          oc_id?: string;
          ordem?: number;
          quantidade?: number;
          quantidade_recebida?: number;
          unidade?: string;
          valor_unitario?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sup_oc_itens_cotacao_item_id_fkey";
            columns: ["cotacao_item_id"];
            isOneToOne: false;
            referencedRelation: "sup_pedido_itens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_oc_itens_demanda_item_id_fkey";
            columns: ["demanda_item_id"];
            isOneToOne: false;
            referencedRelation: "sup_demanda_itens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_oc_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_oc_itens_empresa_id_oc_id_fkey";
            columns: ["empresa_id", "oc_id"];
            isOneToOne: false;
            referencedRelation: "sup_ordens_compra";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_oc_itens_est_item_id_fkey";
            columns: ["est_item_id"];
            isOneToOne: false;
            referencedRelation: "est_itens";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_ordens_compra: {
        Row: {
          avulso: boolean;
          comprador_id: string | null;
          condicao_pagamento: string;
          confirmado_em: string | null;
          data_entrega_prevista: string | null;
          desconto: number;
          emitida_em: string;
          emitida_por: string | null;
          empreendimento_id: string;
          empresa_id: string;
          enviado_em: string | null;
          fornecedor_id: string;
          frete_tipo: string;
          frete_valor: number;
          id: string;
          impostos: number;
          itens: NonNullable<Json>;
          justificativa_avulso: string;
          local_entrega: string;
          motivo_cancelamento: string;
          numero: number;
          observacoes: string;
          pedido_id: string | null;
          proposta_id: string | null;
          status: string;
          valor_total: number;
        };
        ComputedFields: never;
        Insert: {
          avulso?: boolean;
          comprador_id?: string | null;
          condicao_pagamento?: string;
          confirmado_em?: string | null;
          data_entrega_prevista?: string | null;
          desconto?: number;
          emitida_em?: string;
          emitida_por?: string | null;
          empreendimento_id: string;
          empresa_id?: string;
          enviado_em?: string | null;
          fornecedor_id: string;
          frete_tipo?: string;
          frete_valor?: number;
          id?: string;
          impostos?: number;
          itens?: NonNullable<Json>;
          justificativa_avulso?: string;
          local_entrega?: string;
          motivo_cancelamento?: string;
          numero: number;
          observacoes?: string;
          pedido_id?: string | null;
          proposta_id?: string | null;
          status?: string;
          valor_total?: number;
        };
        Update: {
          avulso?: boolean;
          comprador_id?: string | null;
          condicao_pagamento?: string;
          confirmado_em?: string | null;
          data_entrega_prevista?: string | null;
          desconto?: number;
          emitida_em?: string;
          emitida_por?: string | null;
          empreendimento_id?: string;
          empresa_id?: string;
          enviado_em?: string | null;
          fornecedor_id?: string;
          frete_tipo?: string;
          frete_valor?: number;
          id?: string;
          impostos?: number;
          itens?: NonNullable<Json>;
          justificativa_avulso?: string;
          local_entrega?: string;
          motivo_cancelamento?: string;
          numero?: number;
          observacoes?: string;
          pedido_id?: string | null;
          proposta_id?: string | null;
          status?: string;
          valor_total?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sup_oc_fornecedor";
            columns: ["empresa_id", "fornecedor_id"];
            isOneToOne: false;
            referencedRelation: "fornecedores";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_ordens_compra_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_ordens_compra_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_ordens_compra_empresa_id_pedido_id_fkey";
            columns: ["empresa_id", "pedido_id"];
            isOneToOne: false;
            referencedRelation: "sup_pedidos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_ordens_compra_empresa_id_proposta_id_fkey";
            columns: ["empresa_id", "proposta_id"];
            isOneToOne: false;
            referencedRelation: "sup_propostas";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      sup_pedido_historico: {
        Row: {
          detalhe: string;
          em: string;
          empresa_id: string;
          evento: string;
          id: string;
          pedido_id: string;
          usuario_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          detalhe?: string;
          em?: string;
          empresa_id: string;
          evento: string;
          id?: string;
          pedido_id: string;
          usuario_id?: string | null;
        };
        Update: {
          detalhe?: string;
          em?: string;
          empresa_id?: string;
          evento?: string;
          id?: string;
          pedido_id?: string;
          usuario_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sup_pedido_historico_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_pedido_historico_empresa_id_pedido_id_fkey";
            columns: ["empresa_id", "pedido_id"];
            isOneToOne: false;
            referencedRelation: "sup_pedidos";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      sup_pedido_itens: {
        Row: {
          codigo_sequencia: string;
          created_at: string;
          data_necessaria: string | null;
          descricao: string;
          empreendimento_id: string;
          empresa_id: string;
          especificacao: string;
          id: string;
          insumo_codigo: string;
          orcamento_item_id: string | null;
          ordem: number;
          origens: string[];
          pedido_id: string;
          preco_referencia: number | null;
          quantidade: number;
          referencia_fonte: string;
          tipo_linha: string;
          unidade: string;
        };
        ComputedFields: never;
        Insert: {
          codigo_sequencia?: string;
          created_at?: string;
          data_necessaria?: string | null;
          descricao: string;
          empreendimento_id: string;
          empresa_id?: string;
          especificacao?: string;
          id?: string;
          insumo_codigo?: string;
          orcamento_item_id?: string | null;
          ordem?: number;
          origens?: string[];
          pedido_id: string;
          preco_referencia?: number | null;
          quantidade: number;
          referencia_fonte?: string;
          tipo_linha?: string;
          unidade?: string;
        };
        Update: {
          codigo_sequencia?: string;
          created_at?: string;
          data_necessaria?: string | null;
          descricao?: string;
          empreendimento_id?: string;
          empresa_id?: string;
          especificacao?: string;
          id?: string;
          insumo_codigo?: string;
          orcamento_item_id?: string | null;
          ordem?: number;
          origens?: string[];
          pedido_id?: string;
          preco_referencia?: number | null;
          quantidade?: number;
          referencia_fonte?: string;
          tipo_linha?: string;
          unidade?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_pedido_itens_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_pedido_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_pedido_itens_empresa_id_pedido_id_fkey";
            columns: ["empresa_id", "pedido_id"];
            isOneToOne: false;
            referencedRelation: "sup_pedidos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_pedido_itens_orcamento_item_id_fkey";
            columns: ["orcamento_item_id"];
            isOneToOne: false;
            referencedRelation: "orcamento_itens";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_pedido_requisicoes: {
        Row: {
          demanda_id: string;
          empresa_id: string;
          pedido_id: string;
        };
        ComputedFields: never;
        Insert: {
          demanda_id: string;
          empresa_id?: string;
          pedido_id: string;
        };
        Update: {
          demanda_id?: string;
          empresa_id?: string;
          pedido_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_pedido_requisicoes_empresa_id_demanda_id_fkey";
            columns: ["empresa_id", "demanda_id"];
            isOneToOne: false;
            referencedRelation: "sup_demandas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_pedido_requisicoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_pedido_requisicoes_empresa_id_pedido_id_fkey";
            columns: ["empresa_id", "pedido_id"];
            isOneToOne: false;
            referencedRelation: "sup_pedidos";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      sup_pedidos: {
        Row: {
          comprador_id: string | null;
          created_at: string;
          criado_por: string | null;
          empresa_id: string;
          id: string;
          motivo_cancelamento: string;
          numero: number;
          observacoes: string;
          prazo_propostas: string | null;
          status: string;
          tipo: string;
          titulo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          comprador_id?: string | null;
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          id?: string;
          motivo_cancelamento?: string;
          numero?: number;
          observacoes?: string;
          prazo_propostas?: string | null;
          status?: string;
          tipo?: string;
          titulo: string;
          updated_at?: string;
        };
        Update: {
          comprador_id?: string | null;
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          id?: string;
          motivo_cancelamento?: string;
          numero?: number;
          observacoes?: string;
          prazo_propostas?: string | null;
          status?: string;
          tipo?: string;
          titulo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_pedidos_comprador_id_fkey";
            columns: ["comprador_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_pedidos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_proposta_ajustes: {
        Row: {
          created_at: string;
          criado_por: string | null;
          empresa_id: string;
          id: string;
          justificativa: string;
          proposta_id: string;
          valor: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          id?: string;
          justificativa: string;
          proposta_id: string;
          valor: number;
        };
        Update: {
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          id?: string;
          justificativa?: string;
          proposta_id?: string;
          valor?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sup_proposta_ajustes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_proposta_ajustes_empresa_id_proposta_id_fkey";
            columns: ["empresa_id", "proposta_id"];
            isOneToOne: false;
            referencedRelation: "sup_propostas";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      sup_proposta_precos: {
        Row: {
          empresa_id: string;
          encargos_inclusos: boolean | null;
          equipamentos_inclusos: boolean | null;
          escopo_excluso: string;
          escopo_incluso: string;
          id: string;
          item_id: string;
          marca: string;
          material_incluso: boolean | null;
          nao_cotou: boolean;
          observacao: string;
          proposta_id: string;
          quantidade: number | null;
          unidade_servico: string;
          valor_unitario: number | null;
        };
        ComputedFields: never;
        Insert: {
          empresa_id?: string;
          encargos_inclusos?: boolean | null;
          equipamentos_inclusos?: boolean | null;
          escopo_excluso?: string;
          escopo_incluso?: string;
          id?: string;
          item_id: string;
          marca?: string;
          material_incluso?: boolean | null;
          nao_cotou?: boolean;
          observacao?: string;
          proposta_id: string;
          quantidade?: number | null;
          unidade_servico?: string;
          valor_unitario?: number | null;
        };
        Update: {
          empresa_id?: string;
          encargos_inclusos?: boolean | null;
          equipamentos_inclusos?: boolean | null;
          escopo_excluso?: string;
          escopo_incluso?: string;
          id?: string;
          item_id?: string;
          marca?: string;
          material_incluso?: boolean | null;
          nao_cotou?: boolean;
          observacao?: string;
          proposta_id?: string;
          quantidade?: number | null;
          unidade_servico?: string;
          valor_unitario?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "sup_proposta_precos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_proposta_precos_empresa_id_item_id_fkey";
            columns: ["empresa_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "sup_pedido_itens";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_proposta_precos_empresa_id_proposta_id_fkey";
            columns: ["empresa_id", "proposta_id"];
            isOneToOne: false;
            referencedRelation: "sup_propostas";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      sup_propostas: {
        Row: {
          anexo_nome: string;
          anexo_path: string | null;
          condicao_pagamento: string;
          created_at: string;
          data_proposta: string | null;
          desconto: number;
          empresa_id: string;
          fornecedor_id: string;
          frete_tipo: string;
          frete_valor: number;
          icms_pct: number;
          id: string;
          impostos_inclusos: boolean;
          ipi_pct: number;
          iss_pct: number;
          lancado_por: string;
          motivo_desclassificacao: string;
          observacoes: string;
          pedido_id: string;
          prazo_dias: number | null;
          recebida_em: string | null;
          status: string;
          updated_at: string;
          validade: string | null;
        };
        ComputedFields: never;
        Insert: {
          anexo_nome?: string;
          anexo_path?: string | null;
          condicao_pagamento?: string;
          created_at?: string;
          data_proposta?: string | null;
          desconto?: number;
          empresa_id?: string;
          fornecedor_id: string;
          frete_tipo?: string;
          frete_valor?: number;
          icms_pct?: number;
          id?: string;
          impostos_inclusos?: boolean;
          ipi_pct?: number;
          iss_pct?: number;
          lancado_por?: string;
          motivo_desclassificacao?: string;
          observacoes?: string;
          pedido_id: string;
          prazo_dias?: number | null;
          recebida_em?: string | null;
          status?: string;
          updated_at?: string;
          validade?: string | null;
        };
        Update: {
          anexo_nome?: string;
          anexo_path?: string | null;
          condicao_pagamento?: string;
          created_at?: string;
          data_proposta?: string | null;
          desconto?: number;
          empresa_id?: string;
          fornecedor_id?: string;
          frete_tipo?: string;
          frete_valor?: number;
          icms_pct?: number;
          id?: string;
          impostos_inclusos?: boolean;
          ipi_pct?: number;
          iss_pct?: number;
          lancado_por?: string;
          motivo_desclassificacao?: string;
          observacoes?: string;
          pedido_id?: string;
          prazo_dias?: number | null;
          recebida_em?: string | null;
          status?: string;
          updated_at?: string;
          validade?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sup_propostas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_propostas_empresa_id_fornecedor_id_fkey";
            columns: ["empresa_id", "fornecedor_id"];
            isOneToOne: false;
            referencedRelation: "fornecedores";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "sup_propostas_empresa_id_pedido_id_fkey";
            columns: ["empresa_id", "pedido_id"];
            isOneToOne: false;
            referencedRelation: "sup_pedidos";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      sup_quadros: {
        Row: {
          created_at: string;
          empresa_id: string;
          id: string;
          nome: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
        };
        Update: {
          created_at?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sup_quadros_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: true;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      sup_recebimentos: {
        Row: {
          almoxarifado_id: string;
          created_at: string;
          data: string;
          empresa_id: string;
          foto_nf_path: string | null;
          id: string;
          nota_fiscal: string;
          observacao: string;
          oc_id: string;
          recebido_por: string | null;
        };
        ComputedFields: never;
        Insert: {
          almoxarifado_id: string;
          created_at?: string;
          data: string;
          empresa_id?: string;
          foto_nf_path?: string | null;
          id?: string;
          nota_fiscal?: string;
          observacao?: string;
          oc_id: string;
          recebido_por?: string | null;
        };
        Update: {
          almoxarifado_id?: string;
          created_at?: string;
          data?: string;
          empresa_id?: string;
          foto_nf_path?: string | null;
          id?: string;
          nota_fiscal?: string;
          observacao?: string;
          oc_id?: string;
          recebido_por?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sup_recebimentos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sup_recebimentos_empresa_id_oc_id_fkey";
            columns: ["empresa_id", "oc_id"];
            isOneToOne: false;
            referencedRelation: "sup_ordens_compra";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      super_admins: {
        Row: {
          created_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      tar_anexos: {
        Row: {
          caminho: string;
          created_at: string;
          empresa_id: string;
          enviado_por: string | null;
          id: string;
          nome: string;
          tamanho: number;
          tarefa_id: string;
          tipo_mime: string;
        };
        ComputedFields: never;
        Insert: {
          caminho: string;
          created_at?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          nome: string;
          tamanho?: number;
          tarefa_id: string;
          tipo_mime?: string;
        };
        Update: {
          caminho?: string;
          created_at?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          nome?: string;
          tamanho?: number;
          tarefa_id?: string;
          tipo_mime?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_anexos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_anexos_empresa_id_tarefa_id_fkey";
            columns: ["empresa_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "tar_tarefas";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      tar_ata_anexos: {
        Row: {
          ata_id: string;
          caminho: string;
          created_at: string;
          empresa_id: string;
          enviado_por: string | null;
          id: string;
          nome: string;
          tamanho: number;
          tipo_mime: string;
        };
        ComputedFields: never;
        Insert: {
          ata_id: string;
          caminho: string;
          created_at?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          nome: string;
          tamanho?: number;
          tipo_mime?: string;
        };
        Update: {
          ata_id?: string;
          caminho?: string;
          created_at?: string;
          empresa_id?: string;
          enviado_por?: string | null;
          id?: string;
          nome?: string;
          tamanho?: number;
          tipo_mime?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_ata_anexos_empresa_id_ata_id_fkey";
            columns: ["empresa_id", "ata_id"];
            isOneToOne: false;
            referencedRelation: "tar_atas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_ata_anexos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_ata_itens: {
        Row: {
          ata_id: string;
          created_at: string;
          descricao: string;
          empresa_id: string;
          id: string;
          ordem: number;
          prazo: string | null;
          responsavel_id: string | null;
          tarefa_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          ata_id: string;
          created_at?: string;
          descricao: string;
          empresa_id?: string;
          id?: string;
          ordem?: number;
          prazo?: string | null;
          responsavel_id?: string | null;
          tarefa_id?: string | null;
        };
        Update: {
          ata_id?: string;
          created_at?: string;
          descricao?: string;
          empresa_id?: string;
          id?: string;
          ordem?: number;
          prazo?: string | null;
          responsavel_id?: string | null;
          tarefa_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tar_ata_itens_empresa_id_ata_id_fkey";
            columns: ["empresa_id", "ata_id"];
            isOneToOne: false;
            referencedRelation: "tar_atas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_ata_itens_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_ata_itens_empresa_id_tarefa_id_fkey";
            columns: ["empresa_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "tar_tarefas";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_ata_itens_responsavel_id_fkey";
            columns: ["responsavel_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_atas: {
        Row: {
          aprovada_em: string | null;
          aprovada_por: string | null;
          assuntos: NonNullable<Json>;
          created_at: string;
          criado_por: string | null;
          empresa_id: string;
          enviada_revisao_em: string | null;
          evento_id: string;
          id: string;
          modelo: string | null;
          presencas: NonNullable<Json>;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          aprovada_em?: string | null;
          aprovada_por?: string | null;
          assuntos?: NonNullable<Json>;
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          enviada_revisao_em?: string | null;
          evento_id: string;
          id?: string;
          modelo?: string | null;
          presencas?: NonNullable<Json>;
          status?: string;
          updated_at?: string;
        };
        Update: {
          aprovada_em?: string | null;
          aprovada_por?: string | null;
          assuntos?: NonNullable<Json>;
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          enviada_revisao_em?: string | null;
          evento_id?: string;
          id?: string;
          modelo?: string | null;
          presencas?: NonNullable<Json>;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_atas_aprovada_por_fkey";
            columns: ["aprovada_por"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_atas_empresa_id_evento_id_fkey";
            columns: ["empresa_id", "evento_id"];
            isOneToOne: false;
            referencedRelation: "tar_eventos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_atas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_checklist: {
        Row: {
          created_at: string;
          criado_por: string | null;
          empresa_id: string;
          feito: boolean;
          id: string;
          ordem: number;
          tarefa_id: string;
          texto: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          feito?: boolean;
          id?: string;
          ordem?: number;
          tarefa_id: string;
          texto: string;
        };
        Update: {
          created_at?: string;
          criado_por?: string | null;
          empresa_id?: string;
          feito?: boolean;
          id?: string;
          ordem?: number;
          tarefa_id?: string;
          texto?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_checklist_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_checklist_empresa_id_tarefa_id_fkey";
            columns: ["empresa_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "tar_tarefas";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      tar_comentarios: {
        Row: {
          autor_id: string | null;
          created_at: string;
          editado_em: string | null;
          empresa_id: string;
          id: string;
          mencoes: string[];
          tarefa_id: string;
          texto: string;
        };
        ComputedFields: never;
        Insert: {
          autor_id?: string | null;
          created_at?: string;
          editado_em?: string | null;
          empresa_id?: string;
          id?: string;
          mencoes?: string[];
          tarefa_id: string;
          texto: string;
        };
        Update: {
          autor_id?: string | null;
          created_at?: string;
          editado_em?: string | null;
          empresa_id?: string;
          id?: string;
          mencoes?: string[];
          tarefa_id?: string;
          texto?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_comentarios_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_comentarios_empresa_id_tarefa_id_fkey";
            columns: ["empresa_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "tar_tarefas";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      tar_convites_externos: {
        Row: {
          created_at: string;
          empresa_id: string;
          participante_id: string;
          token: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          empresa_id: string;
          participante_id: string;
          token?: string;
        };
        Update: {
          created_at?: string;
          empresa_id?: string;
          participante_id?: string;
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_convites_externos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_convites_externos_participante_id_fkey";
            columns: ["participante_id"];
            isOneToOne: true;
            referencedRelation: "tar_evento_participantes";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_envios_email: {
        Row: {
          assunto: string;
          created_at: string;
          destinatarios: string[];
          empresa_id: string;
          erro: string;
          id: string;
          referencia: string | null;
          status: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          assunto?: string;
          created_at?: string;
          destinatarios?: string[];
          empresa_id: string;
          erro?: string;
          id?: string;
          referencia?: string | null;
          status: string;
          tipo: string;
        };
        Update: {
          assunto?: string;
          created_at?: string;
          destinatarios?: string[];
          empresa_id?: string;
          erro?: string;
          id?: string;
          referencia?: string | null;
          status?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_envios_email_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_envios_pdf: {
        Row: {
          ativo: boolean;
          created_at: string;
          criado_por: string | null;
          destinatarios: string[];
          dia_semana: number;
          empresa_id: string;
          hora: number;
          id: string;
          recorte_id: string;
          recorte_tipo: string;
          rotulo: string;
          ultimo_envio: string | null;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          created_at?: string;
          criado_por?: string | null;
          destinatarios: string[];
          dia_semana?: number;
          empresa_id?: string;
          hora?: number;
          id?: string;
          recorte_id: string;
          recorte_tipo: string;
          rotulo?: string;
          ultimo_envio?: string | null;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          criado_por?: string | null;
          destinatarios?: string[];
          dia_semana?: number;
          empresa_id?: string;
          hora?: number;
          id?: string;
          recorte_id?: string;
          recorte_tipo?: string;
          rotulo?: string;
          ultimo_envio?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tar_envios_pdf_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_equipe_membros: {
        Row: {
          created_at: string;
          empresa_id: string;
          equipe_id: string;
          perfil_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          empresa_id?: string;
          equipe_id: string;
          perfil_id: string;
        };
        Update: {
          created_at?: string;
          empresa_id?: string;
          equipe_id?: string;
          perfil_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_equipe_membros_empresa_id_equipe_id_fkey";
            columns: ["empresa_id", "equipe_id"];
            isOneToOne: false;
            referencedRelation: "tar_equipes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_equipe_membros_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_equipe_membros_perfil_id_fkey";
            columns: ["perfil_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_equipes: {
        Row: {
          ativo: boolean;
          cor: string;
          created_at: string;
          empreendimento_id: string | null;
          empresa_id: string;
          id: string;
          lider_id: string | null;
          nome: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ativo?: boolean;
          cor?: string;
          created_at?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          id?: string;
          lider_id?: string | null;
          nome: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          cor?: string;
          created_at?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          id?: string;
          lider_id?: string | null;
          nome?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_equipes_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_equipes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_equipes_lider_id_fkey";
            columns: ["lider_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_evento_participantes: {
        Row: {
          created_at: string;
          email: string;
          empresa_id: string;
          equipe_id: string | null;
          evento_id: string;
          id: string;
          nome: string;
          perfil_id: string | null;
          respondido_em: string | null;
          resposta: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email?: string;
          empresa_id?: string;
          equipe_id?: string | null;
          evento_id: string;
          id?: string;
          nome?: string;
          perfil_id?: string | null;
          respondido_em?: string | null;
          resposta?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          empresa_id?: string;
          equipe_id?: string | null;
          evento_id?: string;
          id?: string;
          nome?: string;
          perfil_id?: string | null;
          respondido_em?: string | null;
          resposta?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_evento_participantes_empresa_id_equipe_id_fkey";
            columns: ["empresa_id", "equipe_id"];
            isOneToOne: false;
            referencedRelation: "tar_equipes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_evento_participantes_empresa_id_evento_id_fkey";
            columns: ["empresa_id", "evento_id"];
            isOneToOne: false;
            referencedRelation: "tar_eventos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_evento_participantes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_evento_participantes_perfil_id_fkey";
            columns: ["perfil_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_eventos: {
        Row: {
          cancelado: boolean;
          created_at: string;
          dia_inteiro: boolean;
          empreendimento_id: string | null;
          empresa_id: string;
          fim: string;
          id: string;
          inicio: string;
          lembretes: number[];
          link: string;
          local: string;
          modelo_reuniao: string | null;
          organizador_id: string | null;
          pauta: string;
          recorrencia: Json | null;
          sequencia: number;
          tipo: string;
          titulo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cancelado?: boolean;
          created_at?: string;
          dia_inteiro?: boolean;
          empreendimento_id?: string | null;
          empresa_id?: string;
          fim: string;
          id?: string;
          inicio: string;
          lembretes?: number[];
          link?: string;
          local?: string;
          modelo_reuniao?: string | null;
          organizador_id?: string | null;
          pauta?: string;
          recorrencia?: Json | null;
          sequencia?: number;
          tipo?: string;
          titulo: string;
          updated_at?: string;
        };
        Update: {
          cancelado?: boolean;
          created_at?: string;
          dia_inteiro?: boolean;
          empreendimento_id?: string | null;
          empresa_id?: string;
          fim?: string;
          id?: string;
          inicio?: string;
          lembretes?: number[];
          link?: string;
          local?: string;
          modelo_reuniao?: string | null;
          organizador_id?: string | null;
          pauta?: string;
          recorrencia?: Json | null;
          sequencia?: number;
          tipo?: string;
          titulo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_eventos_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_eventos_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_eventos_organizador_id_fkey";
            columns: ["organizador_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_historico: {
        Row: {
          de: string;
          em: string;
          empresa_id: string;
          id: string;
          para: string;
          tarefa_id: string;
          tipo: string;
          usuario_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          de?: string;
          em?: string;
          empresa_id: string;
          id?: string;
          para?: string;
          tarefa_id: string;
          tipo: string;
          usuario_id?: string | null;
        };
        Update: {
          de?: string;
          em?: string;
          empresa_id?: string;
          id?: string;
          para?: string;
          tarefa_id?: string;
          tipo?: string;
          usuario_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tar_historico_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_historico_empresa_id_tarefa_id_fkey";
            columns: ["empresa_id", "tarefa_id"];
            isOneToOne: false;
            referencedRelation: "tar_tarefas";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      tar_lembretes_enviados: {
        Row: {
          dia: string;
          empresa_id: string;
          enviado_em: string;
          evento_id: string;
          minutos: number;
        };
        ComputedFields: never;
        Insert: {
          dia: string;
          empresa_id: string;
          enviado_em?: string;
          evento_id: string;
          minutos: number;
        };
        Update: {
          dia?: string;
          empresa_id?: string;
          enviado_em?: string;
          evento_id?: string;
          minutos?: number;
        };
        Relationships: [
          {
            foreignKeyName: "tar_lembretes_enviados_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_lembretes_enviados_evento_id_fkey";
            columns: ["evento_id"];
            isOneToOne: false;
            referencedRelation: "tar_eventos";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_listas: {
        Row: {
          conclusao: boolean;
          created_at: string;
          empresa_id: string;
          id: string;
          limite_wip: number | null;
          nome: string;
          ordem: number;
          quadro_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          conclusao?: boolean;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          limite_wip?: number | null;
          nome: string;
          ordem?: number;
          quadro_id: string;
          updated_at?: string;
        };
        Update: {
          conclusao?: boolean;
          created_at?: string;
          empresa_id?: string;
          id?: string;
          limite_wip?: number | null;
          nome?: string;
          ordem?: number;
          quadro_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_listas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_listas_empresa_id_quadro_id_fkey";
            columns: ["empresa_id", "quadro_id"];
            isOneToOne: false;
            referencedRelation: "tar_quadros";
            referencedColumns: ["empresa_id", "id"];
          },
        ];
      };
      tar_notificacoes: {
        Row: {
          ator_id: string | null;
          corpo: string;
          created_at: string;
          email_enviado_em: string | null;
          empresa_id: string;
          evento_id: string | null;
          id: string;
          lida_em: string | null;
          link: string;
          perfil_id: string;
          tarefa_id: string | null;
          tipo: string;
          titulo: string;
        };
        ComputedFields: never;
        Insert: {
          ator_id?: string | null;
          corpo?: string;
          created_at?: string;
          email_enviado_em?: string | null;
          empresa_id: string;
          evento_id?: string | null;
          id?: string;
          lida_em?: string | null;
          link?: string;
          perfil_id: string;
          tarefa_id?: string | null;
          tipo: string;
          titulo: string;
        };
        Update: {
          ator_id?: string | null;
          corpo?: string;
          created_at?: string;
          email_enviado_em?: string | null;
          empresa_id?: string;
          evento_id?: string | null;
          id?: string;
          lida_em?: string | null;
          link?: string;
          perfil_id?: string;
          tarefa_id?: string | null;
          tipo?: string;
          titulo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_notificacoes_ator_id_fkey";
            columns: ["ator_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_notificacoes_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_notificacoes_evento_id_fkey";
            columns: ["evento_id"];
            isOneToOne: false;
            referencedRelation: "tar_eventos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_notificacoes_perfil_id_fkey";
            columns: ["perfil_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_notificacoes_tarefa_id_fkey";
            columns: ["tarefa_id"];
            isOneToOne: false;
            referencedRelation: "tar_tarefas";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_pendencias: {
        Row: {
          audio_path: string | null;
          created_at: string;
          destino_id: string | null;
          dono_id: string;
          empreendimento_id: string | null;
          empresa_id: string;
          foto_path: string | null;
          id: string;
          status: string;
          texto: string;
          triada_em: string | null;
        };
        ComputedFields: never;
        Insert: {
          audio_path?: string | null;
          created_at?: string;
          destino_id?: string | null;
          dono_id?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          foto_path?: string | null;
          id?: string;
          status?: string;
          texto?: string;
          triada_em?: string | null;
        };
        Update: {
          audio_path?: string | null;
          created_at?: string;
          destino_id?: string | null;
          dono_id?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          foto_path?: string | null;
          id?: string;
          status?: string;
          texto?: string;
          triada_em?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tar_pendencias_dono_id_fkey";
            columns: ["dono_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_pendencias_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_pendencias_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_preferencias: {
        Row: {
          agenda_mostra_prazos: boolean;
          emails: string[];
          empresa_id: string;
          ics_token: string;
          perfil_id: string;
          resumo_diario: boolean;
          resumo_enviado_em: string | null;
          resumo_hora: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          agenda_mostra_prazos?: boolean;
          emails?: string[];
          empresa_id?: string;
          ics_token?: string;
          perfil_id: string;
          resumo_diario?: boolean;
          resumo_enviado_em?: string | null;
          resumo_hora?: number;
          updated_at?: string;
        };
        Update: {
          agenda_mostra_prazos?: boolean;
          emails?: string[];
          empresa_id?: string;
          ics_token?: string;
          perfil_id?: string;
          resumo_diario?: boolean;
          resumo_enviado_em?: string | null;
          resumo_hora?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_preferencias_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_preferencias_perfil_id_fkey";
            columns: ["perfil_id"];
            isOneToOne: true;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_quadros: {
        Row: {
          arquivado: boolean;
          created_at: string;
          criado_por: string | null;
          dono_id: string | null;
          empreendimento_id: string | null;
          empresa_id: string;
          equipe_id: string | null;
          id: string;
          nome: string;
          tipo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          arquivado?: boolean;
          created_at?: string;
          criado_por?: string | null;
          dono_id?: string | null;
          empreendimento_id?: string | null;
          empresa_id?: string;
          equipe_id?: string | null;
          id?: string;
          nome: string;
          tipo: string;
          updated_at?: string;
        };
        Update: {
          arquivado?: boolean;
          created_at?: string;
          criado_por?: string | null;
          dono_id?: string | null;
          empreendimento_id?: string | null;
          empresa_id?: string;
          equipe_id?: string | null;
          id?: string;
          nome?: string;
          tipo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tar_quadros_dono_id_fkey";
            columns: ["dono_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_quadros_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_quadros_empresa_id_equipe_id_fkey";
            columns: ["empresa_id", "equipe_id"];
            isOneToOne: false;
            referencedRelation: "tar_equipes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_quadros_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
        ];
      };
      tar_tarefas: {
        Row: {
          arquivada: boolean;
          concluida_em: string | null;
          created_at: string;
          criado_por: string | null;
          descricao: string;
          empreendimento_id: string | null;
          empresa_id: string;
          equipe_id: string | null;
          estimativa_horas: number | null;
          etiquetas: string[];
          id: string;
          inicio: string | null;
          lista_id: string;
          ordem: number;
          origem: string;
          origem_id: string | null;
          prazo: string | null;
          prazo_hora: string | null;
          prioridade: string;
          privada: boolean;
          quadro_id: string;
          recorrencia: Json | null;
          responsavel_id: string | null;
          seguidores: string[];
          solicitante_id: string | null;
          titulo: string;
          updated_at: string;
          vinculo_id: string | null;
          vinculo_rotulo: string;
          vinculo_tipo: string | null;
        };
        ComputedFields: never;
        Insert: {
          arquivada?: boolean;
          concluida_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          equipe_id?: string | null;
          estimativa_horas?: number | null;
          etiquetas?: string[];
          id?: string;
          inicio?: string | null;
          lista_id: string;
          ordem?: number;
          origem?: string;
          origem_id?: string | null;
          prazo?: string | null;
          prazo_hora?: string | null;
          prioridade?: string;
          privada?: boolean;
          quadro_id: string;
          recorrencia?: Json | null;
          responsavel_id?: string | null;
          seguidores?: string[];
          solicitante_id?: string | null;
          titulo: string;
          updated_at?: string;
          vinculo_id?: string | null;
          vinculo_rotulo?: string;
          vinculo_tipo?: string | null;
        };
        Update: {
          arquivada?: boolean;
          concluida_em?: string | null;
          created_at?: string;
          criado_por?: string | null;
          descricao?: string;
          empreendimento_id?: string | null;
          empresa_id?: string;
          equipe_id?: string | null;
          estimativa_horas?: number | null;
          etiquetas?: string[];
          id?: string;
          inicio?: string | null;
          lista_id?: string;
          ordem?: number;
          origem?: string;
          origem_id?: string | null;
          prazo?: string | null;
          prazo_hora?: string | null;
          prioridade?: string;
          privada?: boolean;
          quadro_id?: string;
          recorrencia?: Json | null;
          responsavel_id?: string | null;
          seguidores?: string[];
          solicitante_id?: string | null;
          titulo?: string;
          updated_at?: string;
          vinculo_id?: string | null;
          vinculo_rotulo?: string;
          vinculo_tipo?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tar_tarefas_empresa_id_empreendimento_id_fkey";
            columns: ["empresa_id", "empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_tarefas_empresa_id_equipe_id_fkey";
            columns: ["empresa_id", "equipe_id"];
            isOneToOne: false;
            referencedRelation: "tar_equipes";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_tarefas_empresa_id_fkey";
            columns: ["empresa_id"];
            isOneToOne: false;
            referencedRelation: "empresas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_tarefas_empresa_id_quadro_id_lista_id_fkey";
            columns: ["empresa_id", "quadro_id", "lista_id"];
            isOneToOne: false;
            referencedRelation: "tar_listas";
            referencedColumns: ["empresa_id", "quadro_id", "id"];
          },
          {
            foreignKeyName: "tar_tarefas_quadro_fk";
            columns: ["empresa_id", "quadro_id"];
            isOneToOne: false;
            referencedRelation: "tar_quadros";
            referencedColumns: ["empresa_id", "id"];
          },
          {
            foreignKeyName: "tar_tarefas_responsavel_id_fkey";
            columns: ["responsavel_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tar_tarefas_solicitante_id_fkey";
            columns: ["solicitante_id"];
            isOneToOne: false;
            referencedRelation: "perfis";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      aceitar_convite: { Args: { p_nome_usuario?: string }; Returns: string };
      admin_criar_empresa: {
        Args: {
          p_cnpj: string;
          p_dias_teste: number;
          p_email_admin: string;
          p_nome: string;
          p_plano: string;
        };
        Returns: string;
      };
      admin_empresas: {
        Args: Record<PropertyKey, never>;
        Returns: {
          ciclo: string;
          cnpj: string;
          created_at: string;
          empreendimentos: number;
          fim_teste: string;
          id: string;
          nome: string;
          plano: string;
          plano_id: string;
          status: string;
          usuarios: number;
          vence_em: string;
        }[];
      };
      admin_resumo: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_uso: { Args: { p_empresa: string }; Returns: Json };
      admin_usuarios: {
        Args: { p_empresa: string };
        Returns: {
          ativo: boolean;
          email: string;
          nome: string;
          papel: string;
          ultimo_acesso: string;
        }[];
      };
      aplicar_aditivo: { Args: { p_aditivo: string }; Returns: undefined };
      assinatura_em_dia: { Args: { p_empresa: string }; Returns: boolean };
      at_transicao_valida: {
        Args: { de: string; para: string };
        Returns: boolean;
      };
      bloqueios_exclusao_orcamento: { Args: { p_id: string }; Returns: Json };
      bucket_permitido: {
        Args: { p_bucket: string; p_escrita: boolean };
        Returns: boolean;
      };
      caminho_da_fvs: { Args: { p_nome: string }; Returns: string };
      chamado_publico: { Args: { p_token: string }; Returns: Json };
      criar_empreendimento: {
        Args: {
          p_areas_comuns?: string[];
          p_endereco?: string;
          p_nome: string;
          p_pavimentos?: number;
          p_torres?: number;
          p_unidades?: number;
        };
        Returns: string;
      };
      criar_empresa: {
        Args: { p_nome: string; p_nome_usuario?: string };
        Returns: string;
      };
      descontar_cobranca: {
        Args: { p_cobranca: string; p_medicao: string };
        Returns: undefined;
      };
      documento_valido: { Args: { p: string }; Returns: boolean };
      duplicar_modelo: {
        Args: { p_modelo_id: string; p_nome?: string };
        Returns: string;
      };
      eh_admin_master: { Args: Record<PropertyKey, never>; Returns: boolean };
      empresa_pode_escrever: { Args: { p_empresa: string }; Returns: boolean };
      est_abrir_inventario: {
        Args: { p_almox: string; p_escopo?: string; p_filtro?: string };
        Returns: string;
      };
      est_aplicar: {
        Args: {
          p_almox: string;
          p_custo: number;
          p_item: string;
          p_lote: string;
          p_permitir_negativo: boolean;
          p_qtd: number;
          p_tipo: string;
          p_validade: string;
          p_x: Json;
        };
        Returns: string[];
      };
      est_aprovar_inventario: {
        Args: { p_inventario: string };
        Returns: number;
      };
      est_atender_requisicao: {
        Args: {
          p_assinatura_path?: string;
          p_itens: Json;
          p_requisicao: string;
          p_retirado_por?: string;
        };
        Returns: Json;
      };
      est_decidir_requisicao: {
        Args: { p_decisao: string; p_motivo?: string; p_requisicao: string };
        Returns: undefined;
      };
      est_estornar: {
        Args: { p_motivo: string; p_movimento: string };
        Returns: string;
      };
      est_inserir_movimento: {
        Args: {
          p_almox: Omit<
            Database["public"]["Tables"]["est_almoxarifados"]["Row"],
            Database["public"]["Tables"]["est_almoxarifados"]["ComputedFields"]
          >;
          p_custo: number;
          p_item: string;
          p_lote: string;
          p_qtd: number;
          p_sinal: number;
          p_tipo: string;
          p_validade: string;
          p_x: Json;
        };
        Returns: string;
      };
      est_inventario_status: {
        Args: { p_inventario: string; p_status: string };
        Returns: undefined;
      };
      est_permite_negativo: { Args: { p_almox: string }; Returns: boolean };
      est_pode_gerir: { Args: { p_almox: string }; Returns: boolean };
      est_pode_movimentar: { Args: { p_almox: string }; Returns: boolean };
      est_pode_ver_almox: { Args: { p_almox: string }; Returns: boolean };
      est_pode_ver_inventario: {
        Args: { p_contar: boolean; p_inv: string };
        Returns: boolean;
      };
      est_pode_ver_requisicao: {
        Args: { p_editar: boolean; p_req: string };
        Returns: boolean;
      };
      est_preparar: { Args: { p_empreendimento: string }; Returns: string };
      est_receber_demanda: {
        Args: {
          p_almox: string;
          p_data?: string;
          p_demanda: string;
          p_fornecedor?: string;
          p_foto_nf_path?: string;
          p_itens: Json;
          p_nota_fiscal?: string;
        };
        Returns: number;
      };
      est_receber_pedido: {
        Args: {
          p_almox: string;
          p_data?: string;
          p_foto_nf_path?: string;
          p_itens: Json;
          p_nota_fiscal?: string;
          p_observacao?: string;
          p_oc: string;
        };
        Returns: Json;
      };
      est_receber_transferencia: {
        Args: { p_transferencia: string };
        Returns: number;
      };
      est_transferir: {
        Args: {
          p_destino: string;
          p_itens: Json;
          p_observacao?: string;
          p_origem: string;
        };
        Returns: string;
      };
      est_verificar_reposicao: {
        Args: { p_almox: string; p_item: string };
        Returns: string;
      };
      excluir_importacao_insumos: {
        Args: { p_importacao: string };
        Returns: Json;
      };
      excluir_orcamento: {
        Args: { p_confirmacao?: string; p_id: string };
        Returns: Json;
      };
      excluir_referencia_sinapi: { Args: { p_ref: string }; Returns: undefined };
      gp_afd_registros: {
        Args: { p_ate: string };
        Returns: {
          cpf: string;
          data_hora: string;
          fuso: string;
          gravado_em: string;
          nome: string;
          nsr: number;
          offline: boolean;
          operacao: string;
          origem: string;
          tipo: number;
        }[];
      };
      gp_cerca_do_ponto: {
        Args: {
          p_lat: number;
          p_lng: number;
          p_pessoa: string;
          p_precisao: number;
        };
        Returns: {
          cno_id: string;
          empreendimento_id: string;
        }[];
      };
      gp_comprovante: { Args: { p_marcacao: string }; Returns: Json };
      gp_definir_ponto_oficial: {
        Args: { p_empresa: string; p_liberado: boolean };
        Returns: undefined;
      };
      gp_dentro_poligono: {
        Args: { p_lat: number; p_lng: number; p_pol: Json };
        Returns: boolean;
      };
      gp_distancia_m: {
        Args: { a_lat: number; a_lng: number; b_lat: number; b_lng: number };
        Returns: number;
      };
      gp_efetivo_do_dia: {
        Args: { p_data: string; p_emp: string };
        Returns: Json;
      };
      gp_evento_pessoa: {
        Args: { p_operacao: string; p_pessoa: string };
        Returns: undefined;
      };
      gp_gestor: { Args: Record<PropertyKey, never>; Returns: boolean };
      gp_hash_texto: {
        Args: {
          p_anterior: string;
          p_data_hora: string;
          p_lat: number;
          p_lng: number;
          p_nsr: number;
          p_offline: boolean;
          p_origem: string;
          p_pessoa: string;
        };
        Returns: string;
      };
      gp_inserir_marcacao: {
        Args: {
          p_cno: string;
          p_data_hora: string;
          p_dentro: boolean;
          p_dispositivo: string;
          p_emp: string;
          p_empresa: string;
          p_foto: string;
          p_justificativa: string;
          p_lat: number;
          p_lng: number;
          p_offline: boolean;
          p_origem: string;
          p_pessoa: string;
          p_precisao: number;
          p_tipo: string;
          p_totem: string;
        };
        Returns: {
          cno_id: string | null;
          data_hora: string;
          dentro_cerca: boolean | null;
          dispositivo: string;
          empreendimento_id: string | null;
          empresa_id: string;
          foto_path: string | null;
          hash: string;
          hash_anterior: string;
          id: string;
          justificativa: string;
          lat: number | null;
          lng: number | null;
          nsr: number;
          offline: boolean;
          origem: string;
          pessoa_id: string;
          precisao_m: number | null;
          recebida_em: string;
          registrado_por: string | null;
          tipo_sugerido: string;
          totem_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "gp_marcacoes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      gp_marcar: { Args: { p: Json }; Returns: Json };
      gp_marcar_totem: { Args: { p: Json }; Returns: Json };
      gp_mudar_fechamento: {
        Args: {
          p_id: string;
          p_motivo?: string;
          p_status: string;
          p_totais?: Json;
        };
        Returns: undefined;
      };
      gp_pessoas_dia: {
        Args: { p_emp: string; p_fim: string; p_inicio: string };
        Returns: {
          empreiteiro_id: string;
          pessoas_dia: number;
        }[];
      };
      gp_pode_ver_pessoa: { Args: { p_pessoa: string }; Returns: boolean };
      gp_portaria: { Args: Record<PropertyKey, never>; Returns: boolean };
      gp_preparar: { Args: Record<PropertyKey, never>; Returns: undefined };
      gp_rh: { Args: Record<PropertyKey, never>; Returns: boolean };
      gv_dados: { Args: { p_token: string }; Returns: Json };
      insumo_em_uso: {
        Args: { p_codigo: string; p_empresa: string };
        Returns: boolean;
      };
      limite_empresa: {
        Args: { p_chave: string; p_empresa: string };
        Returns: number;
      };
      liquido_da_medicao: { Args: { p_medicao: string }; Returns: number };
      lp_salvar_linha_base: {
        Args: { p_empreendimento: string; p_nome: string };
        Returns: string;
      };
      lp_vincular: {
        Args: { p_item: string; p_tarefa: string };
        Returns: undefined;
      };
      medido_aprovado_antes: {
        Args: { p_contrato_item: string; p_numero: number };
        Returns: number;
      };
      meu_modulo_contratado: { Args: { p_modulo: string }; Returns: boolean };
      meu_papel: {
        Args: Record<PropertyKey, never>;
        Returns: Database["public"]["Enums"]["papel_usuario"];
      };
      meus_modulos: { Args: Record<PropertyKey, never>; Returns: string[] };
      minha_assinatura: { Args: Record<PropertyKey, never>; Returns: Json };
      minha_empresa_id: { Args: Record<PropertyKey, never>; Returns: string };
      minha_empresa_pode_escrever: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      modulo_contratado: {
        Args: { p_empresa: string; p_modulo: string };
        Returns: boolean;
      };
      modulo_liberado: {
        Args: { p_empresa: string; p_modulo: string };
        Returns: boolean;
      };
      nome_do_local: { Args: { p_local: string }; Returns: string };
      nova_versao_orcamento: { Args: { p_orcamento: string }; Returns: string };
      novo_token_publico: { Args: Record<PropertyKey, never>; Returns: string };
      orcamento_item_em_contrato: { Args: { p_item: string }; Returns: string };
      orcamentos_da_referencia: { Args: { p_ref: string }; Returns: Json };
      pode_editar_arquivo_medicao: {
        Args: { p_nome: string };
        Returns: boolean;
      };
      pode_editar_demanda: { Args: { p_demanda: string }; Returns: boolean };
      pode_editar_inspecao: { Args: { p_inspecao: string }; Returns: boolean };
      pode_usar_arquivo_pagamento: {
        Args: { p_nome: string };
        Returns: boolean;
      };
      pode_ver_arquivo_at: { Args: { p_nome: string }; Returns: boolean };
      pode_ver_arquivo_bim: { Args: { p_nome: string }; Returns: boolean };
      pode_ver_arquivo_estoque: { Args: { p_nome: string }; Returns: boolean };
      pode_ver_arquivo_medicao: { Args: { p_nome: string }; Returns: boolean };
      pode_ver_arquivo_projeto: { Args: { p_nome: string }; Returns: boolean };
      pode_ver_arquivo_rdo: { Args: { p_nome: string }; Returns: boolean };
      pode_ver_arquivo_suprimentos: {
        Args: { p_nome: string };
        Returns: boolean;
      };
      pode_ver_cartao_proj: { Args: { p_cartao: string }; Returns: boolean };
      pode_ver_chamado: { Args: { p_chamado: string }; Returns: boolean };
      pode_ver_demanda: { Args: { p_demanda: string }; Returns: boolean };
      pode_ver_demandas_de: {
        Args: { p_empreendimento: string };
        Returns: boolean;
      };
      pode_ver_empreendimento: {
        Args: { p_empreendimento: string };
        Returns: boolean;
      };
      pode_ver_inspecao: { Args: { p_inspecao: string }; Returns: boolean };
      pode_ver_modelo_bim: { Args: { p_modelo: string }; Returns: boolean };
      pode_ver_rdo: { Args: { p_diario: string }; Returns: boolean };
      posso_gravar_modulo: { Args: { p_modulo: string }; Returns: boolean };
      proj_criar_quadro: {
        Args: {
          p_descricao?: string;
          p_empreendimento: string;
          p_modelo?: string;
          p_nome: string;
        };
        Returns: string;
      };
      proj_rebalancear: { Args: { p_lista: string }; Returns: undefined };
      reabrir_rdo: {
        Args: { p_diario: string; p_motivo: string };
        Returns: undefined;
      };
      registrar_movimento: { Args: { p: Json }; Returns: Json };
      registrar_pdf_fvs: {
        Args: { p_inspecao: string; p_path: string };
        Returns: undefined;
      };
      remover_cobranca_da_medicao: {
        Args: { p_cobranca: string };
        Returns: undefined;
      };
      renomear_lp_causa: {
        Args: { p_id: string; p_nome: string };
        Returns: undefined;
      };
      retido_do_contrato: { Args: { p_contrato: string }; Returns: number };
      salvar_modelo: {
        Args: {
          p_itens: Json;
          p_modelo_id: string;
          p_nome: string;
          p_padrao?: boolean;
          p_servico: string;
        };
        Returns: string;
      };
      salvar_sequenciamento: {
        Args: { p_atividades: Json; p_frentes: Json };
        Returns: undefined;
      };
      seq_depende: {
        Args: { p_codigo: string; p_empresa: string };
        Returns: string[];
      };
      sou_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      sst_doc_do_requisito: {
        Args: { p_req: string; p_trab: string };
        Returns: {
          tipo: string;
          validade: string;
        }[];
      };
      sst_gestor: { Args: Record<PropertyKey, never>; Returns: boolean };
      sst_hoje: { Args: Record<PropertyKey, never>; Returns: string };
      sst_indicadores: { Args: { p_emp: string }; Returns: Json };
      sst_indicadores_obra: { Args: { p_emp: string }; Returns: Json };
      sst_indicadores_obra_rdo: { Args: { p_emp: string }; Returns: Json };
      sst_pode_arquivo: {
        Args: { p_gravar: boolean; p_nome: string };
        Returns: boolean;
      };
      sst_pode_editar_dds: { Args: { p_dds: string }; Returns: boolean };
      sst_pode_editar_inspecao: { Args: { p_insp: string }; Returns: boolean };
      sst_pode_ver_dds: { Args: { p_dds: string }; Returns: boolean };
      sst_pode_ver_inspecao: { Args: { p_insp: string }; Returns: boolean };
      sst_pode_ver_pt: { Args: { p_pt: string }; Returns: boolean };
      sst_pode_ver_trabalhador: { Args: { p_trab: string }; Returns: boolean };
      sst_preparar: { Args: Record<PropertyKey, never>; Returns: undefined };
      sst_problemas_pt: {
        Args: { p_fim: string; p_tipo: string; p_trab: string };
        Returns: string[];
      };
      sst_situacao: {
        Args: { p_hoje?: string; p_trab: string };
        Returns: {
          motivos: string[];
          situacao: string;
        }[];
      };
      sst_situacoes: {
        Args: { p_ids: string[] };
        Returns: {
          motivos: string[];
          situacao: string;
          trabalhador_id: string;
        }[];
      };
      sst_trata: { Args: Record<PropertyKey, never>; Returns: boolean };
      sst_tv_dados: { Args: { p_token: string }; Returns: Json };
      sup_criar_link: { Args: { p_proposta: string }; Returns: string };
      sup_decidir_equalizacao: {
        Args: { p_aprovar: boolean; p_comentario?: string; p_pedido: string };
        Returns: undefined;
      };
      sup_enviar_equalizacao: {
        Args: {
          p_criterio: string;
          p_excecao_justificativa?: string;
          p_excecao_motivo?: string;
          p_justificativa?: string;
          p_pedido: string;
          p_valor_referencia: number;
          p_valor_total: number;
          p_vencedores: Json;
        };
        Returns: string;
      };
      sup_gerar_pedidos: {
        Args: { p_cotacao: string; p_unitarios?: Json };
        Returns: Json;
      };
      sup_gestor: { Args: Record<PropertyKey, never>; Returns: boolean };
      sup_hist: {
        Args: { p_detalhe?: string; p_evento: string; p_pedido: string };
        Returns: undefined;
      };
      sup_hoje: { Args: Record<PropertyKey, never>; Returns: string };
      sup_link_ler: { Args: { p_token: string }; Returns: Json };
      sup_link_proposta: { Args: { p_token: string }; Returns: string };
      sup_link_salvar: { Args: { p: Json; p_token: string }; Returns: Json };
      sup_oc_requisicoes: { Args: { p_oc: string }; Returns: string[] };
      sup_pedido_avulso: { Args: { p: Json }; Returns: Json };
      sup_pedido_editar: { Args: { p: Json; p_oc: string }; Returns: undefined };
      sup_pedido_editavel: { Args: { p_pedido: string }; Returns: boolean };
      sup_pedido_status: {
        Args: { p_motivo?: string; p_oc: string; p_status: string };
        Returns: undefined;
      };
      sup_pode_anexo_proposta: {
        Args: { p_ler: boolean; p_nome: string };
        Returns: boolean;
      };
      sup_pode_aprovar: { Args: { p_pedido: string }; Returns: boolean };
      sup_pode_ver_item_cotacao: { Args: { p_item: string }; Returns: boolean };
      sup_pode_ver_oc: { Args: { p_oc: string }; Returns: boolean };
      sup_pode_ver_pedido: {
        Args: { p_pedido: string; p_precos: boolean };
        Returns: boolean;
      };
      sup_pode_ver_proposta: {
        Args: { p_editar: boolean; p_proposta: string };
        Returns: boolean;
      };
      sup_preparar: { Args: Record<PropertyKey, never>; Returns: string };
      sup_req_aprovar_obra: {
        Args: { p_aprovar: boolean; p_demanda: string; p_motivo?: string };
        Returns: undefined;
      };
      sup_req_atualizar: { Args: { p_demanda: string }; Returns: string };
      sup_req_enviar: { Args: { p_demanda: string }; Returns: string };
      sup_req_quantidades: {
        Args: { p_demanda: string };
        Returns: {
          cotada: number;
          demanda_item_id: string;
          pedida: number;
          quantidade: number;
          recebida: number;
        }[];
      };
      sup_req_receber: {
        Args: { p_aceitar: boolean; p_demanda: string; p_motivo?: string };
        Returns: undefined;
      };
      sup_revogar_link: { Args: { p_proposta: string }; Returns: undefined };
      sup_sincronizar_restricoes: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      sup_sincronizar_restricoes_empresa: {
        Args: { p_empresa: string };
        Returns: number;
      };
      sup_subtotal_vencedores: {
        Args: { p_pedido: string; p_vencedores: Json };
        Returns: number;
      };
      tar_convidado: { Args: { p_evento: string }; Returns: boolean };
      tar_convite_por_token: {
        Args: { p_token: string };
        Returns: {
          cancelado: boolean;
          dia_inteiro: boolean;
          empresa: string;
          fim: string;
          inicio: string;
          link: string;
          local: string;
          nome: string;
          organizador: string;
          resposta: string;
          titulo: string;
        }[];
      };
      tar_criar_quadro: {
        Args: {
          p_empreendimento?: string;
          p_equipe?: string;
          p_nome: string;
          p_tipo: string;
        };
        Returns: string;
      };
      tar_gestor: { Args: Record<PropertyKey, never>; Returns: boolean };
      tar_lider_equipe: { Args: { p_equipe: string }; Returns: boolean };
      tar_membro_equipe: { Args: { p_equipe: string }; Returns: boolean };
      tar_meu_quadro: { Args: Record<PropertyKey, never>; Returns: string };
      tar_nome_perfil: { Args: { p: string }; Returns: string };
      tar_notificar: {
        Args: {
          p_corpo: string;
          p_empresa: string;
          p_evento?: string;
          p_link: string;
          p_pessoa: string;
          p_tarefa?: string;
          p_tipo: string;
          p_titulo: string;
        };
        Returns: undefined;
      };
      tar_ocupados: {
        Args: { p_fim: string; p_inicio: string; p_pessoas: string[] };
        Returns: {
          fim: string;
          inicio: string;
          perfil_id: string;
        }[];
      };
      tar_pode_arquivo: { Args: { p_nome: string }; Returns: boolean };
      tar_pode_gerir_evento: { Args: { p_evento: string }; Returns: boolean };
      tar_pode_gerir_quadro: { Args: { p_quadro: string }; Returns: boolean };
      tar_pode_ver_ata: { Args: { p_ata: string }; Returns: boolean };
      tar_pode_ver_evento: { Args: { p_evento: string }; Returns: boolean };
      tar_pode_ver_quadro: { Args: { p_quadro: string }; Returns: boolean };
      tar_pode_ver_tarefa: { Args: { p_tarefa: string }; Returns: boolean };
      tar_rebalancear: { Args: { p_lista: string }; Returns: undefined };
      tar_responder_convite: {
        Args: { p_evento: string; p_resposta: string };
        Returns: undefined;
      };
      tar_responder_convite_externo: {
        Args: { p_resposta: string; p_token: string };
        Returns: boolean;
      };
      tar_ve_quadro: {
        Args: {
          p_dono: string;
          p_empreendimento: string;
          p_equipe: string;
          p_tipo: string;
        };
        Returns: boolean;
      };
      tem_papel: {
        Args: { papeis: Database["public"]["Enums"]["papel_usuario"][] };
        Returns: boolean;
      };
      uso_empresa: { Args: { p_empresa: string }; Returns: Json };
      usos_do_insumo: { Args: { p_id: string }; Returns: Json };
      uuid_ou_nulo: { Args: { p: string }; Returns: string };
    };
    Enums: {
      papel_usuario:
        | "admin_empresa"
        | "engenheiro"
        | "inspetor"
        | "suprimentos"
        | "almoxarife"
        | "tecnico_seguranca"
        | "engenheiro_seguranca"
        | "rh"
        | "gestor_obra"
        | "portaria"
        | "trabalhador";
      resultado_item: "C" | "NC" | "NA";
      status_inspecao: "rascunho" | "concluida" | "cancelada";
      status_nc: "aberta" | "em_correcao" | "resolvida" | "verificada";
      status_obra: "ativa" | "pausada" | "concluida";
      tipo_local: "torre" | "pavimento" | "unidade" | "area_comum";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      papel_usuario: [
        "admin_empresa",
        "engenheiro",
        "inspetor",
        "suprimentos",
        "almoxarife",
        "tecnico_seguranca",
        "engenheiro_seguranca",
        "rh",
        "gestor_obra",
        "portaria",
        "trabalhador",
      ],
      resultado_item: ["C", "NC", "NA"],
      status_inspecao: ["rascunho", "concluida", "cancelada"],
      status_nc: ["aberta", "em_correcao", "resolvida", "verificada"],
      status_obra: ["ativa", "pausada", "concluida"],
      tipo_local: ["torre", "pavimento", "unidade", "area_comum"],
    },
  },
} as const;
