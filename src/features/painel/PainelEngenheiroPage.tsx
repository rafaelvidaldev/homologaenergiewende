import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import {
  formatarData,
  formatarNumero,
  LABEL_STATUS_HOMOLOGACAO,
} from '@/domain/formatadores';
import { avaliarSituacaoPrazo, STATUS_SEM_PRAZO } from '@/domain/prazos';
import { calcularSlaProjeto } from '@/domain/sla';
import type { StatusHomologacao } from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
import { obterConfigPrazos } from '@/services/prazos';
import { listarProjetosPainel } from '@/services/projetos';
import { Botao } from '@/components/ui/Botao';
import { EstadoVazio, SkeletonBloco } from '@/components/ui/EstadoVazio';
import { BuscaExpansivel } from '@/components/ui/MicroInteracoes';
import { LayoutEngenheiro } from '@/components/ui/Layout';
import { SeloDestaque, SeloStatus } from '@/components/ui/Selo';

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
  const [statusFiltro, setStatusFiltro] = useState<StatusHomologacao | 'todos'>('todos');
  const [prazoFiltro, setPrazoFiltro] = useState<'todos' | 'atrasado' | 'vence_em_breve'>('todos');
  const [responsavelFiltro, setResponsavelFiltro] = useState('todos');
  const [busca, setBusca] = useState('');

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
    const mapa = new Map<string, ReturnType<typeof avaliarSituacaoPrazo>>();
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

  const filtrados = useMemo(() => {
    const lista = projetos.filter((p) => {
      if (statusFiltro !== 'todos' && p.status !== statusFiltro) return false;
      const resumo = prazosPorId.get(p.id);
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
  }, [projetos, statusFiltro, prazoFiltro, responsavelFiltro, prazosPorId, busca]);

  return (
    <LayoutEngenheiro>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-azul">Projetos para homologação</h1>
          <p className="mt-1 text-sm text-texto/75">
            Mais recentes primeiro. Abra a ficha para copiar os campos, baixar documentos e
            atualizar o status.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <BuscaExpansivel
            valor={busca}
            onChange={setBusca}
            placeholder="Buscar por código, nome, cidade ou UC..."
            ariaLabel="Buscar projetos"
          />

          <div className="flex items-center gap-2">
            <label htmlFor="filtro-status-painel" className="text-xs font-semibold text-texto/70">
              Status:
            </label>
            <select
              id="filtro-status-painel"
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value as StatusHomologacao | 'todos')}
              className="min-h-[42px] rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none"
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
              onChange={(e) =>
                setPrazoFiltro(e.target.value as 'todos' | 'atrasado' | 'vence_em_breve')
              }
              className="min-h-[42px] rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none"
            >
              <option value="todos">Todos os prazos</option>
              <option value="atrasado">Atrasados</option>
              <option value="vence_em_breve">Vencem em breve</option>
            </select>

            <select
              id="filtro-responsavel-painel"
              aria-label="Filtrar por responsável"
              value={responsavelFiltro}
              onChange={(e) => setResponsavelFiltro(e.target.value)}
              className="min-h-[42px] rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none"
            >
              <option value="todos">Com: todos</option>
              {responsaveisDisponiveis.map((r) => (
                <option key={r} value={r}>
                  Com: {r}
                </option>
              ))}
            </select>
          </div>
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
                <Botao
                  variante="secundario"
                  onClick={() => {
                    setBusca('');
                    setStatusFiltro('todos');
                  }}
                >
                  Limpar filtros
                </Botao>
              ) : undefined
            }
          />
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
                        <span className="inline-flex items-center rounded-full border border-linha bg-nevoa px-2.5 py-0.5 text-[11px] font-semibold text-texto">
                          Com: {resumoPrazo.responsavel} · {resumoPrazo.textoTempo}
                        </span>
                      )}
                      {resumoPrazo.textoSituacao && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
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
                      <p className="text-[11px] text-texto/65">potência módulos</p>
                    </div>
                    <div>
                      <p className="truncate text-sm font-semibold text-texto">
                        {projeto.cidade ? `${projeto.cidade}/${projeto.uf}` : '—'}
                      </p>
                      <p className="text-[11px] text-texto/65">cidade</p>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-texto">
                        {projeto.enviado_em ? formatarData(projeto.enviado_em) : '—'}
                      </p>
                      <p className="text-[11px] text-texto/65">enviado em</p>
                    </div>
                  </div>

                  {projeto.protocolo_celesc && (
                    <p className="mt-2.5 text-xs text-texto/70">
                      Protocolo Celesc:{' '}
                      <strong className="font-mono text-azul">{projeto.protocolo_celesc}</strong>
                    </p>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </LayoutEngenheiro>
  );
}
