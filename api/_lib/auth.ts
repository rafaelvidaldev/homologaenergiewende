import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export type Papel = 'admin' | 'engenheiro';

export interface SessaoPayload {
  sub: string;
  papel: Papel;
  nome: string;
  exp: number;
}

const COOKIE_NAME = 'homologa_ew_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 dias
const DOWNLOAD_TOKEN_TTL_SECONDS = 60 * 10; // 10 minutos

function obterSegredo(): string {
  const secret = process.env.AUTH_SECRET || process.env.DATABASE_URL;
  if (!secret) {
    throw new Error('AUTH_SECRET ou DATABASE_URL é obrigatório para assinar sessões.');
  }
  return crypto.createHash('sha256').update(`homologa-ew:${secret}`).digest('hex');
}

function assinarHmac(dados: string): string {
  return crypto.createHmac('sha256', obterSegredo()).update(dados).digest('base64url');
}

export function compararSegredoSeguro(informado: string, esperado: string): boolean {
  const a = crypto.createHash('sha256').update(informado).digest();
  const b = crypto.createHash('sha256').update(esperado).digest();
  return crypto.timingSafeEqual(a, b);
}

export function criarTokenSessao(payload: Omit<SessaoPayload, 'exp'>): string {
  const completo: SessaoPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(completo)).toString('base64url');
  const sig = assinarHmac(encoded);
  return `${encoded}.${sig}`;
}

export function verificarTokenSessao(token: string | undefined): SessaoPayload | null {
  if (!token) return null;
  const partes = token.split('.');
  if (partes.length !== 2) return null;

  const [encoded, sig] = partes;
  if (!encoded || !sig) return null;

  const esperado = assinarHmac(encoded);
  const a = Buffer.from(sig);
  const b = Buffer.from(esperado);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessaoPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (parsed.papel !== 'admin' && parsed.papel !== 'engenheiro') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function lerCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const par of header.split(';')) {
    const idx = par.indexOf('=');
    if (idx === -1) continue;
    const k = par.slice(0, idx).trim();
    const v = par.slice(idx + 1).trim();
    result[k] = decodeURIComponent(v);
  }
  return result;
}

export function obterSessaoRequest(req: IncomingMessage): SessaoPayload | null {
  const cookies = lerCookies(req);
  return verificarTokenSessao(cookies[COOKIE_NAME]);
}

export function definirCookieSessao(res: ServerResponse, token: string): void {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isProd) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function limparCookieSessao(res: ServerResponse): void {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProd) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function criarTokenDownload(path: string, papel: Papel): string {
  const payload = {
    path,
    papel,
    exp: Math.floor(Date.now() / 1000) + DOWNLOAD_TOKEN_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = assinarHmac(`dl:${encoded}`);
  return `${encoded}.${sig}`;
}

export function verificarTokenDownload(
  token: string | undefined,
  pathEsperado: string,
): boolean {
  if (!token) return false;
  const partes = token.split('.');
  if (partes.length !== 2) return false;

  const [encoded, sig] = partes;
  if (!encoded || !sig) return false;

  const esperado = assinarHmac(`dl:${encoded}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(esperado);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      path: string;
      exp: number;
    };
    return parsed.path === pathEsperado && parsed.exp >= Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}
