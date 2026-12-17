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
  'outro_admin',
] as const;

export const CATEGORIAS_ANEXO_ENGENHARIA: readonly CategoriaAnexoEngenharia[] = [
  'art',
  'diagrama_unifilar',
  'memorial',
  'parecer_acesso',
  'outro_engenharia',
] as const;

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
  created_at: string;
}

export interface ProjetoHistorico {
  id: string;
  projeto_id: string;
  status_anterior: StatusHomologacao | null;
  status_novo: StatusHomologacao;
  comentario: string | null;
  autor_papel: Papel;
  created_at: string;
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
  // Instalação
  tipo_instalacao: TipoInstalacao | null;
  tipo_telhado: TipoTelhado | null;
  observacoes: string | null;
  // Campos do engenheiro
  pendencia: string | null;
  protocolo_celesc: string | null;
  data_protocolo: string | null;
  // Controle
  enviado_em: string | null;
  visto_engenheiro_em: string | null;
  atualizado_engenheiro_em: string | null;
  visto_admin_em: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}
