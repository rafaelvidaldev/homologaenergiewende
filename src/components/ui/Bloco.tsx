import type { ReactNode } from 'react';

interface BlocoProps {
  titulo?: string;
  subtitulo?: string;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
  fundo?: 'branco' | 'nevoa';
  id?: string;
}

export function Bloco({
  titulo,
  subtitulo,
  acao,
  children,
  className = '',
  fundo = 'branco',
  id,
}: BlocoProps) {
  const bg = fundo === 'nevoa' ? 'bg-nevoa' : 'bg-white';

  return (
    <section
      id={id}
      className={`rounded-[16px] border border-linha ${bg} p-5 transition-shadow hover:shadow-[0_2px_10px_rgba(11,30,109,0.04)] ${className}`}
    >
      {(titulo || acao) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-linha/70 pb-3">
          <div>
            {titulo && <h2 className="text-base font-bold text-azul">{titulo}</h2>}
            {subtitulo && <p className="mt-0.5 text-xs text-texto/70">{subtitulo}</p>}
          </div>
          {acao && <div className="no-print shrink-0">{acao}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
