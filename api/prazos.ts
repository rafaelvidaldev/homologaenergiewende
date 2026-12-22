import type { VercelRequest, VercelResponse } from '@vercel/node';
import { obterSessaoAtiva } from './_lib/auth.js';
import { getPool } from './_lib/db.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pool = getPool();
  const sessao = await obterSessaoAtiva(req, pool);
  if (!sessao) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }

  try {
    if (req.method === 'GET') {
      const [configRes, geralRes, feriadosRes] = await Promise.all([
        pool.query(
          `select status, dias, tipo_contagem, responsavel_padrao, updated_at
           from public.config_prazos
           order by array_position(array['enviado','em_analise','pendencia','protocolado','aprovado','vistoria']::public.status_homologacao[], status)`,
        ),
        pool.query(
          `select antecedencia_alerta_dias from public.config_geral_prazos where id = 1`,
        ),
        pool.query(`select data::text as data, descricao from public.feriados order by data asc`),
      ]);

      return res.status(200).json({
        etapas: configRes.rows,
        antecedenciaAlertaDias: geralRes.rows[0]?.antecedencia_alerta_dias ?? 2,
        feriados: feriadosRes.rows,
      });
    }

    if (sessao.papel !== 'admin') {
      return res.status(403).json({ error: 'Apenas administradores podem configurar prazos.' });
    }

    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = String(body.action ?? '');

      if (action === 'salvar_config') {
        const etapas = Array.isArray(body.etapas)
          ? (body.etapas as {
              status: string;
              dias: number | null;
              tipo_contagem: 'uteis' | 'corridos';
              responsavel_padrao: string | null;
            }[])
          : [];
        const antecedencia = Number(body.antecedenciaAlertaDias ?? 2);
        if (!Number.isInteger(antecedencia) || antecedencia < 0 || antecedencia > 30) {
          return res.status(400).json({ error: 'Antecedência do alerta deve ser entre 0 e 30 dias.' });
        }

        const client = await pool.connect();
        try {
          await client.query('begin');
          await client.query(
            `update public.config_geral_prazos
             set antecedencia_alerta_dias = $1, updated_at = now()
             where id = 1`,
            [antecedencia],
          );

          for (const et of etapas) {
            const dias = et.dias != null && Number(et.dias) > 0 ? Math.trunc(Number(et.dias)) : null;
            const tipoContagem = et.tipo_contagem === 'corridos' ? 'corridos' : 'uteis';
            const resp = et.responsavel_padrao?.trim() || null;
            await client.query(
              `update public.config_prazos
               set dias = $1, tipo_contagem = $2, responsavel_padrao = $3, updated_at = now()
               where status = $4::public.status_homologacao`,
              [dias, tipoContagem, resp, et.status],
            );
          }

          await client.query('commit');
          return res.status(200).json({ ok: true });
        } catch (err) {
          await client.query('rollback');
          throw err;
        } finally {
          client.release();
        }
      }

      if (action === 'adicionar_feriado') {
        const data = String(body.data ?? '').slice(0, 10);
        const descricao = String(body.descricao ?? '').trim();
        if (!DATA_ISO_REGEX.test(data) || !descricao) {
          return res.status(400).json({ error: 'Informe data válida e descrição do feriado.' });
        }
        await pool.query(
          `insert into public.feriados (data, descricao)
           values ($1::date, $2)
           on conflict (data) do update set descricao = excluded.descricao`,
          [data, descricao],
        );
        return res.status(201).json({ ok: true });
      }

      if (action === 'remover_feriado') {
        const data = String(body.data ?? '').slice(0, 10);
        if (!DATA_ISO_REGEX.test(data)) {
          return res.status(400).json({ error: 'Data inválida.' });
        }
        await pool.query('delete from public.feriados where data = $1::date', [data]);
        return res.status(200).json({ ok: true });
      }

      if (action === 'ajustar_projeto') {
        const projetoId = String(body.projetoId ?? '');
        const novaData = body.novaData ? String(body.novaData).slice(0, 10) : null;
        const responsavel = body.responsavel != null ? String(body.responsavel).trim() || null : undefined;
        const motivo = String(body.motivo ?? '').trim();

        if (!UUID_REGEX.test(projetoId)) {
          return res.status(400).json({ error: 'Projeto inválido.' });
        }
        if (novaData && !DATA_ISO_REGEX.test(novaData)) {
          return res.status(400).json({ error: 'Data de prazo inválida.' });
        }
        if (!motivo) {
          return res.status(400).json({ error: 'Informe o motivo do ajuste de prazo.' });
        }

        const client = await pool.connect();
        try {
          await client.query('begin');
          const projRes = await client.query<{ status: string }>(
            'select status from public.projetos where id = $1 for update',
            [projetoId],
          );
          const proj = projRes.rows[0];
          if (!proj) {
            await client.query('rollback');
            return res.status(404).json({ error: 'Projeto não encontrado.' });
          }

          const etapaRes = await client.query<{
            id: string;
            responsavel: string | null;
            prazo_em: string | null;
          }>(
            `select id, responsavel, prazo_em
             from public.projeto_etapas_prazo
             where projeto_id = $1 and concluido_em is null and pausado_em is null
             order by created_at desc
             limit 1`,
            [projetoId],
          );
          const prazoIso = novaData ? `${novaData}T23:59:59-03:00` : null;

          if (etapaRes.rows[0]) {
            const atual = etapaRes.rows[0];
            await client.query(
              `update public.projeto_etapas_prazo
               set prazo_em = $1,
                   responsavel = coalesce($2, responsavel),
                   motivo_ajuste = $3
               where id = $4`,
              [prazoIso, responsavel ?? null, motivo, atual.id],
            );
          } else {
            await client.query(
              `insert into public.projeto_etapas_prazo (
                projeto_id, status, responsavel, inicio_em, prazo_em, motivo_ajuste
              ) values ($1, $2::public.status_homologacao, $3, now(), $4, $5)`,
              [projetoId, proj.status, responsavel ?? null, prazoIso, motivo],
            );
          }

          const detalheMsg = `Ajuste de prazo${novaData ? ` para ${novaData.split('-').reverse().join('/')}` : ''}${responsavel ? ` (Com: ${responsavel})` : ''}: ${motivo}`;
          await client.query(
            `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
             values ($1, $2::public.status_homologacao, $2::public.status_homologacao, $3, 'admin', $4)`,
            [projetoId, proj.status, detalheMsg, sessao.nome],
          );

          await client.query('commit');
          return res.status(200).json({ ok: true });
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
      error: err instanceof Error ? err.message : 'Erro interno ao processar prazos.',
    });
  }
}
