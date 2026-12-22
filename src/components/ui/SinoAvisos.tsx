import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Settings } from 'lucide-react';
import { formatarDataHora } from '@/domain/formatadores';
import { queryKeys } from '@/lib/queryKeys';
import { marcarAvisosLidos, obterAvisos } from '@/services/avisos';
import { useAuth } from '@/features/auth/AuthContext';

export function SinoAvisos() {
  const { sessao } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  const { data } = useQuery({
    queryKey: queryKeys.avisos.lista(),
    queryFn: obterAvisos,
    enabled: Boolean(sessao),
    refetchInterval: 60_000,
  });

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        setAberto(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  if (!sessao) return null;

  const notificacoes = data?.notificacoes ?? [];
  const naoLidas = notificacoes.filter((n) => !n.lida_em).length;

  async function handleMarcarTudoLido() {
    await marcarAvisosLidos();
    await queryClient.invalidateQueries({ queryKey: queryKeys.avisos.all });
  }

  async function handleAbrirNotificacao(id: string, projetoId: string | null) {
    await marcarAvisosLidos(id).catch(() => undefined);
    void queryClient.invalidateQueries({ queryKey: queryKeys.avisos.all });
    setAberto(false);
    if (projetoId) {
      navigate(
        sessao?.perfil.papel === 'admin'
          ? `/admin/projetos/${projetoId}`
          : `/painel/projetos/${projetoId}`,
      );
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setAberto((p) => !p)}
        aria-label={`Avisos (${naoLidas} não lidos)`}
        className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-[12px] border border-linha bg-white text-azul hover:bg-nevoa"
      >
        <Bell className="h-4 w-4" />
        {naoLidas > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-sol px-1 text-[10px] font-bold text-texto">
            {naoLidas > 9 ? '9+' : naoLidas}
          </span>
        )}
      </button>

      {aberto && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[92vw] rounded-[16px] border border-linha bg-white p-3 shadow-lg">
          <div className="flex items-center justify-between border-b border-linha pb-2">
            <span className="text-xs font-bold text-azul">Avisos recentes</span>
            <div className="flex items-center gap-2">
              {naoLidas > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarcarTudoLido()}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-azul hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Ler tudo
                </button>
              )}
              <Link
                to="/preferencias-avisos"
                onClick={() => setAberto(false)}
                title="Preferências de e-mail"
                className="flex h-7 w-7 items-center justify-center rounded-[8px] text-texto/70 hover:bg-nevoa hover:text-azul"
              >
                <Settings className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {notificacoes.length === 0 ? (
            <p className="py-6 text-center text-xs text-texto/65">Nenhum aviso por enquanto.</p>
          ) : (
            <ul className="mt-2 max-h-80 space-y-1.5 overflow-y-auto">
              {notificacoes.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void handleAbrirNotificacao(n.id, n.projeto_id)}
                    className={`w-full cursor-pointer rounded-[10px] border p-2.5 text-left text-xs transition-colors hover:border-azul ${
                      n.lida_em
                        ? 'border-linha/60 bg-white text-texto/80'
                        : 'border-sol bg-sol-claro/40 text-texto'
                    }`}
                  >
                    <p className="font-bold text-azul">{n.titulo}</p>
                    <p className="mt-0.5 text-[11px] text-texto/80">{n.mensagem}</p>
                    <p className="mt-1 text-[10px] text-texto/55">{formatarDataHora(n.created_at)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
