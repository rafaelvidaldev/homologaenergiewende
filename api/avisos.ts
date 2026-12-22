import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  gerarTokenAleatorio,
  hashToken,
  obterSessaoAtiva,
} from './_lib/auth.js';
import {
  enviarEmailViaResend,
  gerarLembretesPrazoDiarios,
  processarFilaEmails,
} from './_lib/avisos.js';
import { getPool } from './_lib/db.js';

const TIPOS_PREFERENCIA = [
  'projeto_enviado',
  'projeto_editado',
  'status_alterado',
  'anexo_engenharia',
  'pendencia_movimentada',
  'prazo_alerta',
] as const;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pool = getPool();

  try {
    // ------------------------------------------------------------------------
    // Cron / processamento de fila (protegido por CRON_SECRET ou admin)
    // ------------------------------------------------------------------------
    if (req.query.cron === '1' || req.body?.action === 'processar_fila') {
      const authHeader = req.headers.authorization ?? '';
      const cronSecret = process.env.CRON_SECRET?.trim();
      const cronValido = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
      const sessao = cronValido ? null : await obterSessaoAtiva(req, pool);

      if (!cronValido && sessao?.papel !== 'admin') {
        return res.status(401).json({ error: 'Não autorizado para processar fila.' });
      }

      const lembretes = await gerarLembretesPrazoDiarios(pool);
      const fila = await processarFilaEmails(pool);
      return res.status(200).json({ ok: true, lembretes, ...fila });
    }

    // ------------------------------------------------------------------------
    // Esqueci minha senha (público — sempre responde genérico)
    // ------------------------------------------------------------------------
    if (req.method === 'POST' && req.body?.action === 'esqueci_senha') {
      const email = String(req.body.email ?? '').trim().toLowerCase();
      if (email) {
        const userRes = await pool.query<{ id: string; nome: string; email: string; ativo: boolean }>(
          'select id, nome, email, ativo from public.usuarios where lower(email) = $1',
          [email],
        );
        const usuario = userRes.rows[0];
        if (usuario && usuario.ativo) {
          const tokenBruto = gerarTokenAleatorio();
          const tokenH = hashToken(tokenBruto);
          await pool.query(
            `update public.tokens_acesso set usado_em = now()
             where usuario_id = $1 and usado_em is null`,
            [usuario.id],
          );
          await pool.query(
            `insert into public.tokens_acesso (usuario_id, token_hash, tipo, expira_em)
             values ($1, $2, 'redefinicao', now() + interval '2 hours')`,
            [usuario.id, tokenH],
          );
          await enviarEmailViaResend({
            para: usuario.email,
            assunto: 'Redefinição de senha — Homologa EnergieWende',
            resumoSeguro: `Olá, ${usuario.nome}. Recebemos uma solicitação para redefinir sua senha de acesso. O link abaixo é de uso único e vale por 2 horas.`,
            acaoLabel: 'Definir nova senha',
            urlDestino: `/definir-senha?token=${encodeURIComponent(tokenBruto)}`,
          });
        }
      }
      return res.status(200).json({
        ok: true,
        mensagem: 'Se o e-mail estiver ativo no sistema, enviaremos as instruções de acesso.',
      });
    }

    const sessao = await obterSessaoAtiva(req, pool);
    if (!sessao) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }

    const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      sessao.sub,
    );

    if (req.method === 'GET') {
      const [notifRes, prefRes, falhasRes] = await Promise.all([
        ehUuid
          ? pool.query(
              `select id, projeto_id, tipo, titulo, mensagem, lida_em, created_at
               from public.notificacoes
               where usuario_id = $1
               order by created_at desc
               limit 40`,
              [sessao.sub],
            )
          : Promise.resolve({ rows: [] }),
        ehUuid
          ? pool.query(
              `select tipo, enviar_email from public.preferencias_aviso where usuario_id = $1`,
              [sessao.sub],
            )
          : Promise.resolve({ rows: [] }),
        sessao.papel === 'admin'
          ? pool.query(
              `select id, destinatario_email, tipo, assunto, tentativas, ultimo_erro, created_at
               from public.fila_emails
               where status = 'falha_definitiva'
               order by created_at desc
               limit 30`,
            )
          : Promise.resolve({ rows: [] }),
      ]);

      const mapaPref = new Map<string, boolean>();
      for (const r of prefRes.rows as { tipo: string; enviar_email: boolean }[]) {
        mapaPref.set(r.tipo, r.enviar_email);
      }

      return res.status(200).json({
        notificacoes: notifRes.rows,
        preferencias: TIPOS_PREFERENCIA.map((tipo) => ({
          tipo,
          enviar_email: mapaPref.get(tipo) ?? true,
        })),
        ...(sessao.papel === 'admin' ? { falhasDefinitivas: falhasRes.rows } : {}),
      });
    }

    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = String(body.action ?? '');

      if (action === 'marcar_lidas') {
        if (!ehUuid) return res.status(200).json({ ok: true });
        const notificacaoId = typeof body.notificacaoId === 'string' ? body.notificacaoId : null;
        if (notificacaoId) {
          await pool.query(
            `update public.notificacoes set lida_em = now() where id = $1 and usuario_id = $2`,
            [notificacaoId, sessao.sub],
          );
        } else {
          await pool.query(
            `update public.notificacoes set lida_em = now() where usuario_id = $1 and lida_em is null`,
            [sessao.sub],
          );
        }
        return res.status(200).json({ ok: true });
      }

      if (action === 'salvar_preferencias') {
        if (!ehUuid) {
          return res.status(400).json({ error: 'Conta antiga não possui preferências individuais.' });
        }
        const prefs = Array.isArray(body.preferencias)
          ? (body.preferencias as { tipo: string; enviar_email: boolean }[])
          : [];
        for (const p of prefs) {
          if (!TIPOS_PREFERENCIA.includes(p.tipo as (typeof TIPOS_PREFERENCIA)[number])) continue;
          await pool.query(
            `insert into public.preferencias_aviso (usuario_id, tipo, enviar_email, updated_at)
             values ($1, $2, $3, now())
             on conflict (usuario_id, tipo) do update
               set enviar_email = excluded.enviar_email, updated_at = now()`,
            [sessao.sub, p.tipo, Boolean(p.enviar_email)],
          );
        }
        return res.status(200).json({ ok: true });
      }

      return res.status(400).json({ error: 'Ação inválida.' });
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno ao processar avisos.',
    });
  }
}
