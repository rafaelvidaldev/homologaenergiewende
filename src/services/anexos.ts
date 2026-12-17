import type { CategoriaAnexo } from '@/domain/types';
import { getSupabaseClient } from '@/lib/supabase';

export const BUCKET_HOMOLOGACAO = 'homologacao';
export const MAX_TAMANHO_ARQUIVO_BYTES = 25 * 1024 * 1024; // 25 MB
export const VALIDADE_URL_ASSINADA_SEGUNDOS = 600; // 10 minutos

const MIME_PERMITIDOS = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const EXTENSOES_PERMITIDAS = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);

export function sanitizarNomeArquivo(nome: string): string {
  const semAcento = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const partes = semAcento.split('.');
  const ext = partes.length > 1 ? (partes.pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const base = partes
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);

  const nomeBase = base || 'arquivo';
  return ext ? `${nomeBase}.${ext}` : nomeBase;
}

export function validarArquivoUpload(file: File, apenasPdf = false): void {
  if (file.size > MAX_TAMANHO_ARQUIVO_BYTES) {
    throw new Error('O arquivo excede o limite máximo de 25 MB.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (apenasPdf) {
    const ehPdf = file.type === 'application/pdf' || ext === 'pdf';
    if (!ehPdf) {
      throw new Error('Envie um arquivo em formato PDF.');
    }
    return;
  }

  const mimeOk = file.type ? MIME_PERMITIDOS.has(file.type) : false;
  const extOk = EXTENSOES_PERMITIDAS.has(ext);

  if (!mimeOk && !extOk) {
    throw new Error('Formato não aceito. Envie PDF, JPG, PNG, WEBP ou HEIC.');
  }
}

export function ehImagemMime(mimeType: string, nomeArquivo = ''): boolean {
  if (mimeType.startsWith('image/')) return true;
  const ext = nomeArquivo.split('.').pop()?.toLowerCase() ?? '';
  return ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].includes(ext);
}

export async function uploadArquivoEquipamento(
  equipamentoId: string,
  tipoArquivo: 'datasheet' | 'certificado',
  file: File,
): Promise<string> {
  validarArquivoUpload(file, true);

  const supabase = getSupabaseClient();
  const nomeSanitizado = sanitizarNomeArquivo(file.name);
  const path = `equipamentos/${equipamentoId}/${tipoArquivo}/${crypto.randomUUID()}-${nomeSanitizado}`;

  const { error } = await supabase.storage.from(BUCKET_HOMOLOGACAO).upload(path, file, {
    contentType: file.type || 'application/pdf',
    upsert: false,
  });

  if (error) {
    throw new Error(`Não foi possível enviar o arquivo: ${error.message}`);
  }

  return path;
}

export async function uploadArquivoProjetoStorage(
  projetoId: string,
  categoria: CategoriaAnexo,
  file: File,
): Promise<string> {
  validarArquivoUpload(file, false);

  const supabase = getSupabaseClient();
  const nomeSanitizado = sanitizarNomeArquivo(file.name);
  const path = `projetos/${projetoId}/${categoria}/${crypto.randomUUID()}-${nomeSanitizado}`;

  const { error } = await supabase.storage.from(BUCKET_HOMOLOGACAO).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });

  if (error) {
    throw new Error(`Não foi possível enviar o anexo: ${error.message}`);
  }

  return path;
}

export async function obterUrlAssinada(
  path: string,
  validadeSegundos = VALIDADE_URL_ASSINADA_SEGUNDOS,
): Promise<string> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from(BUCKET_HOMOLOGACAO)
    .createSignedUrl(path, validadeSegundos);

  if (error || !data?.signedUrl) {
    throw new Error('Não foi possível gerar o link temporário do arquivo.');
  }

  return data.signedUrl;
}

export async function baixarBlobAssinado(path: string): Promise<Blob> {
  const url = await obterUrlAssinada(path);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Falha ao baixar arquivo do armazenamento.');
  }
  return response.blob();
}

export async function removerArquivosStorage(paths: string[]): Promise<void> {
  const limpos = paths.filter(Boolean);
  if (limpos.length === 0) return;

  const supabase = getSupabaseClient();
  const { error } = await supabase.storage.from(BUCKET_HOMOLOGACAO).remove(limpos);
  if (error) {
    throw new Error(`Não foi possível remover arquivos do armazenamento: ${error.message}`);
  }
}
