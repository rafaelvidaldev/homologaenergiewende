-- ============================================================================
-- Script de teste de RLS e RPCs — Homologa EnergieWende
-- ============================================================================
-- Execute no SQL Editor do Supabase após rodar as migrations.
-- Tudo roda dentro de uma transação com ROLLBACK ao final, sem deixar lixo.
-- Se alguma asserção falhar, o script interrompe com RAISE EXCEPTION.
-- ============================================================================

begin;

do $$
declare
  v_admin_id uuid := '00000000-0000-4000-8000-0000000000a1';
  v_eng_id uuid := '00000000-0000-4000-8000-0000000000b2';
  v_proj_rascunho_id uuid;
  v_proj_enviado_id uuid;
  v_codigo_gerado text;
  v_anexo_admin_id uuid;
  v_count integer;
  v_rows integer;
  v_visto timestamptz;
  v_atualizado timestamptz;
  v_hist_comentario text;
  v_falhou_como_esperado boolean;
begin
  -- 1. Criar usuários temporários em auth.users e perfis
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_admin_id, 'authenticated', 'authenticated', 'admin-rls-test@local.invalid', '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_eng_id, 'authenticated', 'authenticated', 'eng-rls-test@local.invalid', '{}'::jsonb, '{}'::jsonb, now(), now())
  on conflict (id) do nothing;

  insert into public.perfis (id, papel, nome)
  values
    (v_admin_id, 'admin', 'Admin Teste'),
    (v_eng_id, 'engenheiro', 'Engenheiro Teste')
  on conflict (id) do update set papel = excluded.papel, nome = excluded.nome;

  -- 2. Como admin, criar um projeto rascunho, um enviado e um anexo do admin
  insert into public.projetos (status, nome, cidade, created_by)
  values ('rascunho', 'Cliente Rascunho', 'Videira', v_admin_id)
  returning id into v_proj_rascunho_id;

  insert into public.projetos (status, nome, cidade, enviado_em, created_by)
  values ('enviado', 'Cliente Enviado', 'Videira', now(), v_admin_id)
  returning id, codigo into v_proj_enviado_id, v_codigo_gerado;

  if v_codigo_gerado !~ '^HOM-\d{4}-\d{4}$' then
    raise exception 'Código gerado fora do padrão HOM-AAAA-0001: %', v_codigo_gerado;
  end if;

  insert into public.projeto_anexos (
    projeto_id,
    categoria,
    nome_original,
    path,
    tamanho_bytes,
    mime_type,
    enviado_por_papel
  )
  values (
    v_proj_enviado_id,
    'fatura',
    'fatura.pdf',
    format('projetos/%s/fatura/teste-fatura.pdf', v_proj_enviado_id),
    1024,
    'application/pdf',
    'admin'
  )
  returning id into v_anexo_admin_id;

  -- 3. Simular sessão autenticada como ENGENHEIRO
  execute 'set local role authenticated';
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_eng_id::text, 'role', 'authenticated')::text,
    true
  );

  if public.papel_atual() <> 'engenheiro' then
    raise exception 'Esperado papel_atual() = engenheiro, obtido: %', public.papel_atual();
  end if;

  -- 3.1 Engenheiro NÃO vê projeto em rascunho
  select count(*) into v_count
  from public.projetos
  where id = v_proj_rascunho_id;

  if v_count <> 0 then
    raise exception 'FALHA RLS: engenheiro conseguiu ver projeto em rascunho.';
  end if;

  -- 3.2 Engenheiro VÊ projeto enviado
  select count(*) into v_count
  from public.projetos
  where id = v_proj_enviado_id;

  if v_count <> 1 then
    raise exception 'FALHA RLS: engenheiro não conseguiu ver projeto enviado.';
  end if;

  -- 3.3 Engenheiro NÃO faz UPDATE direto em projetos
  update public.projetos
  set nome = 'Nome Alterado Indevidamente'
  where id = v_proj_enviado_id;

  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FALHA RLS: engenheiro conseguiu fazer UPDATE direto em projetos.';
  end if;

  -- 3.4 Engenheiro NÃO apaga anexo
  delete from public.projeto_anexos
  where id = v_anexo_admin_id;

  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'FALHA RLS: engenheiro conseguiu apagar anexo.';
  end if;

  -- 3.5 Engenheiro NÃO insere anexo em categoria exclusiva do admin
  v_falhou_como_esperado := false;
  begin
    insert into public.projeto_anexos (
      projeto_id, categoria, nome_original, path, tamanho_bytes, mime_type, enviado_por_papel
    )
    values (
      v_proj_enviado_id,
      'fatura',
      'fatura-indevida.pdf',
      format('projetos/%s/fatura/indevida.pdf', v_proj_enviado_id),
      512,
      'application/pdf',
      'engenheiro'
    );
  exception when insufficient_privilege then
    v_falhou_como_esperado := true;
  end;

  if not v_falhou_como_esperado then
    raise exception 'FALHA RLS: engenheiro conseguiu inserir anexo em categoria de admin.';
  end if;

  -- 3.6 Engenheiro CONSEGUE inserir anexo em categoria da engenharia
  insert into public.projeto_anexos (
    projeto_id, categoria, nome_original, path, tamanho_bytes, mime_type, enviado_por_papel
  )
  values (
    v_proj_enviado_id,
    'art',
    'art-assinada.pdf',
    format('projetos/%s/art/art-assinada.pdf', v_proj_enviado_id),
    2048,
    'application/pdf',
    'engenheiro'
  );

  -- 3.7 Engenheiro marca visto via RPC
  perform public.marcar_visto(v_proj_enviado_id);

  select visto_engenheiro_em into v_visto
  from public.projetos
  where id = v_proj_enviado_id;

  if v_visto is null then
    raise exception 'FALHA RPC: marcar_visto não preencheu visto_engenheiro_em.';
  end if;

  -- 3.8 Engenheiro NÃO pode voltar projeto para rascunho via RPC
  v_falhou_como_esperado := false;
  begin
    perform public.atualizar_homologacao(
      v_proj_enviado_id,
      'rascunho',
      null,
      null,
      null,
      'Tentativa de voltar para rascunho'
    );
  exception when others then
    v_falhou_como_esperado := true;
  end;

  if not v_falhou_como_esperado then
    raise exception 'FALHA RPC: atualizar_homologacao permitiu voltar para rascunho.';
  end if;

  -- 3.9 Engenheiro atualiza status via RPC e grava histórico com comentário
  perform public.atualizar_homologacao(
    v_proj_enviado_id,
    'em_analise',
    null,
    'CELESC-2026-999',
    current_date,
    'Documentação recebida, iniciando análise.'
  );

  select atualizado_engenheiro_em into v_atualizado
  from public.projetos
  where id = v_proj_enviado_id;

  if v_atualizado is null then
    raise exception 'FALHA RPC: atualizar_homologacao não preencheu atualizado_engenheiro_em.';
  end if;

  select comentario into v_hist_comentario
  from public.projeto_historico
  where projeto_id = v_proj_enviado_id
    and status_novo = 'em_analise'
  order by created_at desc
  limit 1;

  if v_hist_comentario <> 'Documentação recebida, iniciando análise.' then
    raise exception 'FALHA HISTÓRICO: comentário esperado não encontrado. Obtido: %', v_hist_comentario;
  end if;

  -- 4. Simular papel ANON: não pode ler projetos
  execute 'set local role anon';
  v_falhou_como_esperado := false;
  begin
    perform 1 from public.projetos limit 1;
  exception when insufficient_privilege then
    v_falhou_como_esperado := true;
  end;

  if not v_falhou_como_esperado then
    raise exception 'FALHA RLS/GRANT: papel anon conseguiu consultar public.projetos.';
  end if;

  raise notice 'SUCESSO: Todos os testes de RLS, triggers e RPCs passaram.';
end $$;

rollback;
