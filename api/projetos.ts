import type { VercelRequest, VercelResponse } from '@vercel/node';
import { obterSessaoRequest } from './_lib/auth.js';
import { getPool } from './_lib/db.js';

interface ItemInput {
  equipamento_id: string;
  quantidade: number;
  snapshot: Record<string, unknown>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS_VALIDOS = new Set([
  'rascunho',
  'enviado',
  'em_analise',
  'pendencia',
  'protocolado',
  'aprovado',
  'vistoria',
  'ligado',
  'cancelado',
]);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const sessao = obterSessaoRequest(req);
  if (!sessao) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }

  const pool = getPool();
  const id = typeof req.query.id === 'string' ? req.query.id : '';

  if (id && !UUID_REGEX.test(id)) {
    return res.status(400).json({ error: 'Identificador de projeto inválido.' });
  }

  try {
    // ------------------------------------------------------------------------
    // GET: detalhe por ?id=... ou listagem otimizada (agregação no Postgres)
    // ------------------------------------------------------------------------
    if (req.method === 'GET') {
      if (id) {
        const projRes = await pool.query('select * from public.projetos where id = $1', [id]);
        const projeto = projRes.rows[0];
        if (!projeto) {
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }
        if (sessao.papel === 'engenheiro' && projeto.status === 'rascunho') {
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }

        const [itensRes, anexosRes, histRes] = await Promise.all([
          pool.query(
            'select id, projeto_id, equipamento_id, quantidade, snapshot, created_at from public.projeto_itens where projeto_id = $1 order by created_at asc',
            [id],
          ),
          pool.query(
            'select id, projeto_id, categoria, nome_original, path, tamanho_bytes, mime_type, enviado_por_papel, created_at from public.projeto_anexos where projeto_id = $1 order by created_at desc',
            [id],
          ),
          pool.query(
            'select id, projeto_id, status_anterior, status_novo, comentario, autor_papel, created_at from public.projeto_historico where projeto_id = $1 order by created_at desc',
            [id],
          ),
        ]);

        return res.status(200).json({
          projeto,
          itens: itensRes.rows,
          anexos: anexosRes.rows,
          historico: histRes.rows,
        });
      }

      const escopo = typeof req.query.escopo === 'string' ? req.query.escopo : 'admin';
      const somenteNaoRascunho = sessao.papel === 'engenheiro' || escopo === 'painel';

      // Otimização de egress (neon-postgres): seleciona apenas colunas da lista
      // e agrega kWp dos módulos direto no Postgres sem trafegar JSONB pela rede.
      const { rows } = await pool.query(
        `select
           p.id,
           p.codigo,
           p.status,
           p.tipo_pessoa,
           p.nome,
           p.documento,
           p.numero_uc,
           p.cidade,
           p.uf,
           p.enviado_em,
           p.visto_engenheiro_em,
           p.atualizado_engenheiro_em,
           p.visto_admin_em,
           p.created_at,
           p.updated_at,
           coalesce(
             round(
               sum(
                 case
                   when pi.snapshot->>'tipo' = 'modulo' and pi.quantidade > 0
                   then pi.quantidade * coalesce((pi.snapshot->>'potencia_wp')::numeric, 0)
                   else 0
                 end
               ) / 1000.0,
               4
             ),
             0
           )::float8 as "potenciaModulosKwp"
         from public.projetos p
         left join public.projeto_itens pi on pi.projeto_id = p.id
         ${somenteNaoRascunho ? "where p.status <> 'rascunho'" : ''}
         group by p.id
         order by ${
           somenteNaoRascunho
             ? 'p.enviado_em desc nulls last, p.created_at desc'
             : 'p.updated_at desc'
         }`,
      );

      return res.status(200).json(rows);
    }

    // ------------------------------------------------------------------------
    // POST: criar projeto (apenas admin)
    // ------------------------------------------------------------------------
    if (req.method === 'POST') {
      if (sessao.papel !== 'admin') {
        return res.status(403).json({ error: 'Sem permissão para criar projetos.' });
      }

      const body = (req.body ?? {}) as {
        payload?: Record<string, unknown>;
        itens?: ItemInput[];
      };
      const p = body.payload ?? {};
      const itens = Array.isArray(body.itens) ? body.itens : [];

      const client = await pool.connect();
      try {
        await client.query('begin');

        const insertRes = await client.query(
          `insert into public.projetos (
            codigo, status, tipo_pessoa, nome, documento, data_nascimento,
            email, telefone, numero_uc, distribuidora, tipo_ligacao, disjuntor_geral_a,
            cep, logradouro, numero, complemento, bairro, cidade, uf,
            latitude, longitude, tipo_instalacao, tipo_telhado, observacoes, created_by
          ) values (
            '', 'rascunho', $1, $2, $3, $4,
            $5, $6, $7, $8, $9, $10,
            $11, $12, $13, $14, $15, $16, $17,
            $18, $19, $20, $21, $22, $23
          ) returning *`,
          [
            p.tipo_pessoa ?? 'fisica',
            p.nome ?? '',
            p.documento ?? '',
            p.data_nascimento || null,
            p.email ?? '',
            p.telefone ?? '',
            p.numero_uc ?? '',
            p.distribuidora || 'Celesc',
            p.tipo_ligacao || null,
            p.disjuntor_geral_a ?? null,
            p.cep ?? '',
            p.logradouro ?? '',
            p.numero ?? '',
            p.complemento || null,
            p.bairro ?? '',
            p.cidade ?? '',
            p.uf || 'SC',
            p.latitude ?? null,
            p.longitude ?? null,
            p.tipo_instalacao || null,
            p.tipo_telhado || null,
            p.observacoes || null,
            sessao.sub,
          ],
        );

        const criado = insertRes.rows[0];

        await client.query(
          `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel)
           values ($1, null, 'rascunho', null, 'admin')`,
          [criado.id],
        );

        for (const item of itens) {
          if (item.quantidade > 0) {
            await client.query(
              `insert into public.projeto_itens (projeto_id, equipamento_id, quantidade, snapshot)
               values ($1, $2, $3, $4::jsonb)`,
              [criado.id, item.equipamento_id, item.quantidade, JSON.stringify(item.snapshot)],
            );
          }
        }

        await client.query('commit');
        return res.status(201).json(criado);
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    }

    // ------------------------------------------------------------------------
    // PUT: editar projeto completo (apenas admin)
    // ------------------------------------------------------------------------
    if (req.method === 'PUT') {
      if (sessao.papel !== 'admin') {
        return res.status(403).json({ error: 'Engenheiro não pode alterar dados do projeto.' });
      }
      if (!id) {
        return res.status(400).json({ error: 'ID do projeto é obrigatório.' });
      }

      const body = (req.body ?? {}) as {
        payload?: Record<string, unknown>;
        itens?: ItemInput[];
      };
      const p = body.payload ?? {};
      const itens = Array.isArray(body.itens) ? body.itens : [];

      const client = await pool.connect();
      try {
        await client.query('begin');

        const updateRes = await client.query(
          `update public.projetos set
            tipo_pessoa = $1, nome = $2, documento = $3, data_nascimento = $4,
            email = $5, telefone = $6, numero_uc = $7, distribuidora = $8,
            tipo_ligacao = $9, disjuntor_geral_a = $10, cep = $11, logradouro = $12,
            numero = $13, complemento = $14, bairro = $15, cidade = $16, uf = $17,
            latitude = $18, longitude = $19, tipo_instalacao = $20, tipo_telhado = $21,
            observacoes = $22
          where id = $23 returning *`,
          [
            p.tipo_pessoa ?? 'fisica',
            p.nome ?? '',
            p.documento ?? '',
            p.data_nascimento || null,
            p.email ?? '',
            p.telefone ?? '',
            p.numero_uc ?? '',
            p.distribuidora || 'Celesc',
            p.tipo_ligacao || null,
            p.disjuntor_geral_a ?? null,
            p.cep ?? '',
            p.logradouro ?? '',
            p.numero ?? '',
            p.complemento || null,
            p.bairro ?? '',
            p.cidade ?? '',
            p.uf || 'SC',
            p.latitude ?? null,
            p.longitude ?? null,
            p.tipo_instalacao || null,
            p.tipo_telhado || null,
            p.observacoes || null,
            id,
          ],
        );

        const atualizado = updateRes.rows[0];
        if (!atualizado) {
          await client.query('rollback');
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }

        await client.query('delete from public.projeto_itens where projeto_id = $1', [id]);
        for (const item of itens) {
          if (item.quantidade > 0) {
            await client.query(
              `insert into public.projeto_itens (projeto_id, equipamento_id, quantidade, snapshot)
               values ($1, $2, $3, $4::jsonb)`,
              [id, item.equipamento_id, item.quantidade, JSON.stringify(item.snapshot)],
            );
          }
        }

        await client.query('commit');
        return res.status(200).json(atualizado);
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    }

    // ------------------------------------------------------------------------
    // PATCH: ações específicas
    // ------------------------------------------------------------------------
    if (req.method === 'PATCH') {
      if (!id) {
        return res.status(400).json({ error: 'ID do projeto é obrigatório.' });
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = String(body.action ?? '');

      if (action === 'marcar_visto') {
        if (sessao.papel === 'engenheiro') {
          await pool.query(
            `update public.projetos
             set visto_engenheiro_em = coalesce(visto_engenheiro_em, now())
             where id = $1 and status <> 'rascunho'`,
            [id],
          );
        } else {
          await pool.query(
            `update public.projetos set visto_admin_em = now() where id = $1`,
            [id],
          );
        }
        return res.status(200).json({ ok: true });
      }

      if (action === 'atualizar_homologacao') {
        const novoStatus = String(body.status ?? '');
        const pendencia = body.pendencia ? String(body.pendencia).trim() : null;
        const protocolo = body.protocolo ? String(body.protocolo).trim() : null;
        const dataProtocolo = body.dataProtocolo ? String(body.dataProtocolo) : null;
        const comentario = body.comentario ? String(body.comentario).trim() : null;

        if (!STATUS_VALIDOS.has(novoStatus) || novoStatus === 'rascunho') {
          return res.status(400).json({ error: 'Status inválido ou não permitido.' });
        }
        if (novoStatus === 'pendencia' && !pendencia) {
          return res.status(400).json({ error: 'Descreva a pendência antes de salvar.' });
        }

        const client = await pool.connect();
        try {
          await client.query('begin');
          const atualRes = await client.query(
            'select status from public.projetos where id = $1 for update',
            [id],
          );
          const atual = atualRes.rows[0];
          if (!atual || atual.status === 'rascunho') {
            await client.query('rollback');
            return res.status(404).json({ error: 'Projeto não encontrado ou em rascunho.' });
          }

          const updRes = await client.query(
            `update public.projetos
             set status = $1,
                 pendencia = $2,
                 protocolo_celesc = $3,
                 data_protocolo = $4,
                 atualizado_engenheiro_em = now()
             where id = $5
             returning *`,
            [novoStatus, pendencia, protocolo, dataProtocolo, id],
          );

          if (atual.status !== novoStatus || comentario) {
            await client.query(
              `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel)
               values ($1, $2, $3, $4, $5)`,
              [id, atual.status, novoStatus, comentario, sessao.papel],
            );
          }

          await client.query('commit');
          return res.status(200).json(updRes.rows[0]);
        } catch (err) {
          await client.query('rollback');
          throw err;
        } finally {
          client.release();
        }
      }

      if (sessao.papel !== 'admin') {
        return res.status(403).json({ error: 'Ação permitida apenas para administrador.' });
      }

      if (action === 'enviar' || action === 'alterar_status' || action === 'cancelar') {
        const novoStatus =
          action === 'enviar'
            ? 'enviado'
            : action === 'cancelar'
              ? 'cancelado'
              : String(body.status ?? '');
        const pendencia = body.pendencia ? String(body.pendencia).trim() : null;

        if (!STATUS_VALIDOS.has(novoStatus)) {
          return res.status(400).json({ error: 'Status informado é inválido.' });
        }

        const client = await pool.connect();
        try {
          await client.query('begin');
          const atualRes = await client.query(
            'select status from public.projetos where id = $1 for update',
            [id],
          );
          const atual = atualRes.rows[0];
          if (!atual) {
            await client.query('rollback');
            return res.status(404).json({ error: 'Projeto não encontrado.' });
          }

          const updRes = await client.query(
            action === 'enviar'
              ? `update public.projetos set status = 'enviado', enviado_em = now() where id = $1 returning *`
              : `update public.projetos set status = $1, pendencia = $2 where id = $3 returning *`,
            action === 'enviar' ? [id] : [novoStatus, pendencia, id],
          );

          if (atual.status !== novoStatus) {
            await client.query(
              `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel)
               values ($1, $2, $3, null, 'admin')`,
              [id, atual.status, novoStatus],
            );
          }

          await client.query('commit');
          return res.status(200).json(updRes.rows[0]);
        } catch (err) {
          await client.query('rollback');
          throw err;
        } finally {
          client.release();
        }
      }

      return res.status(400).json({ error: 'Ação PATCH inválida.' });
    }

    // ------------------------------------------------------------------------
    // DELETE: excluir rascunho + arquivos (apenas admin)
    // ------------------------------------------------------------------------
    if (req.method === 'DELETE') {
      if (sessao.papel !== 'admin') {
        return res.status(403).json({ error: 'Engenheiro não pode excluir projetos.' });
      }
      if (!id) {
        return res.status(400).json({ error: 'ID do projeto é obrigatório.' });
      }

      const client = await pool.connect();
      try {
        await client.query('begin');
        const check = await client.query('select status from public.projetos where id = $1', [id]);
        if (!check.rows[0]) {
          await client.query('rollback');
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }
        if (check.rows[0].status !== 'rascunho') {
          await client.query('rollback');
          return res.status(400).json({ error: 'Apenas projetos em rascunho podem ser excluídos.' });
        }

        const anexosRes = await client.query(
          'select path from public.projeto_anexos where projeto_id = $1',
          [id],
        );
        const paths = anexosRes.rows.map((r) => r.path as string);
        if (paths.length > 0) {
          await client.query('delete from public.arquivos_binarios where path = any($1::text[])', [
            paths,
          ]);
        }

        await client.query('delete from public.projetos where id = $1', [id]);
        await client.query('commit');
        return res.status(200).json({ ok: true });
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno ao processar projetos.',
    });
  }
}
