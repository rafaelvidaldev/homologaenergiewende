import type { Papel, UsuarioSistema } from '@/domain/types';
import { apiRequest } from '@/lib/api';
import type { SessaoAutenticada } from './auth';

export async function listarUsuarios(): Promise<UsuarioSistema[]> {
  return apiRequest<UsuarioSistema[]>('/api/usuarios', { method: 'GET' });
}

export async function criarUsuario(input: {
  nome: string;
  email: string;
  papel: Papel;
}): Promise<{
  usuario: UsuarioSistema;
  tokenAcesso: string;
  validadeHoras: number;
}> {
  return apiRequest('/api/usuarios', {
    method: 'POST',
    body: JSON.stringify({ action: 'criar', ...input }),
  });
}

export async function gerarLinkAcessoUsuario(usuarioId: string): Promise<{
  tokenAcesso: string;
  validadeHoras: number;
}> {
  return apiRequest('/api/usuarios', {
    method: 'POST',
    body: JSON.stringify({ action: 'gerar_link', usuarioId }),
  });
}

export async function alternarAtivoUsuario(
  usuarioId: string,
  ativo: boolean,
): Promise<UsuarioSistema> {
  return apiRequest<UsuarioSistema>('/api/usuarios', {
    method: 'POST',
    body: JSON.stringify({ action: 'alternar_ativo', usuarioId, ativo }),
  });
}

export async function validarTokenAcesso(token: string): Promise<{
  valido: boolean;
  nome: string;
  tipo: string;
  papel: Papel;
}> {
  return apiRequest('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'validar_token', token }),
  });
}

export async function definirSenhaComToken(
  token: string,
  senha: string,
): Promise<SessaoAutenticada> {
  const data = await apiRequest<{ sessao: SessaoAutenticada }>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'definir_senha', token, senha }),
  });
  return data.sessao;
}
