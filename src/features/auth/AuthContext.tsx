import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  obterSessaoEPerfil,
  sair as sairService,
  type SessaoAutenticada,
} from '@/services/auth';
import { limparTodosRascunhosLocais } from '@/lib/rascunhoLocal';

interface AuthContextValue {
  sessao: SessaoAutenticada | null;
  carregando: boolean;
  recarregarSessao: () => Promise<void>;
  definirSessao: (sessao: SessaoAutenticada | null) => void;
  sair: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<SessaoAutenticada | null>(null);
  const [carregando, setCarregando] = useState(true);
  const queryClient = useQueryClient();

  const recarregarSessao = useCallback(async () => {
    setCarregando(true);
    try {
      const atual = await obterSessaoEPerfil();
      setSessao(atual);
    } catch {
      setSessao(null);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void recarregarSessao();
  }, [recarregarSessao]);

  const sair = useCallback(async () => {
    await sairService();
    await limparTodosRascunhosLocais();
    setSessao(null);
    queryClient.clear();
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
        sessao,
        carregando,
        recarregarSessao,
        definirSessao: setSessao,
        sair,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  }
  return ctx;
}
