import crypto from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

export type TipoAviso =
  | 'projeto_enviado'
  | 'projeto_editado'
  | 'status_alterado'
  | 'anexo_engenharia'
  | 'pendencia_movimentada'
  | 'prazo_alerta'
  | 'acesso_senha';

const BACKOFF_MINUTOS = [5, 15, 45, 120, 360];
const MAX_TENTATIVAS = 5;

function montarHtmlEmailSeguro(params: {
  assunto: string;
  resumoSeguro: string;
  acaoLabel: string;
  urlCompleta: string;
}): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  return `
    <div style="font-family:Arial,sans-serif;background:#F1F4FA;padding:24px;color:#15171C;">
      <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #C9D0DE;border-radius:16px;padding:24px;">
        <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;color:#0B1E6D;text-transform:uppercase;">Homologa EnergieWende</p>
        <h2 style="margin:0 0 12px 0;font-size:18px;color:#0B1E6D;">${esc(params.assunto)}</h2>
        <p style="margin:0 0 20px 0;font-size:14px;line-height:1.5;color:#15171C;">${esc(params.resumoSeguro)}</p>
        <a href="${esc(params.urlCompleta)}" style="display:inline-block;background:#0B1E6D;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:12px;">
          ${esc(params.acaoLabel)}
        </a>
        <p style="margin:20px 0 0 0;font-size:11px;color:#64748B;">
          Por segurança, nenhum dado pessoal do cliente é enviado neste aviso. Acesse o sistema para conferir os detalhes.
        </p>
      </div>
    </div>
  `.trim();
}

