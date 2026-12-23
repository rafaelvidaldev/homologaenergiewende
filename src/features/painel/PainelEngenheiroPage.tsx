import { useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Columns3,
  LayoutGrid,
  Search,
  Table as TableIcon,
  X,
} from 'lucide-react';
import {
  formatarData,
  formatarNumero,
  LABEL_STATUS_HOMOLOGACAO,
} from '@/domain/formatadores';
import {
  avaliarSituacaoPrazo,
  STATUS_SEM_PRAZO,
  type ResumoPrazoProjeto,
} from '@/domain/prazos';
import { calcularSlaProjeto } from '@/domain/sla';
import type { StatusHomologacao } from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
import { obterConfigPrazos } from '@/services/prazos';
import { listarProjetosPainel, type ProjetoResumoLista } from '@/services/projetos';
import { Botao } from '@/components/ui/Botao';
import { EstadoVazio, SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutEngenheiro } from '@/components/ui/Layout';
import { SeloDestaque, SeloStatus } from '@/components/ui/Selo';

type ModoLista = 'cartoes' | 'tabela' | 'quadro';
type FiltroRapido = 'todos' | 'novos' | 'comigo' | 'atrasado' | 'pendencias_abertas';

const ETAPAS_FUNIL: {
  status: Exclude<StatusHomologacao, 'rascunho' | 'cancelado'>;
  titulo: string;
  legenda: string;
}[] = [
  { status: 'enviado', titulo: 'Enviado', legenda: 'aguardando início' },
  { status: 'em_analise', titulo: 'Em análise', legenda: 'conferência técnica' },
  { status: 'pendencia', titulo: 'Pendência', legenda: 'aguardando ajuste' },
  { status: 'protocolado', titulo: 'Protocolado', legenda: 'em análise na Celesc' },
  { status: 'aprovado', titulo: 'Aprovado', legenda: 'parecer liberado' },
  { status: 'vistoria', titulo: 'Vistoria', legenda: 'aguardando medidor' },
  { status: 'ligado', titulo: 'Ligado', legenda: 'concluído' },
];

const STATUS_PAINEL: Exclude<StatusHomologacao, 'rascunho'>[] = [
  'enviado',
  'em_analise',
  'pendencia',
  'protocolado',
  'aprovado',
  'vistoria',
  'ligado',
  'cancelado',
];

