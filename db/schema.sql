-- ============================================================================
-- Schema Neon (Lakebase Postgres) — Homologa EnergieWende
-- Idempotente: pode ser executado com segurança em branches novos ou existentes.
-- ============================================================================

do $$ begin
  create type public.papel_usuario as enum ('admin', 'engenheiro');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.status_homologacao as enum (
    'rascunho',
    'enviado',
    'em_analise',
    'pendencia',
    'protocolado',
    'aprovado',
    'vistoria',
    'ligado',
    'cancelado'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.tipo_equipamento as enum ('modulo', 'inversor', 'bateria');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.tipo_ligacao as enum ('monofasico', 'bifasico', 'trifasico');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.categoria_anexo as enum (
    'fatura',
    'documento_cliente',
    'foto_padrao',
    'foto_local',
    'procuracao',
    'outro_admin',
    'art',
    'diagrama_unifilar',
    'memorial',
    'parecer_acesso',
    'outro_engenharia'
  );
exception when duplicate_object then null;
end $$;

create table if not exists public.equipamentos (
  id uuid primary key default gen_random_uuid(),
  tipo public.tipo_equipamento not null,
  marca text not null check (length(trim(marca)) > 0),
  modelo text not null check (length(trim(modelo)) > 0),
  codigo text,
  registro_inmetro text,
  potencia_wp numeric(10, 2) check (potencia_wp is null or potencia_wp > 0),
  potencia_nominal_kw numeric(10, 3) check (potencia_nominal_kw is null or potencia_nominal_kw > 0),
  tipo_inversor text check (
    tipo_inversor is null or tipo_inversor in ('string', 'hibrido', 'microinversor')
  ),
  fases public.tipo_ligacao,
  capacidade_kwh numeric(10, 3) check (capacidade_kwh is null or capacidade_kwh > 0),
  tensao_nominal_v numeric(10, 2) check (tensao_nominal_v is null or tensao_nominal_v > 0),
  tecnologia text,
  datasheet_path text,
  certificado_inmetro_path text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint equipamentos_modulo_campos_chk check (
    tipo <> 'modulo' or (potencia_wp is not null and potencia_wp > 0)
  ),
  constraint equipamentos_inversor_campos_chk check (
    tipo <> 'inversor' or (
      potencia_nominal_kw is not null
      and potencia_nominal_kw > 0
      and fases is not null
    )
  ),
  constraint equipamentos_bateria_campos_chk check (
    tipo <> 'bateria' or (capacidade_kwh is not null and capacidade_kwh > 0)
  )
);

create table if not exists public.projeto_sequencias (
  ano integer primary key check (ano >= 2020 and ano <= 2100),
  ultimo_numero integer not null default 0 check (ultimo_numero >= 0)
);

create table if not exists public.projetos (
  id uuid primary key default gen_random_uuid(),
  codigo text unique not null,
  status public.status_homologacao not null default 'rascunho',

  tipo_pessoa text not null default 'fisica' check (tipo_pessoa in ('fisica', 'juridica')),
  nome text not null default '',
  documento text not null default '',
  data_nascimento date,
  email text not null default '',
  telefone text not null default '',

  numero_uc text not null default '',
  distribuidora text not null default 'Celesc',
  tipo_ligacao public.tipo_ligacao,
  disjuntor_geral_a integer check (disjuntor_geral_a is null or disjuntor_geral_a > 0),

  cep text not null default '',
  logradouro text not null default '',
  numero text not null default '',
  complemento text,
  bairro text not null default '',
  cidade text not null default '',
  uf text not null default 'SC',
  latitude numeric(9, 6) check (latitude is null or (latitude >= -90 and latitude <= 90)),
  longitude numeric(9, 6) check (longitude is null or (longitude >= -180 and longitude <= 180)),

  tipo_instalacao text check (
    tipo_instalacao is null or tipo_instalacao in ('telhado', 'solo', 'laje', 'carport', 'outro')
  ),
  tipo_telhado text check (
    tipo_telhado is null or tipo_telhado in ('ceramico', 'fibrocimento', 'metalico', 'outro')
  ),
  observacoes text,

  pendencia text,
  protocolo_celesc text,
  data_protocolo date,

  enviado_em timestamptz,
  visto_engenheiro_em timestamptz,
  atualizado_engenheiro_em timestamptz,
  visto_admin_em timestamptz,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projeto_itens (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos (id) on delete cascade,
  equipamento_id uuid not null references public.equipamentos (id) on delete restrict,
  quantidade integer not null check (quantidade > 0),
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.projeto_anexos (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos (id) on delete cascade,
  categoria public.categoria_anexo not null,
  nome_original text not null check (length(trim(nome_original)) > 0),
  path text not null unique check (length(trim(path)) > 0),
  tamanho_bytes bigint not null check (tamanho_bytes >= 0 and tamanho_bytes <= 26214400),
  mime_type text not null check (length(trim(mime_type)) > 0),
  enviado_por_papel public.papel_usuario not null,
  created_at timestamptz not null default now()
);

create table if not exists public.projeto_historico (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos (id) on delete cascade,
  status_anterior public.status_homologacao,
  status_novo public.status_homologacao not null,
  comentario text,
  autor_papel public.papel_usuario not null,
  created_at timestamptz not null default now()
);

create table if not exists public.arquivos_binarios (
  path text primary key,
  mime_type text not null,
  tamanho_bytes integer not null check (tamanho_bytes >= 0),
  dados bytea not null,
  created_at timestamptz not null default now()
);

-- Índices
create index if not exists idx_equipamentos_tipo_ativo on public.equipamentos (tipo, ativo);
create index if not exists idx_projetos_status on public.projetos (status);
create index if not exists idx_projetos_enviado_em on public.projetos (enviado_em desc nulls last);
create index if not exists idx_projetos_created_at on public.projetos (created_at desc);
create index if not exists idx_projeto_itens_projeto on public.projeto_itens (projeto_id);
create index if not exists idx_projeto_anexos_projeto on public.projeto_anexos (projeto_id);
create index if not exists idx_projeto_historico_projeto on public.projeto_historico (projeto_id, created_at desc);

-- Triggers
create or replace function public.fn_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_equipamentos_updated_at on public.equipamentos;
create trigger trg_equipamentos_updated_at
  before update on public.equipamentos
  for each row
  execute function public.fn_set_updated_at();

drop trigger if exists trg_projetos_updated_at on public.projetos;
create trigger trg_projetos_updated_at
  before update on public.projetos
  for each row
  execute function public.fn_set_updated_at();

create or replace function public.fn_gerar_codigo_projeto()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_ano integer;
  v_seq integer;
begin
  if new.codigo is null or length(trim(new.codigo)) = 0 then
    v_ano := extract(year from timezone('America/Sao_Paulo', now()))::integer;

    insert into public.projeto_sequencias (ano, ultimo_numero)
    values (v_ano, 1)
    on conflict (ano) do update
      set ultimo_numero = public.projeto_sequencias.ultimo_numero + 1
    returning ultimo_numero into v_seq;

    new.codigo := format('HOM-%s-%s', v_ano, lpad(v_seq::text, 4, '0'));
  end if;

  return new;
end;
$$;

drop trigger if exists trg_projetos_gerar_codigo on public.projetos;
create trigger trg_projetos_gerar_codigo
  before insert on public.projetos
  for each row
  execute function public.fn_gerar_codigo_projeto();
