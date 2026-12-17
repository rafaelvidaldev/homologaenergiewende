import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { mascararDocumento } from '@/domain/documento';
import {
  formatarData,
  formatarNumero,
  LABEL_STATUS_HOMOLOGACAO,
} from '@/domain/formatadores';
import type { StatusHomologacao } from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
import { listarProjetosAdmin, type ProjetoResumoLista } from '@/services/projetos';
import { Botao } from '@/components/ui/Botao';
import { EstadoVazio, SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutAdmin } from '@/components/ui/Layout';
import { SeloDestaque, SeloStatus } from '@/components/ui/Selo';

interface CardContador {
  status: StatusHomologacao;
  titulo: string;
  legenda: string;
}

const CONTADORES_BENTO: CardContador[] = [
  { status: 'rascunho', titulo: 'Rascunho', legenda: 'em preenchimento antes do envio' },
  { status: 'enviado', titulo: 'Enviado', legenda: 'aguardando o engenheiro começar' },
  { status: 'em_analise', titulo: 'Em análise', legenda: 'engenheiro revisando a documentação' },
  { status: 'pendencia', titulo: 'Pendência', legenda: 'precisa de ajuste ou documento' },
  { status: 'protocolado', titulo: 'Protocolado', legenda: 'em análise na Celesc' },
  { status: 'ligado', titulo: 'Ligado', legenda: 'homologação concluída e operando' },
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
  const [statusFiltro, setStatusFiltro] = useState<StatusHomologacao | 'todos'>('todos');
  const [busca, setBusca] = useState('');

  const { data: todosProjetos = [], isLoading, isError } = useQuery({
    queryKey: queryKeys.projetos.lista({ status: 'todos', busca: '' }),
    queryFn: () => listarProjetosAdmin(),
  });

  const contagens = useMemo(() => {
    const mapa = new Map<StatusHomologacao, number>();
    for (const p of todosProjetos) {
      mapa.set(p.status, (mapa.get(p.status) ?? 0) + 1);
    }
    return mapa;
  }, [todosProjetos]);

  const projetosFiltrados = useMemo(() => {
    return todosProjetos.filter((p) => {
      if (statusFiltro !== 'todos' && p.status !== statusFiltro) return false;
      const termo = busca.trim().toLowerCase();
      if (!termo) return true;
      const digitos = termo.replace(/\D/g, '');
      const texto = [p.codigo, p.nome, p.numero_uc, p.cidade].join(' ').toLowerCase();
      if (texto.includes(termo)) return true;
      if (digitos && p.documento.includes(digitos)) return true;
      return false;
    });
  }, [todosProjetos, statusFiltro, busca]);

  return (
    <LayoutAdmin>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-azul">Projetos de homologação</h1>
            <p className="mt-1 text-sm text-texto/75">
              Acompanhe o envio, pendências e retorno da engenharia em um só lugar.
            </p>
          </div>
          <Link to="/admin/projetos/novo">
            <Botao>
              <Plus className="h-4 w-4" />
              Novo projeto
            </Botao>
          </Link>
        </div>

        {/* Bento de contadores clicáveis */}
        <section aria-label="Resumo por status" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {CONTADORES_BENTO.map((item) => {
            const qtd = contagens.get(item.status) ?? 0;
            const ativo = statusFiltro === item.status;
            return (
              <button
                key={item.status}
                type="button"
                onClick={() => setStatusFiltro(ativo ? 'todos' : item.status)}
                className={`flex cursor-pointer flex-col items-start rounded-[16px] border p-4 text-left transition-colors ${
                  ativo
                    ? 'border-azul bg-nevoa'
                    : 'border-linha bg-white hover:bg-nevoa/60'
                }`}
              >
                <span className="text-2xl font-bold text-azul">{qtd}</span>
                <span className="mt-1 text-xs font-bold text-texto">{item.titulo}</span>
                <span className="mt-0.5 text-[11px] leading-snug text-texto/65">
                  {item.legenda}
                </span>
              </button>
            );
          })}
        </section>

        {/* Busca e filtro */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-texto/50" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, UC, código ou CPF/CNPJ..."
              aria-label="Buscar projetos"
              className="min-h-[42px] w-full rounded-[12px] border border-linha bg-white pr-3.5 pl-10 text-sm text-texto placeholder:text-texto/40 focus:border-azul focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filtro-status-admin" className="text-xs font-semibold text-texto/70">
              Status:
            </label>
            <select
              id="filtro-status-admin"
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value as StatusHomologacao | 'todos')}
              className="min-h-[42px] rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none"
            >
              <option value="todos">Todos os status</option>
              {(Object.keys(LABEL_STATUS_HOMOLOGACAO) as StatusHomologacao[]).map((st) => (
                <option key={st} value={st}>
                  {LABEL_STATUS_HOMOLOGACAO[st]}
                </option>
              ))}
            </select>
          </div>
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
            descricao="Verifique sua conexão e tente novamente."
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
                <Botao
                  variante="secundario"
                  onClick={() => {
                    setBusca('');
                    setStatusFiltro('todos');
                  }}
                >
                  Limpar filtros
                </Botao>
              )
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {projetosFiltrados.map((projeto) => {
              const atualizadoEng = foiAtualizadoPeloEngenheiro(projeto);
              return (
                <Link
                  key={projeto.id}
                  to={`/admin/projetos/${projeto.id}`}
                  className="block rounded-[16px] border border-linha bg-white p-5 transition-colors hover:border-azul/50 hover:bg-nevoa/30"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-semibold text-azul">
                        {projeto.codigo}
                      </span>
                      <h2 className="mt-0.5 text-base font-bold text-texto">
                        {projeto.nome || 'Sem nome informado'}
                      </h2>
                    </div>
                    <SeloStatus status={projeto.status} />
                  </div>

                  {atualizadoEng && (
                    <div className="mt-2">
                      <SeloDestaque texto="Atualizado pelo engenheiro" variante="atualizado" />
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
                        {projeto.enviado_em ? formatarData(projeto.enviado_em) : 'Não enviado'}
                      </p>
                      <p className="text-[11px] text-texto/65">data de envio</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-texto/70">
                    <span>
                      UC: <strong className="text-texto">{projeto.numero_uc || '—'}</strong>
                    </span>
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
