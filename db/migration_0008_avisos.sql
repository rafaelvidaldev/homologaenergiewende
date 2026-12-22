-- ============================================================================
-- Migration 0008: Sino de avisos, fila de e-mails (Resend) e preferências
-- Apenas aditiva: não altera nem apaga dados ou tabelas existentes.
-- Como desfazer:
--   drop table if exists public.preferencias_aviso;
--   drop table if exists public.fila_emails;
--   drop table if exists public.notificacoes;
-- ============================================================================

create table if not exists public.notificacoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  projeto_id uuid references public.projetos (id) on delete cascade,
  tipo text not null,
  titulo text not null,
  mensagem text not null,
  lida_em timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notificacoes_usuario
  on public.notificacoes (usuario_id, lida_em, created_at desc);

create table if not exists public.fila_emails (
  id uuid primary key default gen_random_uuid(),
  chave_idempotencia text not null unique,
  destinatario_usuario_id uuid references public.usuarios (id) on delete cascade,
  destinatario_email text not null,
  tipo text not null,
  projeto_id uuid references public.projetos (id) on delete cascade,
  assunto text not null,
  acao_label text not null default 'Abrir no sistema',
  url_destino text not null default '/',
  resumo_seguro text not null,
  status text not null default 'pendente' check (status in ('pendente', 'enviado', 'falha_definitiva')),
  tentativas integer not null default 0,
  proxima_tentativa_em timestamptz not null default now(),
  agrupamento_ate timestamptz,
  ultimo_erro text,
  enviado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_fila_emails_pendentes
  on public.fila_emails (status, proxima_tentativa_em, agrupamento_ate);

drop trigger if exists trg_fila_emails_updated_at on public.fila_emails;
create trigger trg_fila_emails_updated_at
  before update on public.fila_emails
  for each row
  execute function public.fn_set_updated_at();

create table if not exists public.preferencias_aviso (
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  tipo text not null,
  enviar_email boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (usuario_id, tipo)
);
