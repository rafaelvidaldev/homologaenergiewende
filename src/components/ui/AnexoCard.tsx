import { useEffect, useState } from 'react';
import { Download, FileText, Trash2 } from 'lucide-react';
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

export function AnexoCard({ anexo, podeExcluir = false, onExcluir }: AnexoCardProps) {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [baixando, setBaixando] = useState(false);
  const ehImagem = ehImagemMime(anexo.mime_type, anexo.nome_original);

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

  async function handleBaixar() {
    setBaixando(true);
    try {
      const url = await obterUrlAssinada(anexo.path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast.error('Não foi possível gerar o link do anexo.');
    } finally {
      setBaixando(false);
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-[12px] border border-linha bg-white p-3">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-linha bg-nevoa">
        {ehImagem && thumbUrl ? (
          <img
            src={thumbUrl}
            alt={anexo.nome_original}
            className="h-full w-full object-cover"
          />
        ) : (
          <FileText className="h-5 w-5 text-azul" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-texto" title={anexo.nome_original}>
          {anexo.nome_original}
        </p>
        <p className="mt-0.5 text-xs text-texto/65">
          {LABEL_CATEGORIA_ANEXO[anexo.categoria]} · {formatarTamanho(anexo.tamanho_bytes)}
        </p>
      </div>

      <div className="no-print flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => void handleBaixar()}
          disabled={baixando}
          aria-label={`Baixar ${anexo.nome_original}`}
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] border border-linha text-azul hover:bg-nevoa disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
        </button>
        {podeExcluir && onExcluir && (
          <button
            type="button"
            onClick={() => onExcluir(anexo)}
            aria-label={`Excluir ${anexo.nome_original}`}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] border border-linha text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
