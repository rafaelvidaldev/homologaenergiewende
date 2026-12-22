-- ============================================================================
-- Migration 0005: Acesso individual, tokens de senha, rate limit e auditoria de anexos
-- Apenas aditiva: não altera nem apaga dados ou tabelas existentes.
-- Como desfazer:
--   drop table if exists public.acessos_anexos;
--   drop table if exists public.tentativas_login;
--   drop table if exists public.tokens_acesso;
--   drop table if exists public.usuarios;
--   alter table public.projeto_historico drop column if exists autor_nome;
-- ============================================================================

create table if not exists public.usuarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  email text not null unique check (length(trim(email)) > 0),
  papel public.papel_usuario not null,
  senha_hash text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_usuarios_email_lower on public.usuarios (lower(email));
create index if not exists idx_usuarios_papel_ativo on public.usuarios (papel, ativo);

drop trigger if exists trg_usuarios_updated_at on public.usuarios;
create trigger trg_usuarios_updated_at
  before update on public.usuarios
  for each row
  execute function public.fn_set_updated_at();

create table if not exists public.tokens_acesso (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  token_hash text not null unique,
  tipo text not null check (tipo in ('primeiro_acesso', 'redefinicao')),
  expira_em timestamptz not null,
  usado_em timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_tokens_acesso_usuario on public.tokens_acesso (usuario_id, created_at desc);

create table if not exists public.tentativas_login (
  chave_hash text primary key,
  tentativas integer not null default 0,
  bloqueado_ate timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.acessos_anexos (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid references public.projetos (id) on delete cascade,
  anexo_id uuid,
  path text not null,
  acao text not null check (acao in ('visualizar', 'baixar', 'zip')),
  usuario_id text not null,
  usuario_nome text not null,
  papel public.papel_usuario not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_acessos_anexos_projeto on public.acessos_anexos (projeto_id, created_at desc);

alter table public.projeto_historico
  add column if not exists autor_nome text;
