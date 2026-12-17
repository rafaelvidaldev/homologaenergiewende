import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getPool } from './_lib/db.js';

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  try {
    const pool = getPool();
    const { rows } = await pool.query<{ ok: number; db: string; server_time: string }>(
      'select 1 as ok, current_database() as db, now()::text as server_time',
    );
    return res.status(200).json({
      status: 'ok',
      database: rows[0]?.db ?? 'unknown',
      serverTime: rows[0]?.server_time ?? null,
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: err instanceof Error ? err.message : 'Erro ao conectar ao banco.',
    });
  }
}
