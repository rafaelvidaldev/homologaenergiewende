import type { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ExternalLink, LogOut } from 'lucide-react';
import { Botao } from './Botao';
import { Rodape } from './EstadoVazio';
import { SinoAvisos } from './SinoAvisos';
import { useAuth } from '@/features/auth/AuthContext';
import { TermoUsoModal } from '@/features/lgpd/TermoUsoModal';

export function LayoutAdmin({ children }: { children: ReactNode }) {
  const { sair } = useAuth();
  const navigate = useNavigate();

  async function handleSair() {
    await sair();
    navigate('/admin/entrar', { replace: true });
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white text-texto">
      <header className="no-print sticky top-0 z-40 border-b border-linha bg-white">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Link to="/admin" className="flex items-center">
              <img
                src="/logo-energiewende.png"
                alt="EnergieWende"
                className="h-7 w-auto mix-blend-multiply sm:h-8"
              />
            </Link>

            <nav aria-label="Menu principal" className="flex items-center gap-1 border-l border-linha pl-4">
              <NavLink
                to="/admin"
                end
                className={({ isActive }) =>
                  `rounded-[12px] px-3 py-2 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-nevoa text-azul'
                      : 'text-texto/75 hover:bg-nevoa/60 hover:text-azul'
                  }`
                }
              >
                Projetos
              </NavLink>
              <NavLink
                to="/admin/equipamentos"
                className={({ isActive }) =>
                  `rounded-[12px] px-3 py-2 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-nevoa text-azul'
                      : 'text-texto/75 hover:bg-nevoa/60 hover:text-azul'
                  }`
                }
              >
                Equipamentos
              </NavLink>
              <NavLink
                to="/admin/usuarios"
                className={({ isActive }) =>
                  `rounded-[12px] px-3 py-2 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-nevoa text-azul'
                      : 'text-texto/75 hover:bg-nevoa/60 hover:text-azul'
                  }`
                }
              >
                Usuários
              </NavLink>
              <NavLink
                to="/admin/prazos"
                className={({ isActive }) =>
                  `rounded-[12px] px-3 py-2 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-nevoa text-azul'
                      : 'text-texto/75 hover:bg-nevoa/60 hover:text-azul'
                  }`
                }
              >
                Prazos
              </NavLink>
              <NavLink
                to="/admin/lgpd"
                className={({ isActive }) =>
                  `rounded-[12px] px-3 py-2 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-nevoa text-azul'
                      : 'text-texto/75 hover:bg-nevoa/60 hover:text-azul'
                  }`
                }
              >
                LGPD
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <SinoAvisos />
            <Link
              to="/painel"
              className="hidden items-center gap-1.5 rounded-[12px] border border-linha px-3 py-2 text-xs font-semibold text-azul hover:bg-nevoa sm:inline-flex"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Visão do engenheiro
            </Link>
            <Botao variante="secundario" tamanho="sm" onClick={handleSair}>
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </Botao>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <TermoUsoModal />
        {children}
      </main>

      <Rodape />
    </div>
  );
}

export function LayoutEngenheiro({ children }: { children: ReactNode }) {
  const { sessao, sair } = useAuth();
  const navigate = useNavigate();

  async function handleSair() {
    await sair();
    navigate('/entrar', { replace: true });
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white text-texto">
      <header className="no-print sticky top-0 z-40 border-b border-linha bg-white">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/painel" className="flex items-center gap-3">
            <img
              src="/logo-energiewende.png"
              alt="EnergieWende"
              className="h-7 w-auto sm:h-8"
            />
            <span className="border-l border-linha pl-3 text-sm font-bold text-azul">
              Homologação
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <SinoAvisos />
            {sessao?.perfil.papel === 'admin' && (
              <Link
                to="/admin"
                className="rounded-[12px] border border-linha px-3 py-2 text-xs font-semibold text-azul hover:bg-nevoa"
              >
                Área admin
              </Link>
            )}
            <Botao variante="secundario" tamanho="sm" onClick={handleSair}>
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </Botao>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <TermoUsoModal />
        {children}
      </main>

      <Rodape />
    </div>
  );
}
