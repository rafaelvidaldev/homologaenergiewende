import type { DemarcacaoMapa } from './geometria';

export type Papel = 'admin' | 'engenheiro';

export type StatusHomologacao =
  | 'rascunho'
  | 'enviado'
  | 'em_analise'
  | 'pendencia'
  | 'protocolado'
  | 'aprovado'
  | 'vistoria'
  | 'ligado'
  | 'cancelado';

export type TipoEquipamento = 'modulo' | 'inversor' | 'bateria';

export type TipoLigacao = 'monofasico' | 'bifasico' | 'trifasico';

export type ClassificacaoUc = 'residencial' | 'comercial' | 'industrial' | 'rural' | 'outros';

export type SituacaoAmbiental =
  | 'nao_avaliado'
  | 'possui_licenca'
  | 'dispensa_licenciamento'
  | 'em_andamento'
  | 'pendente_analise';

export type TipoInversor = 'string' | 'hibrido' | 'microinversor';

export type TipoPessoa = 'fisica' | 'juridica';

export type TipoInstalacao = 'telhado' | 'solo' | 'laje' | 'carport' | 'outro';

export type TipoTelhado = 'ceramico' | 'fibrocimento' | 'metalico' | 'outro';

export type CategoriaAnexoAdmin =
  | 'fatura'
  | 'documento_cliente'
  | 'foto_padrao'
  | 'foto_local'
  | 'procuracao'
  | 'certidao_ambiental'
  | 'licenca_ambiental'
  | 'outro_admin';

export type CategoriaAnexoEngenharia =
  | 'art'
  | 'diagrama_unifilar'
  | 'memorial'
  | 'parecer_acesso'
  | 'outro_engenharia';

export type CategoriaAnexo = CategoriaAnexoAdmin | CategoriaAnexoEngenharia;

export const CATEGORIAS_ANEXO_ADMIN: readonly CategoriaAnexoAdmin[] = [
  'fatura',
  'documento_cliente',
  'foto_padrao',
  'foto_local',
  'procuracao',
  'certidao_ambiental',
  'licenca_ambiental',
  'outro_admin',
] as const;

export const CATEGORIAS_ANEXO_ENGENHARIA: readonly CategoriaAnexoEngenharia[] = [
  'art',
  'diagrama_unifilar',
  'memorial',
  'parecer_acesso',
  'outro_engenharia',
] as const;

export interface UnidadeBeneficiaria {
  id: string;
  numero_uc: string;
  titular: string;
  documento: string;
  endereco: string;
  distribuidora: string;
  percentual: number;
  observacoes: string;
}

export interface CampoAlteradoRevisao {
  campo: string;
  rotulo: string;
  antes: string;
  depois: string;
}

export interface ProjetoRevisao {
  id: string;
  projeto_id: string;
  versao: number;
  autor_nome: string;
  autor_papel: Papel;
  campos_alterados: CampoAlteradoRevisao[];
  resumo: string | null;
  visto_engenheiro: boolean;
  created_at: string;
}

export interface EquipamentoSnapshot {
  tipo: TipoEquipamento;
  marca: string;
  modelo: string;
  codigo?: string | null;
  registro_inmetro?: string | null;
  potencia_wp?: number | null;
  potencia_nominal_kw?: number | null;
  tipo_inversor?: TipoInversor | null;
  fases?: TipoLigacao | null;
  capacidade_kwh?: number | null;
  tensao_nominal_v?: number | null;
  tecnologia?: string | null;
  datasheet_path?: string | null;
  certificado_inmetro_path?: string | null;
}

