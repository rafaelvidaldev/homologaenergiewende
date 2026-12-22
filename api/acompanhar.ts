import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  chaveRateLimit,
  gerarTokenAleatorio,
  hashToken,
  obterSessaoAtiva,
} from './_lib/auth.js';
import { getPool } from './_lib/db.js';
import { montarRespostaPublicaCliente } from '../src/domain/linkCliente.js';
import type { StatusHomologacao, TipoPessoa } from '../src/domain/types.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_REQ_POR_MINUTO = 30;
const MSG_LINK_INVALIDO = 'Link indisponível ou expirado.';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pool = getPool();

  try {
    // ------------------------------------------------------------------------
    // Rota pública: GET /api/acompanhar?token=...
    // ------------------------------------------------------------------------
    if (req.method === 'GET' && typeof req.query.token === 'string') {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Referrer-Policy', 'no-referrer');

      // Rate limit distribuído no Postgres entre instâncias
      const rlChave = chaveRateLimit(req, 'public-link');
      const rlRes = await pool.query<{ contagem: number }>(
        `insert into public.rate_limit_publico (chave_hash, contagem, janela_ate)
         values ($1, 1, now() + interval '1 minute')
         on conflict (chave_hash) do update
           set contagem = case
             when public.rate_limit_publico.janela_ate <= now() then 1
             else public.rate_limit_publico.contagem + 1
           end,
           janela_ate = case
             when public.rate_limit_publico.janela_ate <= now() then now() + interval '1 minute'
             else public.rate_limit_publico.janela_ate
           end
         returning contagem`,
        [rlChave],
      );
      if ((rlRes.rows[0]?.contagem ?? 0) > MAX_REQ_POR_MINUTO) {
        return res.status(429).json({ error: 'Muitas consultas. Aguarde um minuto.' });
      }

      const tokenBruto = req.query.token.trim();
      if (!tokenBruto) {
        return res.status(404).json({ error: MSG_LINK_INVALIDO });
      }

      const tokenH = hashToken(tokenBruto);
      const { rows } = await pool.query<{
        projeto_id: string;
        ativo: boolean;
        expira_em: string;
        mensagem_cliente: string | null;
        mensagem_liberada: boolean;
        status: StatusHomologacao;
        status_antes_pendencia: StatusHomologacao | null;
        tipo_pessoa: TipoPessoa;
        nome: string;
        cidade: string;
        potencia_kwp: number;
      }>(
        `select
           l.projeto_id,
           l.ativo,
           l.expira_em,
           l.mensagem_cliente,
           l.mensagem_liberada,
           p.status,
           p.status_antes_pendencia,
           p.tipo_pessoa,
           p.nome,
           p.cidade,
           coalesce((
             select round(sum(
               case
                 when pi.snapshot->>'tipo' = 'modulo' and pi.quantidade > 0
                 then pi.quantidade * coalesce((pi.snapshot->>'potencia_wp')::numeric, 0)
                 else 0
               end
             ) / 1000.0, 2)
             from public.projeto_itens pi
             where pi.projeto_id = p.id
           ), 0)::float8 as potencia_kwp
         from public.projeto_links_publicos l
         join public.projetos p on p.id = l.projeto_id
         where l.token_hash = $1`,
        [tokenH],
      );

      const reg = rows[0];
      if (
        !reg ||
        !reg.ativo ||
        new Date(reg.expira_em).getTime() <= Date.now() ||
        reg.status === 'rascunho'
      ) {
        return res.status(404).json({ error: MSG_LINK_INVALIDO });
      }

      const histRes = await pool.query<{ status_novo: StatusHomologacao; created_at: string }>(
        `select status_novo, created_at
         from public.projeto_historico
         where projeto_id = $1 and status_novo <> 'pendencia' and status_novo <> 'rascunho'
         order by created_at desc
         limit 1`,
        [reg.projeto_id],
      );
      const ultimoHist = histRes.rows[0] ?? null;

      const resposta = montarRespostaPublicaCliente({
        status: reg.status,
        statusAntesPendencia: reg.status_antes_pendencia,
        ultimoStatusHistorico: ultimoHist?.status_novo ?? null,
        tipoPessoa: reg.tipo_pessoa,
        nome: reg.nome,
        cidade: reg.cidade,
        potenciaModulosKwp: reg.potencia_kwp,
        dataUltimaMudanca: ultimoHist?.created_at ?? null,
        mensagemCliente: reg.mensagem_cliente,
        mensagemLiberada: reg.mensagem_liberada,
      });

      return res.status(200).json(resposta);
    }

    // ------------------------------------------------------------------------
    // Gestão do link pelo admin
    // ------------------------------------------------------------------------
    const sessao = await obterSessaoAtiva(req, pool);
    if (!sessao) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }
    if (sessao.papel !== 'admin') {
      return res.status(403).json({ error: 'Apenas administradores podem gerenciar o link público.' });
    }

    if (req.method === 'GET') {
      const projetoId = typeof req.query.projetoId === 'string' ? req.query.projetoId : '';
      if (!UUID_REGEX.test(projetoId)) {
        return res.status(400).json({ error: 'Projeto inválido.' });
      }
      const { rows } = await pool.query(
        `select ativo, expira_em, mensagem_cliente, mensagem_liberada, updated_at
         from public.projeto_links_publicos
         where projeto_id = $1`,
        [projetoId],
      );
      return res.status(200).json(rows[0] ?? null);
    }

    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = String(body.action ?? '');
      const projetoId = String(body.projetoId ?? '');
      if (!UUID_REGEX.test(projetoId)) {
        return res.status(400).json({ error: 'Projeto inválido.' });
      }

      const projCheck = await pool.query<{ status: string }>(
        'select status from public.projetos where id = $1',
        [projetoId],
      );
      if (!projCheck.rows[0]) {
        return res.status(404).json({ error: 'Projeto não encontrado.' });
      }
      if (projCheck.rows[0].status === 'rascunho') {
        return res.status(400).json({ error: 'Rascunho não pode gerar link público.' });
      }

      if (action === 'gerar') {
        const validadeDias = Math.max(1, Math.min(730, Number(body.validadeDias ?? 180) || 180));
        const tokenBruto = gerarTokenAleatorio(); // 32 bytes base64url
        const tokenH = hashToken(tokenBruto);

        const upd = await pool.query(
          `insert into public.projeto_links_publicos (
            projeto_id, token_hash, ativo, expira_em
          ) values ($1, $2, true, now() + ($3 || ' days')::interval)
          on conflict (projeto_id) do update
            set token_hash = excluded.token_hash,
                ativo = true,
                expira_em = excluded.expira_em
          returning ativo, expira_em, mensagem_cliente, mensagem_liberada`,
          [projetoId, tokenH, String(validadeDias)],
        );

        return res.status(201).json({
          link: upd.rows[0],
          token: tokenBruto,
        });
      }

      if (action === 'desativar') {
        await pool.query(
          `update public.projeto_links_publicos set ativo = false where projeto_id = $1`,
          [projetoId],
        );
        return res.status(200).json({ ok: true });
      }

      if (action === 'salvar_mensagem') {
        const mensagem = body.mensagem ? String(body.mensagem).trim() : null;
        const liberada = Boolean(body.liberada);
        const tokenPlaceholder = hashToken(crypto.randomUUID());

        const upd = await pool.query(
          `insert into public.projeto_links_publicos (
            projeto_id, token_hash, ativo, expira_em, mensagem_cliente, mensagem_liberada
          ) values ($1, $2, false, now() + interval '180 days', $3, $4)
          on conflict (projeto_id) do update
            set mensagem_cliente = excluded.mensagem_cliente,
                mensagem_liberada = excluded.mensagem_liberada
          returning ativo, expira_em, mensagem_cliente, mensagem_liberada`,
          [projetoId, tokenPlaceholder, mensagem, liberada],
        );
        return res.status(200).json(upd.rows[0]);
      }

      return res.status(400).json({ error: 'Ação inválida.' });
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno ao processar link do cliente.',
    });
  }
}
