import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  compararSegredoSeguro,
  criarTokenSessao,
  definirCookieSessao,
  limparCookieSessao,
  obterSessaoRequest,
} from './_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') {
    const sessao = obterSessaoRequest(req);
    if (!sessao) {
      return res.status(200).json({ sessao: null });
    }
    return res.status(200).json({
      sessao: {
        perfil: {
          id: sessao.sub,
          papel: sessao.papel,
          nome: sessao.nome,
        },
      },
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const body = (req.body ?? {}) as {
    action?: string;
    email?: string;
    senha?: string;
  };

  if (body.action === 'sair') {
    limparCookieSessao(res);
    return res.status(200).json({ ok: true });
  }

  if (body.action === 'engenheiro') {
    const senhaEsperada = process.env.ENGENHEIRO_PASSWORD;
    const senhaInformada = typeof body.senha === 'string' ? body.senha : '';

    if (!senhaEsperada || !senhaInformada || !compararSegredoSeguro(senhaInformada, senhaEsperada)) {
      return res.status(401).json({ error: 'Senha incorreta. Tente de novo.' });
    }

    const perfil = {
      id: 'engenheiro-celesc',
      papel: 'engenheiro' as const,
      nome: 'Engenharia Celesc',
    };
    const token = criarTokenSessao({ sub: perfil.id, papel: perfil.papel, nome: perfil.nome });
    definirCookieSessao(res, token);
    return res.status(200).json({ sessao: { perfil } });
  }

  if (body.action === 'admin') {
    const emailEsperado = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
    const senhaEsperada = process.env.ADMIN_PASSWORD ?? '';
    const emailInformado = (typeof body.email === 'string' ? body.email : '').trim().toLowerCase();
    const senhaInformada = typeof body.senha === 'string' ? body.senha : '';

    if (
      !emailEsperado ||
      !senhaEsperada ||
      !emailInformado ||
      !senhaInformada ||
      !compararSegredoSeguro(emailInformado, emailEsperado) ||
      !compararSegredoSeguro(senhaInformada, senhaEsperada)
    ) {
      return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    }

    const perfil = {
      id: 'admin-energiewende',
      papel: 'admin' as const,
      nome: 'Rafael Vidal',
    };
    const token = criarTokenSessao({ sub: perfil.id, papel: perfil.papel, nome: perfil.nome });
    definirCookieSessao(res, token);
    return res.status(200).json({ sessao: { perfil } });
  }

  return res.status(400).json({ error: 'Ação inválida.' });
}
