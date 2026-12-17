import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import type { Papel } from '@/domain/types';
import { SkeletonBloco } from '@/components/ui/EstadoVazio';
import { useAuth } from './AuthContext';

interface RotaProtegidaProps {
  papeisPermitidos: Papel[];
  redirecionarPara: string;
  children: ReactNode;
}

export function RotaProtegida({
  papeisPermitidos,
  redirecionarPara,
  children,
}: RotaProtegidaProps) {
  const { sessao, carregando } = useAuth();

  if (carregando) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <SkeletonBloco linhas={4} />
      </div>
    );
  }

  if (!sessao) {
    return <Navigate to={redirecionarPara} replace />;
  }

  if (!papeisPermitidos.includes(sessao.perfil.papel)) {
    const destino = sessao.perfil.papel === 'admin' ? '/admin' : '/painel';
    return <Navigate to={destino} replace />;
  }

  return <>{children}</>;
}
