import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  criarTokenDownload,
  obterSessaoAtiva,
  verificarTokenDownload,
} from './_lib/auth.js';
import { enfileirarAvisoSeguro, processarFilaEmails } from './_lib/avisos.js';
import { getPool } from './_lib/db.js';
import { verificarAcessoEngenheiroEncerrado } from './_lib/lgpd.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const MIME_PERMITIDOS = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const EXTENSOES_PERMITIDAS = new Set([
  'pdf',
  'xlsx',
  'xls',
  'csv',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'heif',
]);

const CATEGORIAS_ENGENHARIA = new Set([
  'art',
  'diagrama_unifilar',
  'memorial',
  'parecer_acesso',
  'outro_engenharia',
]);

function sanitizarNome(nome: string): string {
  const semAcento = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const partes = semAcento.split('.');
  const ext = partes.length > 1 ? (partes.pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const base = partes
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return ext ? `${base || 'arquivo'}.${ext}` : base || 'arquivo';
}

function resolverMimePermitido(mimeType: string, nomeOriginal: string): string | null {
  const limpo = mimeType.trim().toLowerCase();
  const ext = nomeOriginal.split('.').pop()?.toLowerCase() ?? '';

  if (MIME_PERMITIDOS.has(limpo)) return limpo;
  if (!EXTENSOES_PERMITIDAS.has(ext)) return null;

  if (ext === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === 'xls') return 'application/vnd.ms-excel';
  if (ext === 'csv') return 'text/csv';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'heic') return 'image/heic';
  if (ext === 'heif') return 'image/heif';
  return null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pool = getPool();

  try {
    // ------------------------------------------------------------------------
    // GET: download via URL assinada (token 10 min) ou sessão autenticada
    // ------------------------------------------------------------------------
    if (req.method === 'GET') {
      const path = typeof req.query.path === 'string' ? req.query.path : '';
      const token = typeof req.query.token === 'string' ? req.query.token : undefined;
      if (!path) {
        return res.status(400).json({ error: 'Caminho do arquivo não informado.' });
      }

      const sessao = await obterSessaoAtiva(req, pool);
      const tokenValido = verificarTokenDownload(token, path);
      if (!sessao && !tokenValido) {
        return res.status(401).json({ error: 'Link expirado ou sem permissão.' });
      }

      // Proteção contra IDOR e acesso encerrado pós-conclusão
      if (sessao?.papel === 'engenheiro' && path.startsWith('projetos/')) {
        const projetoIdDoPath = path.split('/')[1] ?? '';
        if (UUID_REGEX.test(projetoIdDoPath)) {
          const check = await pool.query<{
            id: string;
            status: string;
            updated_at: string;
            acesso_engenheiro_liberado_em: string | null;
          }>(
            'select id, status, updated_at, acesso_engenheiro_liberado_em from public.projetos where id = $1',
            [projetoIdDoPath],
          );
          const proj = check.rows[0];
          if (!proj || proj.status === 'rascunho') {
            return res.status(404).json({ error: 'Arquivo não encontrado.' });
          }
          const encerrado = await verificarAcessoEngenheiroEncerrado(pool, proj);
          if (encerrado) {
            const anexoRow = await pool.query<{ enviado_por_papel: string }>(
              'select enviado_por_papel from public.projeto_anexos where path = $1 limit 1',
              [path],
            );
            if (anexoRow.rows[0]?.enviado_por_papel !== 'engenheiro') {
              return res.status(403).json({
                error: 'Acesso aos documentos do cliente encerrado após a conclusão.',
              });
            }
          }
        }
      }

      const { rows } = await pool.query<{ mime_type: string; dados: Buffer }>(
        'select mime_type, dados from public.arquivos_binarios where path = $1',
        [path],
      );
      const arquivo = rows[0];
      if (!arquivo) {
        return res.status(404).json({ error: 'Arquivo não encontrado.' });
      }

      res.setHeader('Content-Type', arquivo.mime_type);
      res.setHeader('Content-Length', String(arquivo.dados.length));
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.statusCode = 200;

      // Envia em blocos para suportar arquivos até 10 MB com fluidez
      const chunkSize = 512 * 1024;
      for (let offset = 0; offset < arquivo.dados.length; offset += chunkSize) {
        res.write(arquivo.dados.subarray(offset, offset + chunkSize));
      }
      res.end();
      return;
    }

    const sessao = await obterSessaoAtiva(req, pool);
    if (!sessao) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }

    // ------------------------------------------------------------------------
    // POST: assinar URL, upload direto (<= 2.5 MB) ou upload em chunks (até 10 MB)
    // ------------------------------------------------------------------------
    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = String(body.action ?? '');

      if (action === 'assinar') {
        const path = String(body.path ?? '');
        const acaoRaw = String(body.acao ?? 'baixar');
        const acao =
          acaoRaw === 'visualizar' || acaoRaw === 'zip' ? acaoRaw : 'baixar';
        if (!path) {
          return res.status(400).json({ error: 'Caminho não informado.' });
        }

        let projetoIdDoPath: string | null = null;
        if (path.startsWith('projetos/')) {
          const candidato = path.split('/')[1] ?? '';
          if (UUID_REGEX.test(candidato)) {
            projetoIdDoPath = candidato;
          }
        }

        if (sessao.papel === 'engenheiro' && projetoIdDoPath) {
          const check = await pool.query<{
            id: string;
            status: string;
            updated_at: string;
            acesso_engenheiro_liberado_em: string | null;
          }>(
            'select id, status, updated_at, acesso_engenheiro_liberado_em from public.projetos where id = $1',
            [projetoIdDoPath],
          );
          const proj = check.rows[0];
          if (!proj || proj.status === 'rascunho') {
            return res.status(403).json({ error: 'Sem permissão para este arquivo.' });
          }
          const encerrado = await verificarAcessoEngenheiroEncerrado(pool, proj);
          if (encerrado) {
            const anexoRow = await pool.query<{ enviado_por_papel: string }>(
              'select enviado_por_papel from public.projeto_anexos where path = $1 limit 1',
              [path],
            );
            if (anexoRow.rows[0]?.enviado_por_papel !== 'engenheiro') {
              return res.status(403).json({
                error: 'Acesso aos documentos do cliente encerrado após a conclusão.',
              });
            }
          }
        }

        const anexoRes = await pool.query<{ id: string; projeto_id: string }>(
          'select id, projeto_id from public.projeto_anexos where path = $1 limit 1',
          [path],
        );
        const anexoReg = anexoRes.rows[0];
        const projetoIdLog = anexoReg?.projeto_id ?? projetoIdDoPath;

        await pool.query(
          `insert into public.acessos_anexos (
            projeto_id, anexo_id, path, acao, usuario_id, usuario_nome, papel
          ) values ($1, $2, $3, $4, $5, $6, $7)`,
          [
            projetoIdLog,
            anexoReg?.id ?? null,
            path,
            acao,
            sessao.sub,
            sessao.nome,
            sessao.papel,
          ],
        );

        const token = criarTokenDownload(path, sessao.papel);
        return res.status(200).json({
          url: `/api/arquivos?path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}`,
        });
      }

      if (action === 'registrar_zip') {
        const projetoId = String(body.projetoId ?? '');
        if (!UUID_REGEX.test(projetoId)) {
          return res.status(400).json({ error: 'Projeto inválido.' });
        }
        if (sessao.papel === 'engenheiro') {
          const check = await pool.query('select status from public.projetos where id = $1', [
            projetoId,
          ]);
          if (!check.rows[0] || check.rows[0].status === 'rascunho') {
            return res.status(403).json({ error: 'Sem permissão para este projeto.' });
          }
        }

        await pool.query(
          `insert into public.acessos_anexos (
            projeto_id, anexo_id, path, acao, usuario_id, usuario_nome, papel
          ) values ($1, null, $2, 'zip', $3, $4, $5)`,
          [projetoId, `projetos/${projetoId}/pacote.zip`, sessao.sub, sessao.nome, sessao.papel],
        );
        return res.status(201).json({ ok: true });
      }

      // --- Upload em chunks (suporta até 10 MB sem estourar o limite de 4.5 MB por request da Vercel) ---
      if (action === 'iniciar_upload_chunk') {
        const destino = String(body.destino ?? '');
        const nomeOriginal = String(body.nomeOriginal ?? 'arquivo');
        const mimeInformado = String(body.mimeType ?? '');
        const tamanhoTotal = Number(body.tamanhoTotal ?? 0);

        if (!Number.isFinite(tamanhoTotal) || tamanhoTotal <= 0 || tamanhoTotal > MAX_UPLOAD_BYTES) {
          return res.status(413).json({ error: 'O arquivo excede o limite máximo de 10 MB.' });
        }

        let path = '';
        let mimeFinal = '';

        if (destino === 'equipamento') {
          if (sessao.papel !== 'admin') {
            return res.status(403).json({ error: 'Sem permissão para catálogo.' });
          }
          const equipamentoId = String(body.equipamentoId ?? '');
          const tipoArquivo = String(body.tipoArquivo ?? '');
          if (
            !UUID_REGEX.test(equipamentoId) ||
            (tipoArquivo !== 'datasheet' && tipoArquivo !== 'certificado')
          ) {
            return res.status(400).json({ error: 'Parâmetros inválidos.' });
          }
          const mimeResolvido = resolverMimePermitido(mimeInformado, nomeOriginal);
          if (mimeResolvido !== 'application/pdf') {
            return res.status(400).json({ error: 'Apenas PDF é aceito no catálogo.' });
          }
          mimeFinal = mimeResolvido;
          path = `equipamentos/${equipamentoId}/${tipoArquivo}/${crypto.randomUUID()}-${sanitizarNome(nomeOriginal)}`;
        } else if (destino === 'anexo') {
          const projetoId = String(body.projetoId ?? '');
          const categoria = String(body.categoria ?? '');
          if (!UUID_REGEX.test(projetoId) || !categoria) {
            return res.status(400).json({ error: 'Projeto ou categoria inválidos.' });
          }
          const mimeResolvido = resolverMimePermitido(mimeInformado, nomeOriginal);
          if (!mimeResolvido) {
            return res.status(400).json({
              error: 'Formato não aceito. Envie PDF, XLSX, XLS, CSV, JPG, PNG, WEBP ou HEIC.',
            });
          }
          if (sessao.papel === 'engenheiro') {
            if (!CATEGORIAS_ENGENHARIA.has(categoria)) {
              return res.status(403).json({
                error: 'Engenheiro só pode enviar documentos nas categorias da engenharia.',
              });
            }
            const proj = await pool.query('select status from public.projetos where id = $1', [
              projetoId,
            ]);
            if (!proj.rows[0] || proj.rows[0].status === 'rascunho') {
              return res.status(403).json({ error: 'Projeto indisponível para upload.' });
            }
          }
          mimeFinal = mimeResolvido;
          path = `projetos/${projetoId}/${categoria}/${crypto.randomUUID()}-${sanitizarNome(nomeOriginal)}`;
        } else {
          return res.status(400).json({ error: 'Destino de upload inválido.' });
        }

        await pool.query(
          `insert into public.arquivos_binarios (path, mime_type, tamanho_bytes, dados)
           values ($1, $2, 0, ''::bytea)`,
          [path, mimeFinal],
        );

        return res.status(201).json({ path, mimeType: mimeFinal });
      }

      if (action === 'enviar_chunk') {
        const path = String(body.path ?? '');
        const chunkBase64 = String(body.chunkBase64 ?? '');
        if (!path || !chunkBase64) {
          return res.status(400).json({ error: 'Chunk inválido.' });
        }

        const chunkBuffer = Buffer.from(chunkBase64, 'base64');
        const upd = await pool.query<{ tamanho_bytes: number }>(
          `update public.arquivos_binarios
           set dados = dados || $1,
               tamanho_bytes = octet_length(dados || $1)
           where path = $2
           returning tamanho_bytes`,
          [chunkBuffer, path],
        );

        const novoTamanho = upd.rows[0]?.tamanho_bytes;
        if (novoTamanho == null) {
          return res.status(404).json({ error: 'Sessão de upload não encontrada.' });
        }
        if (novoTamanho > MAX_UPLOAD_BYTES) {
          await pool.query('delete from public.arquivos_binarios where path = $1', [path]);
          return res.status(413).json({ error: 'O arquivo excede o limite máximo de 10 MB.' });
        }

        return res.status(200).json({ ok: true, tamanhoBytes: novoTamanho });
      }

      if (action === 'finalizar_upload_anexo') {
        const path = String(body.path ?? '');
        const projetoId = String(body.projetoId ?? '');
        const categoria = String(body.categoria ?? '');
        const nomeOriginal = String(body.nomeOriginal ?? 'anexo');
        const pendenciaId =
          typeof body.pendenciaId === 'string' && UUID_REGEX.test(body.pendenciaId)
            ? body.pendenciaId
            : null;

        if (!path || !UUID_REGEX.test(projetoId) || !categoria) {
          return res.status(400).json({ error: 'Dados incompletos para finalizar anexo.' });
        }

        const arqRes = await pool.query<{ mime_type: string; tamanho_bytes: number }>(
          'select mime_type, tamanho_bytes from public.arquivos_binarios where path = $1',
          [path],
        );
        const arq = arqRes.rows[0];
        if (!arq) {
          return res.status(404).json({ error: 'Arquivo não encontrado para finalizar.' });
        }

        const insertRes = await pool.query(
          `insert into public.projeto_anexos (
            projeto_id, categoria, nome_original, path, tamanho_bytes, mime_type, enviado_por_papel, pendencia_id
          ) values ($1, $2, $3, $4, $5, $6, $7, $8)
          returning *`,
          [
            projetoId,
            categoria,
            nomeOriginal,
            path,
            arq.tamanho_bytes,
            arq.mime_type,
            sessao.papel,
            pendenciaId,
          ],
        );

        if (sessao.papel === 'engenheiro') {
          await enfileirarAvisoSeguro(pool, {
            destinatariosPapeis: ['admin'],
            autorId: sessao.sub,
            projetoId,
            tipo: 'anexo_engenharia',
            assunto: 'Documento da engenharia anexado',
            resumoSeguro: `Um documento (${categoria}) foi enviado pela engenharia para o projeto.`,
            acaoLabel: 'Abrir projeto',
            urlDestino: `/admin/projetos/${projetoId}`,
          });
          void processarFilaEmails(pool, 5).catch(() => undefined);
        }

        return res.status(201).json(insertRes.rows[0]);
      }

      // --- Upload direto (arquivos menores) ---
      if (action === 'upload_equipamento') {
        if (sessao.papel !== 'admin') {
          return res.status(403).json({
            error: 'Apenas administradores podem enviar arquivos de catálogo.',
          });
        }

        const equipamentoId = String(body.equipamentoId ?? '');
        const tipoArquivo = String(body.tipoArquivo ?? '');
        const nomeOriginal = String(body.nomeOriginal ?? 'documento.pdf');
        const mimeInformado = String(body.mimeType ?? 'application/pdf');
        const conteudoBase64 = String(body.conteudoBase64 ?? '');

        if (
          !UUID_REGEX.test(equipamentoId) ||
          (tipoArquivo !== 'datasheet' && tipoArquivo !== 'certificado')
        ) {
          return res.status(400).json({ error: 'Parâmetros de upload inválidos.' });
        }

        const mimeFinal = resolverMimePermitido(mimeInformado, nomeOriginal);
        if (mimeFinal !== 'application/pdf') {
          return res.status(400).json({ error: 'Apenas arquivos PDF são aceitos no catálogo.' });
        }

        const buffer = Buffer.from(conteudoBase64, 'base64');
        if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
          return res.status(413).json({ error: 'Arquivo excede o limite máximo de 10 MB.' });
        }

        const path = `equipamentos/${equipamentoId}/${tipoArquivo}/${crypto.randomUUID()}-${sanitizarNome(nomeOriginal)}`;

        await pool.query(
          `insert into public.arquivos_binarios (path, mime_type, tamanho_bytes, dados)
           values ($1, $2, $3, $4)`,
          [path, mimeFinal, buffer.length, buffer],
        );

        return res.status(201).json({ path });
      }

      if (action === 'upload_anexo') {
        const projetoId = String(body.projetoId ?? '');
        const categoria = String(body.categoria ?? '');
        const nomeOriginal = String(body.nomeOriginal ?? 'anexo');
        const mimeInformado = String(body.mimeType ?? '');
        const conteudoBase64 = String(body.conteudoBase64 ?? '');
        const pendenciaId =
          typeof body.pendenciaId === 'string' && UUID_REGEX.test(body.pendenciaId)
            ? body.pendenciaId
            : null;

        if (!UUID_REGEX.test(projetoId) || !categoria || !conteudoBase64) {
          return res.status(400).json({ error: 'Dados do anexo incompletos ou inválidos.' });
        }

        const mimeFinal = resolverMimePermitido(mimeInformado, nomeOriginal);
        if (!mimeFinal) {
          return res.status(400).json({
            error: 'Formato não aceito. Envie PDF, XLSX, XLS, CSV, JPG, PNG, WEBP ou HEIC.',
          });
        }

        if (sessao.papel === 'engenheiro') {
          if (!CATEGORIAS_ENGENHARIA.has(categoria)) {
            return res.status(403).json({
              error: 'Engenheiro só pode enviar documentos nas categorias da engenharia.',
            });
          }
          const proj = await pool.query('select status from public.projetos where id = $1', [
            projetoId,
          ]);
          if (!proj.rows[0] || proj.rows[0].status === 'rascunho') {
            return res.status(403).json({ error: 'Projeto indisponível para upload.' });
          }
        }

        const buffer = Buffer.from(conteudoBase64, 'base64');
        if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
          return res.status(413).json({ error: 'Arquivo excede o limite máximo de 10 MB.' });
        }

        const path = `projetos/${projetoId}/${categoria}/${crypto.randomUUID()}-${sanitizarNome(nomeOriginal)}`;

        const client = await pool.connect();
        try {
          await client.query('begin');
          await client.query(
            `insert into public.arquivos_binarios (path, mime_type, tamanho_bytes, dados)
             values ($1, $2, $3, $4)`,
            [path, mimeFinal, buffer.length, buffer],
          );

          const insertRes = await client.query(
            `insert into public.projeto_anexos (
              projeto_id, categoria, nome_original, path, tamanho_bytes, mime_type, enviado_por_papel, pendencia_id
            ) values ($1, $2, $3, $4, $5, $6, $7, $8)
            returning *`,
            [
              projetoId,
              categoria,
              nomeOriginal,
              path,
              buffer.length,
              mimeFinal,
              sessao.papel,
              pendenciaId,
            ],
          );
          await client.query('commit');
          if (sessao.papel === 'engenheiro') {
            await enfileirarAvisoSeguro(pool, {
              destinatariosPapeis: ['admin'],
              autorId: sessao.sub,
              projetoId,
              tipo: 'anexo_engenharia',
              assunto: 'Documento da engenharia anexado',
              resumoSeguro: `Um documento (${categoria}) foi enviado pela engenharia para o projeto.`,
              acaoLabel: 'Abrir projeto',
              urlDestino: `/admin/projetos/${projetoId}`,
            });
            void processarFilaEmails(pool, 5).catch(() => undefined);
          }
          return res.status(201).json(insertRes.rows[0]);
        } catch (err) {
          await client.query('rollback');
          throw err;
        } finally {
          client.release();
        }
      }

      return res.status(400).json({ error: 'Ação inválida.' });
    }

    // ------------------------------------------------------------------------
    // DELETE: excluir anexo (apenas admin)
    // ------------------------------------------------------------------------
    if (req.method === 'DELETE') {
      if (sessao.papel !== 'admin') {
        return res.status(403).json({ error: 'Engenheiro não pode excluir anexos.' });
      }

      const anexoId = typeof req.query.anexoId === 'string' ? req.query.anexoId : '';
      if (!UUID_REGEX.test(anexoId)) {
        return res.status(400).json({ error: 'Identificador de anexo inválido.' });
      }

      const client = await pool.connect();
      try {
        await client.query('begin');
        const del = await client.query(
          'delete from public.projeto_anexos where id = $1 returning path',
          [anexoId],
        );
        if (del.rows[0]?.path) {
          await client.query('delete from public.arquivos_binarios where path = $1', [
            del.rows[0].path,
          ]);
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

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno ao processar arquivo.',
    });
  }
}
