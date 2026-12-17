-- ============================================================================
-- Seed de perfis — Homologa EnergieWende
-- ============================================================================
--
-- COMO USAR:
-- 1. No painel do Supabase, acesse Authentication -> Users.
-- 2. Crie os dois usuários manualmente (com o cadastro público desativado):
--    - Admin (Rafael): seu e-mail e senha.
--    - Engenheiro: o mesmo e-mail configurado em VITE_ENGENHEIRO_EMAIL e a
--      senha que será entregue ao engenheiro.
-- 3. Copie o UUID (coluna "User UID") de cada usuário.
-- 4. Substitua os placeholders abaixo pelos UUIDs reais e execute este script
--    no SQL Editor do Supabase.
--
-- IMPORTANTE: nunca commite UUIDs reais de produção nem senhas neste arquivo.
-- ============================================================================

insert into public.perfis (id, papel, nome)
values
  -- Substitua pelo User UID do admin (Rafael)
  ('00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Rafael Vidal'),
  -- Substitua pelo User UID do engenheiro (VITE_ENGENHEIRO_EMAIL)
  ('00000000-0000-0000-0000-000000000002'::uuid, 'engenheiro', 'Engenharia Celesc')
on conflict (id) do update
set
  papel = excluded.papel,
  nome = excluded.nome;
