-- ============================================================================
-- Migration 0007: Pendências estruturadas, respostas e vínculo com anexos
-- Apenas aditiva: não altera nem apaga dados ou tabelas existentes.
-- Como desfazer:
--   alter table public.projeto_anexos drop column if exists pendencia_id;
--   alter table public.projetos drop column if exists status_antes_pendencia;
--   drop table if exists public.projeto_pendencia_respostas;
--   drop table if exists public.projeto_pendencias;
-- ============================================================================

create table if not exists public.projeto_pendencias (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos (id) on delete cascade,
  titulo text not null check (length(trim(titulo)) > 0),
  descricao text not null default '',
  tipo text not null check (tipo in ('documento', 'dado_incorreto', 'equipamento', 'obra', 'celesc', 'outro')),
  responsavel text not null check (length(trim(responsavel)) > 0),
  prazo_em date,
  autor_id text not null,
  autor_nome text not null,
  autor_papel public.papel_usuario not null,
  situacao text not null default 'aberta' check (situacao in ('aberta', 'respondida', 'resolvida', 'cancelada')),
  motivo_cancelamento text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projeto_pendencias_projeto
  on public.projeto_pendencias (projeto_id, created_at desc);

drop trigger if exists trg_projeto_pendencias_updated_at on public.projeto_pendencias;
create trigger trg_projeto_pendencias_updated_at
  before update on public.projeto_pendencias
  for each row
  execute function public.fn_set_updated_at();

create table if not exists public.projeto_pendencia_respostas (
  id uuid primary key default gen_random_uuid(),
  pendencia_id uuid not null references public.projeto_pendencias (id) on delete cascade,
  texto text not null default '',
  autor_id text not null,
  autor_nome text not null,
  autor_papel public.papel_usuario not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_pendencia_respostas_pendencia
  on public.projeto_pendencia_respostas (pendencia_id, created_at asc);

alter table public.projetos
  add column if not exists status_antes_pendencia public.status_homologacao;

alter table public.projeto_anexos
  add column if not exists pendencia_id uuid references public.projeto_pendencias (id) on delete set null;
