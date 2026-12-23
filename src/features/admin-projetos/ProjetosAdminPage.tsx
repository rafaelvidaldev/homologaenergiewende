import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CloudOff,
  Columns3,
  ExternalLink,
  LayoutGrid,
  MoreHorizontal,
  Plus,
  Search,
  Table as TableIcon,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { mascararDocumento } from '@/domain/documento';
import {
  exibirCodigoProjeto,
  formatarData,
  formatarDataHora,
  formatarNumero,
  LABEL_CLASSIFICACAO_UC,
  LABEL_STATUS_HOMOLOGACAO,
} from '@/domain/formatadores';
import {
  avaliarSituacaoPrazo,
  STATUS_SEM_PRAZO,
  type ResumoPrazoProjeto,
} from '@/domain/prazos';
import { calcularSlaProjeto } from '@/domain/sla';
import type { ClassificacaoUc, StatusHomologacao } from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
import { obterConfigPrazos } from '@/services/prazos';
import {
  limparAnexosOfflineDoRascunho,
  listarRascunhosLocais,
  removerRascunhoLocal,
  type RascunhoLocalDados,
} from '@/lib/rascunhoLocal';
import { useStatusConexao } from '@/lib/useStatusConexao';
import {
  excluirRascunho,
  listarProjetosAdmin,
  type ProjetoResumoLista,
} from '@/services/projetos';
import { Botao } from '@/components/ui/Botao';
import { EstadoVazio, SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutAdmin } from '@/components/ui/Layout';
import {
  BotaoIma,
  CoracaoLiquido,
  MenuOrigem,
} from '@/components/ui/MicroInteracoes';
import { SeloDestaque, SeloStatus } from '@/components/ui/Selo';

type ModoLista = 'cartoes' | 'tabela' | 'quadro';
type FiltroRapido = 'todos' | 'em_andamento' | 'atrasado' | 'pendencias_abertas' | 'vence_em_breve';

const ETAPAS_FUNIL: { status: StatusHomologacao; titulo: string; legenda: string }[] = [
  { status: 'enviado', titulo: 'Enviado', legenda: 'aguardando engenheiro' },
  { status: 'em_analise', titulo: 'Em análise', legenda: 'engenharia conferindo' },
  { status: 'pendencia', titulo: 'Pendência', legenda: 'aguardando ajuste' },
  { status: 'protocolado', titulo: 'Protocolado', legenda: 'em análise na Celesc' },
  { status: 'aprovado', titulo: 'Aprovado', legenda: 'parecer liberado' },
  { status: 'vistoria', titulo: 'Vistoria', legenda: 'troca de medidor' },
  { status: 'ligado', titulo: 'Ligado', legenda: 'concluído' },
];

const STATUS_QUADRO: StatusHomologacao[] = [
  'enviado',
  'em_analise',
  'pendencia',
  'protocolado',
  'aprovado',
  'vistoria',
  'ligado',
];

function foiAtualizadoPeloEngenheiro(projeto: ProjetoResumoLista): boolean {
  if (!projeto.atualizado_engenheiro_em) return false;
  if (!projeto.visto_admin_em) return true;
  return (
    new Date(projeto.atualizado_engenheiro_em).getTime() >
    new Date(projeto.visto_admin_em).getTime()
  );
}

