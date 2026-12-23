import { useMemo, type ComponentType } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileEdit,
  Send,
  XCircle,
  Zap,
} from 'lucide-react';
import { formatarData, LABEL_STATUS_HOMOLOGACAO } from '@/domain/formatadores';
import type { ProjetoHistorico, StatusHomologacao } from '@/domain/types';

const ETAPAS_FLUXO: {
  status: Exclude<StatusHomologacao, 'rascunho' | 'pendencia' | 'cancelado'>;
  titulo: string;
  proximaAcao: string;
  icone: ComponentType<{ className?: string }>;
}[] = [
  {
    status: 'enviado',
    titulo: 'Enviado',
    proximaAcao: 'Engenheiro iniciar a conferência da documentação.',
    icone: Send,
  },
  {
    status: 'em_analise',
    titulo: 'Em análise',
    proximaAcao: 'Gerar ART, diagrama unifilar, memorial e protocolar na Celesc.',
    icone: FileEdit,
  },
  {
    status: 'protocolado',
    titulo: 'Protocolado',
    proximaAcao: 'Aguardar parecer de acesso / aprovação da Celesc.',
    icone: ClipboardCheck,
  },
  {
    status: 'aprovado',
    titulo: 'Aprovado',
    proximaAcao: 'Concluir instalação em campo e solicitar vistoria.',
    icone: CheckCircle2,
  },
  {
    status: 'vistoria',
    titulo: 'Vistoria',
    proximaAcao: 'Aguardar vistoria da Celesc e troca para medidor bidirecional.',
    icone: ClipboardCheck,
  },
  {
    status: 'ligado',
    titulo: 'Ligado',
    proximaAcao: 'Sistema homologado e em operação.',
    icone: Zap,
  },
];

interface StepperHomologacaoProps {
  status: StatusHomologacao;
  statusAnteriorPendencia?: StatusHomologacao | null;
  historico: readonly ProjetoHistorico[];
  enviadoEm?: string | null;
  etapaInicioEm?: string | null;
  etapaResponsavel?: string | null;
  pendenciasAbertas?: number;
}

export function StepperHomologacao({
  status,
  statusAnteriorPendencia,
  historico,
  enviadoEm,
  etapaInicioEm,
  etapaResponsavel,
  pendenciasAbertas = 0,
}: StepperHomologacaoProps) {
  const { indiceAtual, datasPorStatus, diasNaEtapa } = useMemo(() => {
    const mapaDatas = new Map<StatusHomologacao, string>();
    if (enviadoEm) mapaDatas.set('enviado', enviadoEm);
    for (const h of historico) {
      if (!mapaDatas.has(h.status_novo)) {
        mapaDatas.set(h.status_novo, h.created_at);
      }
    }

    const statusRef: StatusHomologacao =
      status === 'pendencia'
        ? (statusAnteriorPendencia && statusAnteriorPendencia !== 'pendencia'
            ? statusAnteriorPendencia
            : 'em_analise')
        : status === 'cancelado'
          ? (historico.find(
              (h) => h.status_anterior && h.status_anterior !== 'cancelado' && h.status_anterior !== 'rascunho',
            )?.status_anterior ?? 'enviado')
          : status;

    const idx = ETAPAS_FLUXO.findIndex((e) => e.status === statusRef);
    const inicio = etapaInicioEm ?? mapaDatas.get(status) ?? enviadoEm ?? null;
    const dias =
      inicio != null
        ? Math.max(0, Math.floor((Date.now() - new Date(inicio).getTime()) / 86_400_000))
        : null;

    return {
      indiceAtual: idx === -1 ? 0 : idx,
      datasPorStatus: mapaDatas,
      diasNaEtapa: dias,
    };
  }, [status, statusAnteriorPendencia, historico, enviadoEm, etapaInicioEm]);

  if (status === 'rascunho') return null;

  const etapaAtualObj = ETAPAS_FLUXO[indiceAtual] ?? ETAPAS_FLUXO[0]!;

  return (
    <div className="rounded-[16px] border border-linha bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-linha/70 pb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-texto/65">
            Andamento da homologação
          </p>
          <p className="mt-0.5 text-sm font-bold text-azul">
            {status === 'cancelado'
              ? 'Processo cancelado'
              : status === 'pendencia'
                ? `Pendência na etapa: ${etapaAtualObj.titulo}`
                : `Etapa atual: ${LABEL_STATUS_HOMOLOGACAO[status]}`}
            {diasNaEtapa != null && (
              <span className="ml-2 font-normal text-texto/75">
                · há {diasNaEtapa} {diasNaEtapa === 1 ? 'dia' : 'dias'}
              </span>
            )}
            {etapaResponsavel && (
              <span className="ml-2 font-normal text-texto/75">· Com: {etapaResponsavel}</span>
            )}
          </p>
        </div>

        <p className="text-xs text-texto/75">
          <strong className="text-texto">Próxima ação:</strong>{' '}
          {status === 'pendencia'
            ? `Resolver ${pendenciasAbertas || 1} pendência(s) aberta(s) para retomar o fluxo.`
            : status === 'cancelado'
              ? 'Homologação encerrada.'
              : etapaAtualObj.proximaAcao}
        </p>
      </div>

      {/* Linha de etapas responsiva: grade fluida no desktop e lista limpa no mobile */}
      <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {ETAPAS_FLUXO.map((etapa, idx) => {
          const concluida = status !== 'cancelado' && idx < indiceAtual;
          const ehAtual = status !== 'cancelado' && idx === indiceAtual;
          const ehPendenciaAqui = status === 'pendencia' && idx === indiceAtual;
          const dataEtapa = datasPorStatus.get(etapa.status);
          const Icone = etapa.icone;

          const cardClass = ehPendenciaAqui
            ? 'border-amber-400 bg-amber-50 text-amber-950'
            : concluida
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : ehAtual
                ? 'border-azul bg-nevoa text-azul'
                : 'border-linha/80 bg-white text-texto/60';

          return (
            <li
              key={etapa.status}
              aria-current={ehAtual ? 'step' : undefined}
              className={`flex flex-col justify-between rounded-[12px] border p-2.5 transition-colors ${cardClass}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                  {ehPendenciaAqui ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  ) : concluida ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  ) : (
                    <Icone className="h-3.5 w-3.5 shrink-0" />
                  )}
                  {etapa.titulo}
                </span>
                <span className="text-[11px] font-semibold opacity-75">
                  {ehPendenciaAqui
                    ? 'Alerta'
                    : concluida
                      ? 'Feito'
                      : ehAtual
                        ? 'Atual'
                        : 'Próximo'}
                </span>
              </div>
              <p className="mt-1.5 text-xs opacity-80">
                {dataEtapa ? formatarData(dataEtapa) : '—'}
              </p>
            </li>
          );
        })}
      </ol>

      {status === 'cancelado' && (
        <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-linha bg-nevoa px-3 py-2 text-xs font-semibold text-texto/80">
          <XCircle className="h-4 w-4 shrink-0 text-texto/70" />
          Homologação encerrada por cancelamento.
        </div>
      )}
    </div>
  );
}
