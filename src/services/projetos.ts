import { LABEL_STATUS_HOMOLOGACAO } from '@/domain/formatadores';
import type { DemarcacaoMapa } from '@/domain/geometria';
import type {
  AcessoAnexoRegistro,
  CategoriaAnexo,
  ChecklistEngenheiro,
  ClassificacaoUc,
  EquipamentoSnapshot,
  Papel,
  Projeto,
  ProjetoAnexo,
  ProjetoHistorico,
  ProjetoItem,
  ProjetoPendencia,
  ProjetoRevisao,
  SituacaoAmbiental,
  StatusHomologacao,
  TipoInstalacao,
  TipoLigacao,
  TipoPessoa,
  TipoTelhado,
  UnidadeBeneficiaria,
} from '@/domain/types';
import { apiRequest } from '@/lib/api';
import { obterEnv } from '@/lib/env';
import type { FiltroProjetos } from '@/lib/queryKeys';
import { uploadAnexoProjeto } from './anexos';

export interface ProjetoResumoLista extends Projeto {
  potenciaModulosKwp: number;
}

export interface ProjetoDetalheCompleto {
  projeto: Projeto;
  itens: ProjetoItem[];
  anexos: ProjetoAnexo[];
  historico: ProjetoHistorico[];
  revisoes?: ProjetoRevisao[];
  pendencias?: ProjetoPendencia[];
  acessosAnexos?: AcessoAnexoRegistro[];
}

export interface ProjetoSalvarPayload {
  tipo_pessoa: TipoPessoa;
  nome: string;
  documento: string;
  data_nascimento: string | null;
  email: string;
  telefone: string;
  numero_uc: string;
  distribuidora: string;
  tipo_ligacao: TipoLigacao | null;
  classificacao_uc: ClassificacaoUc | null;
  disjuntor_geral_a: number | null;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  cidade: string;
  uf: string;
  latitude: number | null;
  longitude: number | null;
  demarcacoes: DemarcacaoMapa[];
  tipo_instalacao: TipoInstalacao | null;
  tipo_telhado: TipoTelhado | null;
  situacao_ambiental: SituacaoAmbiental | null;
  observacoes_ambiental: string | null;
  beneficiarias: UnidadeBeneficiaria[];
  observacoes: string | null;
}

export interface ItemProjetoInput {
  equipamento_id: string;
  quantidade: number;
  snapshot: EquipamentoSnapshot;
}

export interface AtualizarHomologacaoInput {
  projetoId: string;
  status: Exclude<StatusHomologacao, 'rascunho'>;
  pendencia?: string | null;
  protocolo?: string | null;
  dataProtocolo?: string | null;
  comentario?: string | null;
}

function filtrarProjetosEmMemoria(
  lista: ProjetoResumoLista[],
  filtros: FiltroProjetos,
): ProjetoResumoLista[] {
  let resultado = lista;

  if (filtros.status && filtros.status !== 'todos') {
    resultado = resultado.filter((p) => p.status === filtros.status);
  }

  const termo = filtros.busca?.trim().toLowerCase();
  if (termo) {
    const termoDigitos = termo.replace(/\D/g, '');
    resultado = resultado.filter((p) => {
      const texto = [p.codigo, p.nome, p.numero_uc, p.cidade].join(' ').toLowerCase();
      if (texto.includes(termo)) return true;
      if (termoDigitos && p.documento.includes(termoDigitos)) return true;
      return false;
    });
  }

  return resultado;
}

export async function listarProjetosAdmin(
  filtros: FiltroProjetos = {},
): Promise<ProjetoResumoLista[]> {
  const lista = await apiRequest<ProjetoResumoLista[]>('/api/projetos?escopo=admin');
  return filtrarProjetosEmMemoria(lista, filtros);
}

export async function listarProjetosPainel(
  filtros: FiltroProjetos = {},
): Promise<ProjetoResumoLista[]> {
  const lista = await apiRequest<ProjetoResumoLista[]>('/api/projetos?escopo=painel');
  return filtrarProjetosEmMemoria(lista, filtros);
}

