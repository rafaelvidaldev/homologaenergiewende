-- ============================================================================
-- Migration 0009: Link público do cliente e rate limit público
-- Apenas aditiva: não altera nem apaga dados ou tabelas existentes.
-- Como desfazer:
--   drop table if exists public.rate_limit_publico;
--   drop table if exists public.projeto_links_publicos;
-- ============================================================================

create table if not exists public.projeto_links_publicos (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null unique references public.projetos (id) on delete cascade,
  token_hash text not null unique,
  ativo boolean not null default false,
  expira_em timestamptz not null,
  mensagem_cliente text,
  mensagem_liberada boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_projeto_links_publicos_updated_at on public.projeto_links_publicos;
create trigger trg_projeto_links_publicos_updated_at
  before update on public.projeto_links_publicos
  for each row
  execute function public.fn_set_updated_at();

create table if not exists public.rate_limit_publico (
  chave_hash text primary key,
  contagem integer not null default 1,
  janela_ate timestamptz not null
);
