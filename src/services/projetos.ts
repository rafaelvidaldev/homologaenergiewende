import { calcularPotencias } from '@/domain/potencias';
import type {
  CategoriaAnexo,
  EquipamentoSnapshot,
  Papel,
  Projeto,
  ProjetoAnexo,
  ProjetoHistorico,
  ProjetoItem,
  StatusHomologacao,
  TipoInstalacao,
  TipoLigacao,
  TipoPessoa,
  TipoTelhado,
} from '@/domain/types';
import { obterEnv } from '@/lib/env';
import type { FiltroProjetos } from '@/lib/queryKeys';
import { getSupabaseClient } from '@/lib/supabase';
import { removerArquivosStorage, uploadArquivoProjetoStorage } from './anexos';

export interface ProjetoResumoLista extends Projeto {
  potenciaModulosKwp: number;
}

export interface ProjetoDetalheCompleto {
  projeto: Projeto;
  itens: ProjetoItem[];
  anexos: ProjetoAnexo[];
  historico: ProjetoHistorico[];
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
  tipo_instalacao: TipoInstalacao | null;
  tipo_telhado: TipoTelhado | null;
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

interface ProjetoComItensRaw extends Projeto {
  projeto_itens?: { quantidade: number; snapshot: EquipamentoSnapshot }[];
}

function enriquecerComPotencia(rows: ProjetoComItensRaw[]): ProjetoResumoLista[] {
  return rows.map((row) => {
    const itens = row.projeto_itens ?? [];
    const potencias = calcularPotencias(itens);
    const { projeto_itens: _omit, ...projeto } = row;
    void _omit;
    return {
      ...projeto,
      potenciaModulosKwp: potencias.potenciaModulosKwp,
    };
  });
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
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('projetos')
    .select('*, projeto_itens(quantidade, snapshot)')
    .order('updated_at', { ascending: false });

  if (error) {
    throw new Error(`Erro ao carregar projetos: ${error.message}`);
  }

  const enriquecidos = enriquecerComPotencia((data ?? []) as ProjetoComItensRaw[]);
  return filtrarProjetosEmMemoria(enriquecidos, filtros);
}

export async function listarProjetosPainel(
  filtros: FiltroProjetos = {},
): Promise<ProjetoResumoLista[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('projetos')
    .select('*, projeto_itens(quantidade, snapshot)')
    .neq('status', 'rascunho')
    .order('enviado_em', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Erro ao carregar projetos: ${error.message}`);
  }

  const enriquecidos = enriquecerComPotencia((data ?? []) as ProjetoComItensRaw[]);
  return filtrarProjetosEmMemoria(enriquecidos, filtros);
}

export async function obterProjetoDetalhe(id: string): Promise<ProjetoDetalheCompleto> {
  const supabase = getSupabaseClient();

  const [projRes, itensRes, anexosRes, histRes] = await Promise.all([
    supabase.from('projetos').select('*').eq('id', id).single(),
    supabase.from('projeto_itens').select('*').eq('projeto_id', id).order('created_at', { ascending: true }),
    supabase.from('projeto_anexos').select('*').eq('projeto_id', id).order('created_at', { ascending: false }),
    supabase
      .from('projeto_historico')
      .select('*')
      .eq('projeto_id', id)
      .order('created_at', { ascending: false }),
  ]);

  if (projRes.error || !projRes.data) {
    throw new Error('Projeto não encontrado ou sem permissão de acesso.');
  }
  if (itensRes.error) {
    throw new Error(`Erro ao carregar equipamentos do projeto: ${itensRes.error.message}`);
  }
  if (anexosRes.error) {
    throw new Error(`Erro ao carregar anexos do projeto: ${anexosRes.error.message}`);
  }
  if (histRes.error) {
    throw new Error(`Erro ao carregar histórico do projeto: ${histRes.error.message}`);
  }

  return {
    projeto: projRes.data as Projeto,
    itens: (itensRes.data ?? []) as ProjetoItem[],
    anexos: (anexosRes.data ?? []) as ProjetoAnexo[],
    historico: (histRes.data ?? []) as ProjetoHistorico[],
  };
}

export async function criarProjeto(
  payload: ProjetoSalvarPayload,
  itens: ItemProjetoInput[],
): Promise<Projeto> {
  const supabase = getSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from('projetos')
    .insert({
      ...payload,
      codigo: '',
      status: 'rascunho',
      created_by: user?.id ?? null,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Erro ao criar projeto: ${error?.message ?? 'desconhecido'}`);
  }

  const projeto = data as Projeto;
  await salvarItensProjeto(projeto.id, itens);
  return projeto;
}

