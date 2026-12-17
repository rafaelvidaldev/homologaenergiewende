import { z } from 'zod';

export const envSchema = z.object({
  VITE_SUPABASE_URL: z
    .string({ required_error: 'VITE_SUPABASE_URL é obrigatória' })
    .url('VITE_SUPABASE_URL deve ser uma URL válida do Supabase'),
  VITE_SUPABASE_ANON_KEY: z
    .string({ required_error: 'VITE_SUPABASE_ANON_KEY é obrigatória' })
    .min(1, 'VITE_SUPABASE_ANON_KEY é obrigatória'),
  VITE_ENGENHEIRO_EMAIL: z
    .string({ required_error: 'VITE_ENGENHEIRO_EMAIL é obrigatória' })
    .email('VITE_ENGENHEIRO_EMAIL deve ser um e-mail válido'),
  VITE_ENGENHEIRO_WHATSAPP: z
    .string({ required_error: 'VITE_ENGENHEIRO_WHATSAPP é obrigatória' })
    .regex(
      /^\d{10,15}$/,
      'VITE_ENGENHEIRO_WHATSAPP deve conter apenas números com DDI e DDD (ex.: 5549999999999)',
    ),
  VITE_APP_URL: z
    .string({ required_error: 'VITE_APP_URL é obrigatória' })
    .url('VITE_APP_URL deve ser uma URL válida (ex.: https://homologa.energiewende.com.br)'),
});

export type AppEnv = z.infer<typeof envSchema>;

export type EnvValidationResult =
  | { ok: true; data: AppEnv }
  | { ok: false; erros: string[] };

export function validarEnv(source: Record<string, unknown> = import.meta.env): EnvValidationResult {
  const parsed = envSchema.safeParse({
    VITE_SUPABASE_URL: source.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: source.VITE_SUPABASE_ANON_KEY,
    VITE_ENGENHEIRO_EMAIL: source.VITE_ENGENHEIRO_EMAIL,
    VITE_ENGENHEIRO_WHATSAPP: source.VITE_ENGENHEIRO_WHATSAPP,
    VITE_APP_URL: source.VITE_APP_URL,
  });

  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }

  const erros = parsed.error.issues.map((issue) => {
    const campo = issue.path.join('.') || 'env';
    return `${campo}: ${issue.message}`;
  });

  return { ok: false, erros };
}

let cachedEnv: AppEnv | null = null;

export function obterEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;

  const resultado = validarEnv();
  if (!resultado.ok) {
    throw new Error(
      `Variáveis de ambiente ausentes ou inválidas:\n- ${resultado.erros.join('\n- ')}`,
    );
  }

  cachedEnv = resultado.data;
  return cachedEnv;
}
