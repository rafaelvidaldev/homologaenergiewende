import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  aberto: boolean;
  titulo: string;
  onFechar: () => void;
  children: ReactNode;
  largura?: 'md' | 'lg' | 'xl';
  /** Impede fechar ao clicar fora do modal para evitar perda acidental de dados */
  fecharAoClicarFora?: boolean;
  /** Solicita confirmação ao fechar quando há dados alterados no modal */
  temAlteracoesPendentes?: boolean;
}

const LARGURAS = {
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function Modal({
  aberto,
  titulo,
  onFechar,
  children,
  largura = 'lg',
  fecharAoClicarFora = false,
  temAlteracoesPendentes = false,
}: ModalProps) {
  function tentarFechar() {
    if (
      temAlteracoesPendentes &&
      !window.confirm('Existem dados preenchidos que não foram salvos. Deseja fechar mesmo assim?')
    ) {
      return;
    }
    onFechar();
  }

  useEffect(() => {
    if (!aberto) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (
          temAlteracoesPendentes &&
          !window.confirm(
            'Existem dados preenchidos que não foram salvos. Deseja fechar mesmo assim?',
          )
        ) {
          return;
        }
        onFechar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aberto, onFechar, temAlteracoesPendentes]);

  if (!aberto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-texto/40 p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-titulo"
      onClick={() => {
        if (fecharAoClicarFora) tentarFechar();
      }}
    >
      <div
        className={`ew-modal-in max-h-[92dvh] w-full overflow-y-auto rounded-[16px] border border-linha bg-white p-4 sm:p-6 ${LARGURAS[largura]}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-linha pb-3">
          <h2 id="modal-titulo" className="text-lg font-bold text-azul">
            {titulo}
          </h2>
          <button
            type="button"
            onClick={tentarFechar}
            aria-label="Fechar modal"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[12px] border border-linha text-texto hover:bg-nevoa active:scale-[0.96]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