export interface Equipamento extends EquipamentoSnapshot {
  id: string;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProjetoItem {
  id?: string;
  projeto_id?: string;
  equipamento_id: string;
  quantidade: number;
  snapshot: EquipamentoSnapshot;
}

export interface ProjetoAnexo {
  id: string;
  projeto_id: string;
  categoria: CategoriaAnexo;
  nome_original: string;
  path: string;
  tamanho_bytes: number;
  mime_type: string;
  enviado_por_papel: Papel;
  pendencia_id?: string | null;
  created_at: string;
}

export type TipoPendencia =
  | 'documento'
  | 'dado_incorreto'
  | 'equipamento'
  | 'obra'
  | 'celesc'
  | 'outro';

export type SituacaoPendencia = 'aberta' | 'respondida' | 'resolvida' | 'cancelada';

export interface PendenciaResposta {
  id: string;
  pendencia_id: string;
  texto: string;
  autor_id: string;
  autor_nome: string;
  autor_papel: Papel;
  created_at: string;
}

export interface ProjetoPendencia {
  id: string;
  projeto_id: string;
  titulo: string;
  descricao: string;
  tipo: TipoPendencia;
  responsavel: string;
  prazo_em: string | null;
  autor_id: string;
  autor_nome: string;
  autor_papel: Papel;
  situacao: SituacaoPendencia;
  motivo_cancelamento: string | null;
  created_at: string;
  updated_at: string;
  respostas?: PendenciaResposta[];
}

export interface ProjetoHistorico {
  id: string;
  projeto_id: string;
  status_anterior: StatusHomologacao | null;
  status_novo: StatusHomologacao;
  comentario: string | null;
  autor_papel: Papel;
  autor_nome?: string | null;
  created_at: string;
}

export interface UsuarioSistema {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  ativo: boolean;
  tem_senha: boolean;
  created_at: string;
  updated_at: string;
}

export type AcaoAcessoAnexo = 'visualizar' | 'baixar' | 'zip';

export interface AcessoAnexoRegistro {
  id: string;
  projeto_id: string | null;
  anexo_id: string | null;
  path: string;
  acao: AcaoAcessoAnexo;
  usuario_id: string;
  usuario_nome: string;
  papel: Papel;
  created_at: string;
}

export interface ChecklistEngenheiro {
  fatura_conferida?: boolean;
  coordenadas_conferidas?: boolean;
  art_emitida?: boolean;
  diagrama_pronto?: boolean;
  diagrama_unifilar_pronto?: boolean;
  memorial_pronto?: boolean;
  protocolado_celesc?: boolean;
}

export interface Projeto {
  id: string;
  codigo: string;
  status: StatusHomologacao;
  // Cliente
  tipo_pessoa: TipoPessoa;
  nome: string;
  documento: string;
  data_nascimento: string | null;
  email: string;
  telefone: string;
  // Unidade consumidora e padrão
  numero_uc: string;
  distribuidora: string;
  tipo_ligacao: TipoLigacao | null;
  classificacao_uc?: ClassificacaoUc | null;
  disjuntor_geral_a: number | null;
  // Endereço da instalação
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  cidade: string;
  uf: string;
  latitude: number | null;
  longitude: number | null;
  demarcacoes?: DemarcacaoMapa[];
  // Instalação e documentação ambiental (solo)
  tipo_instalacao: TipoInstalacao | null;
  tipo_telhado: TipoTelhado | null;
  situacao_ambiental?: SituacaoAmbiental | null;
  observacoes_ambiental?: string | null;
  beneficiarias?: UnidadeBeneficiaria[];
  observacoes: string | null;
  // Campos do engenheiro
  pendencia: string | null;
  protocolo_celesc: string | null;
  data_protocolo: string | null;
  checklist_engenharia?: ChecklistEngenheiro | null;
  // Versionamento e rastreabilidade
  versao?: number;
  editado_apos_envio?: boolean;
  editado_apos_envio_em?: string | null;
  editado_por_nome?: string | null;
  // Controle
  enviado_em: string | null;
  visto_engenheiro_em: string | null;
  atualizado_engenheiro_em: string | null;
  visto_admin_em: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Prazos da etapa atual (Etapa 2)
  etapa_inicio_em?: string | null;
  etapa_prazo_em?: string | null;
  etapa_responsavel?: string | null;
  etapa_tipo_contagem?: 'uteis' | 'corridos' | null;
  // Pendências (Etapa 3)
  status_antes_pendencia?: StatusHomologacao | null;
  pendencias_em_andamento?: number;
}
