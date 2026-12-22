import type { VercelRequest, VercelResponse } from '@vercel/node';
import { obterSessaoAtiva } from './_lib/auth.js';
import { enfileirarAvisoSeguro, processarFilaEmails } from './_lib/avisos.js';
import { getPool } from './_lib/db.js';
import { verificarAcessoEngenheiroEncerrado } from './_lib/lgpd.js';
import { registrarTransicaoEtapaPrazo } from './_lib/prazos.js';
import { validarEnvioServidor, type ItemServidorValidacao } from './_lib/validacao.js';

interface ItemInput {
  equipamento_id: string;
  quantidade: number;
  snapshot: Record<string, unknown>;
}

interface BeneficiariaInput {
  id?: string;
  numero_uc?: string;
  titular?: string;
  documento?: string;
  endereco?: string;
  distribuidora?: string;
  percentual?: number;
  observacoes?: string;
}

interface CampoDiff {
  campo: string;
  rotulo: string;
  antes: string;
  depois: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS_VALIDOS = new Set([
  'rascunho',
  'enviado',
  'em_analise',
  'pendencia',
  'protocolado',
  'aprovado',
  'vistoria',
  'ligado',
  'cancelado',
]);

const CAMPOS_RASTREADOS: { chave: string; rotulo: string }[] = [
  { chave: 'nome', rotulo: 'Nome / Razão social' },
  { chave: 'documento', rotulo: 'CPF / CNPJ' },
  { chave: 'data_nascimento', rotulo: 'Data de nascimento' },
  { chave: 'email', rotulo: 'E-mail' },
  { chave: 'telefone', rotulo: 'Telefone' },
  { chave: 'numero_uc', rotulo: 'Nº da UC' },
  { chave: 'distribuidora', rotulo: 'Distribuidora' },
  { chave: 'tipo_ligacao', rotulo: 'Tipo de ligação' },
  { chave: 'classificacao_uc', rotulo: 'Classificação da UC' },
  { chave: 'disjuntor_geral_a', rotulo: 'Disjuntor geral (A)' },
  { chave: 'cep', rotulo: 'CEP' },
  { chave: 'logradouro', rotulo: 'Logradouro' },
  { chave: 'numero', rotulo: 'Número' },
  { chave: 'complemento', rotulo: 'Complemento' },
  { chave: 'bairro', rotulo: 'Bairro' },
  { chave: 'cidade', rotulo: 'Cidade' },
  { chave: 'uf', rotulo: 'UF' },
  { chave: 'latitude', rotulo: 'Latitude' },
  { chave: 'longitude', rotulo: 'Longitude' },
  { chave: 'tipo_instalacao', rotulo: 'Tipo de instalação' },
  { chave: 'tipo_telhado', rotulo: 'Tipo de telhado' },
  { chave: 'situacao_ambiental', rotulo: 'Documentação ambiental' },
  { chave: 'observacoes_ambiental', rotulo: 'Observações ambientais' },
  { chave: 'observacoes', rotulo: 'Recado para o engenheiro' },
];

const CAMPOS_NUMERICOS_DIFF = new Set(['latitude', 'longitude', 'disjuntor_geral_a']);

function normalizarValorDiff(valor: unknown, campo?: string): string {
  if (valor == null || valor === '') return '—';
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (campo && CAMPOS_NUMERICOS_DIFF.has(campo)) {
    const num = Number(valor);
    if (Number.isFinite(num)) {
      if (campo === 'latitude' || campo === 'longitude') {
        return num.toFixed(6);
      }
      return String(num);
    }
  }
  return String(valor).trim() || '—';
}

function resumirItens(itens: readonly ItemInput[]): string {
  if (itens.length === 0) return 'Nenhum equipamento';
  return itens
    .map((i) => {
      const marca = String(i.snapshot?.marca ?? '');
      const modelo = String(i.snapshot?.modelo ?? '');
      return `${i.quantidade}x ${marca} ${modelo}`.trim();
    })
    .sort()
    .join('; ');
}

function calcularDiffProjeto(
  anterior: Record<string, unknown>,
  novo: Record<string, unknown>,
  itensAnteriores: ItemInput[],
  itensNovos: ItemInput[],
): CampoDiff[] {
  const diffs: CampoDiff[] = [];

  for (const { chave, rotulo } of CAMPOS_RASTREADOS) {
    const a = normalizarValorDiff(anterior[chave], chave);
    const b = normalizarValorDiff(novo[chave], chave);
    if (a !== b) {
      diffs.push({ campo: chave, rotulo, antes: a, depois: b });
    }
  }

  const demAnt = JSON.stringify(anterior.demarcacoes ?? []);
  const demNovo = JSON.stringify(novo.demarcacoes ?? []);
  if (demAnt !== demNovo) {
    const qtdAnt = Array.isArray(anterior.demarcacoes) ? anterior.demarcacoes.length : 0;
    const qtdNovo = Array.isArray(novo.demarcacoes) ? novo.demarcacoes.length : 0;
    diffs.push({
      campo: 'demarcacoes',
      rotulo: 'Demarcações no mapa',
      antes: `${qtdAnt} demarcação(ões)`,
      depois: `${qtdNovo} demarcação(ões)`,
    });
  }

  const benAnt = JSON.stringify(anterior.beneficiarias ?? []);
  const benNovo = JSON.stringify(novo.beneficiarias ?? []);
  if (benAnt !== benNovo) {
    const qtdAnt = Array.isArray(anterior.beneficiarias) ? anterior.beneficiarias.length : 0;
    const qtdNovo = Array.isArray(novo.beneficiarias) ? novo.beneficiarias.length : 0;
    diffs.push({
      campo: 'beneficiarias',
      rotulo: 'Distribuição de créditos',
      antes: `${qtdAnt} unidade(s) beneficiária(s)`,
      depois: `${qtdNovo} unidade(s) beneficiária(s)`,
    });
  }

  const eqAnt = resumirItens(itensAnteriores);
  const eqNovo = resumirItens(itensNovos);
  if (eqAnt !== eqNovo) {
    diffs.push({
      campo: 'equipamentos',
      rotulo: 'Equipamentos',
      antes: eqAnt,
      depois: eqNovo,
    });
  }

  return diffs;
}

function validarBeneficiarias(raw: unknown): string | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const soma = (raw as BeneficiariaInput[]).reduce(
    (acc, item) => acc + (Number(item.percentual) || 0),
    0,
  );
  if (Math.round(soma * 100) / 100 > 100) {
    return 'A soma dos percentuais de distribuição de créditos não pode ultrapassar 100%.';
  }
  return null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pool = getPool();
  const sessao = await obterSessaoAtiva(req, pool);
  if (!sessao) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }
  const id = typeof req.query.id === 'string' ? req.query.id : '';

  if (id && !UUID_REGEX.test(id)) {
    return res.status(400).json({ error: 'Identificador de projeto inválido.' });
  }

  try {
    // ------------------------------------------------------------------------
    // GET: detalhe por ?id=... ou listagem otimizada
    // ------------------------------------------------------------------------
    if (req.method === 'GET') {
      if (id) {
        const projRes = await pool.query('select * from public.projetos where id = $1', [id]);
        const projeto = projRes.rows[0];
        if (!projeto) {
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }
        if (sessao.papel === 'engenheiro' && projeto.status === 'rascunho') {
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }

        const [itensRes, anexosRes, histRes, revRes, acessosRes, etapaAtualRes, pendenciasRes, respostasPendRes] =
          await Promise.all([
            pool.query(
              'select id, projeto_id, equipamento_id, quantidade, snapshot, created_at from public.projeto_itens where projeto_id = $1 order by created_at asc',
              [id],
            ),
            pool.query(
              'select id, projeto_id, categoria, nome_original, path, tamanho_bytes, mime_type, enviado_por_papel, pendencia_id, created_at from public.projeto_anexos where projeto_id = $1 order by created_at desc',
              [id],
            ),
            pool.query(
              'select id, projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome, created_at from public.projeto_historico where projeto_id = $1 order by created_at desc',
              [id],
            ),
            pool.query(
              'select id, projeto_id, versao, autor_nome, autor_papel, campos_alterados, resumo, visto_engenheiro, created_at from public.projeto_revisoes where projeto_id = $1 order by versao desc',
              [id],
            ),
            sessao.papel === 'admin'
              ? pool.query(
                  `select id, projeto_id, anexo_id, path, acao, usuario_id, usuario_nome, papel, created_at
                   from public.acessos_anexos
                   where projeto_id = $1
                   order by created_at desc
                   limit 100`,
                  [id],
                )
              : Promise.resolve({ rows: [] }),
            pool.query(
              `select id, status, responsavel, inicio_em, prazo_em, tipo_contagem, motivo_ajuste
               from public.projeto_etapas_prazo
               where projeto_id = $1 and concluido_em is null and pausado_em is null
               order by created_at desc
               limit 1`,
              [id],
            ),
            pool.query(
              `select id, projeto_id, titulo, descricao, tipo, responsavel, prazo_em::text as prazo_em, autor_id, autor_nome, autor_papel, situacao, motivo_cancelamento, created_at, updated_at
               from public.projeto_pendencias
               where projeto_id = $1
               order by created_at desc`,
              [id],
            ),
            pool.query(
              `select r.id, r.pendencia_id, r.texto, r.autor_id, r.autor_nome, r.autor_papel, r.created_at
               from public.projeto_pendencia_respostas r
               join public.projeto_pendencias pp on pp.id = r.pendencia_id
               where pp.projeto_id = $1
               order by r.created_at asc`,
              [id],
            ),
          ]);

        const respostasPorPendencia = new Map<string, unknown[]>();
        for (const r of respostasPendRes.rows as { pendencia_id: string }[]) {
          const arr = respostasPorPendencia.get(r.pendencia_id) ?? [];
          arr.push(r);
          respostasPorPendencia.set(r.pendencia_id, arr);
        }
        const pendenciasCompletas = (pendenciasRes.rows as { id: string }[]).map((p) => ({
          ...p,
          respostas: respostasPorPendencia.get(p.id) ?? [],
        }));

        const etapaAtual = etapaAtualRes.rows[0] ?? null;
        const histInicio = histRes.rows.find((h) => h.status_novo === projeto.status)?.created_at ?? null;
        const inicioEtapaEfetivo =
          etapaAtual?.inicio_em ??
          histInicio ??
          (projeto.status === 'enviado' ? projeto.enviado_em : null);

        const acessoEncerradoEng =
          sessao.papel === 'engenheiro'
            ? await verificarAcessoEngenheiroEncerrado(pool, {
                id: String(projeto.id),
                status: String(projeto.status),
                updated_at: String(projeto.updated_at),
                acesso_engenheiro_liberado_em: projeto.acesso_engenheiro_liberado_em as string | null,
              })
            : false;

        const projetoResposta = acessoEncerradoEng
          ? {
              ...projeto,
              nome: 'Acesso a dados pessoais encerrado',
              documento: '',
              data_nascimento: null,
              email: '',
              telefone: '',
              numero_uc: '',
              cep: '',
              logradouro: '',
              numero: '',
              complemento: null,
              bairro: '',
              latitude: null,
              longitude: null,
              demarcacoes: [],
              beneficiarias: [],
              observacoes: null,
              observacoes_ambiental: null,
              acesso_pessoal_encerrado: true,
            }
          : {
              ...projeto,
              acesso_pessoal_encerrado: false,
            };

        const anexosFiltrados = acessoEncerradoEng
          ? (anexosRes.rows as { enviado_por_papel: string }[]).filter(
              (a) => a.enviado_por_papel === 'engenheiro',
            )
          : anexosRes.rows;

        return res.status(200).json({
          projeto: {
            ...projetoResposta,
            etapa_inicio_em: inicioEtapaEfetivo,
            etapa_prazo_em: etapaAtual?.prazo_em ?? null,
            etapa_responsavel: etapaAtual?.responsavel ?? null,
            etapa_tipo_contagem: etapaAtual?.tipo_contagem ?? 'uteis',
          },
          itens: itensRes.rows,
          anexos: anexosFiltrados,
          historico: histRes.rows,
          revisoes: revRes.rows,
          pendencias: pendenciasCompletas,
          ...(sessao.papel === 'admin' ? { acessosAnexos: acessosRes.rows } : {}),
        });
      }

      const escopo = typeof req.query.escopo === 'string' ? req.query.escopo : 'admin';
      const somenteNaoRascunho = sessao.papel === 'engenheiro' || escopo === 'painel';

      const { rows } = await pool.query(
        `select
           p.id,
           p.codigo,
           p.status,
           p.tipo_pessoa,
           p.nome,
           p.documento,
           p.numero_uc,
           p.classificacao_uc,
           p.cidade,
           p.uf,
           p.versao,
           p.editado_apos_envio,
           p.editado_apos_envio_em,
           p.protocolo_celesc,
           p.data_protocolo,
           p.enviado_em,
           p.visto_engenheiro_em,
           p.atualizado_engenheiro_em,
           p.visto_admin_em,
           p.created_at,
           p.updated_at,
           coalesce(
             et.inicio_em,
             (
               select ph.created_at
               from public.projeto_historico ph
               where ph.projeto_id = p.id and ph.status_novo = p.status
               order by ph.created_at desc
               limit 1
             ),
             case when p.status = 'enviado' then p.enviado_em else null end
           ) as etapa_inicio_em,
           et.prazo_em as etapa_prazo_em,
           et.responsavel as etapa_responsavel,
           coalesce(et.tipo_contagem, 'uteis') as etapa_tipo_contagem,
           coalesce((
             select count(*)::int
             from public.projeto_pendencias pp
             where pp.projeto_id = p.id and pp.situacao in ('aberta', 'respondida')
           ), 0) as pendencias_em_andamento,
           coalesce(
             round(
               sum(
                 case
                   when pi.snapshot->>'tipo' = 'modulo' and pi.quantidade > 0
                   then pi.quantidade * coalesce((pi.snapshot->>'potencia_wp')::numeric, 0)
                   else 0
                 end
               ) / 1000.0,
               4
             ),
             0
           )::float8 as "potenciaModulosKwp"
         from public.projetos p
         left join public.projeto_itens pi on pi.projeto_id = p.id
         left join lateral (
           select inicio_em, prazo_em, responsavel, tipo_contagem
           from public.projeto_etapas_prazo
           where projeto_id = p.id and concluido_em is null and pausado_em is null
           order by created_at desc
           limit 1
         ) et on true
         ${somenteNaoRascunho ? "where p.status <> 'rascunho'" : ''}
         group by p.id, et.inicio_em, et.prazo_em, et.responsavel, et.tipo_contagem
         order by ${
           somenteNaoRascunho
             ? 'p.enviado_em desc nulls last, p.created_at desc'
             : 'p.updated_at desc'
         }`,
      );

      return res.status(200).json(rows);
    }

    // ------------------------------------------------------------------------
    // POST: criar projeto (apenas admin)
    // ------------------------------------------------------------------------
    if (req.method === 'POST') {
      if (sessao.papel !== 'admin') {
        return res.status(403).json({ error: 'Sem permissão para criar projetos.' });
      }

      const body = (req.body ?? {}) as {
        payload?: Record<string, unknown>;
        itens?: ItemInput[];
      };
      const p = body.payload ?? {};
      const itens = Array.isArray(body.itens) ? body.itens : [];

      const erroBen = validarBeneficiarias(p.beneficiarias);
      if (erroBen) return res.status(400).json({ error: erroBen });

      const client = await pool.connect();
      try {
        await client.query('begin');

        const insertRes = await client.query(
          `insert into public.projetos (
            codigo, status, tipo_pessoa, nome, documento, data_nascimento,
            email, telefone, numero_uc, distribuidora, tipo_ligacao, classificacao_uc,
            disjuntor_geral_a, cep, logradouro, numero, complemento, bairro, cidade, uf,
            latitude, longitude, demarcacoes, tipo_instalacao, tipo_telhado,
            situacao_ambiental, observacoes_ambiental, beneficiarias, observacoes, created_by
          ) values (
            '', 'rascunho', $1, $2, $3, $4,
            $5, $6, $7, $8, $9, $10,
            $11, $12, $13, $14, $15, $16, $17, $18,
            $19, $20, $21::jsonb, $22, $23,
            $24, $25, $26::jsonb, $27, $28
          ) returning *`,
          [
            p.tipo_pessoa ?? 'fisica',
            p.nome ?? '',
            p.documento ?? '',
            p.data_nascimento || null,
            p.email ?? '',
            p.telefone ?? '',
            p.numero_uc ?? '',
            p.distribuidora || 'Celesc',
            p.tipo_ligacao || null,
            p.classificacao_uc || null,
            p.disjuntor_geral_a ?? null,
            p.cep ?? '',
            p.logradouro ?? '',
            p.numero ?? '',
            p.complemento || null,
            p.bairro ?? '',
            p.cidade ?? '',
            p.uf || 'SC',
            p.latitude ?? null,
            p.longitude ?? null,
            JSON.stringify(Array.isArray(p.demarcacoes) ? p.demarcacoes : []),
            p.tipo_instalacao || null,
            p.tipo_telhado || null,
            p.situacao_ambiental || null,
            p.observacoes_ambiental || null,
            JSON.stringify(Array.isArray(p.beneficiarias) ? p.beneficiarias : []),
            p.observacoes || null,
            sessao.sub,
          ],
        );

        const criado = insertRes.rows[0];

        await client.query(
          `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
           values ($1, null, 'rascunho', null, 'admin', $2)`,
          [criado.id, sessao.nome],
        );

        for (const item of itens) {
          if (item.quantidade > 0) {
            await client.query(
              `insert into public.projeto_itens (projeto_id, equipamento_id, quantidade, snapshot)
               values ($1, $2, $3, $4::jsonb)`,
              [criado.id, item.equipamento_id, item.quantidade, JSON.stringify(item.snapshot)],
            );
          }
        }

        await client.query('commit');
        return res.status(201).json(criado);
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    }

    // ------------------------------------------------------------------------
    // PUT: editar projeto (com versionamento e auditoria quando já enviado)
    // ------------------------------------------------------------------------
    if (req.method === 'PUT') {
      if (sessao.papel !== 'admin') {
        return res.status(403).json({ error: 'Engenheiro não pode alterar dados do projeto.' });
      }
      if (!id) {
        return res.status(400).json({ error: 'ID do projeto é obrigatório.' });
      }

      const body = (req.body ?? {}) as {
        payload?: Record<string, unknown>;
        itens?: ItemInput[];
      };
      const p = body.payload ?? {};
      const itens = Array.isArray(body.itens) ? body.itens : [];

      const erroBen = validarBeneficiarias(p.beneficiarias);
      if (erroBen) return res.status(400).json({ error: erroBen });

      const client = await pool.connect();
      try {
        await client.query('begin');

        const atualRes = await client.query(
          'select * from public.projetos where id = $1 for update',
          [id],
        );
        const anterior = atualRes.rows[0] as Record<string, unknown> | undefined;
        if (!anterior) {
          await client.query('rollback');
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }

        const itensAntRes = await client.query(
          'select equipamento_id, quantidade, snapshot from public.projeto_itens where projeto_id = $1',
          [id],
        );
        const itensAnteriores = itensAntRes.rows as ItemInput[];

        const jaEnviado = anterior.status !== 'rascunho';
        const diffs = jaEnviado
          ? calcularDiffProjeto(anterior, p, itensAnteriores, itens)
          : [];
        const novaVersao =
          jaEnviado && diffs.length > 0 ? Number(anterior.versao ?? 1) + 1 : Number(anterior.versao ?? 1);

        const updateRes = await client.query(
          `update public.projetos set
            tipo_pessoa = $1, nome = $2, documento = $3, data_nascimento = $4,
            email = $5, telefone = $6, numero_uc = $7, distribuidora = $8,
            tipo_ligacao = $9, classificacao_uc = $10, disjuntor_geral_a = $11,
            cep = $12, logradouro = $13, numero = $14, complemento = $15,
            bairro = $16, cidade = $17, uf = $18,
            latitude = $19, longitude = $20, demarcacoes = $21::jsonb,
            tipo_instalacao = $22, tipo_telhado = $23,
            situacao_ambiental = $24, observacoes_ambiental = $25,
            beneficiarias = $26::jsonb, observacoes = $27,
            versao = $28,
            editado_apos_envio = case when $29 then true else editado_apos_envio end,
            editado_apos_envio_em = case when $29 then now() else editado_apos_envio_em end,
            editado_por_nome = case when $29 then $30 else editado_por_nome end
          where id = $31 returning *`,
          [
            p.tipo_pessoa ?? 'fisica',
            p.nome ?? '',
            p.documento ?? '',
            p.data_nascimento || null,
            p.email ?? '',
            p.telefone ?? '',
            p.numero_uc ?? '',
            p.distribuidora || 'Celesc',
            p.tipo_ligacao || null,
            p.classificacao_uc || null,
            p.disjuntor_geral_a ?? null,
            p.cep ?? '',
            p.logradouro ?? '',
            p.numero ?? '',
            p.complemento || null,
            p.bairro ?? '',
            p.cidade ?? '',
            p.uf || 'SC',
            p.latitude ?? null,
            p.longitude ?? null,
            JSON.stringify(Array.isArray(p.demarcacoes) ? p.demarcacoes : []),
            p.tipo_instalacao || null,
            p.tipo_telhado || null,
            p.situacao_ambiental || null,
            p.observacoes_ambiental || null,
            JSON.stringify(Array.isArray(p.beneficiarias) ? p.beneficiarias : []),
            p.observacoes || null,
            novaVersao,
            jaEnviado && diffs.length > 0,
            sessao.nome,
            id,
          ],
        );

        await client.query('delete from public.projeto_itens where projeto_id = $1', [id]);
        for (const item of itens) {
          if (item.quantidade > 0) {
            await client.query(
              `insert into public.projeto_itens (projeto_id, equipamento_id, quantidade, snapshot)
               values ($1, $2, $3, $4::jsonb)`,
              [id, item.equipamento_id, item.quantidade, JSON.stringify(item.snapshot)],
            );
          }
        }

        if (jaEnviado && diffs.length > 0) {
          const resumo = `Editado após o envio (v${novaVersao}): ${diffs.map((d) => d.rotulo).join(', ')}.`;
          await client.query(
            `insert into public.projeto_revisoes (
              projeto_id, versao, autor_nome, autor_papel, campos_alterados, resumo, visto_engenheiro
            ) values ($1, $2, $3, $4, $5::jsonb, $6, false)`,
            [id, novaVersao, sessao.nome, sessao.papel, JSON.stringify(diffs), resumo],
          );

          await client.query(
            `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
             values ($1, $2, $2, $3, 'admin', $4)`,
            [id, anterior.status, resumo, sessao.nome],
          );

          await enfileirarAvisoSeguro(client, {
            destinatariosPapeis: ['engenheiro'],
            autorId: sessao.sub,
            projetoId: id,
            codigoProjeto: String(anterior.codigo ?? ''),
            tipo: 'projeto_editado',
            assunto: `Projeto editado — ${String(anterior.codigo ?? '')}`,
            resumoSeguro: `O projeto ${String(anterior.codigo ?? '')} recebeu alterações pós-envio (${diffs.map((d) => d.rotulo).join(', ')}).`,
            acaoLabel: 'Abrir ficha',
            urlDestino: `/painel/projetos/${id}`,
            agrupar10Min: true,
          });
        }

        await client.query('commit');
        return res.status(200).json(updateRes.rows[0]);
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    }

    // ------------------------------------------------------------------------
    // PATCH: ações específicas
    // ------------------------------------------------------------------------
    if (req.method === 'PATCH') {
      if (!id) {
        return res.status(400).json({ error: 'ID do projeto é obrigatório.' });
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = String(body.action ?? '');

      if (action === 'marcar_visto') {
        const escopo = body.escopo === 'admin' ? 'admin' : 'painel';

        if (sessao.papel === 'engenheiro') {
          const upd = await pool.query(
            `update public.projetos
             set visto_engenheiro_em = now()
             where id = $1
               and status <> 'rascunho'
               and visto_engenheiro_em is null`,
            [id],
          );
          return res.status(200).json({ ok: true, updated: (upd.rowCount ?? 0) > 0 });
        }

        // Admin só limpa o selo "Atualizado pelo engenheiro" quando abre pela área admin.
        // Abrir pela visão do engenheiro (/painel/projetos/:id) não altera visto_admin_em nem visto_engenheiro_em.
        if (sessao.papel === 'admin' && escopo === 'admin') {
          const upd = await pool.query(
            `update public.projetos
             set visto_admin_em = now()
             where id = $1
               and atualizado_engenheiro_em is not null
               and (visto_admin_em is null or atualizado_engenheiro_em > visto_admin_em)`,
            [id],
          );
          return res.status(200).json({ ok: true, updated: (upd.rowCount ?? 0) > 0 });
        }

        return res.status(200).json({ ok: true, updated: false });
      }

      if (action === 'confirmar_revisoes_engenheiro') {
        await pool.query(
          `update public.projeto_revisoes
           set visto_engenheiro = true
           where projeto_id = $1 and visto_engenheiro = false`,
          [id],
        );
        return res.status(200).json({ ok: true });
      }

      if (action === 'atualizar_checklist') {
        const checklist =
          body.checklist && typeof body.checklist === 'object' ? body.checklist : {};
        const upd = await pool.query(
          `update public.projetos
           set checklist_engenharia = $1::jsonb
           where id = $2 and status <> 'rascunho'
           returning checklist_engenharia`,
          [JSON.stringify(checklist), id],
        );
        if (!upd.rows[0]) {
          return res.status(404).json({ error: 'Projeto não encontrado ou em rascunho.' });
        }
        return res.status(200).json(upd.rows[0]);
      }

      if (action === 'atualizar_homologacao') {
        const novoStatus = String(body.status ?? '');
        const pendencia = body.pendencia ? String(body.pendencia).trim() : null;
        const protocolo = body.protocolo ? String(body.protocolo).trim() : null;
        const dataProtocolo = body.dataProtocolo ? String(body.dataProtocolo) : null;
        const comentario = body.comentario ? String(body.comentario).trim() : null;

        if (!STATUS_VALIDOS.has(novoStatus) || novoStatus === 'rascunho') {
          return res.status(400).json({ error: 'Status inválido ou não permitido.' });
        }
        if (novoStatus === 'pendencia' && !pendencia) {
          return res.status(400).json({ error: 'Descreva a pendência antes de salvar.' });
        }
        if (novoStatus === 'protocolado' && (!protocolo || !dataProtocolo)) {
          return res.status(400).json({
            error: 'Para marcar como Protocolado, informe o número e a data do protocolo.',
          });
        }

        const client = await pool.connect();
        try {
          await client.query('begin');
          const atualRes = await client.query(
            'select status from public.projetos where id = $1 for update',
            [id],
          );
          const atual = atualRes.rows[0];
          if (!atual || atual.status === 'rascunho') {
            await client.query('rollback');
            return res.status(404).json({ error: 'Projeto não encontrado ou em rascunho.' });
          }

          const updRes = await client.query(
            `update public.projetos
             set status = $1,
                 pendencia = $2,
                 protocolo_celesc = $3,
                 data_protocolo = $4,
                 atualizado_engenheiro_em = now()
             where id = $5
             returning *`,
            [novoStatus, pendencia, protocolo, dataProtocolo, id],
          );

          if (atual.status !== novoStatus || comentario) {
            await client.query(
              `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
               values ($1, $2, $3, $4, $5, $6)`,
              [id, atual.status, novoStatus, comentario, sessao.papel, sessao.nome],
            );
          }

          if (atual.status !== novoStatus) {
            await registrarTransicaoEtapaPrazo(client, {
              projetoId: id,
              statusAnterior: atual.status,
              statusNovo: novoStatus,
            });
            await enfileirarAvisoSeguro(client, {
              destinatariosPapeis: sessao.papel === 'admin' ? ['admin', 'engenheiro'] : ['admin'],
              autorId: sessao.sub,
              projetoId: id,
              codigoProjeto: String(updRes.rows[0]?.codigo ?? ''),
              tipo: 'status_alterado',
              assunto: `Status alterado — ${String(updRes.rows[0]?.codigo ?? '')}`,
              resumoSeguro: `O projeto ${String(updRes.rows[0]?.codigo ?? '')} avançou para o status "${novoStatus}".`,
              acaoLabel: 'Abrir projeto',
              urlDestino: `/painel/projetos/${id}`,
            });
          }

          await client.query('commit');
          if (atual.status !== novoStatus) {
            void processarFilaEmails(pool, 5).catch(() => undefined);
          }
          return res.status(200).json(updRes.rows[0]);
        } catch (err) {
          await client.query('rollback');
          throw err;
        } finally {
          client.release();
        }
      }

      if (sessao.papel !== 'admin') {
        return res.status(403).json({ error: 'Ação permitida apenas para administrador.' });
      }

      if (action === 'enviar' || action === 'alterar_status' || action === 'cancelar') {
        const novoStatus =
          action === 'enviar'
            ? 'enviado'
            : action === 'cancelar'
              ? 'cancelado'
              : String(body.status ?? '');
        const pendencia = body.pendencia ? String(body.pendencia).trim() : null;

        if (!STATUS_VALIDOS.has(novoStatus)) {
          return res.status(400).json({ error: 'Status informado é inválido.' });
        }

        const client = await pool.connect();
        try {
          await client.query('begin');
          const atualRes = await client.query(
            'select * from public.projetos where id = $1 for update',
            [id],
          );
          const atual = atualRes.rows[0] as Record<string, unknown> | undefined;
          if (!atual) {
            await client.query('rollback');
            return res.status(404).json({ error: 'Projeto não encontrado.' });
          }

          // Sempre valida campos obrigatórios no servidor ao sair de rascunho para enviado
          if (action === 'enviar' || (atual.status === 'rascunho' && novoStatus === 'enviado')) {
            const itensRes = await client.query(
              'select quantidade, snapshot from public.projeto_itens where projeto_id = $1',
              [id],
            );
            const errosEnvio = validarEnvioServidor(
              atual,
              itensRes.rows as ItemServidorValidacao[],
            );
            if (errosEnvio.length > 0) {
              await client.query('rollback');
              return res.status(400).json({
                error: `Não é possível enviar o projeto: ${errosEnvio.join(' ')}`,
                erros: errosEnvio,
              });
            }
          }

          const protocoloEfetivo =
            body.protocolo !== undefined
              ? String(body.protocolo ?? '').trim() || null
              : (atual.protocolo_celesc as string | null) ?? null;
          const dataProtocoloEfetiva =
            body.dataProtocolo !== undefined
              ? String(body.dataProtocolo ?? '').trim() || null
              : atual.data_protocolo
                ? String(atual.data_protocolo).slice(0, 10)
                : null;

          if (novoStatus === 'protocolado' && (!protocoloEfetivo || !dataProtocoloEfetiva)) {
            await client.query('rollback');
            return res.status(400).json({
              error: 'Para marcar como Protocolado, informe o número e a data do protocolo.',
            });
          }

          const updRes = await client.query(
            action === 'enviar'
              ? `update public.projetos set status = 'enviado', enviado_em = now() where id = $1 returning *`
              : `update public.projetos set status = $1, pendencia = $2, protocolo_celesc = $3, data_protocolo = $4 where id = $5 returning *`,
            action === 'enviar'
              ? [id]
              : [novoStatus, pendencia, protocoloEfetivo, dataProtocoloEfetiva, id],
          );

          if (atual.status !== novoStatus) {
            await client.query(
              `insert into public.projeto_historico (projeto_id, status_anterior, status_novo, comentario, autor_papel, autor_nome)
               values ($1, $2, $3, null, 'admin', $4)`,
              [id, atual.status, novoStatus, sessao.nome],
            );
            await registrarTransicaoEtapaPrazo(client, {
              projetoId: id,
              statusAnterior: String(atual.status),
              statusNovo: novoStatus,
            });
            const codigoProj = String(updRes.rows[0]?.codigo ?? '');
            const ehPrimeiroEnvio = action === 'enviar' || atual.status === 'rascunho';
            await enfileirarAvisoSeguro(client, {
              destinatariosPapeis: ehPrimeiroEnvio ? ['engenheiro'] : ['admin', 'engenheiro'],
              autorId: sessao.sub,
              projetoId: id,
              codigoProjeto: codigoProj,
              tipo: ehPrimeiroEnvio ? 'projeto_enviado' : 'status_alterado',
              assunto: ehPrimeiroEnvio
                ? `Novo projeto para homologar — ${codigoProj}`
                : `Status alterado — ${codigoProj}`,
              resumoSeguro: ehPrimeiroEnvio
                ? `O projeto ${codigoProj} foi enviado para análise e homologação.`
                : `O projeto ${codigoProj} teve o status alterado para "${novoStatus}".`,
              acaoLabel: 'Abrir ficha',
              urlDestino: `/painel/projetos/${id}`,
            });
          }

          await client.query('commit');
          if (atual.status !== novoStatus) {
            void processarFilaEmails(pool, 5).catch(() => undefined);
          }
          return res.status(200).json(updRes.rows[0]);
        } catch (err) {
          await client.query('rollback');
          throw err;
        } finally {
          client.release();
        }
      }

      return res.status(400).json({ error: 'Ação PATCH inválida.' });
    }

    // ------------------------------------------------------------------------
    // DELETE: excluir rascunho + arquivos (apenas admin)
    // ------------------------------------------------------------------------
    if (req.method === 'DELETE') {
      if (sessao.papel !== 'admin') {
        return res.status(403).json({ error: 'Engenheiro não pode excluir projetos.' });
      }
      if (!id) {
        return res.status(400).json({ error: 'ID do projeto é obrigatório.' });
      }

      const client = await pool.connect();
      try {
        await client.query('begin');
        const check = await client.query('select status from public.projetos where id = $1', [id]);
        if (!check.rows[0]) {
          await client.query('rollback');
          return res.status(404).json({ error: 'Projeto não encontrado.' });
        }
        if (check.rows[0].status !== 'rascunho') {
          await client.query('rollback');
          return res.status(400).json({ error: 'Apenas projetos em rascunho podem ser excluídos.' });
        }

        const anexosRes = await client.query(
          'select path from public.projeto_anexos where projeto_id = $1',
          [id],
        );
        const paths = anexosRes.rows.map((r) => r.path as string);
        if (paths.length > 0) {
          await client.query('delete from public.arquivos_binarios where path = any($1::text[])', [
            paths,
          ]);
        }

        await client.query('delete from public.projetos where id = $1', [id]);
        await client.query('commit');
        return res.status(200).json({ ok: true });
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno ao processar projetos.',
    });
  }
}