export async function atualizarProjeto(
  id: string,
  payload: ProjetoSalvarPayload,
  itens: ItemProjetoInput[],
): Promise<Projeto> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('projetos')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Erro ao salvar projeto: ${error?.message ?? 'desconhecido'}`);
  }

  await salvarItensProjeto(id, itens);
  return data as Projeto;
}

export async function salvarItensProjeto(
  projetoId: string,
  itens: ItemProjetoInput[],
): Promise<void> {
  const supabase = getSupabaseClient();

  const { error: deleteErr } = await supabase
    .from('projeto_itens')
    .delete()
    .eq('projeto_id', projetoId);

  if (deleteErr) {
    throw new Error(`Erro ao atualizar lista de equipamentos: ${deleteErr.message}`);
  }

  const validos = itens.filter((i) => i.quantidade > 0);
  if (validos.length === 0) return;

  const { error: insertErr } = await supabase.from('projeto_itens').insert(
    validos.map((item) => ({
      projeto_id: projetoId,
      equipamento_id: item.equipamento_id,
      quantidade: item.quantidade,
      snapshot: item.snapshot,
    })),
  );

  if (insertErr) {
    throw new Error(`Erro ao salvar equipamentos do projeto: ${insertErr.message}`);
  }
}

export async function enviarProjetoParaEngenheiro(id: string): Promise<Projeto> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('projetos')
    .update({
      status: 'enviado',
      enviado_em: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Erro ao enviar projeto: ${error?.message ?? 'desconhecido'}`);
  }

  return data as Projeto;
}

export async function alterarStatusAdmin(
  id: string,
  status: StatusHomologacao,
  pendencia?: string | null,
): Promise<Projeto> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('projetos')
    .update({
      status,
      pendencia: pendencia?.trim() || null,
    })
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Erro ao alterar status: ${error?.message ?? 'desconhecido'}`);
  }

  return data as Projeto;
}

export async function cancelarProjeto(id: string): Promise<Projeto> {
  return alterarStatusAdmin(id, 'cancelado');
}

export async function excluirRascunho(id: string, anexos: ProjetoAnexo[]): Promise<void> {
  const supabase = getSupabaseClient();
  const paths = anexos.map((a) => a.path);

  if (paths.length > 0) {
    await removerArquivosStorage(paths);
  }

  const { error } = await supabase
    .from('projetos')
    .delete()
    .eq('id', id)
    .eq('status', 'rascunho');

  if (error) {
    throw new Error(`Não foi possível excluir o rascunho: ${error.message}`);
  }
}

export async function adicionarAnexoProjeto(
  projetoId: string,
  categoria: CategoriaAnexo,
  file: File,
  papel: Papel,
): Promise<ProjetoAnexo> {
  const path = await uploadArquivoProjetoStorage(projetoId, categoria, file);
  const supabase = getSupabaseClient();

  const { data, error } = await supabase
    .from('projeto_anexos')
    .insert({
      projeto_id: projetoId,
      categoria,
      nome_original: file.name,
      path,
      tamanho_bytes: file.size,
      mime_type: file.type || 'application/octet-stream',
      enviado_por_papel: papel,
    })
    .select('*')
    .single();

  if (error || !data) {
    await removerArquivosStorage([path]).catch(() => undefined);
    throw new Error(`Erro ao registrar anexo: ${error?.message ?? 'desconhecido'}`);
  }

  return data as ProjetoAnexo;
}

export async function excluirAnexoProjeto(anexo: ProjetoAnexo): Promise<void> {
  const supabase = getSupabaseClient();
  await removerArquivosStorage([anexo.path]);

  const { error } = await supabase.from('projeto_anexos').delete().eq('id', anexo.id);
  if (error) {
    throw new Error(`Erro ao excluir anexo: ${error.message}`);
  }
}

export async function marcarVisto(projetoId: string): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.rpc('marcar_visto', { p_projeto_id: projetoId });
}

export async function atualizarHomologacao(input: AtualizarHomologacaoInput): Promise<Projeto> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('atualizar_homologacao', {
    p_projeto_id: input.projetoId,
    p_status: input.status,
    p_pendencia: input.pendencia ?? null,
    p_protocolo: input.protocolo ?? null,
    p_data_protocolo: input.dataProtocolo || null,
    p_comentario: input.comentario ?? null,
  });

  if (error || !data) {
    throw new Error(error?.message ?? 'Não foi possível atualizar a homologação.');
  }

  return data as Projeto;
}

export function montarLinkWhatsAppEngenheiro(projeto: Pick<Projeto, 'id' | 'codigo' | 'nome' | 'cidade'>): string {
  const { VITE_ENGENHEIRO_WHATSAPP, VITE_APP_URL } = obterEnv();
  const primeiroNome = projeto.nome.trim().split(/\s+/)[0] || 'Cliente';
  const cidade = projeto.cidade.trim() || 'SC';
  const baseUrl = VITE_APP_URL.replace(/\/+$/, '');
  const mensagem = `Novo projeto para homologar: ${projeto.codigo} – ${primeiroNome} – ${cidade}. ${baseUrl}/painel/projetos/${projeto.id}`;
  return `https://wa.me/${VITE_ENGENHEIRO_WHATSAPP}?text=${encodeURIComponent(mensagem)}`;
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
