-- ============================================================================
-- Migration 0010: Ferramentas LGPD (aviso, termo, guarda, descarte, pedidos, incidentes)
-- Apenas aditiva: não altera nem apaga dados ou tabelas existentes.
-- Como desfazer:
--   alter table public.projetos drop column if exists acesso_engenheiro_motivo;
--   alter table public.projetos drop column if exists acesso_engenheiro_liberado_em;
--   alter table public.projetos drop column if exists descartado_em;
--   alter table public.projetos drop column if exists nao_descartar_motivo;
--   alter table public.projetos drop column if exists nao_descartar;
--   drop table if exists public.lgpd_incidentes;
--   drop table if exists public.lgpd_pedidos_titular;
--   drop table if exists public.lgpd_descartes;
--   drop table if exists public.lgpd_config_guarda;
--   drop table if exists public.lgpd_aceites_termo;
--   drop table if exists public.lgpd_documentos_legais;
-- ============================================================================

create table if not exists public.lgpd_documentos_legais (
  tipo text primary key check (tipo in ('aviso_privacidade', 'termo_uso_dados')),
  versao integer not null default 1,
  conteudo text not null default '',
  publicado boolean not null default false,
  publicado_em timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.lgpd_documentos_legais (tipo, versao, conteudo, publicado)
values
  ('aviso_privacidade', 1, '', false),
  ('termo_uso_dados', 1, '', false)
on conflict (tipo) do nothing;

create table if not exists public.lgpd_aceites_termo (
  id uuid primary key default gen_random_uuid(),
  usuario_id text not null,
  usuario_nome text not null,
  papel public.papel_usuario not null,
  versao integer not null,
  aceito_em timestamptz not null default now()
);

create index if not exists idx_lgpd_aceites_usuario
  on public.lgpd_aceites_termo (usuario_id, versao desc);

create table if not exists public.lgpd_config_guarda (
  id integer primary key default 1 check (id = 1),
  dias_documentos_cliente integer check (dias_documentos_cliente is null or dias_documentos_cliente > 0),
  dias_dados_projeto integer check (dias_dados_projeto is null or dias_dados_projeto > 0),
  dias_rascunhos integer check (dias_rascunhos is null or dias_rascunhos > 0),
  dias_registros_acesso integer check (dias_registros_acesso is null or dias_registros_acesso > 0),
  dias_acesso_engenheiro_pos_conclusao integer check (
    dias_acesso_engenheiro_pos_conclusao is null or dias_acesso_engenheiro_pos_conclusao >= 0
  ),
  descarte_habilitado boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.lgpd_config_guarda (id, descarte_habilitado)
values (1, false)
on conflict (id) do nothing;

create table if not exists public.lgpd_descartes (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null,
  codigo_projeto text not null,
  responsavel_id text not null,
  responsavel_nome text not null,
  motivo text not null,
  removeu_texto_livre boolean not null default false,
  removeu_docs_engenharia boolean not null default false,
  descartado_em timestamptz not null default now()
);

create table if not exists public.lgpd_pedidos_titular (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid references public.projetos (id) on delete set null,
  tipo text not null check (tipo in ('acesso', 'correcao', 'eliminacao', 'informacao')),
  data_pedido date not null default current_date,
  prazo date,
  situacao text not null default 'aberto' check (situacao in ('aberto', 'em_andamento', 'atendido', 'recusado')),
  resposta text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lgpd_incidentes (
  id uuid primary key default gen_random_uuid(),
  o_que_aconteceu text not null check (length(trim(o_que_aconteceu)) > 0),
  quando_soubemos timestamptz not null,
  dados_afetados text not null default '',
  pessoas_afetadas text not null default '',
  medidas_tomadas text not null default '',
  comunicacao_decisao text not null default '',
  autor_nome text not null,
  created_at timestamptz not null default now()
);

alter table public.projetos
  add column if not exists nao_descartar boolean not null default false,
  add column if not exists nao_descartar_motivo text,
  add column if not exists descartado_em timestamptz,
  add column if not exists acesso_engenheiro_liberado_em timestamptz,
  add column if not exists acesso_engenheiro_motivo text;
