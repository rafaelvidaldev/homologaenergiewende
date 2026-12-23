import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Activity, Clock, FolderOpen, GitCommitHorizontal } from 'lucide-react';
import { useStatusConexao } from '@/lib/useStatusConexao';

interface EstadoVazioProps {
  titulo: string;
  descricao: string;
  acao?: ReactNode;
}

export function EstadoVazio({ titulo, descricao, acao }: EstadoVazioProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[16px] border border-linha bg-nevoa px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[12px] border border-linha bg-white text-azul">
        <FolderOpen className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-azul">{titulo}</h3>
      <p className="mt-1 max-w-md text-sm text-texto/75">{descricao}</p>
      {acao && <div className="mt-5">{acao}</div>}
    </div>
  );
}

export function SkeletonBloco({ linhas = 3 }: { linhas?: number }) {
  return (
    <div className="space-y-3 rounded-[16px] border border-linha bg-white p-6">
      <div className="ew-shimmer h-5 w-1/3 rounded-[8px]" />
      {Array.from({ length: linhas }).map((_, idx) => (
        <div
          key={idx}
          className={`ew-shimmer h-10 rounded-[12px] ${idx === linhas - 1 ? 'w-2/3' : 'w-full'}`}
        />
      ))}
    </div>
  );
}

function formatarDataHoraSegundos(data: Date | string): string {
  const dt = typeof data === 'string' ? new Date(data) : data;
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(dt)
    .replace(',', '');
}

async function verificarSaudeServidor(): Promise<{ ok: boolean; latenciaMs: number }> {
  const inicio = performance.now();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    const latenciaMs = Math.round(performance.now() - inicio);
    if (!resp.ok) return { ok: false, latenciaMs };
    const json = (await resp.json()) as { status?: string };
    return { ok: json.status === 'ok', latenciaMs };
  } catch {
    return { ok: false, latenciaMs: Math.round(performance.now() - inicio) };
  } finally {
    window.clearTimeout(timer);
  }
}

export function Rodape() {
  const online = useStatusConexao();
  const [agora, setAgora] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const { data: saude, isLoading: checandoSaude } = useQuery({
    queryKey: ['sistema', 'health'],
    queryFn: verificarSaudeServidor,
    enabled: online,
    refetchInterval: 30_000,
    staleTime: 25_000,
    retry: 1,
  });

  const versao = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0';
  const commit = typeof __APP_COMMIT__ !== 'undefined' ? __APP_COMMIT__ : 'local';
  const buildTime =
    typeof __APP_BUILD_TIME__ !== 'undefined'
      ? formatarDataHoraSegundos(__APP_BUILD_TIME__)
      : '—';

  const statusServidor = !online
    ? {
        texto: 'Sem internet',
        ponto: 'bg-red-600',
        badge: 'border-red-300 bg-red-50 text-red-800',
      }
    : checandoSaude && !saude
      ? {
          texto: 'Verificando servidor...',
          ponto: 'bg-amber-500',
          badge: 'border-amber-300 bg-amber-50 text-amber-900',
        }
      : saude?.ok
        ? {
            texto: `Servidor online (${saude.latenciaMs} ms)`,
            ponto: 'bg-emerald-600',
            badge: 'border-emerald-300 bg-emerald-50 text-emerald-900',
          }
        : {
            texto: 'Servidor indisponível',
            ponto: 'bg-red-600',
            badge: 'border-red-300 bg-red-50 text-red-800',
          };

  return (
    <footer className="no-print mt-auto border-t border-linha bg-white py-4 text-xs text-texto/75">
      <div className="mx-auto flex max-w-[1600px] flex-col items-center justify-between gap-2.5 px-4 text-center sm:px-6 lg:flex-row lg:px-8 lg:text-left">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span>Dados pessoais de uso exclusivo para homologação. EnergieWende — (49) 3566-2831</span>
          <Link to="/privacidade" className="font-semibold text-azul hover:underline">
            Aviso de privacidade
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-linha bg-nevoa px-2.5 py-1 font-mono text-xs font-semibold text-azul"
            title={`Build gerado em ${buildTime}`}
          >
            <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            v{versao} ({commit}) · Build {buildTime}
          </span>

          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-linha bg-white px-2.5 py-1 font-mono text-xs font-semibold text-texto tabular-nums"
            aria-label="Data e hora atuais"
          >
            <Clock className="h-3.5 w-3.5 text-azul" aria-hidden="true" />
            {formatarDataHoraSegundos(agora)}
          </span>

          <span
            role="status"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusServidor.badge}`}
          >
            <span className={`h-2 w-2 rounded-full ${statusServidor.ponto}`} aria-hidden="true" />
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            {statusServidor.texto}
          </span>
        </div>
      </div>
    </footer>
  );
}
