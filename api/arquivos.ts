import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  criarTokenDownload,
  obterSessaoRequest,
  verificarTokenDownload,
} from './_lib/auth.js';
import { getPool } from './_lib/db.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB
const MIME_PERMITIDOS = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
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

      const sessao = obterSessaoRequest(req);
      const tokenValido = verificarTokenDownload(token, path);
      if (!sessao && !tokenValido) {
        return res.status(401).json({ error: 'Link expirado ou sem permissão.' });
      }

      // Proteção contra IDOR: engenheiro não pode baixar anexo de projeto em rascunho
      if (sessao?.papel === 'engenheiro' && path.startsWith('projetos/')) {
        const projetoIdDoPath = path.split('/')[1] ?? '';
        if (UUID_REGEX.test(projetoIdDoPath)) {
          const check = await pool.query('select status from public.projetos where id = $1', [
            projetoIdDoPath,
          ]);
          if (!check.rows[0] || check.rows[0].status === 'rascunho') {
            return res.status(404).json({ error: 'Arquivo não encontrado.' });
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
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.status(200).send(arquivo.dados);
    }

    const sessao = obterSessaoRequest(req);
    if (!sessao) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }

    // ------------------------------------------------------------------------
    // POST: gerar URL assinada ou fazer upload de arquivo
    // ------------------------------------------------------------------------
    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = String(body.action ?? '');

      if (action === 'assinar') {
        const path = String(body.path ?? '');
        if (!path) {
          return res.status(400).json({ error: 'Caminho não informado.' });
        }

        if (sessao.papel === 'engenheiro' && path.startsWith('projetos/')) {
          const projetoIdDoPath = path.split('/')[1] ?? '';
          if (UUID_REGEX.test(projetoIdDoPath)) {
            const check = await pool.query('select status from public.projetos where id = $1', [
              projetoIdDoPath,
            ]);
            if (!check.rows[0] || check.rows[0].status === 'rascunho') {
              return res.status(403).json({ error: 'Sem permissão para este arquivo.' });
            }
          }
        }

        const token = criarTokenDownload(path, sessao.papel);
        return res.status(200).json({
          url: `/api/arquivos?path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}`,
        });
      }

      if (action === 'upload_equipamento') {
        if (sessao.papel !== 'admin') {
          return res.status(403).json({ error: 'Apenas administradores podem enviar arquivos de catálogo.' });
        }

        const equipamentoId = String(body.equipamentoId ?? '');
        const tipoArquivo = String(body.tipoArquivo ?? '');
        const nomeOriginal = String(body.nomeOriginal ?? 'documento.pdf');
        const mimeType = String(body.mimeType ?? 'application/pdf');
        const conteudoBase64 = String(body.conteudoBase64 ?? '');

        if (
          !UUID_REGEX.test(equipamentoId) ||
          (tipoArquivo !== 'datasheet' && tipoArquivo !== 'certificado')
        ) {
          return res.status(400).json({ error: 'Parâmetros de upload inválidos.' });
        }

        if (mimeType !== 'application/pdf') {
          return res.status(400).json({ error: 'Apenas arquivos PDF são aceitos no catálogo.' });
        }

        const buffer = Buffer.from(conteudoBase64, 'base64');
        if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
          return res.status(413).json({ error: 'Arquivo excede o limite de 4 MB.' });
        }

        const path = `equipamentos/${equipamentoId}/${tipoArquivo}/${crypto.randomUUID()}-${sanitizarNome(nomeOriginal)}`;

        await pool.query(
          `insert into public.arquivos_binarios (path, mime_type, tamanho_bytes, dados)
           values ($1, $2, $3, $4)`,
          [path, mimeType, buffer.length, buffer],
        );

        return res.status(201).json({ path });
      }

      if (action === 'upload_anexo') {
        const projetoId = String(body.projetoId ?? '');
        const categoria = String(body.categoria ?? '');
        const nomeOriginal = String(body.nomeOriginal ?? 'anexo');
        const mimeType = String(body.mimeType ?? 'application/octet-stream');
        const conteudoBase64 = String(body.conteudoBase64 ?? '');

        if (!UUID_REGEX.test(projetoId) || !categoria || !conteudoBase64) {
          return res.status(400).json({ error: 'Dados do anexo incompletos ou inválidos.' });
        }

        if (!MIME_PERMITIDOS.has(mimeType)) {
          return res.status(400).json({
            error: 'Formato não aceito. Envie PDF, JPG, PNG, WEBP ou HEIC.',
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
          return res.status(413).json({ error: 'Arquivo excede o limite de 4 MB.' });
        }

        const path = `projetos/${projetoId}/${categoria}/${crypto.randomUUID()}-${sanitizarNome(nomeOriginal)}`;

        const client = await pool.connect();
        try {
          await client.query('begin');
          await client.query(
            `insert into public.arquivos_binarios (path, mime_type, tamanho_bytes, dados)
             values ($1, $2, $3, $4)`,
            [path, mimeType, buffer.length, buffer],
          );

          const insertRes = await client.query(
            `insert into public.projeto_anexos (
              projeto_id, categoria, nome_original, path, tamanho_bytes, mime_type, enviado_por_papel
            ) values ($1, $2, $3, $4, $5, $6, $7)
            returning *`,
            [projetoId, categoria, nomeOriginal, path, buffer.length, mimeType, sessao.papel],
          );
          await client.query('commit');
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
