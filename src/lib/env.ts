import { z } from 'zod';

export const envSchema = z.object({
  VITE_ENGENHEIRO_WHATSAPP: z
    .string()
    .regex(/^\d{10,15}$/, 'VITE_ENGENHEIRO_WHATSAPP deve conter apenas números com DDI e DDD')
    .optional()
    .or(z.literal('')),
  VITE_ENERGIEWENDE_WHATSAPP: z
    .string()
    .regex(/^\d{10,15}$/, 'VITE_ENERGIEWENDE_WHATSAPP deve conter apenas números com DDI e DDD')
    .optional()
    .or(z.literal('')),
  VITE_APP_URL: z
    .string()
    .url('VITE_APP_URL deve ser uma URL válida')
    .optional()
    .or(z.literal('')),
});

export type AppEnv = {
  VITE_ENGENHEIRO_WHATSAPP: string;
  VITE_ENERGIEWENDE_WHATSAPP: string;
  VITE_APP_URL: string;
};

export type EnvValidationResult =
  | { ok: true; data: AppEnv }
  | { ok: false; erros: string[] };

export function validarEnv(source: Record<string, unknown> = import.meta.env): EnvValidationResult {
  const whatsappEng =
    (typeof source.WHATSAPP_ENGENHEIRO === 'string' && source.WHATSAPP_ENGENHEIRO.trim()) ||
    (typeof source.VITE_ENGENHEIRO_WHATSAPP === 'string' && source.VITE_ENGENHEIRO_WHATSAPP.trim()) ||
    '';
  const parsed = envSchema.safeParse({
    VITE_ENGENHEIRO_WHATSAPP: whatsappEng,
    VITE_ENERGIEWENDE_WHATSAPP: source.VITE_ENERGIEWENDE_WHATSAPP ?? '',
    VITE_APP_URL: source.VITE_APP_URL ?? '',
  });

  if (!parsed.success) {
    return {
      ok: false,
      erros: parsed.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`),
    };
  }

  const originFallback =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://homologa.energiewende.com.br';

  return {
    ok: true,
    data: {
      VITE_ENGENHEIRO_WHATSAPP: parsed.data.VITE_ENGENHEIRO_WHATSAPP ?? '',
      VITE_ENERGIEWENDE_WHATSAPP: parsed.data.VITE_ENERGIEWENDE_WHATSAPP || '554935662831',
      VITE_APP_URL: parsed.data.VITE_APP_URL || originFallback,
    },
  };
}

export function obterEnv(): AppEnv {
  const resultado = validarEnv();
  if (!resultado.ok) {
    throw new Error(`Variáveis de ambiente inválidas:\n- ${resultado.erros.join('\n- ')}`);
  }
  return resultado.data;
}
