import type { PoolClient } from 'pg';

export type TipoContagem = 'uteis' | 'corridos';

const STATUS_SEM_PRAZO = new Set(['rascunho', 'ligado', 'cancelado']);

function dataCivilSp(valor: Date | string): string {
  const dt = typeof valor === 'string' ? new Date(valor) : valor;
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

function parseUtcDate(dataIso: string): Date {
  const [y, m, d] = dataIso.split('-').map((n) => Number.parseInt(n, 10));
  return new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
}

function formatUtcDate(dt: Date): string {
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function addOneDay(dataIso: string): string {
  const dt = parseUtcDate(dataIso);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return formatUtcDate(dt);
}

function isBusinessDay(dataIso: string, feriados: ReadonlySet<string>): boolean {
  const day = parseUtcDate(dataIso).getUTCDay();
  if (day === 0 || day === 6) return false;
  return !feriados.has(dataIso);
}

export function calcularVencimentoServidor(
  inicioEm: Date,
  dias: number,
  tipoContagem: TipoContagem,
  feriados: readonly string[],
): string | null {
  if (!Number.isInteger(dias) || dias <= 0) return null;
  let cursor = dataCivilSp(inicioEm);
  if (!cursor) return null;
  const feriadosSet = new Set(feriados.map((f) => f.slice(0, 10)));
  let contados = 0;
  while (contados < dias) {
    cursor = addOneDay(cursor);
    if (tipoContagem === 'corridos' || isBusinessDay(cursor, feriadosSet)) {
      contados += 1;
    }
  }
  return `${cursor}T23:59:59-03:00`;
}

export function calcularRestantesServidor(
  agora: Date,
  prazoEm: Date,
  tipoContagem: TipoContagem,
  feriados: readonly string[],
): number {
  const hoje = dataCivilSp(agora);
  const venc = dataCivilSp(prazoEm);
  if (!hoje || !venc || hoje === venc) return 0;
  const feriadosSet = new Set(feriados.map((f) => f.slice(0, 10)));
  const dir = hoje < venc ? 1 : -1;
  let cursor = dir === 1 ? hoje : venc;
  const alvo = dir === 1 ? venc : hoje;
  let total = 0;
  while (cursor < alvo) {
    cursor = addOneDay(cursor);
    if (tipoContagem === 'corridos' || isBusinessDay(cursor, feriadosSet)) {
      total += 1;
    }
  }
  return dir * total;
}

export async function registrarTransicaoEtapaPrazo(
  client: PoolClient,
  params: {
    projetoId: string;
    statusAnterior: string | null;
    statusNovo: string;
    responsavelOverride?: string | null;
  },
): Promise<void> {
  const { projetoId, statusAnterior, statusNovo, responsavelOverride } = params;
  if (statusAnterior === statusNovo) return;

  const agora = new Date();
  const feriadosRes = await client.query<{ data: string }>('select data::text as data from public.feriados');
  const feriados = feriadosRes.rows.map((r) => String(r.data).slice(0, 10));

  // 1. Se entrando em pendência: pausa a etapa anterior aberta (mantendo dias restantes)
  if (statusNovo === 'pendencia') {
    const abertaRes = await client.query<{
      id: string;
      prazo_em: string | null;
      tipo_contagem: TipoContagem;
    }>(
      `select id, prazo_em, tipo_contagem
       from public.projeto_etapas_prazo
       where projeto_id = $1 and concluido_em is null and pausado_em is null
       order by created_at desc
       limit 1`,
      [projetoId],
    );
    const aberta = abertaRes.rows[0];
    if (aberta) {
      const restantes = aberta.prazo_em
        ? Math.max(0, calcularRestantesServidor(agora, new Date(aberta.prazo_em), aberta.tipo_contagem, feriados))
        : null;
      await client.query(
        `update public.projeto_etapas_prazo
         set pausado_em = $1, dias_restantes_pausa = $2
         where id = $3`,
        [agora.toISOString(), restantes, aberta.id],
      );
    }
  } else {
    // 2. Se saindo de outra etapa (não pendência -> pendência), conclui etapas anteriores abertas (exceto pausada se voltarmos a ela)
    if (statusAnterior === 'pendencia') {
      // Conclui a etapa de pendência
      await client.query(
        `update public.projeto_etapas_prazo
         set concluido_em = $1
         where projeto_id = $2 and status = 'pendencia' and concluido_em is null`,
        [agora.toISOString(), projetoId],
      );

      // Verifica se existe etapa anterior pausada para retomar com os dias restantes
      const pausadaRes = await client.query<{
        id: string;
        status: string;
        responsavel: string | null;
        dias_restantes_pausa: number | null;
        tipo_contagem: TipoContagem;
      }>(
        `select id, status, responsavel, dias_restantes_pausa, tipo_contagem
         from public.projeto_etapas_prazo
         where projeto_id = $1 and pausado_em is not null and concluido_em is null and status = $2
         order by created_at desc
         limit 1`,
        [projetoId, statusNovo],
      );
      const pausada = pausadaRes.rows[0];
      if (pausada) {
        await client.query(
          `update public.projeto_etapas_prazo set concluido_em = $1 where id = $2`,
          [agora.toISOString(), pausada.id],
        );
        const novoPrazo =
          pausada.dias_restantes_pausa != null && pausada.dias_restantes_pausa > 0
            ? calcularVencimentoServidor(agora, pausada.dias_restantes_pausa, pausada.tipo_contagem, feriados)
            : null;
        await client.query(
          `insert into public.projeto_etapas_prazo (
            projeto_id, status, responsavel, inicio_em, prazo_em, tipo_contagem
          ) values ($1, $2, $3, $4, $5, $6)`,
          [
            projetoId,
            statusNovo,
            responsavelOverride ?? pausada.responsavel,
            agora.toISOString(),
            novoPrazo,
            pausada.tipo_contagem,
          ],
        );
        return;
      }

      // Se mudou para outro status diferente do pausado, encerra a etapa pausada também
      await client.query(
        `update public.projeto_etapas_prazo
         set concluido_em = $1
         where projeto_id = $2 and concluido_em is null`,
        [agora.toISOString(), projetoId],
      );
    } else {
      await client.query(
        `update public.projeto_etapas_prazo
         set concluido_em = $1
         where projeto_id = $2 and concluido_em is null`,
        [agora.toISOString(), projetoId],
      );
    }
  }

  if (STATUS_SEM_PRAZO.has(statusNovo)) {
    return;
  }

  const cfgRes = await client.query<{
    dias: number | null;
    tipo_contagem: TipoContagem;
    responsavel_padrao: string | null;
  }>(
    `select dias, tipo_contagem, responsavel_padrao
     from public.config_prazos
     where status = $1`,
    [statusNovo],
  );
  const cfg = cfgRes.rows[0];
  const tipoContagem: TipoContagem = cfg?.tipo_contagem === 'corridos' ? 'corridos' : 'uteis';
  const responsavel = responsavelOverride ?? cfg?.responsavel_padrao ?? null;
  const prazoEm =
    cfg?.dias && cfg.dias > 0
      ? calcularVencimentoServidor(agora, cfg.dias, tipoContagem, feriados)
      : null;

  await client.query(
    `insert into public.projeto_etapas_prazo (
      projeto_id, status, responsavel, inicio_em, prazo_em, tipo_contagem
    ) values ($1, $2, $3, $4, $5, $6)`,
    [projetoId, statusNovo, responsavel, agora.toISOString(), prazoEm, tipoContagem],
  );
}
