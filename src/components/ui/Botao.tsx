import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variante = 'primario' | 'secundario' | 'contorno' | 'perigo' | 'fantasma';
type Tamanho = 'sm' | 'md' | 'lg';

interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante;
  tamanho?: Tamanho;
  carregando?: boolean;
  children: ReactNode;
}

const ESTILOS_VARIANTE: Record<Variante, string> = {
  primario:
    'bg-azul text-white border border-azul hover:bg-azul/90 disabled:bg-azul/50 disabled:border-azul/50',
  secundario:
    'bg-nevoa text-azul border border-linha hover:bg-linha/40 disabled:opacity-50',
  contorno:
    'bg-white text-azul border border-azul hover:bg-nevoa disabled:opacity-50',
  perigo:
    'bg-white text-red-700 border border-red-300 hover:bg-red-50 disabled:opacity-50',
  fantasma:
    'bg-transparent text-texto border border-transparent hover:bg-nevoa disabled:opacity-50',
};

const ESTILOS_TAMANHO: Record<Tamanho, string> = {
  sm: 'min-h-[44px] sm:min-h-[36px] px-3 py-1.5 text-xs',
  md: 'min-h-[44px] sm:min-h-[42px] px-4 py-2 text-sm',
  lg: 'min-h-[48px] sm:min-h-[46px] px-5 py-2.5 text-base',
};

export function Botao({
  variante = 'primario',
  tamanho = 'md',
  carregando = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...props
}: BotaoProps) {
  return (
    <button
      type={type}
      disabled={disabled || carregando}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-[12px] font-semibold transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:active:scale-100 ${ESTILOS_VARIANTE[variante]} ${ESTILOS_TAMANHO[tamanho]} ${className}`}
      {...props}
    >
      {carregando ? 'Aguarde...' : children}
    </button>
  );
}
