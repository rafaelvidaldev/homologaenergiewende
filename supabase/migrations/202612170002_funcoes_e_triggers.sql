-- ============================================================================
-- Etapa 2 / Migration 0002: Funções auxiliares, triggers e RPCs
-- Projeto: Homologa EnergieWende
-- ============================================================================

-- Retorna o papel do usuário autenticado (usada em todas as políticas RLS)
create or replace function public.papel_atual()
returns public.papel_usuario
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select p.papel
  from public.perfis p
  where p.id = (select auth.uid())
  limit 1;
$$;

revoke all on function public.papel_atual() from public, anon;
grant execute on function public.papel_atual() to authenticated;

-- Trigger genérico para atualizar updated_at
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

create trigger trg_perfis_updated_at
  before update on public.perfis
  for each row
  execute function public.fn_set_updated_at();

create trigger trg_equipamentos_updated_at
  before update on public.equipamentos
  for each row
  execute function public.fn_set_updated_at();

create trigger trg_projetos_updated_at
  before update on public.projetos
  for each row
  execute function public.fn_set_updated_at();

-- Geração sequencial anual do código do projeto: HOM-AAAA-0001
create or replace function public.fn_gerar_codigo_projeto()
returns trigger
language plpgsql
security definer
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

create trigger trg_projetos_gerar_codigo
  before insert on public.projetos
  for each row
  execute function public.fn_gerar_codigo_projeto();

-- Registro automático no histórico sempre que o status mudar
create or replace function public.fn_registrar_historico_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_autor public.papel_usuario;
  v_comentario text;
begin
  v_autor := coalesce(public.papel_atual(), 'admin'::public.papel_usuario);
  v_comentario := nullif(trim(coalesce(current_setting('app.historico_comentario', true), '')), '');

  if tg_op = 'INSERT' then
    insert into public.projeto_historico (
      projeto_id,
      status_anterior,
      status_novo,
      comentario,
      autor_papel
    )
    values (
      new.id,
      null,
      new.status,
      v_comentario,
      v_autor
    );
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status then
    insert into public.projeto_historico (
      projeto_id,
      status_anterior,
      status_novo,
      comentario,
      autor_papel
    )
    values (
      new.id,
      old.status,
      new.status,
      v_comentario,
      v_autor
    );
  end if;

  return new;
end;
$$;

create trigger trg_projetos_historico_status
  after insert or update of status on public.projetos
  for each row
  execute function public.fn_registrar_historico_status();

-- RPC exclusiva para atualização de status/protocolo/pendência pela engenharia
create or replace function public.atualizar_homologacao(
  p_projeto_id uuid,
  p_status public.status_homologacao,
  p_pendencia text default null,
  p_protocolo text default null,
  p_data_protocolo date default null,
  p_comentario text default null
)
returns public.projetos
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_papel public.papel_usuario;
  v_atual public.projetos;
  v_atualizado public.projetos;
  v_pendencia_limpa text;
  v_protocolo_limpo text;
  v_comentario_limpo text;
begin
  if (select auth.uid()) is null then
    raise exception 'Usuário não autenticado.' using errcode = '42501';
  end if;

  v_papel := public.papel_atual();
  if v_papel is null or v_papel not in ('engenheiro', 'admin') then
    raise exception 'Sem permissão para atualizar homologação.' using errcode = '42501';
  end if;

  if p_status = 'rascunho' then
    raise exception 'Não é permitido voltar o projeto para rascunho.' using errcode = '22023';
  end if;

  v_pendencia_limpa := nullif(trim(coalesce(p_pendencia, '')), '');
  v_protocolo_limpo := nullif(trim(coalesce(p_protocolo, '')), '');
  v_comentario_limpo := nullif(trim(coalesce(p_comentario, '')), '');

  if p_status = 'pendencia' and v_pendencia_limpa is null then
    raise exception 'Descreva a pendência antes de salvar este status.' using errcode = '22023';
  end if;

  select *
  into v_atual
  from public.projetos
  where id = p_projeto_id
  for update;

  if not found then
    raise exception 'Projeto não encontrado.' using errcode = 'P0002';
  end if;

  if v_atual.status = 'rascunho' then
    raise exception 'Projetos em rascunho não podem ser alterados por esta rotina.' using errcode = '42501';
  end if;

  -- Passa o comentário para o trigger de histórico quando houver troca de status
  perform set_config('app.historico_comentario', coalesce(v_comentario_limpo, ''), true);

  update public.projetos
  set
    status = p_status,
    pendencia = v_pendencia_limpa,
    protocolo_celesc = v_protocolo_limpo,
    data_protocolo = p_data_protocolo,
    atualizado_engenheiro_em = now()
  where id = p_projeto_id
  returning * into v_atualizado;

  -- Limpa variável de sessão transacional
  perform set_config('app.historico_comentario', '', true);

  -- Se o status não mudou mas houve comentário, registra no histórico mesmo assim
  if v_atual.status = p_status and v_comentario_limpo is not null then
    insert into public.projeto_historico (
      projeto_id,
      status_anterior,
      status_novo,
      comentario,
      autor_papel
    )
    values (
      p_projeto_id,
      v_atual.status,
      p_status,
      v_comentario_limpo,
      v_papel
    );
  end if;

  return v_atualizado;
end;
$$;

revoke all on function public.atualizar_homologacao(
  uuid,
  public.status_homologacao,
  text,
  text,
  date,
  text
) from public, anon;

grant execute on function public.atualizar_homologacao(
  uuid,
  public.status_homologacao,
  text,
  text,
  date,
  text
) to authenticated;

-- RPC para marcar visualização do projeto (engenheiro ou admin)
create or replace function public.marcar_visto(p_projeto_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_papel public.papel_usuario;
begin
  if (select auth.uid()) is null then
    raise exception 'Usuário não autenticado.' using errcode = '42501';
  end if;

  v_papel := public.papel_atual();
  if v_papel = 'engenheiro' then
    update public.projetos
    set visto_engenheiro_em = coalesce(visto_engenheiro_em, now())
    where id = p_projeto_id
      and status <> 'rascunho';
  elsif v_papel = 'admin' then
    update public.projetos
    set visto_admin_em = now()
    where id = p_projeto_id;
  else
    raise exception 'Perfil sem permissão.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.marcar_visto(uuid) from public, anon;
grant execute on function public.marcar_visto(uuid) to authenticated;
