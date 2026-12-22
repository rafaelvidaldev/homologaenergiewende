-- ============================================================================
-- Migration 0006: Prazos por etapa, feriados e pausas
-- Apenas aditiva: não altera nem apaga dados ou tabelas existentes.
-- Valores padrão de prazo ficam NULL até o admin preencher.
-- Como desfazer:
--   drop table if exists public.projeto_etapas_prazo;
--   drop table if exists public.feriados;
--   drop table if exists public.config_geral_prazos;
--   drop table if exists public.config_prazos;
-- ============================================================================

create table if not exists public.config_prazos (
  status public.status_homologacao primary key,
  dias integer check (dias is null or dias > 0),
  tipo_contagem text not null default 'uteis' check (tipo_contagem in ('uteis', 'corridos')),
  responsavel_padrao text,
  updated_at timestamptz not null default now()
);

insert into public.config_prazos (status, dias, tipo_contagem, responsavel_padrao)
values
  ('enviado', null, 'uteis', 'Engenheiro'),
  ('em_analise', null, 'uteis', 'Engenheiro'),
  ('pendencia', null, 'uteis', 'Responsável pela pendência'),
  ('protocolado', null, 'uteis', 'Celesc'),
  ('aprovado', null, 'uteis', 'EnergieWende'),
  ('vistoria', null, 'uteis', 'Celesc')
on conflict (status) do nothing;

create table if not exists public.config_geral_prazos (
  id integer primary key default 1 check (id = 1),
  antecedencia_alerta_dias integer not null default 2 check (antecedencia_alerta_dias >= 0 and antecedencia_alerta_dias <= 30),
  updated_at timestamptz not null default now()
);

insert into public.config_geral_prazos (id, antecedencia_alerta_dias)
values (1, 2)
on conflict (id) do nothing;

create table if not exists public.feriados (
  data date primary key,
  descricao text not null check (length(trim(descricao)) > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.projeto_etapas_prazo (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos (id) on delete cascade,
  status public.status_homologacao not null,
  responsavel text,
  inicio_em timestamptz not null,
  prazo_em timestamptz,
  concluido_em timestamptz,
  pausado_em timestamptz,
  dias_restantes_pausa integer,
  tipo_contagem text not null default 'uteis' check (tipo_contagem in ('uteis', 'corridos')),
  motivo_ajuste text,
  created_at timestamptz not null default now()
);

create index if not exists idx_projeto_etapas_prazo_projeto
  on public.projeto_etapas_prazo (projeto_id, created_at desc);
