# Homologa EnergieWende

Mini-app web de homologação fotovoltaica da **EnergieWende** (Eletrovan Ltda., Videira/SC — Celesc), hospedado em `https://homologa.energiewende.com.br`.

Desenvolvido por **[ApexCode](https://www.apexcode.dev.br/)** (`contato@apexcode.dev.br`).

---

## Stack

- **Frontend:** Vite + React 19 + TypeScript (strict), Tailwind CSS v4 (`@theme` Clareza), `@tanstack/react-query`, `react-router-dom`, `zod`, `react-leaflet`, `jszip`, `lucide-react`, `sonner`
- **Backend (Vercel Serverless Functions):** `api/health.ts`, `api/auth.ts`, `api/equipamentos.ts`, `api/projetos.ts`, `api/arquivos.ts`
- **Banco de dados:** **Neon (Lakebase Postgres)** via `pg` (`node-postgres`) + `@vercel/functions` (`attachDatabasePool`)
- **Testes:** Vitest (camada de domínio) + script E2E contra o Neon Postgres

---

## Desenvolvimento local

```bash
npm install
neon deploy          # baixa DATABASE_URL e DATABASE_URL_UNPOOLED para .env.local
npm run db:migrate   # aplica db/schema.sql usando conexão direta (DATABASE_URL_UNPOOLED)
npm run dev
```

Verificações:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

---

## Configuração na Vercel (`homologa.energiewende.com.br`)

### 1. Variáveis de ambiente na Vercel

No projeto da Vercel (**Settings → Environment Variables**), cadastre:

- `DATABASE_URL` — string **pooled** (`-pooler`) do Neon (projeto **Homologa EW**, branch `production`)
- `ADMIN_EMAIL` — seu e-mail de administrador (ex.: `rafael@energiewende.com.br`)
- `ADMIN_PASSWORD` — sua senha de administrador
- `ENGENHEIRO_PASSWORD` — senha única que o engenheiro digita em `/entrar`
- `AUTH_SECRET` — segredo aleatório (32+ caracteres) para assinar os cookies de sessão `HttpOnly`
- `VITE_ENGENHEIRO_WHATSAPP` *(opcional)* — WhatsApp do engenheiro só com números, DDI e DDD (ex.: `5549999999999`)
- `VITE_APP_URL` *(opcional)* — `https://homologa.energiewende.com.br`

> Após cadastrar ou alterar variáveis na Vercel, faça um **Redeploy** em **Deployments**.

### 2. Apontar o subdomínio `homologa.energiewende.com.br`

1. Na Vercel, acesse **Settings → Domains** e adicione `homologa.energiewende.com.br`.
2. No DNS de `energiewende.com.br`, crie:
   - **Tipo:** `CNAME`
   - **Nome / Host:** `homologa`
   - **Destino:** `cname.vercel-dns.com` *(ou o destino exato mostrado pela Vercel)*
   - Se usar Cloudflare, deixe **DNS only** (nuvem cinza) para o SSL da Vercel.

### 3. Como trocar a senha do engenheiro

1. Na Vercel, vá em **Settings → Environment Variables**.
2. Atualize `ENGENHEIRO_PASSWORD` com a nova senha.
3. Clique em **Redeploy** no último deploy. (Nenhuma alteração de código é necessária.)

---

## Rotas do sistema

- `/entrar` — Login do engenheiro (apenas senha)
- `/admin/entrar` — Login administrativo (e-mail e senha)
- `/admin` — Lista de projetos e contadores por status
- `/admin/projetos/novo` e `/admin/projetos/:id` — Cadastro completo em página única
- `/admin/equipamentos` — Catálogo de módulos, inversores e baterias
- `/painel` — Lista de projetos para o engenheiro
- `/painel/projetos/:id` — Ficha de homologação com cópia em 1 clique, `.zip` e impressão A4
- `/api/health` — Verificação de saúde do banco Neon Postgres
