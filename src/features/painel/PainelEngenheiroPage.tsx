import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  formatarData,
  formatarNumero,
  LABEL_STATUS_HOMOLOGACAO,
} from '@/domain/formatadores';
import { calcularSlaProjeto } from '@/domain/sla';
import type { StatusHomologacao } from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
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
  const [busca, setBusca] = useState('');

  const { data: projetos = [], isLoading, isError } = useQuery({
    queryKey: queryKeys.projetos.lista({ status: 'todos', busca: '' }),
    queryFn: () => listarProjetosPainel(),
  });

  const filtrados = useMemo(() => {
    return projetos.filter((p) => {
      if (statusFiltro !== 'todos' && p.status !== statusFiltro) return false;
      const termo = busca.trim().toLowerCase();
      if (!termo) return true;
      const texto = [p.codigo, p.nome, p.cidade, p.numero_uc].join(' ').toLowerCase();
      return texto.includes(termo);
    });
  }, [projetos, statusFiltro, busca]);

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
