import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileCheck2, FileX2, Pencil, Plus, Power, Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  formatarNumeroFlexivel,
  LABEL_TIPO_INVERSOR,
  LABEL_TIPO_LIGACAO,
} from '@/domain/formatadores';
import type { Equipamento, TipoEquipamento } from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
import { alternarAtivoEquipamento, listarEquipamentos } from '@/services/equipamentos';
import { obterUrlAssinada } from '@/services/anexos';
import { Botao } from '@/components/ui/Botao';
import { EstadoVazio, SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutAdmin } from '@/components/ui/Layout';
import { Modal } from '@/components/ui/Modal';
import { SeloDestaque } from '@/components/ui/Selo';
import { EquipamentoForm } from './EquipamentoForm';

const ABAS: { tipo: TipoEquipamento; label: string }[] = [
  { tipo: 'modulo', label: 'Módulos' },
  { tipo: 'inversor', label: 'Inversores' },
  { tipo: 'bateria', label: 'Baterias' },
];

function resumoPotenciaEquipamento(eq: Equipamento): string {
  if (eq.tipo === 'modulo' && eq.potencia_wp != null) {
    return `${formatarNumeroFlexivel(Number(eq.potencia_wp))} Wp`;
  }
  if (eq.tipo === 'inversor' && eq.potencia_nominal_kw != null) {
    const partes = [`${formatarNumeroFlexivel(Number(eq.potencia_nominal_kw))} kW`];
    if (eq.fases) partes.push(LABEL_TIPO_LIGACAO[eq.fases]);
    if (eq.tipo_inversor) partes.push(LABEL_TIPO_INVERSOR[eq.tipo_inversor]);
    return partes.join(' · ');
  }
  if (eq.tipo === 'bateria' && eq.capacidade_kwh != null) {
    const partes = [`${formatarNumeroFlexivel(Number(eq.capacidade_kwh))} kWh`];
    if (eq.potencia_nominal_kw != null) {
      partes.push(`${formatarNumeroFlexivel(Number(eq.potencia_nominal_kw))} kW`);
    }
    if (eq.tecnologia) partes.push(eq.tecnologia);
    return partes.join(' · ');
  }
  return 'Sem especificação';
}

