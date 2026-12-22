import type { VercelRequest, VercelResponse } from '@vercel/node';
import { obterSessaoAtiva } from './_lib/auth.js';
import { getPool } from './_lib/db.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pool = getPool();
  const sessao = await obterSessaoAtiva(req, pool);
  if (!sessao) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }

  try {
    if (req.method === 'GET') {
      const tipo = typeof req.query.tipo === 'string' ? req.query.tipo : undefined;
      const apenasAtivos = req.query.apenasAtivos === 'true';
      const busca = typeof req.query.busca === 'string' ? req.query.busca.trim() : '';

      const condicoes: string[] = [];
      const params: unknown[] = [];

      if (tipo) {
        params.push(tipo);
        condicoes.push(`tipo = $${params.length}`);
      }
      if (apenasAtivos) {
        condicoes.push('ativo = true');
      }
      if (busca) {
        params.push(`%${busca}%`);
        const idx = params.length;
        condicoes.push(
          `(marca ilike $${idx} or modelo ilike $${idx} or coalesce(codigo, '') ilike $${idx} or coalesce(registro_inmetro, '') ilike $${idx})`,
        );
      }

      const where = condicoes.length > 0 ? `where ${condicoes.join(' and ')}` : '';
      const { rows } = await pool.query(
        `select
           id, tipo, marca, modelo, codigo, registro_inmetro,
           potencia_wp, potencia_nominal_kw, tipo_inversor, fases,
           capacidade_kwh, tensao_nominal_v, tecnologia,
           datasheet_path, certificado_inmetro_path, ativo,
           created_at, updated_at
         from public.equipamentos
         ${where}
         order by ativo desc, marca asc, modelo asc`,
        params,
      );

      return res.status(200).json(rows);
    }

    if (sessao.papel !== 'admin') {
      return res.status(403).json({ error: 'Apenas administradores podem alterar o catálogo.' });
    }

    if (req.method === 'POST') {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const tipo = String(b.tipo ?? '');

      const { rows } = await pool.query(
        `insert into public.equipamentos (
          tipo, marca, modelo, codigo, registro_inmetro,
          potencia_wp, potencia_nominal_kw, tipo_inversor, fases,
          capacidade_kwh, tensao_nominal_v, tecnologia,
          datasheet_path, certificado_inmetro_path
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        returning *`,
        [
          tipo,
          String(b.marca ?? '').trim(),
          String(b.modelo ?? '').trim(),
          b.codigo ? String(b.codigo).trim() : null,
          b.registro_inmetro ? String(b.registro_inmetro).trim() : null,
          tipo === 'modulo' ? b.potencia_wp ?? null : null,
          tipo === 'inversor' || tipo === 'bateria' ? b.potencia_nominal_kw ?? null : null,
          tipo === 'inversor' ? b.tipo_inversor ?? null : null,
          tipo === 'inversor' ? b.fases ?? null : null,
          tipo === 'bateria' ? b.capacidade_kwh ?? null : null,
          tipo === 'bateria' ? b.tensao_nominal_v ?? null : null,
          tipo === 'bateria' && b.tecnologia ? String(b.tecnologia).trim() : null,
          b.datasheet_path ?? null,
          b.certificado_inmetro_path ?? null,
        ],
      );

      return res.status(201).json(rows[0]);
    }

    if (req.method === 'PATCH') {
      const id = typeof req.query.id === 'string' ? req.query.id : '';
      if (!UUID_REGEX.test(id)) {
        return res.status(400).json({ error: 'Identificador de equipamento inválido.' });
      }

      const b = (req.body ?? {}) as Record<string, unknown>;
      const camposPermitidos = [
        'marca',
        'modelo',
        'codigo',
        'registro_inmetro',
        'potencia_wp',
        'potencia_nominal_kw',
        'tipo_inversor',
        'fases',
        'capacidade_kwh',
        'tensao_nominal_v',
        'tecnologia',
        'datasheet_path',
        'certificado_inmetro_path',
        'ativo',
      ];

      const sets: string[] = [];
      const params: unknown[] = [];

      for (const campo of camposPermitidos) {
        if (campo in b) {
          params.push(b[campo]);
          sets.push(`${campo} = $${params.length}`);
        }
      }

      if (sets.length === 0) {
        return res.status(400).json({ error: 'Nenhum campo para atualizar.' });
      }

      params.push(id);
      const { rows } = await pool.query(
        `update public.equipamentos set ${sets.join(', ')} where id = $${params.length} returning *`,
        params,
      );

      if (!rows[0]) {
        return res.status(404).json({ error: 'Equipamento não encontrado.' });
      }
      return res.status(200).json(rows[0]);
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno ao processar equipamentos.',
    });
  }
}
