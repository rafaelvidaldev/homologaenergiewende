-- ============================================================================
-- Migration 0002: Melhorias no módulo de cadastro, mapa, UTM, créditos,
-- documentação ambiental (solo) e rastreabilidade de edições pós-envio.
-- Totalmente idempotente e retrocompatível com projetos existentes.
-- ============================================================================

-- Novas categorias de anexos ambientais
alter type public.categoria_anexo add value if not exists 'certidao_ambiental';
alter type public.categoria_anexo add value if not exists 'licenca_ambiental';

-- Novos campos na tabela projetos
alter table public.projetos
  add column if not exists classificacao_uc text
    check (
      classificacao_uc is null
      or classificacao_uc in ('residencial', 'comercial', 'industrial', 'rural', 'outros')
    ),
  add column if not exists demarcacoes jsonb not null default '[]'::jsonb,
  add column if not exists beneficiarias jsonb not null default '[]'::jsonb,
  add column if not exists situacao_ambiental text
    check (
      situacao_ambiental is null
      or situacao_ambiental in (
        'nao_avaliado',
        'possui_licenca',
        'dispensa_licenciamento',
        'em_andamento',
        'pendente_analise'
      )
    ),
  add column if not exists observacoes_ambiental text,
  add column if not exists versao integer not null default 1,
  add column if not exists editado_apos_envio boolean not null default false,
  add column if not exists editado_apos_envio_em timestamptz,
  add column if not exists editado_por_nome text;

-- Tabela de auditoria e versionamento de edições pós-envio
create table if not exists public.projeto_revisoes (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos (id) on delete cascade,
  versao integer not null,
  autor_nome text not null,
  autor_papel public.papel_usuario not null,
  campos_alterados jsonb not null default '[]'::jsonb,
  resumo text,
  visto_engenheiro boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_projeto_revisoes_projeto
  on public.projeto_revisoes (projeto_id, versao desc);

create index if not exists idx_projetos_classificacao_uc
  on public.projetos (classificacao_uc);
