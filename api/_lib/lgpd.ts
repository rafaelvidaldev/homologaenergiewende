import type { Pool } from 'pg';

export async function verificarAcessoEngenheiroEncerrado(
  pool: Pool,
  projeto: {
    id: string;
    status: string;
    updated_at?: string;
    acesso_engenheiro_liberado_em?: string | null;
  },
): Promise<boolean> {
  if (projeto.status !== 'ligado' && projeto.status !== 'cancelado') {
    return false;
  }

  const cfgRes = await pool.query<{ dias_acesso_engenheiro_pos_conclusao: number | null }>(
    'select dias_acesso_engenheiro_pos_conclusao from public.lgpd_config_guarda where id = 1',
  );
  const diasLimite = cfgRes.rows[0]?.dias_acesso_engenheiro_pos_conclusao ?? null;
  if (diasLimite == null) {
    return false;
  }

  const histRes = await pool.query<{ created_at: string }>(
    `select created_at
     from public.projeto_historico
     where projeto_id = $1 and status_novo in ('ligado', 'cancelado')
     order by created_at desc
     limit 1`,
    [projeto.id],
  );
  const conclusaoStr = histRes.rows[0]?.created_at ?? projeto.updated_at;
  if (!conclusaoStr) return false;

  const conclusaoMs = new Date(conclusaoStr).getTime();
  if (projeto.acesso_engenheiro_liberado_em) {
    const liberadoMs = new Date(projeto.acesso_engenheiro_liberado_em).getTime();
    if (liberadoMs >= conclusaoMs) {
      return false;
    }
  }

  const limiteMs = conclusaoMs + diasLimite * 86_400_000;
  return Date.now() > limiteMs;
}
