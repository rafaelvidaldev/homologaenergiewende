import type { Session, User } from '@supabase/supabase-js';
import type { Papel } from '@/domain/types';
import { obterEnv } from '@/lib/env';
import { getSupabaseClient } from '@/lib/supabase';

export interface PerfilUsuario {
  id: string;
  papel: Papel;
  nome: string;
}

export interface SessaoAutenticada {
  user: User;
  perfil: PerfilUsuario;
}

export async function buscarPerfil(userId: string): Promise<PerfilUsuario | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('perfis')
    .select('id, papel, nome')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as PerfilUsuario;
}

export async function obterSessaoEPerfil(): Promise<SessaoAutenticada | null> {
  const supabase = getSupabaseClient();
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session?.user) {
    return null;
  }

  const perfil = await buscarPerfil(session.user.id);
  if (!perfil) {
    await supabase.auth.signOut();
    return null;
  }

  return { user: session.user, perfil };
}

export async function entrarEngenheiro(senha: string): Promise<SessaoAutenticada> {
  const supabase = getSupabaseClient();
  const { VITE_ENGENHEIRO_EMAIL } = obterEnv();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: VITE_ENGENHEIRO_EMAIL,
    password: senha,
  });

  if (error || !data.user) {
    throw new Error('Senha incorreta. Tente de novo.');
  }

  const perfil = await buscarPerfil(data.user.id);
  if (!perfil) {
    await supabase.auth.signOut();
    throw new Error('Senha incorreta. Tente de novo.');
  }

  return { user: data.user, perfil };
}

export async function entrarAdmin(email: string, senha: string): Promise<SessaoAutenticada> {
  const supabase = getSupabaseClient();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password: senha,
  });

  if (error || !data.user) {
    throw new Error('E-mail ou senha incorretos.');
  }

  const perfil = await buscarPerfil(data.user.id);
  if (!perfil || perfil.papel !== 'admin') {
    await supabase.auth.signOut();
    throw new Error('Esta conta não tem acesso administrativo.');
  }

  return { user: data.user, perfil };
}

export async function sair(): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
}

export function assinarMudancaAuth(
  callback: (session: Session | null) => void,
): () => void {
  const supabase = getSupabaseClient();
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });

  return () => {
    subscription.unsubscribe();
  };
}
