import { describe, expect, it } from 'vitest';
import { validarEnv } from '@/lib/env';

describe('env', () => {
  it('valida variáveis de ambiente completas e válidas', () => {
    const res = validarEnv({
      VITE_ENGENHEIRO_WHATSAPP: '5549999999999',
      VITE_APP_URL: 'https://homologa.energiewende.com.br',
    });

    expect(res.ok).toBe(true);
  });

  it('usa fallback seguro quando variáveis opcionais não estão definidas', () => {
    const res = validarEnv({});
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.VITE_APP_URL).toContain('https://');
    }
  });

  it('rejeita formato inválido de WhatsApp', () => {
    const res = validarEnv({ VITE_ENGENHEIRO_WHATSAPP: 'abc' });
    expect(res.ok).toBe(false);
  });
});