export async function obterProjetoDetalhe(id: string): Promise<ProjetoDetalheCompleto> {
  return apiRequest<ProjetoDetalheCompleto>(`/api/projetos?id=${encodeURIComponent(id)}`);
}

export async function criarProjeto(
  payload: ProjetoSalvarPayload,
  itens: ItemProjetoInput[],
): Promise<Projeto> {
  return apiRequest<Projeto>('/api/projetos', {
    method: 'POST',
    body: JSON.stringify({ payload, itens }),
  });
}

export async function atualizarProjeto(
  id: string,
  payload: ProjetoSalvarPayload,
  itens: ItemProjetoInput[],
): Promise<Projeto> {
  return apiRequest<Projeto>(`/api/projetos?id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ payload, itens }),
  });
}

export async function enviarProjetoParaEngenheiro(id: string): Promise<Projeto> {
  return apiRequest<Projeto>(`/api/projetos?id=${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'enviar' }),
  });
}

export async function alterarStatusAdmin(
  id: string,
  status: StatusHomologacao,
  pendencia?: string | null,
  protocolo?: string | null,
  dataProtocolo?: string | null,
): Promise<Projeto> {
  return apiRequest<Projeto>(`/api/projetos?id=${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      action: 'alterar_status',
      status,
      pendencia: pendencia ?? null,
      protocolo: protocolo ?? null,
      dataProtocolo: dataProtocolo || null,
    }),
  });
}

export async function cancelarProjeto(id: string): Promise<Projeto> {
  return apiRequest<Projeto>(`/api/projetos?id=${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'cancelar' }),
  });
}

export async function excluirRascunho(id: string, _anexos: ProjetoAnexo[]): Promise<void> {
  void _anexos;
  await apiRequest(`/api/projetos?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function adicionarAnexoProjeto(
  projetoId: string,
  categoria: CategoriaAnexo,
  file: File,
  _papel: Papel,
): Promise<ProjetoAnexo> {
  void _papel;
  return uploadAnexoProjeto(projetoId, categoria, file);
}

export async function excluirAnexoProjeto(anexo: ProjetoAnexo): Promise<void> {
  await apiRequest(`/api/arquivos?anexoId=${encodeURIComponent(anexo.id)}`, {
    method: 'DELETE',
  });
}

export async function marcarVisto(
  projetoId: string,
  escopo: 'admin' | 'painel' = 'painel',
): Promise<{ ok: boolean; updated?: boolean }> {
  return apiRequest<{ ok: boolean; updated?: boolean }>(
    `/api/projetos?id=${encodeURIComponent(projetoId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ action: 'marcar_visto', escopo }),
    },
  );
}

export async function confirmarRevisoesEngenheiro(projetoId: string): Promise<void> {
  await apiRequest(`/api/projetos?id=${encodeURIComponent(projetoId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'confirmar_revisoes_engenheiro' }),
  });
}

export async function atualizarChecklistEngenheiro(
  projetoId: string,
  checklist: ChecklistEngenheiro,
): Promise<void> {
  await apiRequest(`/api/projetos?id=${encodeURIComponent(projetoId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'atualizar_checklist', checklist }),
  });
}

