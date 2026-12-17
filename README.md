# Homologa EnergieWende

Mini-app web de homologação fotovoltaica da **EnergieWende** (Eletrovan Ltda., Videira/SC — Celesc), hospedado em `https://homologa.energiewende.com.br`.

Desenvolvido por **[ApexCode](https://www.apexcode.dev.br/)** (`contato@apexcode.dev.br`).

---

## Stack

- Vite + React 19 + TypeScript (strict)
- Tailwind CSS v4 (`@theme` com identidade Clareza)
- Supabase (Auth, Postgres com RLS, Storage privado)
- `@tanstack/react-query`, `react-router-dom`, `zod`, `react-leaflet` + `leaflet`, `jszip`, `lucide-react`, `sonner`
- Vitest para testes unitários da camada de domínio

---

## Desenvolvimento local

```bash
npm install
cp .env.example .env.local
# Preencha as 5 variáveis no .env.local
npm run dev
```

Comandos de verificação:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

---

## Passo a passo de implantação (Supabase + Vercel + DNS)

### 1. Criar o projeto no Supabase e rodar as migrations

1. Crie um novo projeto no [Supabase](https://supabase.com/dashboard) (região São Paulo `sa-east-1` recomendada).
2. No **SQL Editor** do Supabase, execute os três arquivos de `supabase/migrations/` **nesta ordem**:
   1. `supabase/migrations/202612170001_schema_inicial.sql`
   2. `supabase/migrations/202612170002_funcoes_e_triggers.sql`
   3. `supabase/migrations/202612170003_rls_e_storage.sql`
3. *(Opcional, recomendado)* Execute `supabase/test_rls.sql` no SQL Editor. Ele roda dentro de uma transação com `ROLLBACK` ao final e valida todas as políticas de RLS, triggers e RPCs sem deixar dados de teste.

### 2. Desativar o cadastro público de usuários

1. No painel do Supabase, acesse **Authentication → Providers → Email** (ou **Authentication → Sign In / Providers**).
2. Desative **Allow new users to sign up**.
3. Salve a alteração. Isso impede que qualquer pessoa crie conta por fora.

### 3. Criar os dois usuários (Admin e Engenheiro)

1. Acesse **Authentication → Users → Add user → Create new user**.
2. Crie o usuário **Admin (Rafael)** com seu e-mail e senha (marque **Auto Confirm User**).
3. Crie o usuário **Engenheiro** usando exatamente o e-mail que você vai colocar em `VITE_ENGENHEIRO_EMAIL` (ex.: `engenharia@energiewende.com.br`) e defina ali a senha que será entregue ao engenheiro (marque **Auto Confirm User**).
4. Copie o **User UID** (UUID) de cada um dos dois usuários.

### 4. Rodar o `seed_perfis.sql` com os UUIDs

1. Abra o arquivo `supabase/seed_perfis.sql`.
2. Cole o script no **SQL Editor** do Supabase substituindo os dois UUIDs de exemplo pelos **User UID** reais do passo 3.
3. Execute o script. Sem o registro correspondente em `public.perfis`, o app desloga o usuário automaticamente.

### 5. Configurar as variáveis de ambiente na Vercel

1. Na Vercel, clique em **Add New → Project** e importe o repositório `homologaenergiewende`.
2. Em **Settings → Environment Variables**, adicione as 5 variáveis abaixo (sem jamais colocar a `service_role key`):
   - `VITE_SUPABASE_URL` — URL do projeto (Supabase → Settings → API)
   - `VITE_SUPABASE_ANON_KEY` — chave pública `anon` (Supabase → Settings → API)
   - `VITE_ENGENHEIRO_EMAIL` — e-mail cadastrado para o engenheiro no passo 3
   - `VITE_ENGENHEIRO_WHATSAPP` — WhatsApp do engenheiro só com números, DDI e DDD (ex.: `5549999999999`)
   - `VITE_APP_URL` — `https://homologa.energiewende.com.br`
3. Clique em **Deploy**.

### 6. Apontar o subdomínio `homologa.energiewende.com.br`

1. No projeto da Vercel, vá em **Settings → Domains** e adicione `homologa.energiewende.com.br`.
2. No painel DNS do domínio `energiewende.com.br`, crie o registro:
   - **Tipo:** `CNAME`
   - **Nome / Host:** `homologa`
   - **Destino / Valor:** `cname.vercel-dns.com` *(ou o destino exato indicado pela Vercel)*
   - Se usar Cloudflare, mantenha **DNS only** (nuvem cinza) para a emissão do SSL pela Vercel.
3. Aguarde a propagação (alguns minutos) e confirme o certificado HTTPS ativo na Vercel.

### 7. Como trocar a senha do engenheiro

Sempre que mudar o engenheiro ou suspeitar de vazamento da senha:

1. Acesse o painel do Supabase em **Authentication → Users**.
2. Clique no usuário do engenheiro (`VITE_ENGENHEIRO_EMAIL`).
3. Use a opção de redefinir/atualizar a senha diretamente no painel do Supabase (não é preciso alterar código nem fazer novo deploy na Vercel).
4. Envie a nova senha ao engenheiro por um canal seguro.

---

## Rotas do sistema

- `/entrar` — Login do engenheiro (apenas senha)
- `/admin/entrar` — Login administrativo (e-mail e senha)
- `/admin` — Lista de projetos e contadores por status
- `/admin/projetos/novo` e `/admin/projetos/:id` — Cadastro completo em página única
- `/admin/equipamentos` — Catálogo de módulos, inversores e baterias
- `/painel` — Lista de projetos para o engenheiro
- `/painel/projetos/:id` — Ficha de homologação com cópia em 1 clique, pacote `.zip` e impressão A4
