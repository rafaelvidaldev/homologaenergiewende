import type { VercelRequest, VercelResponse } from '@vercel/node';
import { obterSessaoAtiva } from './_lib/auth.js';
import { enfileirarAvisoSeguro, processarFilaEmails } from './_lib/avisos.js';
import { getPool } from './_lib/db.js';
import { registrarTransicaoEtapaPrazo } from './_lib/prazos.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS_PENDENCIA = new Set([
  'documento',
  'dado_incorreto',
  'equipamento',
  'obra',
  'celesc',
  'outro',
]);
const STATUS_BLOQUEADOS_PENDENCIA = new Set(['rascunho', 'ligado', 'cancelado']);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pool = getPool();
  const sessao = await obterSessaoAtiva(req, pool);
  if (!sessao) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }

  try {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Método não permitido.' });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const action = String(body.action ?? '');

    if (action === 'abrir') {
      const projetoId = String(body.projetoId ?? '');
      const titulo = String(body.titulo ?? '').trim();
      const descricao = String(body.descricao ?? '').trim();
      const tipo = String(body.tipo ?? 'outro');
      const responsavel = String(body.responsavel ?? '').trim();
      const prazoEm = body.prazoEm ? String(body.prazoEm).slice(0, 10) : null;

      if (!UUID_REGEX.test(projetoId) || !titulo || !responsavel || !TIPOS_PENDENCIA.has(tipo)) {
        return res.status(400).json({ error: 'Preencha título, tipo e responsável da pendência.' });
      }

      const client = await pool.connect();
      try {
        await client.query('begin');
        const projRes = await client.query<{
          status: string;
          status_antes_pendencia: string | null;
        }>(
          'select status, status_antes_pendencia from public.projetos where id = $1 for update',
          [projetoId],
        );
        const proj = projRes.rows[0];
        if (!proj) {
          await client.query('rollback');
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }
        if (STATUS_BLOQUEADOS_PENDENCIA.has(proj.status)) {
          await client.query('rollback');
          return res.status(400).json({
            error: 'Não é possível abrir pendência em projeto Rascunho, Ligado ou Cancelado.',
          });
        }

        // Só guarda status_antes_pendencia se ainda não houver pendência em andamento
        const emAndamentoRes = await client.query<{ total: string }>(
          `select count(*)::text as total
           from public.projeto_pendencias
           where projeto_id = $1 and situacao in ('aberta', 'respondida')`,
          [projetoId],
        );
        const jaTemEmAndamento = Number(emAndamentoRes.rows[0]?.total ?? '0') > 0;
        const statusGuardado = jaTemEmAndamento
          ? proj.status_antes_pendencia
          : proj.status !== 'pendencia'
            ? proj.status
            : proj.status_antes_pendencia;

        const ins = await client.query(
          `insert into public.projeto_pendencias (
            projeto_id, titulo, descricao, tipo, responsavel, prazo_em, autor_id, autor_nome, autor_papel, situacao
          ) values ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, 'aberta')
          returning *`,
          [
            projetoId,
            titulo,
            descricao,
            tipo,
            responsavel,
            prazoEm || null,
            sessao.sub,
            sessao.nome,
            sessao.papel,
          ],
        );

        if (proj.status !== 'pendencia') {
          await client.query(
            `update public.projetos
             set status = 'pendencia',
                 status_antes_pendencia = $1,
                 atualizado_engenheiro_em = case when $2 = 'engenheiro' then now() else atualizado_engenheiro_em end
             where id = $3`,
            [statusGuardado, sessao.papel, projetoId],
          );

          await registrarTransicaoEtapaPrazo(client, {
            projetoId,
            statusAnterior: proj.status,
            statusNovo: 'pendencia',
            responsavelOverride: responsavel,
          });

          await client.query(
            `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
             values ($1, $2::public.status_homologacao, 'pendencia', $3, $4, $5)`,
            [
              projetoId,
              proj.status,
              `Pendência aberta: ${titulo} (Com: ${responsavel})`,
              sessao.papel,
              sessao.nome,
            ],
          );
        } else {
          await client.query(
            `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
             values ($1, 'pendencia', 'pendencia', $2, $3, $4)`,
            [
              projetoId,
              `Nova pendência aberta: ${titulo} (Com: ${responsavel})`,
              sessao.papel,
              sessao.nome,
            ],
          );
        }

        await enfileirarAvisoSeguro(client, {
          destinatariosPapeis: sessao.papel === 'admin' ? ['engenheiro'] : ['admin'],
          autorId: sessao.sub,
          projetoId,
          tipo: 'pendencia_movimentada',
          assunto: 'Nova pendência aberta no projeto',
          resumoSeguro: `Uma pendência (${tipo}) foi aberta e aguarda providências no sistema.`,
          acaoLabel: 'Ver pendência',
          urlDestino:
            sessao.papel === 'admin'
              ? `/painel/projetos/${projetoId}`
              : `/admin/projetos/${projetoId}`,
        });

        await client.query('commit');
        void processarFilaEmails(pool, 5).catch(() => undefined);
        return res.status(201).json(ins.rows[0]);
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    }

    if (action === 'responder') {
      const pendenciaId = String(body.pendenciaId ?? '');
      const texto = String(body.texto ?? '').trim();
      if (!UUID_REGEX.test(pendenciaId) || !texto) {
        return res.status(400).json({ error: 'Informe o texto da resposta.' });
      }

      const client = await pool.connect();
      try {
        await client.query('begin');
        const pendRes = await client.query<{
          id: string;
          projeto_id: string;
          titulo: string;
          situacao: string;
        }>(
          `select id, projeto_id, titulo, situacao
           from public.projeto_pendencias
           where id = $1
           for update`,
          [pendenciaId],
        );
        const pend = pendRes.rows[0];
        if (!pend) {
          await client.query('rollback');
          return res.status(404).json({ error: 'Pendência não encontrada.' });
        }
        if (pend.situacao === 'resolvida' || pend.situacao === 'cancelada') {
          await client.query('rollback');
          return res.status(400).json({ error: 'Esta pendência já foi encerrada.' });
        }

        const respIns = await client.query(
          `insert into public.projeto_pendencia_respostas (
            pendencia_id, texto, autor_id, autor_nome, autor_papel
          ) values ($1, $2, $3, $4, $5)
          returning *`,
          [pendenciaId, texto, sessao.sub, sessao.nome, sessao.papel],
        );

        await client.query(
          `update public.projeto_pendencias set situacao = 'respondida' where id = $1`,
          [pendenciaId],
        );

        await client.query(
          `update public.projetos
           set atualizado_engenheiro_em = case when $1 = 'engenheiro' then now() else atualizado_engenheiro_em end
           where id = $2`,
          [sessao.papel, pend.projeto_id],
        );

        await client.query(
          `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
           values ($1, 'pendencia', 'pendencia', $2, $3, $4)`,
          [
            pend.projeto_id,
            `Resposta registrada na pendência "${pend.titulo}"`,
            sessao.papel,
            sessao.nome,
          ],
        );

        await enfileirarAvisoSeguro(client, {
          destinatariosPapeis: sessao.papel === 'admin' ? ['engenheiro'] : ['admin'],
          autorId: sessao.sub,
          projetoId: pend.projeto_id,
          tipo: 'pendencia_movimentada',
          assunto: 'Pendência respondida no projeto',
          resumoSeguro: 'Uma pendência recebeu resposta no sistema e aguarda conferência.',
          acaoLabel: 'Conferir resposta',
          urlDestino:
            sessao.papel === 'admin'
              ? `/painel/projetos/${pend.projeto_id}`
              : `/admin/projetos/${pend.projeto_id}`,
        });

        await client.query('commit');
        void processarFilaEmails(pool, 5).catch(() => undefined);
        return res.status(201).json(respIns.rows[0]);
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    }

    if (action === 'resolver' || action === 'cancelar' || action === 'reabrir') {
      const pendenciaId = String(body.pendenciaId ?? '');
      const motivoCancelamento = String(body.motivo ?? '').trim();
      if (!UUID_REGEX.test(pendenciaId)) {
        return res.status(400).json({ error: 'Pendência inválida.' });
      }
      if (action === 'cancelar' && !motivoCancelamento) {
        return res.status(400).json({ error: 'Informe o motivo do cancelamento da pendência.' });
      }

      const client = await pool.connect();
      try {
        await client.query('begin');
        const pendRes = await client.query<{
          id: string;
          projeto_id: string;
          titulo: string;
          responsavel: string;
          autor_id: string;
          situacao: string;
        }>(
          `select id, projeto_id, titulo, responsavel, autor_id, situacao
           from public.projeto_pendencias
           where id = $1
           for update`,
          [pendenciaId],
        );
        const pend = pendRes.rows[0];
        if (!pend) {
          await client.query('rollback');
          return res.status(404).json({ error: 'Pendência não encontrada.' });
        }

        // Só quem abriu ou admin pode resolver, reabrir ou cancelar
        if (sessao.papel !== 'admin' && pend.autor_id !== sessao.sub) {
          await client.query('rollback');
          return res.status(403).json({
            error: 'Apenas quem abriu a pendência ou um administrador pode executar esta ação.',
          });
        }

        const projRes = await client.query<{
          status: string;
          status_antes_pendencia: string | null;
        }>(
          'select status, status_antes_pendencia from public.projetos where id = $1 for update',
          [pend.projeto_id],
        );
        const proj = projRes.rows[0];
        if (!proj) {
          await client.query('rollback');
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }

        const novaSituacao =
          action === 'resolver'
            ? 'resolvida'
            : action === 'cancelar'
              ? 'cancelada'
              : 'aberta';

        await client.query(
          `update public.projeto_pendencias
           set situacao = $1,
               motivo_cancelamento = case when $1 = 'cancelada' then $2 else motivo_cancelamento end
           where id = $3`,
          [novaSituacao, motivoCancelamento || null, pendenciaId],
        );

        let sugerirRetornoStatus: string | null = null;

        if (action === 'reabrir') {
          if (proj.status !== 'pendencia') {
            const statusGuardado = proj.status_antes_pendencia ?? proj.status;
            await client.query(
              `update public.projetos
               set status = 'pendencia', status_antes_pendencia = $1
               where id = $2`,
              [statusGuardado, pend.projeto_id],
            );
            await registrarTransicaoEtapaPrazo(client, {
              projetoId: pend.projeto_id,
              statusAnterior: proj.status,
              statusNovo: 'pendencia',
              responsavelOverride: pend.responsavel,
            });
            await client.query(
              `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
               values ($1, $2::public.status_homologacao, 'pendencia', $3, $4, $5)`,
              [
                pend.projeto_id,
                proj.status,
                `Pendência reaberta: ${pend.titulo}`,
                sessao.papel,
                sessao.nome,
              ],
            );
          } else {
            await client.query(
              `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
               values ($1, 'pendencia', 'pendencia', $2, $3, $4)`,
              [pend.projeto_id, `Pendência reaberta: ${pend.titulo}`, sessao.papel, sessao.nome],
            );
          }
        } else {
          const restantesRes = await client.query<{ total: string }>(
            `select count(*)::text as total
             from public.projeto_pendencias
             where projeto_id = $1 and situacao in ('aberta', 'respondida')`,
            [pend.projeto_id],
          );
          const restantes = Number(restantesRes.rows[0]?.total ?? '0');
          if (restantes === 0 && proj.status === 'pendencia') {
            sugerirRetornoStatus = proj.status_antes_pendencia ?? 'em_analise';
          }

          const acaoLabel = action === 'resolver' ? 'resolvida' : `cancelada (${motivoCancelamento})`;
          await client.query(
            `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
             values ($1, $2::public.status_homologacao, $2::public.status_homologacao, $3, $4, $5)`,
            [
              pend.projeto_id,
              proj.status,
              `Pendência "${pend.titulo}" ${acaoLabel}`,
              sessao.papel,
              sessao.nome,
            ],
          );
        }

        await enfileirarAvisoSeguro(client, {
          destinatariosPapeis: sessao.papel === 'admin' ? ['engenheiro'] : ['admin'],
          autorId: sessao.sub,
          projetoId: pend.projeto_id,
          tipo: 'pendencia_movimentada',
          assunto: `Pendência ${action === 'resolver' ? 'resolvida' : action === 'cancelar' ? 'cancelada' : 'reaberta'}`,
          resumoSeguro: 'Houve atualização na situação de uma pendência do projeto.',
          acaoLabel: 'Abrir projeto',
          urlDestino:
            sessao.papel === 'admin'
              ? `/painel/projetos/${pend.projeto_id}`
              : `/admin/projetos/${pend.projeto_id}`,
        });

        await client.query('commit');
        void processarFilaEmails(pool, 5).catch(() => undefined);
        return res.status(200).json({ ok: true, sugerirRetornoStatus });
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    }

    if (action === 'confirmar_retorno') {
      const projetoId = String(body.projetoId ?? '');
      if (!UUID_REGEX.test(projetoId)) {
        return res.status(400).json({ error: 'Projeto inválido.' });
      }

      const client = await pool.connect();
      try {
        await client.query('begin');
        const projRes = await client.query<{
          status: string;
          status_antes_pendencia: string | null;
        }>(
          'select status, status_antes_pendencia from public.projetos where id = $1 for update',
          [projetoId],
        );
        const proj = projRes.rows[0];
        if (!proj || proj.status !== 'pendencia') {
          await client.query('rollback');
          return res.status(400).json({ error: 'Projeto não está em pendência.' });
        }

        const destino = proj.status_antes_pendencia || 'em_analise';
        await client.query(
          `update public.projetos
           set status = $1::public.status_homologacao,
               status_antes_pendencia = null,
               atualizado_engenheiro_em = case when $2 = 'engenheiro' then now() else atualizado_engenheiro_em end
           where id = $3`,
          [destino, sessao.papel, projetoId],
        );

        await registrarTransicaoEtapaPrazo(client, {
          projetoId,
          statusAnterior: 'pendencia',
          statusNovo: destino,
        });

        await client.query(
          `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
           values ($1, 'pendencia', $2::public.status_homologacao, 'Retorno após encerramento das pendências', $3, $4)`,
          [projetoId, destino, sessao.papel, sessao.nome],
        );

        await client.query('commit');
        return res.status(200).json({ ok: true, statusNovo: destino });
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
      error: err instanceof Error ? err.message : 'Erro interno ao processar pendências.',
    });
  }
}
