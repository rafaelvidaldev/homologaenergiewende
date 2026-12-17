import { LABEL_STATUS_HOMOLOGACAO } from '@/domain/formatadores';
import type { StatusHomologacao } from '@/domain/types';

interface SeloStatusProps {
  status: StatusHomologacao;
  className?: string;
}

export function SeloStatus({ status, className = '' }: SeloStatusProps) {
  const label = LABEL_STATUS_HOMOLOGACAO[status];

  const estiloPorStatus: Record<StatusHomologacao, string> = {
    rascunho: 'bg-nevoa text-texto border border-linha',
    enviado: 'bg-sol-claro text-texto border border-sol/50',
    em_analise: 'bg-white text-azul border border-azul',
    pendencia: 'bg-sol-claro text-texto font-bold border border-sol',
    protocolado: 'bg-azul/10 text-azul border border-azul/20',
    aprovado: 'bg-azul/10 text-azul border border-azul/20',
    vistoria: 'bg-azul/10 text-azul border border-azul/20',
    ligado: 'bg-azul text-white border border-azul',
    cancelado: 'bg-linha text-texto/65 border border-linha',
  };

  const temPontoSol = status === 'enviado' || status === 'pendencia';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${estiloPorStatus[status]} ${className}`}
    >
      {temPontoSol && <span className="h-2 w-2 rounded-full bg-sol" aria-hidden="true" />}
      {label}
    </span>
  );
}

interface SeloDestaqueProps {
  texto: string;
  variante?: 'novo' | 'atualizado' | 'neutro';
}

export function SeloDestaque({ texto, variante = 'novo' }: SeloDestaqueProps) {
  const estilos = {
    novo: 'bg-sol-claro text-texto border border-sol',
    atualizado: 'bg-azul/10 text-azul border border-azul/30',
    neutro: 'bg-nevoa text-texto border border-linha',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${estilos[variante]}`}
    >
      {variante === 'novo' && <span className="h-2 w-2 rounded-full bg-sol" aria-hidden="true" />}
      {texto}
    </span>
  );
}
