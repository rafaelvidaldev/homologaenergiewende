import type { CategoriaAnexo, ProjetoAnexo } from '@/domain/types';
import { apiRequest } from '@/lib/api';

export const MAX_TAMANHO_ARQUIVO_BYTES = 10 * 1024 * 1024; // 10 MB
const LIMITE_UPLOAD_DIRETO_BYTES = 2.5 * 1024 * 1024; // acima de 2,5 MB envia em chunks de 2 MB
const TAMANHO_CHUNK_BYTES = 2 * 1024 * 1024;

export const ACCEPT_ANEXOS =
  '.pdf,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,image/*';

const MIME_PERMITIDOS = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const EXTENSOES_PERMITIDAS = new Set([
  'pdf',
  'xlsx',
  'xls',
  'csv',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'heif',
]);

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
    throw new Error('O arquivo excede o limite máximo de 10 MB.');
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
    throw new Error('Formato não aceito. Envie PDF, XLSX, XLS, CSV, JPG, PNG, WEBP ou HEIC.');
  }
}

export function ehImagemMime(mimeType: string, nomeArquivo = ''): boolean {
  if (mimeType.startsWith('image/')) return true;
  const ext = nomeArquivo.split('.').pop()?.toLowerCase() ?? '';
  return ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].includes(ext);
}

export function blobParaBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo selecionado.'));
    reader.readAsDataURL(blob);
  });
}

export function arquivoParaBase64(file: File): Promise<string> {
  return blobParaBase64(file);
}

async function enviarChunksParaPath(path: string, file: File): Promise<void> {
  for (let offset = 0; offset < file.size; offset += TAMANHO_CHUNK_BYTES) {
    const slice = file.slice(offset, offset + TAMANHO_CHUNK_BYTES);
    const chunkBase64 = await blobParaBase64(slice);
    await apiRequest('/api/arquivos', {
      method: 'POST',
      body: JSON.stringify({
        action: 'enviar_chunk',
        path,
        chunkBase64,
      }),
    });
  }
}

export async function uploadArquivoEquipamento(
  equipamentoId: string,
  tipoArquivo: 'datasheet' | 'certificado',
  file: File,
): Promise<string> {
  validarArquivoUpload(file, true);

  if (file.size <= LIMITE_UPLOAD_DIRETO_BYTES) {
    const conteudoBase64 = await arquivoParaBase64(file);
    const data = await apiRequest<{ path: string }>('/api/arquivos', {
      method: 'POST',
      body: JSON.stringify({
        action: 'upload_equipamento',
        equipamentoId,
        tipoArquivo,
        nomeOriginal: file.name,
        mimeType: file.type || 'application/pdf',
        conteudoBase64,
      }),
    });
    return data.path;
  }

  const inicio = await apiRequest<{ path: string }>('/api/arquivos', {
    method: 'POST',
    body: JSON.stringify({
      action: 'iniciar_upload_chunk',
      destino: 'equipamento',
      equipamentoId,
      tipoArquivo,
      nomeOriginal: file.name,
      mimeType: file.type || 'application/pdf',
      tamanhoTotal: file.size,
    }),
  });

  await enviarChunksParaPath(inicio.path, file);
  return inicio.path;
}

export async function uploadAnexoProjeto(
  projetoId: string,
  categoria: CategoriaAnexo,
  file: File,
  pendenciaId?: string | null,
): Promise<ProjetoAnexo> {
  validarArquivoUpload(file, false);

  if (file.size <= LIMITE_UPLOAD_DIRETO_BYTES) {
    const conteudoBase64 = await arquivoParaBase64(file);
    return apiRequest<ProjetoAnexo>('/api/arquivos', {
      method: 'POST',
      body: JSON.stringify({
        action: 'upload_anexo',
        projetoId,
        categoria,
        nomeOriginal: file.name,
        mimeType: file.type || '',
        conteudoBase64,
        ...(pendenciaId ? { pendenciaId } : {}),
      }),
    });
  }

  const inicio = await apiRequest<{ path: string }>('/api/arquivos', {
    method: 'POST',
    body: JSON.stringify({
      action: 'iniciar_upload_chunk',
      destino: 'anexo',
      projetoId,
      categoria,
      nomeOriginal: file.name,
      mimeType: file.type || '',
      tamanhoTotal: file.size,
    }),
  });

  await enviarChunksParaPath(inicio.path, file);

  return apiRequest<ProjetoAnexo>('/api/arquivos', {
    method: 'POST',
    body: JSON.stringify({
      action: 'finalizar_upload_anexo',
      path: inicio.path,
      projetoId,
      categoria,
      nomeOriginal: file.name,
      ...(pendenciaId ? { pendenciaId } : {}),
    }),
  });
}

export async function obterUrlAssinada(
  path: string,
  acao: 'visualizar' | 'baixar' | 'zip' = 'baixar',
): Promise<string> {
  const data = await apiRequest<{ url: string }>('/api/arquivos', {
    method: 'POST',
    body: JSON.stringify({ action: 'assinar', path, acao }),
  });
  return data.url;
}

export async function registrarDownloadZip(projetoId: string): Promise<void> {
  await apiRequest('/api/arquivos', {
    method: 'POST',
    body: JSON.stringify({ action: 'registrar_zip', projetoId }),
  });
}

export async function baixarBlobAssinado(
  path: string,
  acao: 'visualizar' | 'baixar' | 'zip' = 'baixar',
): Promise<Blob> {
  const url = await obterUrlAssinada(path, acao);
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    throw new Error('Falha ao baixar arquivo do servidor.');
  }
  return response.blob();
}
