import { apiRequest } from '@/lib/api';

export interface DocumentoLegalLgpd {
  tipo: 'aviso_privacidade' | 'termo_uso_dados';
  versao: number;
  conteudo: string;
  publicado: boolean;
  publicado_em: string | null;
  updated_at?: string;
}

export interface ConfigGuardaLgpd {
  dias_documentos_cliente: number | null;
  dias_dados_projeto: number | null;
  dias_rascunhos: number | null;
  dias_registros_acesso: number | null;
  dias_acesso_engenheiro_pos_conclusao: number | null;
  descarte_habilitado: boolean;
}

export interface CandidatoDescarte {
  id: string;
  codigo: string;
  status: string;
  cidade: string;
  uf: string;
  nao_descartar: boolean;
  nao_descartar_motivo: string | null;
  updated_at: string;
}

export interface PedidoTitularLgpd {
  id: string;
  projeto_id: string | null;
  projeto_codigo?: string | null;
  tipo: 'acesso' | 'correcao' | 'eliminacao' | 'informacao';
  data_pedido: string;
  prazo: string | null;
  situacao: 'aberto' | 'em_andamento' | 'atendido' | 'recusado';
  resposta: string | null;
  created_at: string;
}

export interface IncidenteLgpd {
  id: string;
  o_que_aconteceu: string;
  quando_soubemos: string;
  dados_afetados: string;
  pessoas_afetadas: string;
  medidas_tomadas: string;
  comunicacao_decisao: string;
  autor_nome: string;
  created_at: string;
}

export interface PainelLgpdDados {
  documentos: DocumentoLegalLgpd[];
  guarda: ConfigGuardaLgpd;
  pedidos: PedidoTitularLgpd[];
  incidentes: IncidenteLgpd[];
  descartes: {
    id: string;
    codigo_projeto: string;
    responsavel_nome: string;
    motivo: string;
    descartado_em: string;
  }[];
  candidatosDescarte: CandidatoDescarte[];
}

export async function obterPrivacidadePublica(): Promise<{
  publicado: boolean;
  versao: number;
  conteudo: string;
  publicado_em?: string | null;
}> {
  return apiRequest('/api/lgpd?publico=privacidade', { method: 'GET' });
}

export async function verificarTermoUsoDados(): Promise<{
  publicado: boolean;
  precisaAceitar: boolean;
  versao?: number;
  conteudo?: string;
}> {
  return apiRequest('/api/lgpd?termo=1', { method: 'GET' });
}

export async function aceitarTermoUsoDados(versao: number): Promise<void> {
  await apiRequest('/api/lgpd', {
    method: 'POST',
    body: JSON.stringify({ action: 'aceitar_termo', versao }),
  });
}

export async function obterPainelLgpd(): Promise<PainelLgpdDados> {
  return apiRequest<PainelLgpdDados>('/api/lgpd', { method: 'GET' });
}

export async function salvarDocumentoLegal(input: {
  tipo: 'aviso_privacidade' | 'termo_uso_dados';
  conteudo: string;
  publicar: boolean;
  novaVersao: boolean;
}): Promise<DocumentoLegalLgpd> {
  return apiRequest<DocumentoLegalLgpd>('/api/lgpd', {
    method: 'POST',
    body: JSON.stringify({ action: 'salvar_documento_legal', ...input }),
  });
}

export async function salvarConfigGuarda(input: ConfigGuardaLgpd): Promise<ConfigGuardaLgpd> {
  return apiRequest<ConfigGuardaLgpd>('/api/lgpd', {
    method: 'POST',
    body: JSON.stringify({ action: 'salvar_guarda', ...input }),
  });
}

export async function marcarNaoDescartarProjeto(input: {
  projetoId: string;
  naoDescartar: boolean;
  motivo: string;
}): Promise<void> {
  await apiRequest('/api/lgpd', {
    method: 'POST',
    body: JSON.stringify({ action: 'marcar_nao_descartar', ...input }),
  });
}

export async function descartarProjetoLgpd(input: {
  projetoId: string;
  codigoConfirmacao: string;
  motivo: string;
  removerTextoLivre: boolean;
  removerDocsEngenharia: boolean;
}): Promise<void> {
  await apiRequest('/api/lgpd', {
    method: 'POST',
    body: JSON.stringify({ action: 'descartar_projeto', ...input }),
  });
}

export async function criarPedidoTitular(input: {
  projetoId: string | null;
  tipo: PedidoTitularLgpd['tipo'];
  prazo: string | null;
  resposta: string | null;
}): Promise<void> {
  await apiRequest('/api/lgpd', {
    method: 'POST',
    body: JSON.stringify({ action: 'criar_pedido_titular', ...input }),
  });
}

export async function atualizarPedidoTitular(input: {
  pedidoId: string;
  situacao: PedidoTitularLgpd['situacao'];
  resposta: string | null;
}): Promise<void> {
  await apiRequest('/api/lgpd', {
    method: 'POST',
    body: JSON.stringify({ action: 'atualizar_pedido_titular', ...input }),
  });
}

export async function exportarDadosTitular(projetoId: string): Promise<Record<string, unknown>> {
  return apiRequest<Record<string, unknown>>(
    `/api/lgpd?exportarProjetoId=${encodeURIComponent(projetoId)}`,
    { method: 'GET' },
  );
}

export async function registrarIncidenteLgpd(input: {
  o_que_aconteceu: string;
  quando_soubemos: string;
  dados_afetados: string;
  pessoas_afetadas: string;
  medidas_tomadas: string;
  comunicacao_decisao: string;
}): Promise<void> {
  await apiRequest('/api/lgpd', {
    method: 'POST',
    body: JSON.stringify({ action: 'registrar_incidente', ...input }),
  });
}
