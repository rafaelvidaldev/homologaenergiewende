-- ============================================================================
-- Migration 0003: Checklist de conferência da engenharia por projeto
-- ============================================================================

alter table public.projetos
  add column if not exists checklist_engenharia jsonb not null default '{}'::jsonb;
