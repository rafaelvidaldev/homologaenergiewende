-- ============================================================================
-- Etapa 2 / Migration 0003: RLS em todas as tabelas + Storage privado
-- Projeto: Homologa EnergieWende
-- ============================================================================

-- Ativar RLS em todas as tabelas do schema public
alter table public.perfis enable row level security;
alter table public.equipamentos enable row level security;
alter table public.projeto_sequencias enable row level security;
alter table public.projetos enable row level security;
alter table public.projeto_itens enable row level security;
alter table public.projeto_anexos enable row level security;
alter table public.projeto_historico enable row level security;

-- Defesa em profundidade: remover qualquer privilégio do papel anon
revoke all on table public.perfis from anon;
revoke all on table public.equipamentos from anon;
revoke all on table public.projeto_sequencias from anon;
revoke all on table public.projetos from anon;
revoke all on table public.projeto_itens from anon;
revoke all on table public.projeto_anexos from anon;
revoke all on table public.projeto_historico from anon;

-- Garantir privilégios mínimos para authenticated (filtrados por RLS)
grant select, insert, update, delete on table public.perfis to authenticated;
grant select, insert, update, delete on table public.equipamentos to authenticated;
grant select, insert, update, delete on table public.projetos to authenticated;
grant select, insert, update, delete on table public.projeto_itens to authenticated;
grant select, insert, update, delete on table public.projeto_anexos to authenticated;
grant select, insert, update, delete on table public.projeto_historico to authenticated;

-- ----------------------------------------------------------------------------
-- Políticas: perfis
-- ----------------------------------------------------------------------------
create policy "perfis_select_proprio_ou_admin"
  on public.perfis
  for select
  to authenticated
  using (
    id = (select auth.uid())
    or public.papel_atual() = 'admin'
  );

create policy "perfis_admin_insert"
  on public.perfis
  for insert
  to authenticated
  with check (public.papel_atual() = 'admin');

create policy "perfis_admin_update"
  on public.perfis
  for update
  to authenticated
  using (public.papel_atual() = 'admin')
  with check (public.papel_atual() = 'admin');

create policy "perfis_admin_delete"
  on public.perfis
  for delete
  to authenticated
  using (public.papel_atual() = 'admin');

-- ----------------------------------------------------------------------------
-- Políticas: equipamentos
-- ----------------------------------------------------------------------------
create policy "equipamentos_select_autenticados_com_perfil"
  on public.equipamentos
  for select
  to authenticated
  using (public.papel_atual() in ('admin', 'engenheiro'));

create policy "equipamentos_admin_insert"
  on public.equipamentos
  for insert
  to authenticated
  with check (public.papel_atual() = 'admin');

create policy "equipamentos_admin_update"
  on public.equipamentos
  for update
  to authenticated
  using (public.papel_atual() = 'admin')
  with check (public.papel_atual() = 'admin');

create policy "equipamentos_admin_delete"
  on public.equipamentos
  for delete
  to authenticated
  using (public.papel_atual() = 'admin');

-- ----------------------------------------------------------------------------
-- Políticas: projetos
-- ----------------------------------------------------------------------------
create policy "projetos_admin_select"
  on public.projetos
  for select
  to authenticated
  using (public.papel_atual() = 'admin');

create policy "projetos_engenheiro_select_nao_rascunho"
  on public.projetos
  for select
  to authenticated
  using (
    public.papel_atual() = 'engenheiro'
    and status <> 'rascunho'
  );

create policy "projetos_admin_insert"
  on public.projetos
  for insert
  to authenticated
  with check (public.papel_atual() = 'admin');

create policy "projetos_admin_update"
  on public.projetos
  for update
  to authenticated
  using (public.papel_atual() = 'admin')
  with check (public.papel_atual() = 'admin');

create policy "projetos_admin_delete"
  on public.projetos
  for delete
  to authenticated
  using (public.papel_atual() = 'admin');

-- Nota: engenheiro NÃO possui política de UPDATE/INSERT/DELETE em projetos.
-- Toda alteração do engenheiro passa obrigatoriamente pelas RPCs
-- public.atualizar_homologacao e public.marcar_visto.

-- ----------------------------------------------------------------------------
-- Políticas: projeto_itens
-- ----------------------------------------------------------------------------
create policy "projeto_itens_admin_select"
  on public.projeto_itens
  for select
  to authenticated
  using (public.papel_atual() = 'admin');

create policy "projeto_itens_engenheiro_select"
  on public.projeto_itens
  for select
  to authenticated
  using (
    public.papel_atual() = 'engenheiro'
    and exists (
      select 1
      from public.projetos p
      where p.id = projeto_itens.projeto_id
        and p.status <> 'rascunho'
    )
  );

