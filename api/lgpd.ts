import type { VercelRequest, VercelResponse } from '@vercel/node';
import { obterSessaoAtiva } from './_lib/auth.js';
import { getPool } from './_lib/db.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pool = getPool();

  try {
    // ------------------------------------------------------------------------
    // Rota pública: Aviso de privacidade publicado
    // ------------------------------------------------------------------------
    if (req.method === 'GET' && req.query.publico === 'privacidade') {
      const { rows } = await pool.query<{
        versao: number;
        conteudo: string;
        publicado: boolean;
        publicado_em: string | null;
      }>(
        `select versao, conteudo, publicado, publicado_em
         from public.lgpd_documentos_legais
         where tipo = 'aviso_privacidade'`,
      );
      const doc = rows[0];
      if (!doc || !doc.publicado || !doc.conteudo.trim()) {
        return res.status(200).json({ publicado: false, versao: doc?.versao ?? 1, conteudo: '' });
      }
      return res.status(200).json(doc);
    }

    const sessao = await obterSessaoAtiva(req, pool);
    if (!sessao) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }

    // ------------------------------------------------------------------------
    // Termo de uso dos dados (admin e engenheiro)
    // ------------------------------------------------------------------------
    if (req.method === 'GET' && req.query.termo === '1') {
      const docRes = await pool.query<{
        versao: number;
        conteudo: string;
        publicado: boolean;
        publicado_em: string | null;
      }>(
        `select versao, conteudo, publicado, publicado_em
         from public.lgpd_documentos_legais
         where tipo = 'termo_uso_dados'`,
      );
      const doc = docRes.rows[0];
      if (!doc || !doc.publicado || !doc.conteudo.trim()) {
        return res.status(200).json({ precisaAceitar: false, publicado: false });
      }

      const aceiteRes = await pool.query(
        `select id from public.lgpd_aceites_termo
         where usuario_id = $1 and versao = $2
         limit 1`,
        [sessao.sub, doc.versao],
      );
      return res.status(200).json({
        publicado: true,
        precisaAceitar: aceiteRes.rows.length === 0,
        versao: doc.versao,
        conteudo: doc.conteudo,
        publicado_em: doc.publicado_em,
      });
    }

    if (req.method === 'POST' && req.body?.action === 'aceitar_termo') {
      const versao = Number(req.body.versao ?? 0);
      if (!Number.isInteger(versao) || versao < 1) {
        return res.status(400).json({ error: 'Versão do termo inválida.' });
      }
      await pool.query(
        `insert into public.lgpd_aceites_termo (usuario_id, usuario_nome, papel, versao)
         values ($1, $2, $3, $4)`,
        [sessao.sub, sessao.nome, sessao.papel, versao],
      );
      return res.status(201).json({ ok: true });
    }

    // ------------------------------------------------------------------------
    // Painel completo LGPD (exclusivo do admin)
    // ------------------------------------------------------------------------
    if (sessao.papel !== 'admin') {
      return res.status(403).json({ error: 'Acesso restrito a administradores.' });
    }

    if (req.method === 'GET') {
      if (req.query.exportarProjetoId && typeof req.query.exportarProjetoId === 'string') {
        const pid = req.query.exportarProjetoId;
        if (!UUID_REGEX.test(pid)) {
          return res.status(400).json({ error: 'Projeto inválido.' });
        }
        const [projRes, itensRes, anexosRes] = await Promise.all([
          pool.query(
            `select codigo, status, tipo_pessoa, nome, documento, data_nascimento,
                    email, telefone, numero_uc, distribuidora, tipo_ligacao, classificacao_uc,
                    cep, logradouro, numero, complemento, bairro, cidade, uf,
                    latitude, longitude, tipo_instalacao, tipo_telhado,
                    beneficiarias, enviado_em, created_at
             from public.projetos where id = $1`,
            [pid],
          ),
          pool.query(
            `select quantidade, snapshot->>'tipo' as tipo, snapshot->>'marca' as marca, snapshot->>'modelo' as modelo
             from public.projeto_itens where projeto_id = $1`,
            [pid],
          ),
          pool.query(
            `select categoria, nome_original, tamanho_bytes, created_at
             from public.projeto_anexos where projeto_id = $1 and enviado_por_papel = 'admin'`,
            [pid],
          ),
        ]);
        if (!projRes.rows[0]) {
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }
        return res.status(200).json({
          avisoConfirmacao: 'Confirme a identidade do titular antes de entregar esta exportação.',
          exportadoEm: new Date().toISOString(),
          titular: projRes.rows[0],
          equipamentos: itensRes.rows,
          documentosEnviados: anexosRes.rows,
        });
      }

      const [docsRes, guardaRes, pedidosRes, incidentesRes, descartesRes, projetosRes] =
        await Promise.all([
          pool.query(`select tipo, versao, conteudo, publicado, publicado_em, updated_at from public.lgpd_documentos_legais`),
          pool.query(`select * from public.lgpd_config_guarda where id = 1`),
          pool.query(
            `select pt.*, p.codigo as projeto_codigo
             from public.lgpd_pedidos_titular pt
             left join public.projetos p on p.id = pt.projeto_id
             order by pt.created_at desc`,
          ),
          pool.query(`select * from public.lgpd_incidentes order by created_at desc`),
          pool.query(`select * from public.lgpd_descartes order by descartado_em desc limit 50`),
          pool.query(
            `select id, codigo, status, cidade, uf, nao_descartar, nao_descartar_motivo,
                    descartado_em, updated_at, acesso_engenheiro_liberado_em
             from public.projetos
             where descartado_em is null
             order by updated_at asc`,
          ),
        ]);

      const guarda = guardaRes.rows[0] ?? null;
      const agoraMs = Date.now();
      const vencidosParaRevisao = (projetosRes.rows as {
        id: string;
        codigo: string;
        status: string;
        cidade: string;
        uf: string;
        nao_descartar: boolean;
        nao_descartar_motivo: string | null;
        updated_at: string;
      }[]).filter((p) => {
        if (!guarda) return false;
        const diasLimite =
          p.status === 'rascunho'
            ? guarda.dias_rascunhos
            : p.status === 'ligado' || p.status === 'cancelado'
              ? guarda.dias_dados_projeto ?? guarda.dias_documentos_cliente
              : null;
        if (!diasLimite || diasLimite <= 0) return false;
        return agoraMs - new Date(p.updated_at).getTime() > diasLimite * 86_400_000;
      });

      return res.status(200).json({
        documentos: docsRes.rows,
        guarda,
        pedidos: pedidosRes.rows,
        incidentes: incidentesRes.rows,
        descartes: descartesRes.rows,
        candidatosDescarte: vencidosParaRevisao,
      });
    }

    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = String(body.action ?? '');

      if (action === 'salvar_documento_legal') {
        const tipo = body.tipo === 'termo_uso_dados' ? 'termo_uso_dados' : 'aviso_privacidade';
        const conteudo = String(body.conteudo ?? '');
        const publicar = Boolean(body.publicar);
        const novaVersao = Boolean(body.novaVersao);

        const atual = await pool.query<{ versao: number }>(
          'select versao from public.lgpd_documentos_legais where tipo = $1',
          [tipo],
        );
        const versao = (atual.rows[0]?.versao ?? 1) + (novaVersao ? 1 : 0);

        const upd = await pool.query(
          `update public.lgpd_documentos_legais
           set conteudo = $1,
               publicado = $2,
               versao = $3,
               publicado_em = case when $2 then coalesce(publicado_em, now()) else publicado_em end,
               updated_at = now()
           where tipo = $4
           returning *`,
          [conteudo, publicar && conteudo.trim().length > 0, versao, tipo],
        );
        return res.status(200).json(upd.rows[0]);
      }

      if (action === 'salvar_guarda') {
        const toNullInt = (v: unknown) => {
          if (v === '' || v == null) return null;
          const n = Number(v);
          return Number.isInteger(n) && n >= 0 ? n : null;
        };
        const upd = await pool.query(
          `update public.lgpd_config_guarda
           set dias_documentos_cliente = $1,
               dias_dados_projeto = $2,
               dias_rascunhos = $3,
               dias_registros_acesso = $4,
               dias_acesso_engenheiro_pos_conclusao = $5,
               descarte_habilitado = $6,
               updated_at = now()
           where id = 1
           returning *`,
          [
            toNullInt(body.dias_documentos_cliente),
            toNullInt(body.dias_dados_projeto),
            toNullInt(body.dias_rascunhos),
            toNullInt(body.dias_registros_acesso),
            toNullInt(body.dias_acesso_engenheiro_pos_conclusao),
            Boolean(body.descarte_habilitado),
          ],
        );
        return res.status(200).json(upd.rows[0]);
      }

      if (action === 'marcar_nao_descartar') {
        const projetoId = String(body.projetoId ?? '');
        const naoDescartar = Boolean(body.naoDescartar);
        const motivo = String(body.motivo ?? '').trim();
        if (!UUID_REGEX.test(projetoId)) {
          return res.status(400).json({ error: 'Projeto inválido.' });
        }
        if (naoDescartar && !motivo) {
          return res.status(400).json({ error: 'Informe o motivo para manter o projeto protegido.' });
        }
        await pool.query(
          `update public.projetos
           set nao_descartar = $1, nao_descartar_motivo = $2
           where id = $3`,
          [naoDescartar, naoDescartar ? motivo : null, projetoId],
        );
        return res.status(200).json({ ok: true });
      }

      if (action === 'liberar_acesso_engenheiro') {
        const projetoId = String(body.projetoId ?? '');
        const motivo = String(body.motivo ?? '').trim();
        if (!UUID_REGEX.test(projetoId) || !motivo) {
          return res.status(400).json({ error: 'Informe o projeto e o motivo da liberação.' });
        }
        await pool.query(
          `update public.projetos
           set acesso_engenheiro_liberado_em = now(),
               acesso_engenheiro_motivo = $1
           where id = $2`,
          [motivo, projetoId],
        );
        return res.status(200).json({ ok: true });
      }

      if (action === 'descartar_projeto') {
        const projetoId = String(body.projetoId ?? '');
        const codigoConfirmacao = String(body.codigoConfirmacao ?? '').trim();
        const motivo = String(body.motivo ?? '').trim();
        const removerTextoLivre = Boolean(body.removerTextoLivre);
        const removerDocsEngenharia = Boolean(body.removerDocsEngenharia);

        if (!UUID_REGEX.test(projetoId) || !motivo) {
          return res.status(400).json({ error: 'Informe projeto e motivo do descarte.' });
        }

        const cfgRes = await pool.query<{ descarte_habilitado: boolean }>(
          'select descarte_habilitado from public.lgpd_config_guarda where id = 1',
        );
        if (!cfgRes.rows[0]?.descarte_habilitado) {
          return res.status(403).json({
            error: 'O descarte está desligado nas configurações de guarda.',
          });
        }

        const client = await pool.connect();
        try {
          await client.query('begin');
          const projRes = await client.query<{
            id: string;
            codigo: string;
            nao_descartar: boolean;
            descartado_em: string | null;
          }>(
            `select id, codigo, nao_descartar, descartado_em
             from public.projetos
             where id = $1
             for update`,
            [projetoId],
          );
          const proj = projRes.rows[0];
          if (!proj) {
            await client.query('rollback');
            return res.status(404).json({ error: 'Projeto não encontrado.' });
          }
          if (proj.nao_descartar) {
            await client.query('rollback');
            return res.status(403).json({
              error: 'Este projeto está marcado como "não descartar" e não pode ser descartado.',
            });
          }
          if (codigoConfirmacao !== proj.codigo) {
            await client.query('rollback');
            return res.status(400).json({
              error: 'Código de confirmação não confere com o código do projeto.',
            });
          }

          // 1. Apagar documentos do cliente (e opcionalmente da engenharia)
          const anexosAlvo = await client.query<{ id: string; path: string }>(
            removerDocsEngenharia
              ? 'select id, path from public.projeto_anexos where projeto_id = $1'
              : `select id, path from public.projeto_anexos where projeto_id = $1 and enviado_por_papel = 'admin'`,
            [projetoId],
          );
          const paths = anexosAlvo.rows.map((a) => a.path);
          if (paths.length > 0) {
            await client.query('delete from public.arquivos_binarios where path = any($1::text[])', [
              paths,
            ]);
            await client.query(
              'delete from public.projeto_anexos where id = any($1::uuid[])',
              [anexosAlvo.rows.map((a) => a.id)],
            );
          }

          // 2. Desativar link público
          await client.query(
            `update public.projeto_links_publicos
             set ativo = false, mensagem_cliente = null, mensagem_liberada = false
             where projeto_id = $1`,
            [projetoId],
          );

          // 3. Anonimizar dados pessoais em projetos, revisões, pendências, histórico e avisos
          await client.query(
            `update public.projetos
             set nome = 'Titular anonimizado',
                 documento = '',
                 data_nascimento = null,
                 email = '',
                 telefone = '',
                 numero_uc = '',
                 cep = '',
                 logradouro = '',
                 numero = '',
                 complemento = null,
                 bairro = '',
                 latitude = null,
                 longitude = null,
                 demarcacoes = '[]'::jsonb,
                 beneficiarias = '[]'::jsonb,
                 observacoes = case when $1 then null else observacoes end,
                 observacoes_ambiental = case when $1 then null else observacoes_ambiental end,
                 pendencia = case when $1 then null else pendencia end,
                 descartado_em = coalesce(descartado_em, now())
             where id = $2`,
            [removerTextoLivre, projetoId],
          );

          await client.query(
            `update public.projeto_revisoes
             set campos_alterados = '[]'::jsonb, resumo = 'Dados anonimizados após descarte.'
             where projeto_id = $1`,
            [projetoId],
          );

          if (removerTextoLivre) {
            await client.query(
              `update public.projeto_pendencias
               set titulo = 'Pendência anonimizada', descricao = ''
               where projeto_id = $1`,
              [projetoId],
            );
            await client.query(
              `update public.projeto_pendencia_respostas r
               set texto = 'Conteúdo removido no descarte.'
               from public.projeto_pendencias p
               where r.pendencia_id = p.id and p.projeto_id = $1`,
              [projetoId],
            );
            await client.query(
              `update public.projeto_historico
               set comentario = null
               where projeto_id = $1`,
              [projetoId],
            );
          }

          await client.query('delete from public.fila_emails where projeto_id = $1', [projetoId]);
          await client.query('delete from public.notificacoes where projeto_id = $1', [projetoId]);

          await client.query(
            `insert into public.lgpd_descartes (
              projeto_id, codigo_projeto, responsavel_id, responsavel_nome, motivo,
              removeu_texto_livre, removeu_docs_engenharia
            ) values ($1, $2, $3, $4, $5, $6, $7)`,
            [
              projetoId,
              proj.codigo,
              sessao.sub,
              sessao.nome,
              motivo,
              removerTextoLivre,
              removerDocsEngenharia,
            ],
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

      if (action === 'criar_pedido_titular') {
        const projetoId =
          typeof body.projetoId === 'string' && UUID_REGEX.test(body.projetoId)
            ? body.projetoId
            : null;
        const tipo = String(body.tipo ?? 'acesso');
        const prazo = body.prazo ? String(body.prazo).slice(0, 10) : null;
        const resposta = body.resposta ? String(body.resposta).trim() : null;
        const ins = await pool.query(
          `insert into public.lgpd_pedidos_titular (projeto_id, tipo, prazo, situacao, resposta)
           values ($1, $2, $3::date, 'aberto', $4)
           returning *`,
          [projetoId, tipo, prazo || null, resposta],
        );
        return res.status(201).json(ins.rows[0]);
      }

      if (action === 'atualizar_pedido_titular') {
        const pedidoId = String(body.pedidoId ?? '');
        if (!UUID_REGEX.test(pedidoId)) {
          return res.status(400).json({ error: 'Pedido inválido.' });
        }
        const situacao = String(body.situacao ?? 'aberto');
        const resposta = body.resposta ? String(body.resposta).trim() : null;
        const upd = await pool.query(
          `update public.lgpd_pedidos_titular
           set situacao = $1, resposta = $2, updated_at = now()
           where id = $3
           returning *`,
          [situacao, resposta, pedidoId],
        );
        return res.status(200).json(upd.rows[0]);
      }

      if (action === 'registrar_incidente') {
        const oQue = String(body.o_que_aconteceu ?? '').trim();
        const quando = String(body.quando_soubemos ?? '').trim();
        if (!oQue || !quando) {
          return res.status(400).json({ error: 'Informe o que aconteceu e quando soubemos.' });
        }
        const ins = await pool.query(
          `insert into public.lgpd_incidentes (
            o_que_aconteceu, quando_soubemos, dados_afetados, pessoas_afetadas,
            medidas_tomadas, comunicacao_decisao, autor_nome
          ) values ($1, $2::timestamptz, $3, $4, $5, $6, $7)
          returning *`,
          [
            oQue,
            quando,
            String(body.dados_afetados ?? '').trim(),
            String(body.pessoas_afetadas ?? '').trim(),
            String(body.medidas_tomadas ?? '').trim(),
            String(body.comunicacao_decisao ?? '').trim(),
            sessao.nome,
          ],
        );
        return res.status(201).json(ins.rows[0]);
      }

      return res.status(400).json({ error: 'Ação inválida.' });
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno ao processar LGPD.',
    });
  }
}
