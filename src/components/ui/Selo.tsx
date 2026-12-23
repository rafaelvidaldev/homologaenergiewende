import type { ComponentType } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileEdit,
  Search,
  Send,
  XCircle,
  Zap,
} from 'lucide-react';
import { LABEL_STATUS_HOMOLOGACAO } from '@/domain/formatadores';
import type { StatusHomologacao } from '@/domain/types';

interface SeloStatusProps {
  status: StatusHomologacao;
  className?: string;
}

const CONFIG_STATUS: Record<
  StatusHomologacao,
  {
    classes: string;
    icone: ComponentType<{ className?: string }>;
  }
> = {
  rascunho: {
    classes: 'bg-nevoa text-texto border border-linha',
    icone: FileEdit,
  },
  enviado: {
    classes: 'bg-sky-50 text-sky-900 border border-sky-200',
    icone: Send,
  },
  em_analise: {
    classes: 'bg-blue-50 text-azul border border-blue-200',
    icone: Search,
  },
  pendencia: {
    classes: 'bg-amber-50 text-amber-900 font-bold border border-amber-300',
    icone: AlertTriangle,
  },
  protocolado: {
    classes: 'bg-indigo-50 text-indigo-900 border border-indigo-200',
    icone: FileCheck2,
  },
  aprovado: {
    classes: 'bg-emerald-50 text-emerald-900 border border-emerald-300',
    icone: CheckCircle2,
  },
  vistoria: {
    classes: 'bg-cyan-50 text-cyan-900 border border-cyan-200',
    icone: ClipboardCheck,
  },
  ligado: {
    classes: 'bg-emerald-700 text-white border border-emerald-700',
    icone: Zap,
  },
  cancelado: {
    classes: 'bg-linha/60 text-texto/75 border border-linha',
    icone: XCircle,
  },
};

export function SeloStatus({ status, className = '' }: SeloStatusProps) {
  const label = LABEL_STATUS_HOMOLOGACAO[status];
  const cfg = CONFIG_STATUS[status];
  const Icone = cfg.icone;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${cfg.classes} ${className}`}
    >
      <Icone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

interface SeloDestaqueProps {
  texto: string;
  variante?: 'novo' | 'atualizado' | 'neutro' | 'erro';
}

export function SeloDestaque({ texto, variante = 'novo' }: SeloDestaqueProps) {
  const estilos = {
    novo: 'bg-amber-50 text-amber-900 border border-amber-300',
    atualizado: 'bg-blue-50 text-azul border border-blue-200',
    neutro: 'bg-nevoa text-texto border border-linha',
    erro: 'bg-red-50 text-red-800 border border-red-300',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${estilos[variante]}`}
    >
      {variante === 'novo' && (
        <AlertTriangle className="h-3 w-3 shrink-0 text-amber-700" aria-hidden="true" />
      )}
      {texto}
    </span>
  );
}