export function ProjetosAdminPage() {
  const queryClient = useQueryClient();
  const online = useStatusConexao();
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFiltro = (searchParams.get('status') as StatusHomologacao | 'todos') || 'todos';
  const classificacaoFiltro =
    (searchParams.get('classe') as ClassificacaoUc | 'todas') || 'todas';
  const filtroRapido = (searchParams.get('rapido') as FiltroRapido) || 'todos';
  const responsavelFiltro = searchParams.get('resp') || 'todos';
  const busca = searchParams.get('q') || '';
  const modoLista = (searchParams.get('visao') as ModoLista) || 'cartoes';
  const ordenarPorUrgencia = searchParams.get('ordem') !== 'padrao';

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
        next.delete('classe');
        next.delete('rapido');
        next.delete('resp');
        next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  const [rascunhosLocais, setRascunhosLocais] = useState<RascunhoLocalDados[]>([]);
  const [prioridades, setPrioridades] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('ew_projetos_prioridade');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  function alternarPrioridade(projetoId: string) {
    setPrioridades((prev) => {
      const proximo = prev.includes(projetoId)
        ? prev.filter((id) => id !== projetoId)
        : [...prev, projetoId];
      try {
        localStorage.setItem('ew_projetos_prioridade', JSON.stringify(proximo));
      } catch {
        // ignora
      }
      return proximo;
    });
  }

  const recarregarLocais = useCallback(async () => {
    const lista = await listarRascunhosLocais();
    setRascunhosLocais(lista);
  }, []);

  useEffect(() => {
    void recarregarLocais();
  }, [recarregarLocais]);

  const { data: todosProjetos = [], isLoading, isError } = useQuery({
    queryKey: queryKeys.projetos.lista({ status: 'todos', busca: '' }),
    queryFn: () => listarProjetosAdmin(),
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

  const prazosPorProjetoId = useMemo(() => {
    const mapa = new Map<string, ResumoPrazoProjeto>();
    for (const p of todosProjetos) {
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
  }, [todosProjetos, antecedenciaAlerta, feriadosLista]);

  const responsaveisDisponiveis = useMemo(() => {
    const set = new Set<string>();
    for (const resumo of prazosPorProjetoId.values()) {
      if (resumo.responsavel) set.add(resumo.responsavel);
    }
    return Array.from(set).sort();
  }, [prazosPorProjetoId]);

  const contagens = useMemo(() => {
    const mapa = new Map<StatusHomologacao, number>();
    for (const p of todosProjetos) {
      mapa.set(p.status, (mapa.get(p.status) ?? 0) + 1);
    }
    return mapa;
  }, [todosProjetos]);

  // Indicadores do topo e métricas operacionais
  const metricasDashboard = useMemo(() => {
    let emAndamento = 0;
    let atrasados = 0;
    let pendenciasAbertas = 0;
    let vencemEmBreve = 0;
    let kwpEmAndamento = 0;
    let ligadosNoMes = 0;

    const agora = new Date();
    const mesAtual = agora.getMonth();
    const anoAtual = agora.getFullYear();

    const porResponsavel: Record<string, number> = {
      EnergieWende: 0,
      Engenheiro: 0,
      Celesc: 0,
      Cliente: 0,
    };

    const somaDiasPorStatus = new Map<StatusHomologacao, { soma: number; qtd: number }>();

    for (const p of todosProjetos) {
      const resumo = prazosPorProjetoId.get(p.id);
      if (!STATUS_SEM_PRAZO.has(p.status)) {
        emAndamento += 1;
        kwpEmAndamento += Number(p.potenciaModulosKwp) || 0;

        if (resumo?.situacao === 'atrasado') atrasados += 1;
        if (resumo?.situacao === 'vence_em_breve') vencemEmBreve += 1;

        if (resumo?.responsavel) {
          porResponsavel[resumo.responsavel] = (porResponsavel[resumo.responsavel] ?? 0) + 1;
        }
        if (resumo?.diasNaEtapa != null) {
          const cur = somaDiasPorStatus.get(p.status) ?? { soma: 0, qtd: 0 };
          cur.soma += resumo.diasNaEtapa;
          cur.qtd += 1;
          somaDiasPorStatus.set(p.status, cur);
        }
      }

      if (p.status === 'pendencia' || (p.pendencias_em_andamento ?? 0) > 0) {
        pendenciasAbertas += 1;
      }

      if (p.status === 'ligado') {
        const dt = new Date(p.updated_at);
        if (dt.getMonth() === mesAtual && dt.getFullYear() === anoAtual) {
          ligadosNoMes += 1;
        }
      }
    }

    const mediaDiasEtapas = Array.from(somaDiasPorStatus.entries()).map(([st, v]) => ({
      status: st,
      mediaDias: Math.round((v.soma / v.qtd) * 10) / 10,
      qtd: v.qtd,
    }));

    return {
      emAndamento,
      atrasados,
      pendenciasAbertas,
      vencemEmBreve,
      kwpEmAndamento,
      ligadosNoMes,
      porResponsavel,
      mediaDiasEtapas,
    };
  }, [todosProjetos, prazosPorProjetoId]);

  // Lista "Precisa de atenção"
  const precisaAtencao = useMemo(() => {
    const itens: {
      projeto: ProjetoResumoLista;
      motivo: string;
      diasTexto: string;
      responsavel: string;
      prioridade: number;
    }[] = [];

    for (const p of todosProjetos) {
      if (STATUS_SEM_PRAZO.has(p.status)) continue;
      const resumo = prazosPorProjetoId.get(p.id);
      const atualizadoEng = foiAtualizadoPeloEngenheiro(p);
      const temPend = p.status === 'pendencia' || (p.pendencias_em_andamento ?? 0) > 0;

      if (resumo?.situacao === 'atrasado') {
        itens.push({
          projeto: p,
          motivo: resumo.textoSituacao || 'Prazo atrasado',
          diasTexto: resumo.textoTempo || 'sem data',
          responsavel: resumo.responsavel || '—',
          prioridade: 1,
        });
      } else if (temPend) {
        itens.push({
          projeto: p,
          motivo: `${p.pendencias_em_andamento || 1} pendência(s) aberta(s)`,
          diasTexto: resumo?.textoTempo || 'sem data',
          responsavel: resumo?.responsavel || '—',
          prioridade: 2,
        });
      } else if (resumo?.situacao === 'vence_em_breve') {
        itens.push({
          projeto: p,
          motivo: resumo.textoSituacao || 'Vence em breve',
          diasTexto: resumo.textoTempo || 'sem data',
          responsavel: resumo.responsavel || '—',
          prioridade: 3,
        });
      } else if (atualizadoEng) {
        itens.push({
          projeto: p,
          motivo: 'Atualizado pelo engenheiro',
          diasTexto: resumo?.textoTempo || 'recente',
          responsavel: resumo?.responsavel || 'EnergieWende',
          prioridade: 4,
        });
      }
    }

    return itens.sort((a, b) => a.prioridade - b.prioridade).slice(0, 6);
  }, [todosProjetos, prazosPorProjetoId]);

  const rascunhosServidor = useMemo(
    () => todosProjetos.filter((p) => p.status === 'rascunho'),
    [todosProjetos],
  );

  const rascunhosSomenteLocais = useMemo(
    () => rascunhosLocais.filter((r) => !r.projetoIdServidor && r.chave.startsWith('novo:')),
    [rascunhosLocais],
  );

  const revisoesLocaisPorProjetoId = useMemo(() => {
    const mapa = new Map<string, RascunhoLocalDados>();
    for (const r of rascunhosLocais) {
      if (r.projetoIdServidor && r.modoRevisao) {
        mapa.set(r.projetoIdServidor, r);
      }
    }
    return mapa;
  }, [rascunhosLocais]);

  const projetosFiltrados = useMemo(() => {
    const lista = todosProjetos.filter((p) => {
      if (statusFiltro !== 'todos' && p.status !== statusFiltro) return false;
      if (classificacaoFiltro !== 'todas' && p.classificacao_uc !== classificacaoFiltro) {
        return false;
      }
      const resumoPrazo = prazosPorProjetoId.get(p.id);

      if (filtroRapido === 'em_andamento' && STATUS_SEM_PRAZO.has(p.status)) return false;
      if (filtroRapido === 'atrasado') {
        if (STATUS_SEM_PRAZO.has(p.status) || resumoPrazo?.situacao !== 'atrasado') return false;
      }
      if (filtroRapido === 'vence_em_breve') {
        if (STATUS_SEM_PRAZO.has(p.status) || resumoPrazo?.situacao !== 'vence_em_breve') {
          return false;
        }
      }
      if (filtroRapido === 'pendencias_abertas') {
        if (p.status !== 'pendencia' && (p.pendencias_em_andamento ?? 0) === 0) return false;
      }

      if (responsavelFiltro !== 'todos') {
        if (resumoPrazo?.responsavel !== responsavelFiltro) return false;
      }

      const termo = busca.trim().toLowerCase();
      if (!termo) return true;
      const digitos = termo.replace(/\D/g, '');
      const texto = [p.codigo, p.nome, p.numero_uc, p.cidade].join(' ').toLowerCase();
      if (texto.includes(termo)) return true;
      if (digitos && p.documento.includes(digitos)) return true;
      return false;
    });

    return [...lista].sort((a, b) => {
      const pa = prioridades.includes(a.id) ? 1 : 0;
      const pb = prioridades.includes(b.id) ? 1 : 0;
      if (pb !== pa) return pb - pa;
      if (ordenarPorUrgencia) {
        const ua = prazosPorProjetoId.get(a.id)?.ordemUrgencia ?? 9999;
        const ub = prazosPorProjetoId.get(b.id)?.ordemUrgencia ?? 9999;
        if (ua !== ub) return ua - ub;
      }
      return 0;
    });
  }, [
    todosProjetos,
    statusFiltro,
    classificacaoFiltro,
    filtroRapido,
    responsavelFiltro,
    ordenarPorUrgencia,
    prazosPorProjetoId,
    busca,
    prioridades,
  ]);

  const temFiltroAtivo =
    statusFiltro !== 'todos' ||
    classificacaoFiltro !== 'todas' ||
    filtroRapido !== 'todos' ||
    responsavelFiltro !== 'todos' ||
    Boolean(busca.trim());

  async function handleExcluirRascunhoLocal(rascunho: RascunhoLocalDados) {
    if (!window.confirm('Excluir este rascunho local permanentemente deste aparelho?')) return;
    removerRascunhoLocal(rascunho.chave);
    await limparAnexosOfflineDoRascunho(rascunho.chave);
    await recarregarLocais();
    toast.success('Rascunho local excluído.');
  }

  async function handleExcluirRascunhoServidor(projeto: ProjetoResumoLista) {
    if (
      !window.confirm(
        `Excluir permanentemente o rascunho ${projeto.codigo}${projeto.nome ? ` (${projeto.nome})` : ''}?`,
      )
    ) {
      return;
    }
    try {
      await excluirRascunho(projeto.id, []);
      removerRascunhoLocal(`projeto:${projeto.id}`);
      await limparAnexosOfflineDoRascunho(`projeto:${projeto.id}`);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      await recarregarLocais();
      toast.success('Rascunho excluído.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao excluir rascunho.');
    }
  }

  const totalRascunhos = rascunhosServidor.length + rascunhosSomenteLocais.length;

  return (
    <LayoutAdmin>
      <div className="space-y-6">
        {!online && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-[16px] border border-sol bg-sol-claro px-4 py-3 text-sm text-texto"
          >
            <CloudOff className="h-4 w-4 shrink-0" />
            <span>
              <strong>Sem conexão.</strong> Você ainda pode abrir um novo projeto ou continuar um
              rascunho salvo localmente neste aparelho.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-azul">Projetos de homologação</h1>
            <p className="mt-1 text-sm text-texto/75">
              Acompanhe o envio, pendências, prazos por etapa e retorno da engenharia.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <MenuOrigem
              gatilho={() => (
                <Botao variante="secundario" aria-label="Mais ações">
                  <MoreHorizontal className="h-4 w-4" />
                  Atalhos
                </Botao>
              )}
            >
              {(fechar) => (
                <div className="flex flex-col gap-0.5 text-sm">
                  <Link
                    to="/admin/equipamentos"
                    onClick={fechar}
                    role="menuitem"
                    className="flex items-center gap-2 rounded-[10px] px-3 py-2 font-medium text-texto hover:bg-nevoa hover:text-azul"
                  >
                    <Wrench className="h-4 w-4 text-azul" />
                    Catálogo de equipamentos
                  </Link>
                  <Link
                    to="/painel"
                    onClick={fechar}
                    role="menuitem"
                    className="flex items-center gap-2 rounded-[10px] px-3 py-2 font-medium text-texto hover:bg-nevoa hover:text-azul"
                  >
                    <ExternalLink className="h-4 w-4 text-azul" />
                    Abrir visão do engenheiro
                  </Link>
                </div>
              )}
            </MenuOrigem>

            <BotaoIma>
              <Link to="/admin/projetos/novo">
                <Botao>
                  <Plus className="h-4 w-4" />
                  Novo projeto
                </Botao>
              </Link>
            </BotaoIma>
          </div>
        </div>

        {/* 1. Topo com 4 números clicáveis (batem 100% com a lista filtrada) */}
        <section aria-label="Indicadores principais" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(
            [
              {
                id: 'em_andamento' as FiltroRapido,
                titulo: 'Em andamento',
                valor: metricasDashboard.emAndamento,
                legenda: 'projetos ativos no fluxo',
                cor: 'border-azul/30 bg-white text-azul',
              },
              {
                id: 'atrasado' as FiltroRapido,
                titulo: 'Atrasados',
                valor: metricasDashboard.atrasados,
                legenda: 'com prazo da etapa vencido',
                cor:
                  metricasDashboard.atrasados > 0
                    ? 'border-red-300 bg-red-50 text-red-800'
                    : 'border-linha bg-white text-texto',
              },
              {
                id: 'pendencias_abertas' as FiltroRapido,
                titulo: 'Pendências abertas',
                valor: metricasDashboard.pendenciasAbertas,
                legenda: 'aguardando resposta ou conferência',
                cor:
                  metricasDashboard.pendenciasAbertas > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-linha bg-white text-texto',
              },
              {
                id: 'vence_em_breve' as FiltroRapido,
                titulo: 'Vencem em breve',
                valor: metricasDashboard.vencemEmBreve,
                legenda: `nos próximos ${antecedenciaAlerta} dias`,
                cor:
                  metricasDashboard.vencemEmBreve > 0
                    ? 'border-sol bg-sol-claro text-texto'
                    : 'border-linha bg-white text-texto',
              },
            ]
          ).map((kpi) => {
            const ativo = filtroRapido === kpi.id;
            return (
              <button
                key={kpi.id}
                type="button"
                onClick={() =>
                  atualizarParam('rapido', ativo ? 'todos' : kpi.id, 'todos')
                }
                aria-pressed={ativo}
                className={`flex min-h-[96px] cursor-pointer flex-col justify-between rounded-[16px] border p-4 text-left transition-colors ${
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

        {/* 2. Funil por status (zerado discreto; Rascunho e Cancelado à parte) */}
        <section aria-label="Funil de homologação" className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {ETAPAS_FUNIL.map((item) => {
              const qtd = contagens.get(item.status) ?? 0;
              const ativo = statusFiltro === item.status;
              return (
                <button
                  key={item.status}
                  type="button"
                  onClick={() =>
                    atualizarParam('status', ativo ? 'todos' : item.status, 'todos')
                  }
                  aria-pressed={ativo}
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

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(
              [
                { status: 'rascunho' as StatusHomologacao, label: 'Rascunhos' },
                { status: 'cancelado' as StatusHomologacao, label: 'Cancelados' },
              ]
            ).map(({ status, label }) => {
              const qtd = contagens.get(status) ?? 0;
              const ativo = statusFiltro === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => atualizarParam('status', ativo ? 'todos' : status, 'todos')}
                  className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${
                    ativo
                      ? 'border-azul bg-nevoa text-azul'
                      : 'border-linha bg-white text-texto/75 hover:bg-nevoa'
                  }`}
                >
                  <span>{label}:</span>
                  <strong className="text-azul">{qtd}</strong>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3 e 4. Bloco "Precisa de atenção" + Resumo por responsável / métricas operacionais */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-[16px] border border-linha bg-white p-4 lg:col-span-2">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-azul">Precisa de atenção</h2>
              <span className="text-xs text-texto/65">
                {precisaAtencao.length} {precisaAtencao.length === 1 ? 'item' : 'itens'}
              </span>
            </div>

            {precisaAtencao.length === 0 ? (
              <p className="rounded-[12px] bg-nevoa px-3.5 py-4 text-xs text-texto/75">
                Nenhum projeto com atraso, pendência aberta ou retorno pendente de leitura.
              </p>
            ) : (
              <ul className="space-y-2">
                {precisaAtencao.map(({ projeto, motivo, diasTexto, responsavel }) => (
                  <li
                    key={projeto.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-linha/80 bg-nevoa/40 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-azul">
                          {exibirCodigoProjeto(projeto.codigo)}
                        </span>
                        <span className="font-bold text-texto">
                          {projeto.nome || 'Sem nome'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-texto/75">
                        {motivo} · Com: <strong>{responsavel}</strong> · Na etapa: {diasTexto}
                      </p>
                    </div>
                    <Link to={`/admin/projetos/${projeto.id}`}>
                      <Botao tamanho="sm" variante="secundario">
                        Abrir
                      </Botao>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-4 rounded-[16px] border border-linha bg-white p-4">
            <div>
              <h2 className="text-sm font-bold text-azul">Resumo por responsável</h2>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {(['EnergieWende', 'Engenheiro', 'Celesc', 'Cliente'] as const).map((resp) => (
                  <button
                    key={resp}
                    type="button"
                    onClick={() =>
                      atualizarParam('resp', responsavelFiltro === resp ? 'todos' : resp, 'todos')
                    }
                    className={`cursor-pointer rounded-[10px] border p-2.5 text-left transition-colors ${
                      responsavelFiltro === resp
                        ? 'border-azul bg-nevoa'
                        : 'border-linha/80 bg-nevoa/40 hover:border-azul/50'
                    }`}
                  >
                    <p className="text-lg font-bold text-azul">
                      {metricasDashboard.porResponsavel[resp] ?? 0}
                    </p>
                    <p className="text-xs font-medium text-texto/75">{resp}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-linha/70 pt-3">
              <div>
                <p className="text-base font-bold text-azul">
                  {formatarNumero(metricasDashboard.kwpEmAndamento, 2)} kWp
                </p>
                <p className="text-xs text-texto/70">kWp em andamento</p>
              </div>
              <div>
                <p className="text-base font-bold text-azul">{metricasDashboard.ligadosNoMes}</p>
                <p className="text-xs text-texto/70">ligados no mês</p>
              </div>
            </div>

            <div className="border-t border-linha/70 pt-3">
              <p className="text-xs font-bold text-azul">Tempo médio na etapa atual</p>
              {metricasDashboard.mediaDiasEtapas.length === 0 ? (
                <p className="mt-1 text-xs text-texto/70">Sem dados suficientes ainda.</p>
              ) : (
                <ul className="mt-1.5 space-y-1 text-xs">
                  {metricasDashboard.mediaDiasEtapas.map((m) => (
                    <li key={m.status} className="flex justify-between text-texto/80">
                      <span>{LABEL_STATUS_HOMOLOGACAO[m.status]}</span>
                      <strong className="text-azul">{m.mediaDias} dias</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* Seção dedicada de recuperação de rascunhos */}
        {totalRascunhos > 0 && (
          <section
            aria-label="Projetos em rascunho"
            className="rounded-[16px] border border-linha bg-nevoa p-5"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-azul">
                  Rascunhos em andamento ({totalRascunhos})
                </h2>
                <p className="text-xs text-texto/70">
                  Continue de onde parou sem perder dados preenchidos ou anexos.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {rascunhosSomenteLocais.map((r) => {
                const localId = r.chave.replace(/^novo:/, '');
                return (
                  <div
                    key={r.chave}
                    className="flex flex-col justify-between gap-3 rounded-[12px] border border-sol bg-white p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <SeloDestaque texto="Salvo localmente (offline)" variante="novo" />
                        <span className="inline-flex items-center gap-1 text-xs text-texto/65">
                          <Clock className="h-3.5 w-3.5" />
                          {formatarDataHora(r.salvoEm)}
                        </span>
                      </div>
                      <h3 className="mt-2 text-sm font-bold text-texto">
                        {r.payload.nome || 'Novo rascunho sem nome'}
                      </h3>
                      <p className="text-xs text-texto/70">
                        {r.payload.cidade
                          ? `${r.payload.cidade}/${r.payload.uf}`
                          : 'Endereço ainda não preenchido'}
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-linha/60 pt-2.5">
                      <Botao
                        variante="fantasma"
                        tamanho="sm"
                        onClick={() => void handleExcluirRascunhoLocal(r)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-700" />
                        Excluir
                      </Botao>
                      <Link to={`/admin/projetos/novo?rascunho=${encodeURIComponent(localId)}`}>
                        <Botao tamanho="sm">
                          Continuar
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Botao>
                      </Link>
                    </div>
                  </div>
                );
              })}

              {rascunhosServidor.map((proj) => (
                <div
                  key={proj.id}
                  className="flex flex-col justify-between gap-3 rounded-[12px] border border-linha bg-white p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-azul">
                        {exibirCodigoProjeto(proj.codigo)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-texto/65">
                        <Clock className="h-3.5 w-3.5" />
                        Salvo em {formatarDataHora(proj.updated_at)}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-texto">
                      {proj.nome || 'Rascunho sem nome'}
                    </h3>
                    <p className="text-xs text-texto/70">
                      {proj.cidade ? `${proj.cidade}/${proj.uf}` : 'Cidade não informada'}
                      {proj.numero_uc ? ` · UC ${proj.numero_uc}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2 border-t border-linha/60 pt-2.5">
                    <Botao
                      variante="fantasma"
                      tamanho="sm"
                      onClick={() => void handleExcluirRascunhoServidor(proj)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-700" />
                      Excluir
                    </Botao>
                    <Link to={`/admin/projetos/${proj.id}`}>
                      <Botao tamanho="sm">
                        Continuar
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Botao>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 5. Busca sempre visível, filtros persistentes + alternância Cartões / Tabela / Quadro */}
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
                placeholder="Buscar por nome, UC, código ou CPF/CNPJ..."
                className="min-h-[44px] w-full rounded-[12px] border border-linha bg-white pr-4 pl-10 text-sm text-texto placeholder:text-texto/45 focus:border-azul focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                id="filtro-classificacao-admin"
                aria-label="Filtrar por classe"
                value={classificacaoFiltro}
                onChange={(e) => atualizarParam('classe', e.target.value, 'todas')}
                className="min-h-[44px] rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none sm:min-h-[42px]"
              >
                <option value="todas">Todas as classes</option>
                {(Object.keys(LABEL_CLASSIFICACAO_UC) as ClassificacaoUc[]).map((cl) => (
                  <option key={cl} value={cl}>
                    {LABEL_CLASSIFICACAO_UC[cl]}
                  </option>
                ))}
              </select>

              <select
                id="filtro-status-admin"
                aria-label="Filtrar por status"
                value={statusFiltro}
                onChange={(e) => atualizarParam('status', e.target.value, 'todos')}
                className="min-h-[44px] rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none sm:min-h-[42px]"
              >
                <option value="todos">Todos os status</option>
                {(Object.keys(LABEL_STATUS_HOMOLOGACAO) as StatusHomologacao[]).map((st) => (
                  <option key={st} value={st}>
                    {LABEL_STATUS_HOMOLOGACAO[st]}
                  </option>
                ))}
              </select>

              <select
                id="filtro-responsavel-admin"
                aria-label="Filtrar por responsável"
                value={responsavelFiltro}
                onChange={(e) => atualizarParam('resp', e.target.value, 'todos')}
                className="min-h-[44px] rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none sm:min-h-[42px]"
              >
                <option value="todos">Com quem está: todos</option>
                {responsaveisDisponiveis.map((r) => (
                  <option key={r} value={r}>
                    Com: {r}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() =>
                  atualizarParam('ordem', ordenarPorUrgencia ? 'padrao' : 'urgencia', 'urgencia')
                }
                className={`min-h-[44px] cursor-pointer rounded-[12px] border px-3 text-xs font-semibold transition-colors sm:min-h-[42px] ${
                  ordenarPorUrgencia
                    ? 'border-azul bg-nevoa text-azul'
                    : 'border-linha bg-white text-texto/75'
                }`}
              >
                {ordenarPorUrgencia ? 'Ordem: urgência' : 'Ordem: padrão'}
              </button>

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
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-texto/70">
                  Exibindo {projetosFiltrados.length} de {todosProjetos.length}:
                </span>
                {filtroRapido !== 'todos' && (
                  <span className="rounded-full bg-nevoa px-2.5 py-0.5 font-semibold text-azul">
                    {filtroRapido.replace(/_/g, ' ')}
                  </span>
                )}
                {statusFiltro !== 'todos' && (
                  <span className="rounded-full bg-nevoa px-2.5 py-0.5 font-semibold text-azul">
                    Status: {LABEL_STATUS_HOMOLOGACAO[statusFiltro]}
                  </span>
                )}
                {responsavelFiltro !== 'todos' && (
                  <span className="rounded-full bg-nevoa px-2.5 py-0.5 font-semibold text-azul">
                    Com: {responsavelFiltro}
                  </span>
                )}
                {busca.trim() && (
                  <span className="rounded-full bg-nevoa px-2.5 py-0.5 font-semibold text-azul">
                    Busca: &ldquo;{busca.trim()}&rdquo;
                  </span>
                )}
              </div>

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

        {/* Lista de projetos */}
        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <SkeletonBloco />
            <SkeletonBloco />
          </div>
        ) : isError ? (
          <EstadoVazio
            titulo="Não foi possível carregar os projetos"
            descricao={
              online
                ? 'Verifique sua conexão e tente novamente.'
                : 'Você está offline. Use a seção de rascunhos acima ou clique em "Novo projeto" para trabalhar offline.'
            }
          />
        ) : projetosFiltrados.length === 0 ? (
          <EstadoVazio
            titulo={todosProjetos.length === 0 ? 'Nenhum projeto ainda' : 'Nenhum projeto encontrado'}
            descricao={
              todosProjetos.length === 0
                ? 'Cadastre o primeiro projeto para enviar os dados e anexos ao engenheiro.'
                : 'Ajuste os filtros ou o termo de busca.'
            }
            acao={
              todosProjetos.length === 0 ? (
                <Link to="/admin/projetos/novo">
                  <Botao>
                    <Plus className="h-4 w-4" />
                    Novo projeto
                  </Botao>
                </Link>
              ) : (
                <Botao variante="secundario" onClick={limparTodosFiltros}>
                  Limpar filtros
                </Botao>
              )
            }
          />
        ) : modoLista === 'tabela' ? (
          <div className="overflow-x-auto rounded-[16px] border border-linha bg-white">
            <table className="w-full min-w-[760px] text-left text-xs">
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
                {projetosFiltrados.map((projeto) => {
                  const resumoPrazo = prazosPorProjetoId.get(projeto.id);
                  return (
                    <tr key={projeto.id} className="hover:bg-nevoa/40">
                      <td className="px-4 py-3 font-mono font-semibold text-azul">
                        <Link to={`/admin/projetos/${projeto.id}`} className="hover:underline">
                          {exibirCodigoProjeto(projeto.codigo)}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-semibold text-texto">
                        <Link to={`/admin/projetos/${projeto.id}`} className="hover:underline">
                          {projeto.nome || 'Sem nome'}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-texto/80">
                        {projeto.cidade ? `${projeto.cidade}/${projeto.uf}` : '—'}
                      </td>
                      <td className="px-4 py-3 font-semibold text-azul">
                        {projeto.potenciaModulosKwp > 0
                          ? `${formatarNumero(projeto.potenciaModulosKwp, 2)} kWp`
                          : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <SeloStatus status={projeto.status} />
                      </td>
                      <td className="px-4 py-3 text-texto/80">
                        {resumoPrazo && !STATUS_SEM_PRAZO.has(projeto.status)
                          ? `${resumoPrazo.responsavel ?? '—'} · ${resumoPrazo.textoTempo}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-texto/75">
                        {projeto.enviado_em ? formatarData(projeto.enviado_em) : 'Não enviado'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : modoLista === 'quadro' ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {STATUS_QUADRO.map((st) => {
              const col = projetosFiltrados.filter((p) => p.status === st);
              return (
                <div
                  key={st}
                  className="flex flex-col gap-2.5 rounded-[16px] border border-linha bg-nevoa/50 p-3"
                >
                  <div className="flex items-center justify-between border-b border-linha/70 pb-2">
                    <SeloStatus status={st} />
                    <span className="text-xs font-bold text-azul">{col.length}</span>
                  </div>
                  {col.length === 0 ? (
                    <p className="py-4 text-center text-xs text-texto/55">Nenhum projeto</p>
                  ) : (
                    <div className="space-y-2">
                      {col.map((p) => {
                        const resumoPrazo = prazosPorProjetoId.get(p.id);
                        return (
                          <Link
                            key={p.id}
                            to={`/admin/projetos/${p.id}`}
                            className="block rounded-[12px] border border-linha bg-white p-3 hover:border-azul"
                          >
                            <p className="font-mono text-xs font-bold text-azul">
                              {exibirCodigoProjeto(p.codigo)}
                            </p>
                            <p className="mt-0.5 text-sm font-bold text-texto">
                              {p.nome || 'Sem nome'}
                            </p>
                            <p className="mt-1 text-xs text-texto/70">
                              {p.cidade}/{p.uf} ·{' '}
                              {p.potenciaModulosKwp > 0
                                ? `${formatarNumero(p.potenciaModulosKwp, 2)} kWp`
                                : '—'}
                            </p>
                            {resumoPrazo?.responsavel && (
                              <p className="mt-1 text-xs font-medium text-azul">
                                Com {resumoPrazo.responsavel} · {resumoPrazo.textoTempo}
                              </p>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {projetosFiltrados.map((projeto) => {
              const atualizadoEng = foiAtualizadoPeloEngenheiro(projeto);
              const temRevisaoLocal = revisoesLocaisPorProjetoId.has(projeto.id);
              const sla = calcularSlaProjeto(projeto);
              const resumoPrazo = prazosPorProjetoId.get(projeto.id);

              return (
                <Link
                  key={projeto.id}
                  to={`/admin/projetos/${projeto.id}`}
                  className="block rounded-[16px] border border-linha bg-white p-5 transition-colors hover:border-azul/50 hover:bg-nevoa/30"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-semibold text-azul">
                        {exibirCodigoProjeto(projeto.codigo)}
                      </span>
                      <h2 className="mt-0.5 text-base font-bold text-texto">
                        {projeto.nome || 'Sem nome informado'}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      <SeloStatus status={projeto.status} />
                      <CoracaoLiquido
                        ativo={prioridades.includes(projeto.id)}
                        onToggle={() => alternarPrioridade(projeto.id)}
                      />
                    </div>
                  </div>

                  {(atualizadoEng || temRevisaoLocal || projeto.editado_apos_envio || sla) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {resumoPrazo && !STATUS_SEM_PRAZO.has(projeto.status) && (
                        <>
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
                        </>
                      )}
                      {sla && (
                        <SeloDestaque
                          texto={sla.texto}
                          variante={
                            sla.nivel === 'critico' || sla.nivel === 'atencao' ? 'novo' : 'neutro'
                          }
                        />
                      )}
                      {(projeto.pendencias_em_andamento ?? 0) > 0 && (
                        <SeloDestaque
                          texto={`${projeto.pendencias_em_andamento} pendência${projeto.pendencias_em_andamento === 1 ? '' : 's'}`}
                          variante="novo"
                        />
                      )}
                      {atualizadoEng && (
                        <SeloDestaque texto="Atualizado pelo engenheiro" variante="atualizado" />
                      )}
                      {projeto.editado_apos_envio && (
                        <SeloDestaque
                          texto={`Editado após o envio (v${projeto.versao ?? 1})`}
                          variante="neutro"
                        />
                      )}
                      {temRevisaoLocal && (
                        <SeloDestaque texto="Revisão em rascunho" variante="novo" />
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
                        {projeto.cidade ? `${projeto.cidade}/${projeto.uf}` : '—'}
                      </p>
                      <p className="text-xs text-texto/65">cidade</p>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-texto">
                        {projeto.enviado_em ? formatarData(projeto.enviado_em) : 'Não enviado'}
                      </p>
                      <p className="text-xs text-texto/65">data de envio</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-texto/70">
                    <div className="flex flex-wrap items-center gap-3">
                      <span>
                        UC: <strong className="text-texto">{projeto.numero_uc || '—'}</strong>
                      </span>
                      {projeto.protocolo_celesc && (
                        <span>
                          Protocolo:{' '}
                          <strong className="font-mono text-azul">
                            {projeto.protocolo_celesc}
                          </strong>
                        </span>
                      )}
                    </div>
                    {projeto.documento && (
                      <span>
                        Doc:{' '}
                        <strong className="font-mono text-texto">
                          {mascararDocumento(projeto.documento, projeto.tipo_pessoa)}
                        </strong>
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </LayoutAdmin>
  );
}
