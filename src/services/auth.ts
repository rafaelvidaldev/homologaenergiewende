import type { Papel } from '@/domain/types';
import { apiRequest } from '@/lib/api';

export interface PerfilUsuario {
  id: string;
  papel: Papel;
  nome: string;
  acessoAntigo?: boolean;
}

export interface SessaoAutenticada {
  perfil: PerfilUsuario;
}

interface AuthResponse {
  sessao: SessaoAutenticada | null;
}

export async function obterSessaoEPerfil(): Promise<SessaoAutenticada | null> {
  try {
    const data = await apiRequest<AuthResponse>('/api/auth', { method: 'GET' });
    return data.sessao ?? null;
  } catch {
    return null;
  }
}

export async function entrarEngenheiro(senha: string): Promise<SessaoAutenticada> {
  const data = await apiRequest<AuthResponse>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'engenheiro', senha }),
  });
  if (!data.sessao) {
    throw new Error('Senha incorreta. Tente de novo.');
  }
  return data.sessao;
}

export async function entrarIndividual(
  email: string,
  senha: string,
): Promise<SessaoAutenticada> {
  const data = await apiRequest<AuthResponse>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'login', email: email.trim(), senha }),
  });
  if (!data.sessao) {
    throw new Error('E-mail ou senha incorretos.');
  }
  return data.sessao;
}

export async function entrarAdmin(email: string, senha: string): Promise<SessaoAutenticada> {
  const data = await apiRequest<AuthResponse>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'admin', email: email.trim(), senha }),
  });
  if (!data.sessao) {
    throw new Error('E-mail ou senha incorretos.');
  }
  return data.sessao;
}

export async function sair(): Promise<void> {
  await apiRequest('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'sair' }),
  });
}
