import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Pool } from 'pg';
import {
  chaveRateLimit,
  compararSegredoSeguro,
  criarTokenSessao,
  definirCookieSessao,
  gerarHashSenha,
  hashToken,
  limparCookieSessao,
  obterSessaoAtiva,
  verificarHashSenha,
  type Papel,
} from './_lib/auth.js';
import { getPool } from './_lib/db.js';

const MAX_TENTATIVAS_LOGIN = 5;
const JANELA_BLOQUEIO_MINUTOS = 15;

async function verificarRateLimit(pool: Pool, chave: string): Promise<boolean> {
  const { rows } = await pool.query<{ bloqueado_ate: string | null }>(
    `select bloqueado_ate from public.tentativas_login where chave_hash = $1`,
    [chave],
  );
  const bloqueadoAte = rows[0]?.bloqueado_ate;
  if (bloqueadoAte && new Date(bloqueadoAte).getTime() > Date.now()) {
    return false;
  }
  return true;
}

async function registrarFalhaLogin(pool: Pool, chave: string): Promise<void> {
  await pool.query(
    `insert into public.tentativas_login (chave_hash, tentativas, bloqueado_ate, updated_at)
     values ($1, 1, null, now())
     on conflict (chave_hash) do update
       set tentativas = case
         when public.tentativas_login.updated_at < now() - ($2 || ' minutes')::interval then 1
         else public.tentativas_login.tentativas + 1
       end,
       bloqueado_ate = case
         when (
           case
             when public.tentativas_login.updated_at < now() - ($2 || ' minutes')::interval then 1
             else public.tentativas_login.tentativas + 1
           end
         ) >= $3 then now() + ($2 || ' minutes')::interval
         else null
       end,
       updated_at = now()`,
    [chave, String(JANELA_BLOQUEIO_MINUTOS), MAX_TENTATIVAS_LOGIN],
  );
}

async function limparFalhasLogin(pool: Pool, chave: string): Promise<void> {
  await pool.query('delete from public.tentativas_login where chave_hash = $1', [chave]);
}

