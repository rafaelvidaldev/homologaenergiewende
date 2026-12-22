import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import healthHandler from '../api/health.js';
import authHandler from '../api/auth.js';
import equipamentosHandler from '../api/equipamentos.js';
import projetosHandler from '../api/projetos.js';
import arquivosHandler from '../api/arquivos.js';
import usuariosHandler from '../api/usuarios.js';
import { getPool } from '../api/_lib/db.js';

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

function adaptarResposta(res: http.ServerResponse): VercelResponse {
  const vRes = res as unknown as VercelResponse;
  vRes.status = (code: number) => {
    res.statusCode = code;
    return vRes;
  };
  vRes.json = (body: unknown) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
    return vRes;
  };
  vRes.send = (body: unknown) => {
    if (Buffer.isBuffer(body) || typeof body === 'string') {
      res.end(body);
    } else {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(body));
    }
    return vRes;
  };
  return vRes;
}

async function lerBodyJson(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const texto = Buffer.concat(chunks).toString('utf8');
  if (!texto) return undefined;
  return JSON.parse(texto);
}

async function main() {
  carregarEnvLocal();

  // Credenciais efêmeras somente para o teste E2E local (não salvas em lugar algum)
  process.env.ADMIN_EMAIL = 'admin-e2e@energiewende.local';
  process.env.ADMIN_PASSWORD = 'e2e-admin-temp-password';
  process.env.ENGENHEIRO_PASSWORD = 'e2e-eng-temp-password';
  process.env.AUTH_SECRET = 'e2e-temporary-auth-secret-32-chars-ok';

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const query: Record<string, string> = {};
    url.searchParams.forEach((v, k) => {
      query[k] = v;
    });

    const vReq = req as unknown as VercelRequest;
    vReq.query = query;
    vReq.body = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH'
      ? await lerBodyJson(req)
      : undefined;

    const vRes = adaptarResposta(res);

    if (url.pathname === '/api/health') return void (await healthHandler(vReq, vRes));
    if (url.pathname === '/api/auth') return void (await authHandler(vReq, vRes));
    if (url.pathname === '/api/equipamentos') return void (await equipamentosHandler(vReq, vRes));
    if (url.pathname === '/api/projetos') return void (await projetosHandler(vReq, vRes));
    if (url.pathname === '/api/arquivos') return void (await arquivosHandler(vReq, vRes));
    if (url.pathname === '/api/usuarios') return void (await usuariosHandler(vReq, vRes));

    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Falha ao abrir porta local');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  let eqIdCriado: string | null = null;
  let projIdCriado: string | null = null;

  try {
    // 1. Health check no Neon Postgres (via DATABASE_URL pooled)
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const healthJson = (await healthRes.json()) as { status: string; database: string };
    if (healthRes.status !== 200 || healthJson.status !== 'ok') {
      throw new Error(`Health falhou: ${JSON.stringify(healthJson)}`);
    }
    console.log('[OK] /api/health ->', healthJson);

    // 2. Login Admin
    const loginAdminRes = await fetch(`${baseUrl}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin',
        email: process.env.ADMIN_EMAIL,
        senha: process.env.ADMIN_PASSWORD,
      }),
    });
    const adminCookie = loginAdminRes.headers.get('set-cookie')?.split(';')[0] ?? '';
    if (loginAdminRes.status !== 200 || !adminCookie) {
      throw new Error(`Login admin falhou: ${loginAdminRes.status}`);
    }
    console.log('[OK] /api/auth (admin) -> sessão HttpOnly emitida');

    // 3. Criar equipamento no Neon Postgres
    const eqRes = await fetch(`${baseUrl}/api/equipamentos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        tipo: 'modulo',
        marca: 'TesteE2E',
        modelo: 'Mod-620W',
        potencia_wp: 620,
      }),
    });
    const eqJson = (await eqRes.json()) as { id: string; marca: string };
    if (eqRes.status !== 201 || !eqJson.id) {
      throw new Error(`Criar equipamento falhou: ${JSON.stringify(eqJson)}`);
    }
    eqIdCriado = eqJson.id;
    console.log('[OK] /api/equipamentos (POST) -> id:', eqIdCriado);

    // 4. Criar projeto rascunho (testa código RASC- antes do envio)
    const projRes = await fetch(`${baseUrl}/api/projetos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        payload: { nome: 'Teste E2E Neon', cidade: 'Videira', uf: 'SC' },
        itens: [],
      }),
    });
    const projJson = (await projRes.json()) as { id: string; codigo: string; status: string };
    if (projRes.status !== 201 || !projJson.codigo.startsWith('RASC-')) {
      throw new Error(`Criar projeto falhou: ${JSON.stringify(projJson)}`);
    }
    projIdCriado = projJson.id;
    console.log('[OK] /api/projetos (POST rascunho) -> codigo:', projJson.codigo);

    // 5. Login Engenheiro (só senha legado) e confirmar que NÃO vê rascunho, NÃO deleta e NÃO acessa /api/usuarios
    const loginEngRes = await fetch(`${baseUrl}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'engenheiro', senha: process.env.ENGENHEIRO_PASSWORD }),
    });
    const engCookie = loginEngRes.headers.get('set-cookie')?.split(';')[0] ?? '';
    if (loginEngRes.status !== 200 || !engCookie) {
      throw new Error(`Login engenheiro falhou: ${loginEngRes.status}`);
    }

    const usuariosParaEng = await fetch(`${baseUrl}/api/usuarios`, {
      headers: { Cookie: engCookie },
    });
    if (usuariosParaEng.status !== 403) {
      throw new Error(`Engenheiro não deveria acessar /api/usuarios (status ${usuariosParaEng.status})`);
    }

    const rascunhoParaEng = await fetch(`${baseUrl}/api/projetos?id=${projIdCriado}`, {
      headers: { Cookie: engCookie },
    });
    if (rascunhoParaEng.status !== 404) {
      throw new Error(`Engenheiro não deveria ver rascunho (status ${rascunhoParaEng.status})`);
    }

    const deleteParaEng = await fetch(`${baseUrl}/api/projetos?id=${projIdCriado}`, {
      method: 'DELETE',
      headers: { Cookie: engCookie },
    });
    if (deleteParaEng.status !== 403) {
      throw new Error(`Engenheiro não deveria poder excluir (status ${deleteParaEng.status})`);
    }
    console.log('[OK] Autorização engenheiro -> rascunho (404), DELETE (403) e /api/usuarios (403)');

    // 5b. Etapa 1: Criar engenheiro individual, definir senha com link único, reusar link (erro), desativar e confirmar corte imediato
    const criarEngRes = await fetch(`${baseUrl}/api/usuarios`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        action: 'criar',
        nome: 'Eng E2E Temporário',
        email: 'eng-e2e@energiewende.local',
        papel: 'engenheiro',
      }),
    });
    const criarEngJson = (await criarEngRes.json()) as {
      usuario: { id: string };
      tokenAcesso: string;
    };
    if (criarEngRes.status !== 201 || !criarEngJson.tokenAcesso) {
      throw new Error(`Criar usuário engenheiro falhou: ${JSON.stringify(criarEngJson)}`);
    }

    const defSenhaRes = await fetch(`${baseUrl}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'definir_senha',
        token: criarEngJson.tokenAcesso,
        senha: 'SenhaE2E#Segura2026',
      }),
    });
    const engIndivCookie = defSenhaRes.headers.get('set-cookie')?.split(';')[0] ?? '';
    if (defSenhaRes.status !== 200 || !engIndivCookie) {
      throw new Error(`Definir senha falhou: ${defSenhaRes.status}`);
    }

    const reusoTokenRes = await fetch(`${baseUrl}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'definir_senha',
        token: criarEngJson.tokenAcesso,
        senha: 'OutraSenha#2026',
      }),
    });
    if (reusoTokenRes.status !== 400) {
      throw new Error(`Token de uso único não deveria ser reutilizado (status ${reusoTokenRes.status})`);
    }

    const desativarRes = await fetch(`${baseUrl}/api/usuarios`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        action: 'alternar_ativo',
        usuarioId: criarEngJson.usuario.id,
        ativo: false,
      }),
    });
    if (desativarRes.status !== 200) {
      throw new Error(`Desativar usuário falhou: ${desativarRes.status}`);
    }

    const reqPosDesativacao = await fetch(`${baseUrl}/api/projetos?escopo=painel`, {
      headers: { Cookie: engIndivCookie },
    });
    if (reqPosDesativacao.status !== 401) {
      throw new Error(
        `Usuário desativado deveria perder acesso imediatamente (status ${reqPosDesativacao.status})`,
      );
    }
    console.log('[OK] Etapa 1 E2E -> link uso único, bloqueio de reuso e corte imediato ao desativar');

    // 6. Limpar registros de teste (DELETE rascunho + DELETE equipamento)
    const delProjRes = await fetch(`${baseUrl}/api/projetos?id=${projIdCriado}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    if (delProjRes.status !== 200) {
      throw new Error(`Limpeza do projeto falhou: ${delProjRes.status}`);
    }
    projIdCriado = null;

    const pool = getPool();
    await pool.query('delete from public.equipamentos where id = $1', [eqIdCriado]);
    eqIdCriado = null;
    await pool.query(
      `delete from public.usuarios where email in ('admin-e2e@energiewende.local', 'eng-e2e@energiewende.local')`,
    );
    await pool.query(
      `update public.projeto_sequencias set ultimo_numero = greatest(ultimo_numero - 1, 0)
       where ano = extract(year from timezone('America/Sao_Paulo', now()))::integer`,
    );
    console.log('[OK] Limpeza concluída (zero dados de teste deixados no Neon).');
    console.log('SUCESSO: Teste end-to-end completo com Neon Postgres aprovado.');
  } finally {
    const pool = getPool();
    if (projIdCriado) {
      await pool.query('delete from public.projetos where id = $1', [projIdCriado]).catch(() => undefined);
    }
    if (eqIdCriado) {
      await pool.query('delete from public.equipamentos where id = $1', [eqIdCriado]).catch(() => undefined);
    }
    server.close();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('FALHA E2E:', err);
  process.exit(1);
});
