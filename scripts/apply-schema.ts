import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

function carregarEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const conteudo = fs.readFileSync(envPath, 'utf8');
  for (const linha of conteudo.split(/\r?\n/)) {
    const trimmed = linha.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const chave = trimmed.slice(0, idx).trim();
    const valor = trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[chave]) {
      process.env[chave] = valor;
    }
  }
}

async function main() {
  carregarEnvLocal();

  // Best practice Neon: migrations usam conexão direta (não pooled)
  const conn = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!conn) {
    throw new Error('DATABASE_URL_UNPOOLED / DATABASE_URL não encontrada no .env.local');
  }

  const arquivos = [
    'db/schema.sql',
    'db/migration_0002_melhorias_engenharia.sql',
    'db/migration_0003_checklist_engenharia.sql',
    'db/migration_0004_codigo_envio.sql',
    'db/migration_0005_acesso_individual.sql',
    'db/migration_0006_prazos.sql',
    'db/migration_0007_pendencias.sql',
    'db/migration_0008_avisos.sql',
    'db/migration_0009_link_cliente.sql',
    'db/migration_0010_lgpd.sql',
  ];

  const client = new Client({
    connectionString: conn,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  try {
    for (const arq of arquivos) {
      const fullPath = path.resolve(process.cwd(), arq);
      const sql = fs.readFileSync(fullPath, 'utf8');
      await client.query(sql);
      console.log(`[OK] Aplicado: ${arq}`);
    }

    const { rows } = await client.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public' order by tablename`,
    );
    console.log('Tabelas em public:', rows.map((r) => r.tablename).join(', '));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Erro ao aplicar schema:', err);
  process.exit(1);
});