create policy "projeto_itens_admin_insert"
  on public.projeto_itens
  for insert
  to authenticated
  with check (public.papel_atual() = 'admin');

create policy "projeto_itens_admin_update"
  on public.projeto_itens
  for update
  to authenticated
  using (public.papel_atual() = 'admin')
  with check (public.papel_atual() = 'admin');

create policy "projeto_itens_admin_delete"
  on public.projeto_itens
  for delete
  to authenticated
  using (public.papel_atual() = 'admin');

-- ----------------------------------------------------------------------------
-- Políticas: projeto_anexos
-- ----------------------------------------------------------------------------
create policy "projeto_anexos_admin_select"
  on public.projeto_anexos
  for select
  to authenticated
  using (public.papel_atual() = 'admin');

create policy "projeto_anexos_engenheiro_select"
  on public.projeto_anexos
  for select
  to authenticated
  using (
    public.papel_atual() = 'engenheiro'
    and exists (
      select 1
      from public.projetos p
      where p.id = projeto_anexos.projeto_id
        and p.status <> 'rascunho'
    )
  );

create policy "projeto_anexos_admin_insert"
  on public.projeto_anexos
  for insert
  to authenticated
  with check (public.papel_atual() = 'admin');

create policy "projeto_anexos_engenheiro_insert_categorias_engenharia"
  on public.projeto_anexos
  for insert
  to authenticated
  with check (
    public.papel_atual() = 'engenheiro'
    and enviado_por_papel = 'engenheiro'
    and categoria in (
      'art',
      'diagrama_unifilar',
      'memorial',
      'parecer_acesso',
      'outro_engenharia'
    )
    and exists (
      select 1
      from public.projetos p
      where p.id = projeto_anexos.projeto_id
        and p.status <> 'rascunho'
    )
  );

create policy "projeto_anexos_admin_update"
  on public.projeto_anexos
  for update
  to authenticated
  using (public.papel_atual() = 'admin')
  with check (public.papel_atual() = 'admin');

create policy "projeto_anexos_admin_delete"
  on public.projeto_anexos
  for delete
  to authenticated
  using (public.papel_atual() = 'admin');

-- ----------------------------------------------------------------------------
-- Políticas: projeto_historico
-- ----------------------------------------------------------------------------
create policy "projeto_historico_admin_select"
  on public.projeto_historico
  for select
  to authenticated
  using (public.papel_atual() = 'admin');

create policy "projeto_historico_engenheiro_select"
  on public.projeto_historico
  for select
  to authenticated
  using (
    public.papel_atual() = 'engenheiro'
    and exists (
      select 1
      from public.projetos p
      where p.id = projeto_historico.projeto_id
        and p.status <> 'rascunho'
    )
  );

create policy "projeto_historico_admin_insert"
  on public.projeto_historico
  for insert
  to authenticated
  with check (public.papel_atual() = 'admin');

create policy "projeto_historico_admin_delete"
  on public.projeto_historico
  for delete
  to authenticated
  using (public.papel_atual() = 'admin');

-- ----------------------------------------------------------------------------
-- Storage: bucket privado "homologacao" (25 MB, PDF/JPG/PNG/WEBP/HEIC)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'homologacao',
  'homologacao',
  false,
  26214400,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Políticas de Storage
create policy "storage_homologacao_admin_select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'homologacao'
    and public.papel_atual() = 'admin'
  );

create policy "storage_homologacao_admin_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'homologacao'
    and public.papel_atual() = 'admin'
  );

create policy "storage_homologacao_admin_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'homologacao'
    and public.papel_atual() = 'admin'
  )
  with check (
    bucket_id = 'homologacao'
    and public.papel_atual() = 'admin'
  );

create policy "storage_homologacao_admin_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'homologacao'
    and public.papel_atual() = 'admin'
  );

create policy "storage_homologacao_engenheiro_select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'homologacao'
    and public.papel_atual() = 'engenheiro'
  );

create policy "storage_homologacao_engenheiro_insert_engenharia"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'homologacao'
    and public.papel_atual() = 'engenheiro'
    and (storage.foldername(name))[1] = 'projetos'
    and (storage.foldername(name))[3] in (
      'art',
      'diagrama_unifilar',
      'memorial',
      'parecer_acesso',
      'outro_engenharia'
    )
    and exists (
      select 1
      from public.projetos p
      where p.id::text = (storage.foldername(name))[2]
        and p.status <> 'rascunho'
    )
  );
