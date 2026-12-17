import { apiRequest } from '@/lib/api';

// Limite compatível com payload serverless da Vercel (4 MB por arquivo)
export const MAX_TAMANHO_ARQUIVO_BYTES = 4 * 1024 * 1024;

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
    throw new Error('O arquivo excede o limite de 4 MB por envio.');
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

export function arquivoParaBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadArquivoEquipamento(
  equipamentoId: string,
  tipoArquivo: 'datasheet' | 'certificado',
  file: File,
): Promise<string> {
  validarArquivoUpload(file, true);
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

export async function obterUrlAssinada(path: string): Promise<string> {
  const data = await apiRequest<{ url: string }>('/api/arquivos', {
    method: 'POST',
    body: JSON.stringify({ action: 'assinar', path }),
  });
  return data.url;
}

export async function baixarBlobAssinado(path: string): Promise<Blob> {
  const url = await obterUrlAssinada(path);
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    throw new Error('Falha ao baixar arquivo do servidor.');
  }
  return response.blob();
}
