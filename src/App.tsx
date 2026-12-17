import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { validarEnv } from '@/lib/env';
import { SkeletonBloco } from '@/components/ui/EstadoVazio';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { EntrarAdminPage } from '@/features/auth/EntrarAdminPage';
import { EntrarEngenheiroPage } from '@/features/auth/EntrarEngenheiroPage';
import { RotaProtegida } from '@/features/auth/RotaProtegida';
import { EquipamentosPage } from '@/features/admin-equipamentos/EquipamentosPage';
import { ProjetoFormPage } from '@/features/admin-projetos/ProjetoFormPage';
import { ProjetosAdminPage } from '@/features/admin-projetos/ProjetosAdminPage';
import { FichaProjetoPage } from '@/features/ficha/FichaProjetoPage';
import { PainelEngenheiroPage } from '@/features/painel/PainelEngenheiroPage';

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

export function App() {
  const envStatus = validarEnv();

  if (!envStatus.ok) {
    return (
      <main className="min-h-screen bg-white px-4 py-12 text-texto">
        <div className="mx-auto max-w-xl rounded-[16px] border border-linha bg-nevoa p-6">
          <img
            src="/logo-energiewende.svg"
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

  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<RedirecionarRaiz />} />
          <Route path="/entrar" element={<EntrarEngenheiroPage />} />
          <Route path="/admin/entrar" element={<EntrarAdminPage />} />

          {/* Rotas exclusivas do Admin */}
          <Route
            path="/admin"
            element={
              <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
                <ProjetosAdminPage />
              </RotaProtegida>
            }
          />
          <Route
            path="/admin/projetos/novo"
            element={
              <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
                <ProjetoFormPage />
              </RotaProtegida>
            }
          />
          <Route
            path="/admin/projetos/:id"
            element={
              <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
                <ProjetoFormPage />
              </RotaProtegida>
            }
          />
          <Route
            path="/admin/equipamentos"
            element={
              <RotaProtegida papeisPermitidos={['admin']} redirecionarPara="/admin/entrar">
                <EquipamentosPage />
              </RotaProtegida>
            }
          />

          {/* Rotas do Engenheiro (Admin também pode visualizar) */}
          <Route
            path="/painel"
            element={
              <RotaProtegida
                papeisPermitidos={['engenheiro', 'admin']}
                redirecionarPara="/entrar"
              >
                <PainelEngenheiroPage />
              </RotaProtegida>
            }
          />
          <Route
            path="/painel/projetos/:id"
            element={
              <RotaProtegida
                papeisPermitidos={['engenheiro', 'admin']}
                redirecionarPara="/entrar"
              >
                <FichaProjetoPage />
              </RotaProtegida>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