export async function atualizarHomologacao(input: AtualizarHomologacaoInput): Promise<Projeto> {
  return apiRequest<Projeto>(`/api/projetos?id=${encodeURIComponent(input.projetoId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      action: 'atualizar_homologacao',
      status: input.status,
      pendencia: input.pendencia ?? null,
      protocolo: input.protocolo ?? null,
      dataProtocolo: input.dataProtocolo || null,
      comentario: input.comentario ?? null,
    }),
  });
}

export type MotivoWhatsAppEngenheiro = 'novo' | 'editado' | 'pendencia_resolvida';

export function montarLinkWhatsAppEngenheiro(
  projeto: Pick<Projeto, 'id' | 'codigo' | 'nome' | 'cidade'>,
  motivo: MotivoWhatsAppEngenheiro = 'novo',
): string {
  const { VITE_ENGENHEIRO_WHATSAPP, VITE_APP_URL } = obterEnv();
  const primeiroNome = projeto.nome.trim().split(/\s+/)[0] || 'Cliente';
  const cidade = projeto.cidade.trim() || 'SC';
  const baseUrl = VITE_APP_URL.replace(/\/+$/, '');
  const prefixo =
    motivo === 'editado'
      ? 'Projeto editado após o envio'
      : motivo === 'pendencia_resolvida'
        ? 'Pendência resolvida no projeto'
        : 'Novo projeto para homologar';
  const mensagem = `${prefixo}: ${projeto.codigo} – ${primeiroNome} – ${cidade}. ${baseUrl}/painel/projetos/${projeto.id}`;
  const numero = VITE_ENGENHEIRO_WHATSAPP ? `/${VITE_ENGENHEIRO_WHATSAPP}` : '';
  return `https://wa.me${numero}?text=${encodeURIComponent(mensagem)}`;
}

export function montarLinkWhatsAppEnergieWende(
  projeto: Pick<Projeto, 'id' | 'codigo' | 'status' | 'protocolo_celesc'>,
): string {
  const { VITE_ENERGIEWENDE_WHATSAPP, VITE_APP_URL } = obterEnv();
  const baseUrl = VITE_APP_URL.replace(/\/+$/, '');
  const statusLabel = LABEL_STATUS_HOMOLOGACAO[projeto.status];
  const trechoProtocolo = projeto.protocolo_celesc
    ? ` (Protocolo Celesc: ${projeto.protocolo_celesc})`
    : '';
  // Sem dados pessoais do cliente (LGPD)
  const mensagem = `Atualização da homologação ${projeto.codigo}: status "${statusLabel}"${trechoProtocolo}. ${baseUrl}/admin/projetos/${projeto.id}`;
  return `https://wa.me/${VITE_ENERGIEWENDE_WHATSAPP}?text=${encodeURIComponent(mensagem)}`;
}

export interface ViaCepResposta {
  cep?: string;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  erro?: boolean;
}

export async function buscarCepViaCep(cep: string): Promise<ViaCepResposta | null> {
  const digitos = cep.replace(/\D/g, '');
  if (digitos.length !== 8) return null;

  const response = await fetch(`https://viacep.com.br/ws/${digitos}/json/`);
  if (!response.ok) return null;
  const data = (await response.json()) as ViaCepResposta;
  if (data.erro) return null;
  return data;
}

export interface EnderecoReversoNominatim {
  logradouro: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  cep: string | null;
}

export async function geocodificarReversoNominatim(
  latitude: number,
  longitude: number,
): Promise<EnderecoReversoNominatim | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}&zoom=18&addressdetails=1`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!response.ok) return null;
    const data = (await response.json()) as {
      address?: {
        road?: string;
        pedestrian?: string;
        footway?: string;
        house_number?: string;
        suburb?: string;
        neighbourhood?: string;
        quarter?: string;
        city?: string;
        town?: string;
        municipality?: string;
        village?: string;
        state?: string;
        postcode?: string;
        'ISO3166-2-lvl4'?: string;
      };
    };
    const addr = data.address;
    if (!addr) return null;
    const logradouro = addr.road || addr.pedestrian || addr.footway || null;
    const numero = addr.house_number || null;
    const bairro = addr.suburb || addr.neighbourhood || addr.quarter || null;
    const cidade = addr.city || addr.town || addr.municipality || addr.village || null;
    const isoUf = addr['ISO3166-2-lvl4'];
    const uf =
      isoUf && isoUf.startsWith('BR-') ? isoUf.slice(3).toUpperCase() : (addr.state ?? null);
    const cep = addr.postcode ? addr.postcode.replace(/\D/g, '').slice(0, 8) : null;
    return { logradouro, numero, bairro, cidade, uf, cep };
  } catch {
    return null;
  }
}

export async function geocodificarEnderecoNominatim(endereco: string): Promise<{
  latitude: number;
  longitude: number;
} | null> {
  const q = endereco.trim();
  if (!q) return null;

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`;
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
    },
  });
  if (!response.ok) return null;

  const lista = (await response.json()) as { lat: string; lon: string }[];
  const primeiro = lista[0];
  if (!primeiro) return null;

  const latitude = Number(primeiro.lat);
  const longitude = Number(primeiro.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}
