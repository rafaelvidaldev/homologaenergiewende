import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  gerarTokenAleatorio,
  hashToken,
  obterSessaoAtiva,
  type Papel,
} from './_lib/auth.js';
import { getPool } from './_lib/db.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_TTL_HORAS = 48;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pool = getPool();
  const sessao = await obterSessaoAtiva(req, pool);
  if (!sessao) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }
  if (sessao.papel !== 'admin') {
    return res.status(403).json({ error: 'Acesso restrito a administradores.' });
  }

  try {
    if (req.method === 'GET') {
      const { rows } = await pool.query(
        `select
           id,
           nome,
           email,
           papel,
           ativo,
           (senha_hash is not null) as tem_senha,
           created_at,
           updated_at
         from public.usuarios
         order by ativo desc, papel asc, nome asc`,
      );
      return res.status(200).json(rows);
    }

    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = String(body.action ?? '');

      if (action === 'criar') {
        const nome = String(body.nome ?? '').trim();
        const email = String(body.email ?? '').trim().toLowerCase();
        const papel = body.papel === 'admin' ? ('admin' as Papel) : ('engenheiro' as Papel);

        if (!nome || !EMAIL_REGEX.test(email)) {
          return res.status(400).json({ error: 'Informe nome e um e-mail válido.' });
        }

        const client = await pool.connect();
        try {
          await client.query('begin');
          const existente = await client.query(
            'select id from public.usuarios where lower(email) = $1',
            [email],
          );
          if (existente.rows[0]) {
            await client.query('rollback');
            return res.status(409).json({ error: 'Já existe um usuário com este e-mail.' });
          }

          const ins = await client.query<{
            id: string;
            nome: string;
            email: string;
            papel: Papel;
            ativo: boolean;
            created_at: string;
            updated_at: string;
          }>(
            `insert into public.usuarios (nome, email, papel, ativo)
             values ($1, $2, $3, true)
             returning id, nome, email, papel, ativo, created_at, updated_at`,
            [nome, email, papel],
          );
          const usuario = ins.rows[0];
          if (!usuario) {
            throw new Error('Falha ao criar usuário.');
          }

          const tokenBruto = gerarTokenAleatorio();
          const tokenH = hashToken(tokenBruto);
          await client.query(
            `insert into public.tokens_acesso (usuario_id, token_hash, tipo, expira_em)
             values ($1, $2, 'primeiro_acesso', now() + ($3 || ' hours')::interval)`,
            [usuario.id, tokenH, String(TOKEN_TTL_HORAS)],
          );

          await client.query('commit');
          return res.status(201).json({
            usuario: { ...usuario, tem_senha: false },
            tokenAcesso: tokenBruto,
            validadeHoras: TOKEN_TTL_HORAS,
          });
        } catch (err) {
          await client.query('rollback');
          throw err;
        } finally {
          client.release();
        }
      }

      if (action === 'gerar_link') {
        const usuarioId = String(body.usuarioId ?? '');
        if (!UUID_REGEX.test(usuarioId)) {
          return res.status(400).json({ error: 'Usuário inválido.' });
        }

        const client = await pool.connect();
        try {
          await client.query('begin');
          const userRes = await client.query<{ id: string; ativo: boolean }>(
            'select id, ativo from public.usuarios where id = $1',
            [usuarioId],
          );
          if (!userRes.rows[0]) {
            await client.query('rollback');
            return res.status(404).json({ error: 'Usuário não encontrado.' });
          }
          if (!userRes.rows[0].ativo) {
            await client.query('rollback');
            return res.status(400).json({ error: 'Reative o usuário antes de gerar novo link.' });
          }

          await client.query(
            `update public.tokens_acesso set usado_em = now()
             where usuario_id = $1 and usado_em is null`,
            [usuarioId],
          );

          const tokenBruto = gerarTokenAleatorio();
          const tokenH = hashToken(tokenBruto);
          await client.query(
            `insert into public.tokens_acesso (usuario_id, token_hash, tipo, expira_em)
             values ($1, $2, 'redefinicao', now() + ($3 || ' hours')::interval)`,
            [usuarioId, tokenH, String(TOKEN_TTL_HORAS)],
          );

          await client.query('commit');
          return res.status(201).json({
            tokenAcesso: tokenBruto,
            validadeHoras: TOKEN_TTL_HORAS,
          });
        } catch (err) {
          await client.query('rollback');
          throw err;
        } finally {
          client.release();
        }
      }

      if (action === 'alternar_ativo') {
        const usuarioId = String(body.usuarioId ?? '');
        const ativo = Boolean(body.ativo);
        if (!UUID_REGEX.test(usuarioId)) {
          return res.status(400).json({ error: 'Usuário inválido.' });
        }

        if (!ativo && usuarioId === sessao.sub) {
          return res.status(400).json({ error: 'Você não pode desativar o seu próprio usuário.' });
        }

        const client = await pool.connect();
        try {
          await client.query('begin');
          const alvoRes = await client.query<{ id: string; papel: Papel; ativo: boolean }>(
            'select id, papel, ativo from public.usuarios where id = $1 for update',
            [usuarioId],
          );
          const alvo = alvoRes.rows[0];
          if (!alvo) {
            await client.query('rollback');
            return res.status(404).json({ error: 'Usuário não encontrado.' });
          }

          if (!ativo && alvo.papel === 'admin' && alvo.ativo) {
            const adminsAtivos = await client.query<{ total: string }>(
              `select count(*)::text as total
               from public.usuarios
               where papel = 'admin' and ativo = true and id <> $1`,
              [usuarioId],
            );
            if (Number(adminsAtivos.rows[0]?.total ?? '0') === 0) {
              await client.query('rollback');
              return res.status(400).json({
                error: 'Não é possível desativar o último administrador ativo.',
              });
            }
          }

          const upd = await client.query(
            `update public.usuarios
             set ativo = $1
             where id = $2
             returning id, nome, email, papel, ativo, (senha_hash is not null) as tem_senha, created_at, updated_at`,
            [ativo, usuarioId],
          );
          await client.query('commit');
          return res.status(200).json(upd.rows[0]);
        } catch (err) {
          await client.query('rollback');
          throw err;
        } finally {
          client.release();
        }
      }

      return res.status(400).json({ error: 'Ação inválida.' });
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno ao gerenciar usuários.',
    });
  }
}
