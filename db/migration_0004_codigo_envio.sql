-- ============================================================================
-- Migration 0004: Gerar código HOM-AAAA-NNNN somente no primeiro envio
-- Não altera nem renumera projetos já existentes.
-- ============================================================================

create or replace function public.fn_gerar_codigo_projeto()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_ano integer;
  v_seq integer;
begin
  -- Rascunhos recebem identificador interno temporário sem consumir a sequência HOM-AAAA-NNNN
  if new.status = 'rascunho' and (new.codigo is null or length(trim(new.codigo)) = 0) then
    new.codigo := format('RASC-%s', replace(gen_random_uuid()::text, '-', ''));
    return new;
  end if;

  -- Ao sair de rascunho pela primeira vez (ou inserir já enviado), gera HOM-AAAA-NNNN de forma atômica
  if new.status <> 'rascunho'
     and (new.codigo is null or length(trim(new.codigo)) = 0 or new.codigo like 'RASC-%') then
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
  before insert or update on public.projetos
  for each row
  execute function public.fn_gerar_codigo_projeto();