export function EquipamentosPage() {
  const queryClient = useQueryClient();
  const [abaAtiva, setAbaAtiva] = useState<TipoEquipamento>('modulo');
  const [busca, setBusca] = useState('');
  const [modalAberto, setModalAberto] = useState(false);
  const [equipamentoEdicao, setEquipamentoEdicao] = useState<Equipamento | null>(null);

  const { data: equipamentos = [], isLoading, isError } = useQuery({
    queryKey: queryKeys.equipamentos.lista({ tipo: abaAtiva, busca }),
    queryFn: () => listarEquipamentos({ tipo: abaAtiva, busca }),
  });

  const mutacaoAtivo = useMutation({
    mutationFn: ({ id, ativo }: { id: string; ativo: boolean }) =>
      alternarAtivoEquipamento(id, ativo),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.equipamentos.all });
      toast.success(vars.ativo ? 'Equipamento reativado.' : 'Equipamento desativado do catálogo.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Erro ao atualizar equipamento.');
    },
  });

  async function abrirArquivo(path: string | null | undefined) {
    if (!path) return;
    try {
      const url = await obterUrlAssinada(path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast.error('Não foi possível abrir o arquivo.');
    }
  }

  function abrirNovo() {
    setEquipamentoEdicao(null);
    setModalAberto(true);
  }

  function abrirEdicao(eq: Equipamento) {
    setEquipamentoEdicao(eq);
    setModalAberto(true);
  }

  return (
    <LayoutAdmin>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-azul">Catálogo de equipamentos</h1>
            <p className="mt-1 text-sm text-texto/75">
              Cadastre módulos, inversores e baterias uma vez e reaproveite em todos os projetos.
            </p>
          </div>
          <Botao onClick={abrirNovo}>
            <Plus className="h-4 w-4" />
            Novo equipamento
          </Botao>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Categorias de equipamentos"
            className="inline-flex rounded-[12px] border border-linha bg-nevoa p-1"
          >
            {ABAS.map((aba) => (
              <button
                key={aba.tipo}
                type="button"
                role="tab"
                aria-selected={abaAtiva === aba.tipo}
                onClick={() => setAbaAtiva(aba.tipo)}
                className={`min-h-[38px] cursor-pointer rounded-[10px] px-4 text-sm font-semibold transition-colors ${
                  abaAtiva === aba.tipo
                    ? 'bg-white text-azul'
                    : 'text-texto/70 hover:text-azul'
                }`}
              >
                {aba.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-texto/50" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar marca, modelo ou Inmetro..."
              aria-label="Buscar equipamento"
              className="min-h-[42px] w-full rounded-[12px] border border-linha bg-white pr-3.5 pl-10 text-sm text-texto placeholder:text-texto/40 focus:border-azul focus:outline-none"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <SkeletonBloco />
            <SkeletonBloco />
            <SkeletonBloco />
          </div>
        ) : isError ? (
          <EstadoVazio
            titulo="Não foi possível carregar o catálogo"
            descricao="Verifique sua conexão e tente atualizar a página."
          />
        ) : equipamentos.length === 0 ? (
          <EstadoVazio
            titulo="Nenhum equipamento encontrado"
            descricao={
              busca
                ? 'Tente outro termo de busca ou cadastre um novo equipamento.'
                : 'Cadastre o primeiro equipamento desta categoria para usar nos projetos.'
            }
            acao={
              <Botao onClick={abrirNovo}>
                <Plus className="h-4 w-4" />
                Cadastrar equipamento
              </Botao>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {equipamentos.map((eq) => (
              <article
                key={eq.id}
                className={`flex flex-col justify-between rounded-[16px] border border-linha p-5 transition-shadow hover:shadow-[0_2px_10px_rgba(11,30,109,0.04)] ${
                  eq.ativo ? 'bg-white' : 'bg-nevoa/70 opacity-75'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-texto/60 uppercase">
                        {eq.marca}
                      </p>
                      <h2 className="mt-0.5 text-base font-bold text-azul">{eq.modelo}</h2>
                    </div>
                    {!eq.ativo && <SeloDestaque texto="Inativo" variante="neutro" />}
                  </div>

                  <p className="mt-2 text-sm font-semibold text-texto">
                    {resumoPotenciaEquipamento(eq)}
                  </p>

                  <dl className="mt-3 space-y-1 text-xs text-texto/75">
                    {eq.codigo && (
                      <div className="flex justify-between gap-2">
                        <dt>Código:</dt>
                        <dd className="font-medium text-texto">{eq.codigo}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <dt>Inmetro:</dt>
                      <dd className="font-medium text-texto">
                        {eq.registro_inmetro || 'Não informado'}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!eq.datasheet_path}
                      onClick={() => void abrirArquivo(eq.datasheet_path)}
                      className={`inline-flex items-center gap-1.5 rounded-[10px] border px-2.5 py-1.5 text-xs font-medium ${
                        eq.datasheet_path
                          ? 'cursor-pointer border-azul/30 bg-azul/5 text-azul hover:bg-azul/10'
                          : 'cursor-default border-linha bg-nevoa text-texto/50'
                      }`}
                    >
                      {eq.datasheet_path ? (
                        <FileCheck2 className="h-3.5 w-3.5" />
                      ) : (
                        <FileX2 className="h-3.5 w-3.5" />
                      )}
                      Datasheet
                    </button>

                    <button
                      type="button"
                      disabled={!eq.certificado_inmetro_path}
                      onClick={() => void abrirArquivo(eq.certificado_inmetro_path)}
                      className={`inline-flex items-center gap-1.5 rounded-[10px] border px-2.5 py-1.5 text-xs font-medium ${
                        eq.certificado_inmetro_path
                          ? 'cursor-pointer border-azul/30 bg-azul/5 text-azul hover:bg-azul/10'
                          : 'cursor-default border-linha bg-nevoa text-texto/50'
                      }`}
                    >
                      {eq.certificado_inmetro_path ? (
                        <FileCheck2 className="h-3.5 w-3.5" />
                      ) : (
                        <FileX2 className="h-3.5 w-3.5" />
                      )}
                      Certificado Inmetro
                    </button>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-end gap-2 border-t border-linha/70 pt-3">
                  <Botao variante="secundario" tamanho="sm" onClick={() => abrirEdicao(eq)}>
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </Botao>
                  <Botao
                    variante="fantasma"
                    tamanho="sm"
                    onClick={() => mutacaoAtivo.mutate({ id: eq.id, ativo: !eq.ativo })}
                  >
                    <Power className="h-3.5 w-3.5" />
                    {eq.ativo ? 'Desativar' : 'Reativar'}
                  </Botao>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <Modal
        aberto={modalAberto}
        titulo={equipamentoEdicao ? 'Editar equipamento' : 'Novo equipamento'}
        onFechar={() => setModalAberto(false)}
      >
        <EquipamentoForm
          tipoInicial={abaAtiva}
          equipamentoEdicao={equipamentoEdicao}
          onCancelar={() => setModalAberto(false)}
          onSalvo={() => {
            setModalAberto(false);
            void queryClient.invalidateQueries({ queryKey: queryKeys.equipamentos.all });
          }}
        />
      </Modal>
    </LayoutAdmin>
  );
}
