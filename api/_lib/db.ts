import { Pool, types } from 'pg';
import { attachDatabasePool } from '@vercel/functions';

// Retorna colunas PostgreSQL DATE (OID 1082) como string 'YYYY-MM-DD' pura,
// evitando conversão UTC -> Date que desloca 1 dia no fuso do Brasil e quebra <input type="date">.
types.setTypeParser(1082, (val: string) => val);

let pool: Pool | null = null;

export function getPool(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL não configurada no ambiente.');
  }

  pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 10_000,
    ssl: connectionString.includes('sslmode=disable')
      ? false
      : { rejectUnauthorized: false },
  });

  // Best practice Neon + Vercel Fluid Compute
  attachDatabasePool(pool);

  return pool;
}