async function garantirAdminInicialSeVazio(
  pool: Pool,
  emailInformado: string,
  senhaInformada: string,
): Promise<{ id: string; nome: string; papel: Papel; ativo: boolean; senha_hash: string | null } | null> {
  const adminEmailEnv = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const adminSenhaEnv = process.env.ADMIN_PASSWORD ?? '';
  if (!adminEmailEnv || !adminSenhaEnv) return null;
  if (
    !compararSegredoSeguro(emailInformado, adminEmailEnv) ||
    !compararSegredoSeguro(senhaInformada, adminSenhaEnv)
  ) {
    return null;
  }

  const countRes = await pool.query<{ total: string }>(
    `select count(*)::text as total from public.usuarios where papel = 'admin'`,
  );
  if (Number(countRes.rows[0]?.total ?? '0') > 0) return null;

  const senhaHash = gerarHashSenha(adminSenhaEnv);
  const ins = await pool.query<{
    id: string;
    nome: string;
    papel: Papel;
    ativo: boolean;
    senha_hash: string | null;
  }>(
    `insert into public.usuarios (nome, email, papel, senha_hash, ativo)
     values ('Rafael Vidal', $1, 'admin', $2, true)
     on conflict (email) do update set senha_hash = coalesce(public.usuarios.senha_hash, excluded.senha_hash)
     returning id, nome, papel, ativo, senha_hash`,
    [adminEmailEnv, senhaHash],
  );
  return ins.rows[0] ?? null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pool = getPool();

  try {
    if (req.method === 'GET') {
      const sessao = await obterSessaoAtiva(req, pool);
      if (!sessao) {
        if (req.headers.cookie?.includes('homologa_ew_session=')) {
          limparCookieSessao(res);
        }
        return res.status(200).json({ sessao: null });
      }
      return res.status(200).json({
        sessao: {
          perfil: {
            id: sessao.sub,
            papel: sessao.papel,
            nome: sessao.nome,
            acessoAntigo: Boolean(sessao.acessoAntigo),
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
      token?: string;
    };

    if (body.action === 'sair') {
      limparCookieSessao(res);
      return res.status(200).json({ ok: true });
    }

    // ------------------------------------------------------------------------
    // Transição: login legado por senha única do engenheiro
    // ------------------------------------------------------------------------
    if (body.action === 'engenheiro') {
      const chave = chaveRateLimit(req, 'engenheiro-legado');
      if (!(await verificarRateLimit(pool, chave))) {
        return res.status(429).json({
          error: 'Muitas tentativas. Aguarde 15 minutos e tente novamente.',
        });
      }

      const senhaEsperada = process.env.ENGENHEIRO_PASSWORD;
      const senhaInformada = typeof body.senha === 'string' ? body.senha : '';

      if (!senhaEsperada || !senhaInformada || !compararSegredoSeguro(senhaInformada, senhaEsperada)) {
        await registrarFalhaLogin(pool, chave);
        return res.status(401).json({ error: 'Senha incorreta. Tente de novo.' });
      }

      await limparFalhasLogin(pool, chave);
      const perfil = {
        id: 'engenheiro-celesc',
        papel: 'engenheiro' as const,
        nome: 'Engenheiro (acesso antigo)',
        acessoAntigo: true,
      };
      const token = criarTokenSessao({
        sub: perfil.id,
        papel: perfil.papel,
        nome: perfil.nome,
        acessoAntigo: true,
      });
      definirCookieSessao(res, token);
      return res.status(200).json({ sessao: { perfil } });
    }

    // ------------------------------------------------------------------------
    // Login individual (admin ou engenheiro por e-mail + senha)
    // ------------------------------------------------------------------------
    if (body.action === 'login' || body.action === 'admin') {
      const emailInformado = (typeof body.email === 'string' ? body.email : '').trim().toLowerCase();
      const senhaInformada = typeof body.senha === 'string' ? body.senha : '';
      const chave = chaveRateLimit(req, 'login', emailInformado);

      if (!(await verificarRateLimit(pool, chave))) {
        return res.status(429).json({
          error: 'Muitas tentativas. Aguarde 15 minutos e tente novamente.',
        });
      }

      if (!emailInformado || !senhaInformada) {
        await registrarFalhaLogin(pool, chave);
        return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
      }

      const userRes = await pool.query<{
        id: string;
        nome: string;
        papel: Papel;
        ativo: boolean;
        senha_hash: string | null;
      }>(
        `select id, nome, papel, ativo, senha_hash
         from public.usuarios
         where lower(email) = $1`,
        [emailInformado],
      );

      let usuario = userRes.rows[0] ?? null;
      if (!usuario && body.action === 'admin') {
        usuario = await garantirAdminInicialSeVazio(pool, emailInformado, senhaInformada);
      }

      const senhaOk =
        usuario && usuario.ativo && verificarHashSenha(senhaInformada, usuario.senha_hash);

      if (!usuario || !senhaOk) {
        await registrarFalhaLogin(pool, chave);
        return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
      }

      if (body.action === 'admin' && usuario.papel !== 'admin') {
        await registrarFalhaLogin(pool, chave);
        return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
      }

      await limparFalhasLogin(pool, chave);
      const perfil = {
        id: usuario.id,
        papel: usuario.papel,
        nome: usuario.nome,
        acessoAntigo: false,
      };
      const token = criarTokenSessao({
        sub: perfil.id,
        papel: perfil.papel,
        nome: perfil.nome,
      });
      definirCookieSessao(res, token);
      return res.status(200).json({ sessao: { perfil } });
    }

    // ------------------------------------------------------------------------
    // Validar link de uso único (primeiro acesso / redefinição de senha)
    // ------------------------------------------------------------------------
    if (body.action === 'validar_token') {
      const tokenBruto = typeof body.token === 'string' ? body.token.trim() : '';
      if (!tokenBruto) {
        return res.status(400).json({ error: 'Link inválido ou expirado.' });
      }
      const tokenH = hashToken(tokenBruto);
      const { rows } = await pool.query<{
        nome: string;
        tipo: string;
        papel: Papel;
        ativo: boolean;
      }>(
        `select u.nome, t.tipo, u.papel, u.ativo
         from public.tokens_acesso t
         join public.usuarios u on u.id = t.usuario_id
         where t.token_hash = $1
           and t.usado_em is null
           and t.expira_em > now()`,
        [tokenH],
      );
      const reg = rows[0];
      if (!reg || !reg.ativo) {
        return res.status(400).json({ error: 'Link inválido, já utilizado ou expirado.' });
      }
      return res.status(200).json({
        valido: true,
        nome: reg.nome,
        tipo: reg.tipo,
        papel: reg.papel,
      });
    }

    // ------------------------------------------------------------------------
    // Definir senha usando link de uso único
    // ------------------------------------------------------------------------
    if (body.action === 'definir_senha') {
      const tokenBruto = typeof body.token === 'string' ? body.token.trim() : '';
      const novaSenha = typeof body.senha === 'string' ? body.senha : '';

      if (!tokenBruto) {
        return res.status(400).json({ error: 'Link inválido ou expirado.' });
      }
      if (novaSenha.length < 8) {
        return res.status(400).json({ error: 'A senha deve ter pelo menos 8 caracteres.' });
      }

      const tokenH = hashToken(tokenBruto);
      const client = await pool.connect();
      try {
        await client.query('begin');
        const tokRes = await client.query<{ usuario_id: string }>(
          `update public.tokens_acesso
           set usado_em = now()
           where token_hash = $1
             and usado_em is null
             and expira_em > now()
           returning usuario_id`,
          [tokenH],
        );
        const usuarioId = tokRes.rows[0]?.usuario_id;
        if (!usuarioId) {
          await client.query('rollback');
          return res.status(400).json({ error: 'Link inválido, já utilizado ou expirado.' });
        }

        const senhaHash = gerarHashSenha(novaSenha);
        const userUpd = await client.query<{
          id: string;
          nome: string;
          papel: Papel;
          ativo: boolean;
        }>(
          `update public.usuarios
           set senha_hash = $1
           where id = $2 and ativo = true
           returning id, nome, papel, ativo`,
          [senhaHash, usuarioId],
        );
        const usuario = userUpd.rows[0];
        if (!usuario) {
          await client.query('rollback');
          return res.status(403).json({ error: 'Usuário inativo.' });
        }

        await client.query('commit');

        const perfil = {
          id: usuario.id,
          papel: usuario.papel,
          nome: usuario.nome,
          acessoAntigo: false,
        };
        const tokenSessao = criarTokenSessao({
          sub: perfil.id,
          papel: perfil.papel,
          nome: perfil.nome,
        });
        definirCookieSessao(res, tokenSessao);
        return res.status(200).json({ sessao: { perfil } });
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    }

    return res.status(400).json({ error: 'Ação inválida.' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno de autenticação.',
    });
  }
}
