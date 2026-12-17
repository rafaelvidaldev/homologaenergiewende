import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { obterEnv } from './env';

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (client) return client;

  const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = obterEnv();

  client = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });

  return client;
}
