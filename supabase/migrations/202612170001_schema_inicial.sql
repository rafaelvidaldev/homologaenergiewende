-- ============================================================================
-- Etapa 2 / Migration 0001: Enums, tabelas, constraints e índices
-- Projeto: Homologa EnergieWende
-- ============================================================================

-- Enums
create type public.papel_usuario as enum ('admin', 'engenheiro');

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

create type public.tipo_equipamento as enum ('modulo', 'inversor', 'bateria');

create type public.tipo_ligacao as enum ('monofasico', 'bifasico', 'trifasico');

create type public.categoria_anexo as enum (
  -- Categorias enviadas pela EnergieWende (admin)
  'fatura',
  'documento_cliente',
  'foto_padrao',
  'foto_local',
  'procuracao',
  'outro_admin',
  -- Categorias enviadas pela engenharia
  'art',
  'diagrama_unifilar',
  'memorial',
  'parecer_acesso',
  'outro_engenharia'
);

-- Tabela de perfis (vinculada a auth.users)
create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  papel public.papel_usuario not null,
  nome text not null check (length(trim(nome)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Catálogo de equipamentos reaproveitável
create table public.equipamentos (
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

-- Controle sequencial anual para geração do código HOM-AAAA-0001
create table public.projeto_sequencias (
  ano integer primary key check (ano >= 2020 and ano <= 2100),
  ultimo_numero integer not null default 0 check (ultimo_numero >= 0)
);

-- Projetos de homologação
create table public.projetos (
  id uuid primary key default gen_random_uuid(),
  codigo text unique not null,
  status public.status_homologacao not null default 'rascunho',

  -- Cliente
  tipo_pessoa text not null default 'fisica' check (tipo_pessoa in ('fisica', 'juridica')),
  nome text not null default '',
  documento text not null default '',
  data_nascimento date,
  email text not null default '',
  telefone text not null default '',

  -- Unidade consumidora e padrão
  numero_uc text not null default '',
  distribuidora text not null default 'Celesc',
  tipo_ligacao public.tipo_ligacao,
  disjuntor_geral_a integer check (disjuntor_geral_a is null or disjuntor_geral_a > 0),

  -- Endereço da instalação
  cep text not null default '',
  logradouro text not null default '',
  numero text not null default '',
  complemento text,
  bairro text not null default '',
  cidade text not null default '',
  uf text not null default 'SC',
  latitude numeric(9, 6) check (latitude is null or (latitude >= -90 and latitude <= 90)),
  longitude numeric(9, 6) check (longitude is null or (longitude >= -180 and longitude <= 180)),

  -- Instalação
  tipo_instalacao text check (
    tipo_instalacao is null or tipo_instalacao in ('telhado', 'solo', 'laje', 'carport', 'outro')
  ),
  tipo_telhado text check (
    tipo_telhado is null or tipo_telhado in ('ceramico', 'fibrocimento', 'metalico', 'outro')
  ),
  observacoes text,

  -- Campos do engenheiro
  pendencia text,
  protocolo_celesc text,
  data_protocolo date,

  -- Controle
  enviado_em timestamptz,
  visto_engenheiro_em timestamptz,
  atualizado_engenheiro_em timestamptz,
  visto_admin_em timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Itens de equipamentos do projeto (snapshot imutável do catálogo)
create table public.projeto_itens (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos (id) on delete cascade,
  equipamento_id uuid not null references public.equipamentos (id) on delete restrict,
  quantidade integer not null check (quantidade > 0),
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

-- Anexos do projeto
create table public.projeto_anexos (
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

-- Histórico de status do projeto
create table public.projeto_historico (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos (id) on delete cascade,
  status_anterior public.status_homologacao,
  status_novo public.status_homologacao not null,
  comentario text,
  autor_papel public.papel_usuario not null,
  created_at timestamptz not null default now()
);

-- Índices
create index idx_equipamentos_tipo_ativo on public.equipamentos (tipo, ativo);
create index idx_projetos_status on public.projetos (status);
create index idx_projetos_enviado_em on public.projetos (enviado_em desc nulls last);
create index idx_projetos_created_at on public.projetos (created_at desc);
create index idx_projeto_itens_projeto on public.projeto_itens (projeto_id);
create index idx_projeto_anexos_projeto on public.projeto_anexos (projeto_id);
create index idx_projeto_historico_projeto on public.projeto_historico (projeto_id, created_at desc);
