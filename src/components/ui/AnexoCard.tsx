import { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  RotateCcw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { toast } from 'sonner';
import { LABEL_CATEGORIA_ANEXO } from '@/domain/formatadores';
import type { ProjetoAnexo } from '@/domain/types';
import { ehImagemMime, obterUrlAssinada } from '@/services/anexos';

interface AnexoCardProps {
  anexo: ProjetoAnexo;
  podeExcluir?: boolean;
  onExcluir?: (anexo: ProjetoAnexo) => void;
}

function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ehPdf(mimeType: string, nome: string): boolean {
  return mimeType === 'application/pdf' || nome.toLowerCase().endsWith('.pdf');
}

function ehPlanilha(mimeType: string, nome: string): boolean {
  const lower = nome.toLowerCase();
  return (
    mimeType.includes('spreadsheet') ||
    mimeType.includes('excel') ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv')
  );
}

export function AnexoCard({ anexo, podeExcluir = false, onExcluir }: AnexoCardProps) {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [carregandoUrl, setCarregandoUrl] = useState(false);

  const ehImagem = ehImagemMime(anexo.mime_type, anexo.nome_original);
  const ehDocumentoPdf = ehPdf(anexo.mime_type, anexo.nome_original);
  const ehPlanilhaArquivo = ehPlanilha(anexo.mime_type, anexo.nome_original);
  const podeVisualizar = ehImagem || ehDocumentoPdf;

  useEffect(() => {
    if (!ehImagem) return;
    let ativo = true;
    void obterUrlAssinada(anexo.path)
      .then((url) => {
        if (ativo) setThumbUrl(url);
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [anexo.path, ehImagem]);

  useEffect(() => {
    if (!lightboxUrl) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxUrl(null);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [lightboxUrl]);

  async function handleVisualizar() {
    if (!podeVisualizar) {
      await handleBaixar();
      return;
    }
    setCarregandoUrl(true);
    try {
      const url = await obterUrlAssinada(anexo.path, 'visualizar');
      setZoom(1);
      setLightboxUrl(url);
    } catch {
      toast.error('Não foi possível abrir a visualização do anexo.');
    } finally {
      setCarregandoUrl(false);
    }
  }

  async function handleBaixar() {
    setCarregandoUrl(true);
    try {
      const url = await obterUrlAssinada(anexo.path, 'baixar');
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast.error('Não foi possível gerar o link do anexo.');
    } finally {
      setCarregandoUrl(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 rounded-[12px] border border-[var(--color-borda-sutil)] bg-white p-3">
        <button
          type="button"
          onClick={() => void handleVisualizar()}
          title={podeVisualizar ? 'Visualizar documento' : 'Baixar arquivo'}
          className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[10px] border border-[var(--color-borda-sutil)] bg-nevoa hover:border-azul"
        >
          {ehImagem && thumbUrl ? (
            <img
              src={thumbUrl}
              alt={anexo.nome_original}
              className="h-full w-full object-cover"
            />
          ) : ehPlanilhaArquivo ? (
            <FileSpreadsheet className="h-5 w-5 text-azul" />
          ) : (
            <FileText className="h-5 w-5 text-azul" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-texto" title={anexo.nome_original}>
            {anexo.nome_original}
          </p>
          <p className="mt-0.5 text-xs text-texto/65">
            {LABEL_CATEGORIA_ANEXO[anexo.categoria]} · {formatarTamanho(anexo.tamanho_bytes)}
          </p>
        </div>

        <div className="no-print flex shrink-0 items-center gap-1">
          {podeVisualizar && (
            <button
              type="button"
              onClick={() => void handleVisualizar()}
              disabled={carregandoUrl}
              aria-label={`Visualizar ${anexo.nome_original}`}
              title="Visualizar sem sair da página"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--color-borda-sutil)] bg-nevoa text-azul hover:border-azul hover:bg-azul hover:text-white disabled:opacity-50"
            >
              <Eye className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleBaixar()}
            disabled={carregandoUrl}
            aria-label={`Baixar ${anexo.nome_original}`}
            title="Abrir / Baixar"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--color-borda-sutil)] text-azul hover:bg-nevoa disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
          </button>
          {podeExcluir && onExcluir && (
            <button
              type="button"
              onClick={() => onExcluir(anexo)}
              aria-label={`Excluir ${anexo.nome_original}`}
              title="Excluir anexo"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--color-borda-sutil)] text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Lightbox de visualização rápida (Fotos com zoom e PDF inline) */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Visualização de ${anexo.nome_original}`}
          onClick={() => setLightboxUrl(null)}
          className="no-print fixed inset-0 z-50 flex flex-col bg-[var(--color-escuro-base)]/95 p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 rounded-t-[14px] border border-white/10 bg-[var(--color-escuro-elevado)] px-4 py-3 text-white"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{anexo.nome_original}</p>
              <p className="text-xs text-white/70">{LABEL_CATEGORIA_ANEXO[anexo.categoria]}</p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {ehImagem && (
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    aria-label="Diminuir zoom"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-white/15 bg-white/10 hover:bg-white/20"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                  <span className="min-w-[48px] text-center font-mono text-xs font-semibold">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                    aria-label="Aumentar zoom"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-white/15 bg-white/10 hover:bg-white/20"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    aria-label="Resetar zoom"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-white/15 bg-white/10 hover:bg-white/20"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                </>
              )}

              <a
                href={lightboxUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/10 px-3 text-xs font-semibold hover:bg-white/20"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Nova aba
              </a>

              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                aria-label="Fechar visualização"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-white/15 bg-white/10 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center overflow-auto rounded-b-[14px] border-x border-b border-white/10 bg-[var(--color-escuro-base)] p-4"
          >
            {ehImagem ? (
              <img
                src={lightboxUrl}
                alt={anexo.nome_original}
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                className="max-h-full max-w-full rounded-[8px] object-contain transition-transform duration-150 ease-out"
              />
            ) : (
              <iframe
                src={lightboxUrl}
                title={anexo.nome_original}
                className="h-full min-h-[70vh] w-full rounded-[8px] bg-white"
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}