export function PainelEngenheiroPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFiltro = (searchParams.get('status') as StatusHomologacao | 'todos') || 'todos';
  const prazoFiltro =
    (searchParams.get('prazo') as 'todos' | 'atrasado' | 'vence_em_breve') || 'todos';
  const filtroRapido = (searchParams.get('rapido') as FiltroRapido) || 'todos';
  const responsavelFiltro = searchParams.get('resp') || 'todos';
  const busca = searchParams.get('q') || '';
  const modoLista = (searchParams.get('visao') as ModoLista) || 'cartoes';

  const atualizarParam = useCallback(
    (chave: string, valor: string, padrao: string) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (!valor || valor === padrao) {
            next.delete(chave);
          } else {
            next.set(chave, valor);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const limparTodosFiltros = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('status');
        next.delete('prazo');
        next.delete('rapido');
        next.delete('resp');
        next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  const { data: projetos = [], isLoading, isError } = useQuery({
    queryKey: queryKeys.projetos.lista({ status: 'todos', busca: '' }),
    queryFn: () => listarProjetosPainel(),
  });

  const { data: configPrazos } = useQuery({
    queryKey: queryKeys.prazos.config(),
    queryFn: obterConfigPrazos,
  });

  const feriadosLista = useMemo(
    () => (configPrazos?.feriados ?? []).map((f) => f.data),
    [configPrazos?.feriados],
  );
  const antecedenciaAlerta = configPrazos?.antecedenciaAlertaDias ?? 2;

  const prazosPorId = useMemo(() => {
    const mapa = new Map<string, ResumoPrazoProjeto>();
    for (const p of projetos) {
      mapa.set(
        p.id,
        avaliarSituacaoPrazo({
          status: p.status,
          responsavel: p.etapa_responsavel,
          inicioEm: p.etapa_inicio_em,
          prazoEm: p.etapa_prazo_em,
          tipoContagem: p.etapa_tipo_contagem,
          antecedenciaAlertaDias: antecedenciaAlerta,
          feriados: feriadosLista,
        }),
      );
    }
    return mapa;
  }, [projetos, antecedenciaAlerta, feriadosLista]);

  const responsaveisDisponiveis = useMemo(() => {
    const set = new Set<string>();
    for (const r of prazosPorId.values()) {
      if (r.responsavel) set.add(r.responsavel);
    }
    return Array.from(set).sort();
  }, [prazosPorId]);

  const contagens = useMemo(() => {
    const mapa = new Map<StatusHomologacao, number>();
    for (const p of projetos) {
      mapa.set(p.status, (mapa.get(p.status) ?? 0) + 1);
    }
    return mapa;
  }, [projetos]);

  const metricas = useMemo(() => {
    let novos = 0;
    let comigo = 0;
    let atrasados = 0;
    let pendenciasAbertas = 0;
    let kwpEmAndamento = 0;

    for (const p of projetos) {
      const resumo = prazosPorId.get(p.id);
      if (!p.visto_engenheiro_em) novos += 1;
      if (!STATUS_SEM_PRAZO.has(p.status)) {
        kwpEmAndamento += Number(p.potenciaModulosKwp) || 0;
        if (resumo?.responsavel === 'Engenheiro') comigo += 1;
        if (resumo?.situacao === 'atrasado') atrasados += 1;
      }
      if (p.status === 'pendencia' || (p.pendencias_em_andamento ?? 0) > 0) {
        pendenciasAbertas += 1;
      }
    }

    return { novos, comigo, atrasados, pendenciasAbertas, kwpEmAndamento };
  }, [projetos, prazosPorId]);

  const precisaAtencao = useMemo(() => {
    const itens: {
      projeto: ProjetoResumoLista;
      motivo: string;
      diasTexto: string;
      prioridade: number;
    }[] = [];

    for (const p of projetos) {
      if (STATUS_SEM_PRAZO.has(p.status)) continue;
      const resumo = prazosPorId.get(p.id);
      const ehNovo = !p.visto_engenheiro_em;
      const temPend = p.status === 'pendencia' || (p.pendencias_em_andamento ?? 0) > 0;

      if (resumo?.situacao === 'atrasado') {
        itens.push({
          projeto: p,
          motivo: resumo.textoSituacao || 'Prazo atrasado',
          diasTexto: resumo.textoTempo || 'sem data',
          prioridade: 1,
        });
      } else if (ehNovo) {
        itens.push({
          projeto: p,
          motivo: 'Novo projeto enviado pela EnergieWende',
          diasTexto: resumo?.textoTempo || 'recém-enviado',
          prioridade: 2,
        });
      } else if (p.editado_apos_envio) {
        itens.push({
          projeto: p,
          motivo: `Editado após o envio (v${p.versao ?? 1})`,
          diasTexto: resumo?.textoTempo || 'sem data',
          prioridade: 3,
        });
      } else if (temPend) {
        itens.push({
          projeto: p,
          motivo: `${p.pendencias_em_andamento || 1} pendência(s) aberta(s)`,
          diasTexto: resumo?.textoTempo || 'sem data',
          prioridade: 4,
        });
      }
    }

    return itens.sort((a, b) => a.prioridade - b.prioridade).slice(0, 6);
  }, [projetos, prazosPorId]);

  const filtrados = useMemo(() => {
    const lista = projetos.filter((p) => {
      if (statusFiltro !== 'todos' && p.status !== statusFiltro) return false;
      const resumo = prazosPorId.get(p.id);

      if (filtroRapido === 'novos' && p.visto_engenheiro_em) return false;
      if (filtroRapido === 'comigo') {
        if (STATUS_SEM_PRAZO.has(p.status) || resumo?.responsavel !== 'Engenheiro') return false;
      }
      if (filtroRapido === 'atrasado') {
        if (STATUS_SEM_PRAZO.has(p.status) || resumo?.situacao !== 'atrasado') return false;
      }
      if (filtroRapido === 'pendencias_abertas') {
        if (p.status !== 'pendencia' && (p.pendencias_em_andamento ?? 0) === 0) return false;
      }

      if (prazoFiltro !== 'todos') {
        if (STATUS_SEM_PRAZO.has(p.status)) return false;
        if (resumo?.situacao !== prazoFiltro) return false;
      }
      if (responsavelFiltro !== 'todos' && resumo?.responsavel !== responsavelFiltro) {
        return false;
      }

      const termo = busca.trim().toLowerCase();
      if (!termo) return true;
      const texto = [p.codigo, p.nome, p.cidade, p.numero_uc].join(' ').toLowerCase();
      return texto.includes(termo);
    });

    return [...lista].sort((a, b) => {
      const ua = prazosPorId.get(a.id)?.ordemUrgencia ?? 9999;
      const ub = prazosPorId.get(b.id)?.ordemUrgencia ?? 9999;
      return ua - ub;
    });
  }, [
    projetos,
    statusFiltro,
    filtroRapido,
    prazoFiltro,
    responsavelFiltro,
    prazosPorId,
    busca,
  ]);

  const temFiltroAtivo =
    statusFiltro !== 'todos' ||
    prazoFiltro !== 'todos' ||
    filtroRapido !== 'todos' ||
    responsavelFiltro !== 'todos' ||
    Boolean(busca.trim());

  return (
    <LayoutEngenheiro>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-azul">Painel de homologação</h1>
            <p className="mt-1 text-sm text-texto/75">
              Acompanhe os projetos enviados pela EnergieWende, prazos e pendências em andamento.
            </p>
          </div>
          <div className="rounded-[12px] border border-linha bg-nevoa px-3.5 py-2 text-xs">
            <span className="text-texto/70">Volume ativo: </span>
            <strong className="font-bold text-azul">
              {formatarNumero(metricas.kwpEmAndamento, 2)} kWp
            </strong>
          </div>
        </div>

        {/* 4 indicadores clicáveis no topo */}
        <section aria-label="Indicadores do engenheiro" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(
            [
              {
                id: 'novos' as FiltroRapido,
                titulo: 'Novos para abrir',
                valor: metricas.novos,
                legenda: 'ainda não visualizados',
                cor:
                  metricas.novos > 0
                    ? 'border-sol bg-sol-claro text-texto'
                    : 'border-linha bg-white text-texto',
              },
              {
                id: 'comigo' as FiltroRapido,
                titulo: 'Com a engenharia',
                valor: metricas.comigo,
                legenda: 'aguardando sua etapa',
                cor: 'border-azul/30 bg-white text-azul',
              },
              {
                id: 'atrasado' as FiltroRapido,
                titulo: 'Atrasados',
                valor: metricas.atrasados,
                legenda: 'com prazo da etapa vencido',
                cor:
                  metricas.atrasados > 0
                    ? 'border-red-300 bg-red-50 text-red-800'
                    : 'border-linha bg-white text-texto',
              },
              {
                id: 'pendencias_abertas' as FiltroRapido,
                titulo: 'Pendências abertas',
                valor: metricas.pendenciasAbertas,
                legenda: 'aguardando resposta ou conferência',
                cor:
                  metricas.pendenciasAbertas > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-linha bg-white text-texto',
              },
            ]
          ).map((kpi) => {
            const ativo = filtroRapido === kpi.id;
            return (
              <button
                key={kpi.id}
                type="button"
                aria-pressed={ativo}
                onClick={() => atualizarParam('rapido', ativo ? 'todos' : kpi.id, 'todos')}
                className={`flex min-h-[92px] cursor-pointer flex-col justify-between rounded-[16px] border p-4 text-left transition-colors ${
                  ativo ? 'ring-2 ring-azul ' + kpi.cor : kpi.cor + ' hover:bg-nevoa/50'
                }`}
              >
                <span className="text-3xl font-bold">{kpi.valor}</span>
                <div>
                  <p className="text-sm font-bold">{kpi.titulo}</p>
                  <p className="text-xs opacity-75">{kpi.legenda}</p>
                </div>
              </button>
            );
          })}
        </section>

        {/* Funil de status */}
        <section aria-label="Funil de status" className="space-y-2">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {ETAPAS_FUNIL.map((item) => {
              const qtd = contagens.get(item.status) ?? 0;
              const ativo = statusFiltro === item.status;
              return (
                <button
                  key={item.status}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() =>
                    atualizarParam('status', ativo ? 'todos' : item.status, 'todos')
                  }
                  className={`flex cursor-pointer flex-col items-start rounded-[14px] border p-3 text-left transition-colors ${
                    ativo
                      ? 'border-azul bg-nevoa'
                      : qtd === 0
                        ? 'border-linha/60 bg-white/70 opacity-60 hover:opacity-100'
                        : 'border-linha bg-white hover:bg-nevoa/60'
                  }`}
                >
                  <span className="text-xl font-bold text-azul">{qtd}</span>
                  <span className="mt-0.5 text-xs font-bold text-texto">{item.titulo}</span>
                  <span className="text-xs text-texto/65">{item.legenda}</span>
                </button>
              );
            })}
          </div>
          {(contagens.get('cancelado') ?? 0) > 0 && (
            <button
              type="button"
              onClick={() =>
                atualizarParam('status', statusFiltro === 'cancelado' ? 'todos' : 'cancelado', 'todos')
              }
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                statusFiltro === 'cancelado'
                  ? 'border-azul bg-nevoa text-azul'
                  : 'border-linha bg-white text-texto/75'
              }`}
            >
              Cancelados: <strong className="text-azul">{contagens.get('cancelado')}</strong>
            </button>
          )}
        </section>

        {/* Bloco Precisa de atenção */}
        {precisaAtencao.length > 0 && (
          <section className="rounded-[16px] border border-linha bg-white p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-azul">Precisa de atenção</h2>
              <span className="text-xs text-texto/65">
                {precisaAtencao.length} {precisaAtencao.length === 1 ? 'projeto' : 'projetos'}
              </span>
            </div>
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {precisaAtencao.map(({ projeto, motivo, diasTexto }) => (
                <li
                  key={projeto.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-linha/80 bg-nevoa/40 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-azul">{projeto.codigo}</span>
                      <span className="font-bold text-texto">{projeto.nome}</span>
                    </div>
                    <p className="mt-0.5 text-texto/75">
                      {motivo} · Na etapa: {diasTexto}
                    </p>
                  </div>
                  <Link to={`/painel/projetos/${projeto.id}`}>
                    <Botao tamanho="sm" variante="secundario">
                      Abrir ficha
                    </Botao>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Busca sempre visível + filtros + alternância Cartões / Tabela / Quadro */}
        <div className="space-y-3 rounded-[16px] border border-linha bg-white p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-texto/50"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Buscar projetos"
                value={busca}
                onChange={(e) => atualizarParam('q', e.target.value, '')}
                placeholder="Buscar por código, nome, cidade ou UC..."
                className="min-h-[44px] w-full rounded-[12px] border border-linha bg-white pr-4 pl-10 text-sm text-texto placeholder:text-texto/45 focus:border-azul focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                id="filtro-status-painel"
                aria-label="Filtrar por status"
                value={statusFiltro}
                onChange={(e) => atualizarParam('status', e.target.value, 'todos')}
                className="min-h-[44px] rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none sm:min-h-[42px]"
              >
                <option value="todos">Todos os status</option>
                {STATUS_PAINEL.map((st) => (
                  <option key={st} value={st}>
                    {LABEL_STATUS_HOMOLOGACAO[st]}
                  </option>
                ))}
              </select>

              <select
                id="filtro-prazo-painel"
                aria-label="Filtrar por prazo"
                value={prazoFiltro}
                onChange={(e) => atualizarParam('prazo', e.target.value, 'todos')}
                className="min-h-[44px] rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none sm:min-h-[42px]"
              >
                <option value="todos">Todos os prazos</option>
                <option value="atrasado">Atrasados</option>
                <option value="vence_em_breve">Vencem em breve</option>
              </select>

              <select
                id="filtro-responsavel-painel"
                aria-label="Filtrar por responsável"
                value={responsavelFiltro}
                onChange={(e) => atualizarParam('resp', e.target.value, 'todos')}
                className="min-h-[44px] rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none sm:min-h-[42px]"
              >
                <option value="todos">Com: todos</option>
                {responsaveisDisponiveis.map((r) => (
                  <option key={r} value={r}>
                    Com: {r}
                  </option>
                ))}
              </select>

              <div
                role="group"
                aria-label="Modo de visualização"
                className="inline-flex rounded-[12px] border border-linha bg-nevoa p-1"
              >
                {(
                  [
                    { id: 'cartoes' as ModoLista, label: 'Cartões', icon: LayoutGrid },
                    { id: 'tabela' as ModoLista, label: 'Tabela', icon: TableIcon },
                    { id: 'quadro' as ModoLista, label: 'Quadro', icon: Columns3 },
                  ]
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={modoLista === id}
                    onClick={() => atualizarParam('visao', id, 'cartoes')}
                    className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[9px] px-2.5 text-xs font-semibold transition-colors ${
                      modoLista === id
                        ? 'bg-white text-azul shadow-xs'
                        : 'text-texto/75 hover:text-azul'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {temFiltroAtivo && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-linha/70 pt-2.5 text-xs">
              <span className="font-semibold text-texto/70">
                Exibindo {filtrados.length} de {projetos.length} projetos
              </span>
              <button
                type="button"
                onClick={limparTodosFiltros}
                className="inline-flex cursor-pointer items-center gap-1 font-semibold text-azul hover:underline"
              >
                <X className="h-3.5 w-3.5" />
                Limpar filtros
              </button>
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <SkeletonBloco />
            <SkeletonBloco />
          </div>
        ) : isError ? (
          <EstadoVazio
            titulo="Não foi possível carregar os projetos"
            descricao="Verifique sua conexão e recarregue a página."
          />
        ) : filtrados.length === 0 ? (
          <EstadoVazio
            titulo={projetos.length === 0 ? 'Nenhum projeto enviado ainda' : 'Nenhum projeto encontrado'}
            descricao={
              projetos.length === 0
                ? 'Assim que a EnergieWende enviar um novo projeto, ele aparecerá aqui.'
                : 'Limpe os filtros para ver todos os projetos disponíveis.'
            }
            acao={
              projetos.length > 0 ? (
                <Botao variante="secundario" onClick={limparTodosFiltros}>
                  Limpar filtros
                </Botao>
              ) : undefined
            }
          />
        ) : modoLista === 'tabela' ? (
          <div className="overflow-x-auto rounded-[16px] border border-linha bg-white">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="border-b border-linha bg-nevoa text-azul">
                <tr>
                  <th className="px-4 py-3 font-bold">Código</th>
                  <th className="px-4 py-3 font-bold">Cliente</th>
                  <th className="px-4 py-3 font-bold">Cidade</th>
                  <th className="px-4 py-3 font-bold">kWp</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                  <th className="px-4 py-3 font-bold">Etapa atual</th>
                  <th className="px-4 py-3 font-bold">Enviado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-linha/70">
                {filtrados.map((p) => {
                  const resumo = prazosPorId.get(p.id);
                  return (
                    <tr key={p.id} className="hover:bg-nevoa/40">
                      <td className="px-4 py-3 font-mono font-semibold text-azul">
                        <Link to={`/painel/projetos/${p.id}`} className="hover:underline">
                          {p.codigo}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-semibold text-texto">
                        <Link to={`/painel/projetos/${p.id}`} className="hover:underline">
                          {p.nome}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-texto/80">
                        {p.cidade}/{p.uf}
                      </td>
                      <td className="px-4 py-3 font-semibold text-azul">
                        {p.potenciaModulosKwp > 0
                          ? `${formatarNumero(p.potenciaModulosKwp, 2)} kWp`
                          : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <SeloStatus status={p.status} />
                      </td>
                      <td className="px-4 py-3 text-texto/80">
                        {resumo && !STATUS_SEM_PRAZO.has(p.status)
                          ? `${resumo.responsavel ?? '—'} · ${resumo.textoTempo}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-texto/75">
                        {p.enviado_em ? formatarData(p.enviado_em) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : modoLista === 'quadro' ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {ETAPAS_FUNIL.map((et) => {
              const col = filtrados.filter((p) => p.status === et.status);
              return (
                <div
                  key={et.status}
                  className="flex flex-col gap-2.5 rounded-[16px] border border-linha bg-nevoa/50 p-3"
                >
                  <div className="flex items-center justify-between border-b border-linha/70 pb-2">
                    <SeloStatus status={et.status} />
                    <span className="text-xs font-bold text-azul">{col.length}</span>
                  </div>
                  {col.length === 0 ? (
                    <p className="py-4 text-center text-xs text-texto/55">Nenhum projeto</p>
                  ) : (
                    <div className="space-y-2">
                      {col.map((p) => (
                        <Link
                          key={p.id}
                          to={`/painel/projetos/${p.id}`}
                          className="block rounded-[12px] border border-linha bg-white p-3 hover:border-azul"
                        >
                          <p className="font-mono text-xs font-bold text-azul">{p.codigo}</p>
                          <p className="mt-0.5 text-sm font-bold text-texto">{p.nome}</p>
                          <p className="mt-1 text-xs text-texto/70">
                            {p.cidade}/{p.uf} ·{' '}
                            {p.potenciaModulosKwp > 0
                              ? `${formatarNumero(p.potenciaModulosKwp, 2)} kWp`
                              : '—'}
                          </p>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtrados.map((projeto) => {
              const ehNovo = !projeto.visto_engenheiro_em;
              const sla = calcularSlaProjeto(projeto);
              const resumoPrazo = prazosPorId.get(projeto.id);
              return (
                <Link
                  key={projeto.id}
                  to={`/painel/projetos/${projeto.id}`}
                  className="block rounded-[16px] border border-linha bg-white p-5 transition-colors hover:border-azul/50 hover:bg-nevoa/30"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-azul">
                          {projeto.codigo}
                        </span>
                        {ehNovo && <SeloDestaque texto="Novo" variante="novo" />}
                        {(projeto.pendencias_em_andamento ?? 0) > 0 && (
                          <SeloDestaque
                            texto={`${projeto.pendencias_em_andamento} pendência${projeto.pendencias_em_andamento === 1 ? '' : 's'}`}
                            variante="novo"
                          />
                        )}
                        {projeto.editado_apos_envio && (
                          <SeloDestaque
                            texto={`Editado após o envio (v${projeto.versao ?? 1})`}
                            variante="atualizado"
                          />
                        )}
                        {sla && (
                          <SeloDestaque
                            texto={sla.texto}
                            variante={
                              sla.nivel === 'critico' || sla.nivel === 'atencao'
                                ? 'novo'
                                : 'neutro'
                            }
                          />
                        )}
                      </div>
                      <h2 className="mt-1 text-base font-bold text-texto">{projeto.nome}</h2>
                    </div>
                    <SeloStatus status={projeto.status} />
                  </div>

                  {resumoPrazo && !STATUS_SEM_PRAZO.has(projeto.status) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {resumoPrazo.responsavel && (
                        <span className="inline-flex items-center rounded-full border border-linha bg-nevoa px-2.5 py-0.5 text-xs font-semibold text-texto">
                          Com: {resumoPrazo.responsavel} · na etapa {resumoPrazo.textoTempo}
                        </span>
                      )}
                      {resumoPrazo.textoSituacao && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            resumoPrazo.situacao === 'atrasado'
                              ? 'border border-red-300 bg-red-50 text-red-800'
                              : resumoPrazo.situacao === 'vence_em_breve'
                                ? 'border border-sol bg-sol-claro text-texto'
                                : 'border border-azul/20 bg-azul/5 text-azul'
                          }`}
                        >
                          {resumoPrazo.situacao === 'atrasado' ? (
                            <AlertTriangle className="h-3 w-3" />
                          ) : resumoPrazo.situacao === 'vence_em_breve' ? (
                            <Clock className="h-3 w-3" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          {resumoPrazo.textoSituacao}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-4 grid grid-cols-3 gap-3 rounded-[12px] bg-nevoa p-3">
                    <div>
                      <p className="text-sm font-bold text-azul">
                        {projeto.potenciaModulosKwp > 0
                          ? `${formatarNumero(projeto.potenciaModulosKwp, 2)} kWp`
                          : '—'}
                      </p>
                      <p className="text-xs text-texto/65">potência módulos</p>
                    </div>
                    <div>
                      <p className="truncate text-sm font-semibold text-texto">
                        {projeto.cidade}/{projeto.uf}
                      </p>
                      <p className="text-xs text-texto/65">cidade</p>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-texto">
                        {projeto.enviado_em ? formatarData(projeto.enviado_em) : '—'}
                      </p>
                      <p className="text-xs text-texto/65">data de envio</p>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </LayoutEngenheiro>
  );
}
