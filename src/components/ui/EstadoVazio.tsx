import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface EstadoVazioProps {
  titulo: string;
  descricao?: string;
  acao?: ReactNode;
}

export function EstadoVazio({ titulo, descricao, acao }: EstadoVazioProps) {
  return (
    <div className="rounded-[16px] border border-dashed border-linha bg-nevoa/60 px-6 py-12 text-center">
      <h3 className="text-base font-bold text-azul">{titulo}</h3>
      {descricao && <p className="mx-auto mt-1.5 max-w-md text-sm text-texto/75">{descricao}</p>}
      {acao && <div className="mt-5 flex justify-center">{acao}</div>}
    </div>
  );
}

export function SkeletonBloco({ linhas = 3 }: { linhas?: number }) {
  return (
    <div className="rounded-[16px] border border-[var(--color-borda-sutil)] bg-white p-5">
      <div className="ew-shimmer h-4 w-1/3 rounded-[8px]" />
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: linhas }).map((_, idx) => (
          <div
            key={idx}
            className="ew-shimmer h-3.5 rounded-[8px]"
            style={{ width: `${85 - idx * 12}%` }}
          />
        ))}
      </div>
    </div>
  );
}

export function Rodape() {
  return (
    <footer className="no-print mt-auto border-t border-linha bg-white py-5 text-center text-xs text-texto/70">
      <div className="mx-auto max-w-6xl px-4">
        <p>Dados pessoais de uso exclusivo para homologação. EnergieWende — (49) 3566-2831</p>
        <p className="mt-1">
          Desenvolvido por{' '}
          <a
            href="https://www.apexcode.dev.br/"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-azul hover:underline"
          >
            ApexCode
          </a>{' '}
          ·{' '}
          <a href="mailto:contato@apexcode.dev.br" className="hover:underline">
            contato@apexcode.dev.br
          </a>{' '}
          ·{' '}
          <Link to="/privacidade" className="font-medium text-azul hover:underline">
            Aviso de privacidade
          </Link>
        </p>
      </div>
    </footer>
  );
}
