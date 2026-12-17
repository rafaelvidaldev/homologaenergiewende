import { describe, expect, it } from 'vitest';
import { validarEnv } from '@/lib/env';

describe('env', () => {
  it('valida variáveis de ambiente completas e válidas', () => {
    const res = validarEnv({
      VITE_SUPABASE_URL: 'https://exemplo.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.exemplo',
      VITE_ENGENHEIRO_EMAIL: 'engenharia@energiewende.com.br',
      VITE_ENGENHEIRO_WHATSAPP: '5549999999999',
      VITE_APP_URL: 'https://homologa.energiewende.com.br',
    });

    expect(res.ok).toBe(true);
  });

  it('retorna lista de erros quando faltam variáveis', () => {
    const res = validarEnv({});
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.erros.length).toBeGreaterThanOrEqual(5);
    }
  });
});