export async function enviarEmailViaResend(params: {
  para: string;
  assunto: string;
  resumoSeguro: string;
  acaoLabel: string;
  urlDestino: string;
}): Promise<{ ok: boolean; erro?: string; bloqueadoAmbiente?: boolean }> {
  const ehProducao =
    process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production';
  const redirect = process.env.EMAIL_TEST_REDIRECT?.trim() || '';

  if (!ehProducao && !redirect) {
    return { ok: true, bloqueadoAmbiente: true };
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const remetente =
    process.env.RESEND_FROM_EMAIL?.trim() || 'Homologa EnergieWende <no-reply@homologa.energiewende.com.br>';
  if (!apiKey) {
    return { ok: false, erro: 'RESEND_API_KEY não configurada no servidor.' };
  }

  const baseUrl = (process.env.VITE_APP_URL || 'https://homologa.energiewende.com.br').replace(
    /\/+$/,
    '',
  );
  const urlCompleta = params.urlDestino.startsWith('http')
    ? params.urlDestino
    : `${baseUrl}${params.urlDestino.startsWith('/') ? '' : '/'}${params.urlDestino}`;

  const destinatarioFinal = !ehProducao && redirect ? redirect : params.para;

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: remetente,
        to: [destinatarioFinal],
        subject: !ehProducao && redirect ? `[TESTE] ${params.assunto}` : params.assunto,
        html: montarHtmlEmailSeguro({
          assunto: params.assunto,
          resumoSeguro: params.resumoSeguro,
          acaoLabel: params.acaoLabel,
          urlCompleta,
        }),
      }),
    });

    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      return { ok: false, erro: `Resend HTTP ${resp.status}: ${txt.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, erro: err instanceof Error ? err.message : 'Falha de rede ao enviar e-mail.' };
  }
}

export async function enfileirarAvisoSeguro(
  db: Pool | PoolClient,
  params: {
    destinatariosPapeis?: ('admin' | 'engenheiro')[];
    destinatarioUsuarioId?: string;
    autorId: string;
    projetoId?: string | null;
    codigoProjeto?: string | null;
    tipo: TipoAviso;
    assunto: string;
    resumoSeguro: string;
    acaoLabel?: string;
    urlDestino: string;
    agrupar10Min?: boolean;
    chaveBase?: string;
  },
): Promise<void> {
  try {
    let usuarios: { id: string; email: string; papel: 'admin' | 'engenheiro' }[] = [];

    if (params.destinatarioUsuarioId) {
      const r = await db.query<{ id: string; email: string; papel: 'admin' | 'engenheiro' }>(
        `select id, email, papel from public.usuarios where id = $1 and ativo = true`,
        [params.destinatarioUsuarioId],
      );
      usuarios = r.rows;
    } else if (params.destinatariosPapeis?.length) {
      const r = await db.query<{ id: string; email: string; papel: 'admin' | 'engenheiro' }>(
        `select id, email, papel
         from public.usuarios
         where ativo = true and papel = any($1::public.papel_usuario[])`,
        [params.destinatariosPapeis],
      );
      usuarios = r.rows;
    }

    for (const u of usuarios) {
      if (u.id === params.autorId && params.tipo !== 'acesso_senha') {
        continue;
      }

      // 1. Sino (recebe sempre, exceto mensagens exclusivas de redefinição de senha)
      if (params.tipo !== 'acesso_senha') {
        await db.query(
          `insert into public.notificacoes (usuario_id, projeto_id, tipo, titulo, mensagem)
           values ($1, $2, $3, $4, $5)`,
          [u.id, params.projetoId ?? null, params.tipo, params.assunto, params.resumoSeguro],
        );
      }

      // 2. Verifica preferência de e-mail (acesso_senha nunca pode ser desligado)
      let enviarEmail = true;
      if (params.tipo !== 'acesso_senha') {
        const prefRes = await db.query<{ enviar_email: boolean }>(
          `select enviar_email from public.preferencias_aviso where usuario_id = $1 and tipo = $2`,
          [u.id, params.tipo],
        );
        if (prefRes.rows[0] && prefRes.rows[0].enviar_email === false) {
          enviarEmail = false;
        }
      }

      if (!enviarEmail) continue;

      const chaveIdemp = params.agrupar10Min
        ? `grp:${params.tipo}:${params.projetoId ?? 'geral'}:${u.id}`
        : params.chaveBase
          ? `${params.chaveBase}:${u.id}`
          : `evt:${params.tipo}:${params.projetoId ?? 'geral'}:${u.id}:${crypto.randomUUID()}`;

      const destinoUrl =
        params.urlDestino ||
        (u.papel === 'admin' && params.projetoId
          ? `/admin/projetos/${params.projetoId}`
          : params.projetoId
            ? `/painel/projetos/${params.projetoId}`
            : '/');

      if (params.agrupar10Min) {
        // Agrupa edições seguidas em 10 minutos, reiniciando a janela se ainda pendente
        await db.query(
          `insert into public.fila_emails (
            chave_idempotencia, destinatario_usuario_id, destinatario_email, tipo, projeto_id,
            assunto, acao_label, url_destino, resumo_seguro, status, agrupamento_ate, proxima_tentativa_em
          ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pendente', now() + interval '10 minutes', now() + interval '10 minutes')
          on conflict (chave_idempotencia) do update
            set assunto = excluded.assunto,
                resumo_seguro = excluded.resumo_seguro,
                agrupamento_ate = case
                  when public.fila_emails.status = 'pendente' then now() + interval '10 minutes'
                  else public.fila_emails.agrupamento_ate
                end,
                proxima_tentativa_em = case
                  when public.fila_emails.status = 'pendente' then now() + interval '10 minutes'
                  else public.fila_emails.proxima_tentativa_em
                end`,
          [
            chaveIdemp,
            u.id,
            u.email,
            params.tipo,
            params.projetoId ?? null,
            params.assunto,
            params.acaoLabel ?? 'Abrir projeto',
            destinoUrl,
            params.resumoSeguro,
          ],
        );
      } else {
        await db.query(
          `insert into public.fila_emails (
            chave_idempotencia, destinatario_usuario_id, destinatario_email, tipo, projeto_id,
            assunto, acao_label, url_destino, resumo_seguro, status, proxima_tentativa_em
          ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pendente', now())
          on conflict (chave_idempotencia) do nothing`,
          [
            chaveIdemp,
            u.id,
            u.email,
            params.tipo,
            params.projetoId ?? null,
            params.assunto,
            params.acaoLabel ?? 'Abrir projeto',
            destinoUrl,
            params.resumoSeguro,
          ],
        );
      }
    }
  } catch {
    // Falha ao registrar aviso nunca pode bloquear a ação principal
  }
}

export async function processarFilaEmails(pool: Pool, limite = 25): Promise<{
  processados: number;
  enviados: number;
  falhas: number;
}> {
  const client = await pool.connect();
  let processados = 0;
  let enviados = 0;
  let falhas = 0;

  try {
    await client.query('begin');
    const lotes = await client.query<{
      id: string;
      destinatario_email: string;
      assunto: string;
      acao_label: string;
      url_destino: string;
      resumo_seguro: string;
      tentativas: number;
    }>(
      `select f.id, f.destinatario_email, f.assunto, f.acao_label, f.url_destino, f.resumo_seguro, f.tentativas
       from public.fila_emails f
       left join public.usuarios u on u.id = f.destinatario_usuario_id
       where f.status = 'pendente'
         and f.proxima_tentativa_em <= now()
         and (f.agrupamento_ate is null or f.agrupamento_ate <= now())
         and (f.destinatario_usuario_id is null or u.ativo = true)
       order by f.created_at asc
       limit $1
       for update of f skip locked`,
      [limite],
    );

    for (const item of lotes.rows) {
      processados += 1;
      const res = await enviarEmailViaResend({
        para: item.destinatario_email,
        assunto: item.assunto,
        resumoSeguro: item.resumo_seguro,
        acaoLabel: item.acao_label,
        urlDestino: item.url_destino,
      });

      if (res.ok) {
        enviados += 1;
        await client.query(
          `update public.fila_emails
           set status = 'enviado', enviado_em = now(), ultimo_erro = null
           where id = $1`,
          [item.id],
        );
      } else {
        falhas += 1;
        const proxTentativa = item.tentativas + 1;
        if (proxTentativa >= MAX_TENTATIVAS) {
          await client.query(
            `update public.fila_emails
             set status = 'falha_definitiva', tentativas = $1, ultimo_erro = $2
             where id = $3`,
            [proxTentativa, res.erro ?? 'Erro desconhecido', item.id],
          );
        } else {
          const delayMin = BACKOFF_MINUTOS[Math.min(proxTentativa - 1, BACKOFF_MINUTOS.length - 1)] ?? 60;
          await client.query(
            `update public.fila_emails
             set tentativas = $1,
                 ultimo_erro = $2,
                 proxima_tentativa_em = now() + ($3 || ' minutes')::interval
             where id = $4`,
            [proxTentativa, res.erro ?? 'Erro ao enviar', String(delayMin), item.id],
          );
        }
      }
    }

    await client.query('commit');
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }

  return { processados, enviados, falhas };
}

export async function gerarLembretesPrazoDiarios(pool: Pool): Promise<number> {
  const hojeSp = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
    new Date(),
  );

  const cfgRes = await pool.query<{ antecedencia_alerta_dias: number }>(
    'select antecedencia_alerta_dias from public.config_geral_prazos where id = 1',
  );
  const antecedencia = cfgRes.rows[0]?.antecedencia_alerta_dias ?? 2;

  const etapasRes = await pool.query<{
    projeto_id: string;
    codigo: string;
    status: string;
    responsavel: string | null;
    prazo_em: string;
  }>(
    `select p.id as projeto_id, p.codigo, p.status, et.responsavel, et.prazo_em
     from public.projeto_etapas_prazo et
     join public.projetos p on p.id = et.projeto_id
     where et.concluido_em is null
       and et.pausado_em is null
       and et.prazo_em is not null
       and p.status not in ('rascunho', 'ligado', 'cancelado')
       and et.prazo_em <= now() + ($1 || ' days')::interval`,
    [String(antecedencia)],
  );

  let criados = 0;
  for (const row of etapasRes.rows) {
    const vencido = new Date(row.prazo_em).getTime() < Date.now();
    const respLower = (row.responsavel ?? '').toLowerCase();
    const ehExterno = respLower.includes('celesc') || respLower.includes('cliente');
    const papeis: ('admin' | 'engenheiro')[] = ehExterno
      ? ['admin']
      : respLower.includes('engenheiro')
        ? ['admin', 'engenheiro']
        : ['admin'];

    await enfileirarAvisoSeguro(pool, {
      destinatariosPapeis: papeis,
      autorId: 'sistema-prazo',
      projetoId: row.projeto_id,
      codigoProjeto: row.codigo,
      tipo: 'prazo_alerta',
      assunto: vencido
        ? `Prazo vencido — ${row.codigo}`
        : `Prazo vencendo em breve — ${row.codigo}`,
      resumoSeguro: vencido
        ? `O projeto ${row.codigo} está com o prazo da etapa atual vencido.`
        : `O projeto ${row.codigo} está próximo do vencimento do prazo na etapa atual.`,
      acaoLabel: 'Ver projeto',
      urlDestino: `/painel/projetos/${row.projeto_id}`,
      chaveBase: `prazo:${row.projeto_id}:${hojeSp}`,
    });
    criados += 1;
  }

  return criados;
}
