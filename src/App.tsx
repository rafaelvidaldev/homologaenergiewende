import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom';
import { validarEnv } from '@/lib/env';
import { SkeletonBloco } from '@/components/ui/EstadoVazio';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { DefinirSenhaPage } from '@/features/auth/DefinirSenhaPage';
import { EntrarAdminPage } from '@/features/auth/EntrarAdminPage';
import { EntrarEngenheiroPage } from '@/features/auth/EntrarEngenheiroPage';
import { RotaProtegida } from '@/features/auth/RotaProtegida';

// Code-splitting por rota (mantém Leaflet, catálogo e ficha fora do bundle inicial de login)
const ProjetosAdminPage = lazy(() =>
  import('@/features/admin-projetos/ProjetosAdminPage').then((m) => ({
    default: m.ProjetosAdminPage,
  })),
);
const ProjetoFormPage = lazy(() =>
  import('@/features/admin-projetos/ProjetoFormPage').then((m) => ({
    default: m.ProjetoFormPage,
  })),
);
const EquipamentosPage = lazy(() =>
  import('@/features/admin-equipamentos/EquipamentosPage').then((m) => ({
    default: m.EquipamentosPage,
  })),
);
const UsuariosPage = lazy(() =>
  import('@/features/admin-usuarios/UsuariosPage').then((m) => ({
    default: m.UsuariosPage,
  })),
);
const PrazosConfigPage = lazy(() =>
  import('@/features/admin-prazos/PrazosConfigPage').then((m) => ({
    default: m.PrazosConfigPage,
  })),
);
const PreferenciasAvisosPage = lazy(() =>
  import('@/features/avisos/PreferenciasAvisosPage').then((m) => ({
    default: m.PreferenciasAvisosPage,
  })),
);
const AcompanharProjetoPage = lazy(() =>
  import('@/features/cliente/AcompanharProjetoPage').then((m) => ({
    default: m.AcompanharProjetoPage,
  })),
);
const PrivacidadePublicaPage = lazy(() =>
  import('@/features/lgpd/PrivacidadePublicaPage').then((m) => ({
    default: m.PrivacidadePublicaPage,
  })),
);
const LgpdAdminPage = lazy(() =>
  import('@/features/lgpd/LgpdAdminPage').then((m) => ({
    default: m.LgpdAdminPage,
  })),
);
const PainelEngenheiroPage = lazy(() =>
  import('@/features/painel/PainelEngenheiroPage').then((m) => ({
    default: m.PainelEngenheiroPage,
  })),
);
const FichaProjetoPage = lazy(() =>
  import('@/features/ficha/FichaProjetoPage').then((m) => ({
    default: m.FichaProjetoPage,
  })),
);

function CarregandoPagina() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <SkeletonBloco linhas={4} />
    </div>
  );
}

function ComSuspense({ children }: { children: ReactNode }) {
  return <Suspense fallback={<CarregandoPagina />}>{children}</Suspense>;
}

function RedirecionarRaiz() {
  const { sessao, carregando } = useAuth();

  if (carregando) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <SkeletonBloco linhas={3} />
      </div>
    );
  }

  if (!sessao) {
    return <Navigate to="/entrar" replace />;
  }

  return (
    <Navigate
      to={sessao.perfil.papel === 'admin' ? '/admin' : '/painel'}
      replace
    />
  );
}

function RootLayout() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { path: '/', element: <RedirecionarRaiz /> },
      { path: '/entrar', element: <EntrarEngenheiroPage /> },
      { path: '/admin/entrar', element: <EntrarAdminPage /> },
      { path: '/definir-senha', element: <DefinirSenhaPage /> },
      {
        path: '/acompanhar/:token',
        element: (
          <ComSuspense>
            <AcompanharProjetoPage />
          </ComSuspense>
        ),
      },
      {
        path: '/privacidade',
        element: (
          <ComSuspense>
            <PrivacidadePublicaPage />
          </ComSuspense>
        ),
      },

      // Rotas exclusivas do Admin
      {
        path: '/admin',
        element: (
          <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
            <ComSuspense>
              <ProjetosAdminPage />
            </ComSuspense>
          </RotaProtegida>
        ),
      },
      {
        path: '/admin/projetos/novo',
        element: (
          <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
            <ComSuspense>
              <ProjetoFormPage />
            </ComSuspense>
          </RotaProtegida>
        ),
      },
      {
        path: '/admin/projetos/:id',
        element: (
          <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
            <ComSuspense>
              <ProjetoFormPage />
            </ComSuspense>
          </RotaProtegida>
        ),
      },
      {
        path: '/admin/equipamentos',
        element: (
          <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
            <ComSuspense>
              <EquipamentosPage />
            </ComSuspense>
          </RotaProtegida>
        ),
      },
      {
        path: '/admin/usuarios',
        element: (
          <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
            <ComSuspense>
              <UsuariosPage />
            </ComSuspense>
          </RotaProtegida>
        ),
      },
      {
        path: '/admin/prazos',
        element: (
          <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
            <ComSuspense>
              <PrazosConfigPage />
            </ComSuspense>
          </RotaProtegida>
        ),
      },
      {
        path: '/admin/lgpd',
        element: (
          <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
            <ComSuspense>
              <LgpdAdminPage />
            </ComSuspense>
          </RotaProtegida>
        ),
      },

      // Rotas do Engenheiro (Admin também pode visualizar)
      {
        path: '/painel',
        element: (
          <RotaProtegida
            papeisPermitidos={['engenheiro', 'admin']}
            redirecionarPara="/entrar"
          >
            <ComSuspense>
              <PainelEngenheiroPage />
            </ComSuspense>
          </RotaProtegida>
        ),
      },
      {
        path: '/painel/projetos/:id',
        element: (
          <RotaProtegida
            papeisPermitidos={['engenheiro', 'admin']}
            redirecionarPara="/entrar"
          >
            <ComSuspense>
              <FichaProjetoPage />
            </ComSuspense>
          </RotaProtegida>
        ),
      },
      {
        path: '/preferencias-avisos',
        element: (
          <RotaProtegida
            papeisPermitidos={['engenheiro', 'admin']}
            redirecionarPara="/entrar"
          >
            <ComSuspense>
              <PreferenciasAvisosPage />
            </ComSuspense>
          </RotaProtegida>
        ),
      },

      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

export function App() {
  const envStatus = validarEnv();

  if (!envStatus.ok) {
    return (
      <main className="min-h-screen bg-white px-4 py-12 text-texto">
        <div className="mx-auto max-w-xl rounded-[16px] border border-linha bg-nevoa p-6">
          <img
            src="/logo-energiewende.png"
            alt="EnergieWende"
            className="mb-6 h-8 w-auto"
          />
          <h1 className="text-xl font-bold text-azul">
            Configuração de ambiente pendente
          </h1>
          <p className="mt-2 text-sm text-texto">
            Configure as variáveis no arquivo <code>.env.local</code> (ou na Vercel) para
            iniciar o Homologa EnergieWende:
          </p>
          <ul className="mt-4 space-y-2 rounded-[12px] border border-linha bg-white p-4 text-sm">
            {envStatus.erros.map((erro) => (
              <li key={erro} className="font-mono text-xs text-texto">
                {erro}
              </li>
            ))}
          </ul>
        </div>
      </main>
    );
  }

  return <RouterProvider router={router} />;
}

export default App;
