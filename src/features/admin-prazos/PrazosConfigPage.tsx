import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { formatarData, LABEL_STATUS_HOMOLOGACAO } from '@/domain/formatadores';
import { queryKeys } from '@/lib/queryKeys';
import {
  adicionarFeriado,
  obterConfigPrazos,
  removerFeriado,
  salvarConfigPrazos,
  type ConfigEtapaPrazo,
} from '@/services/prazos';
import { Bloco } from '@/components/ui/Bloco';
import { Botao } from '@/components/ui/Botao';
import { CampoInput } from '@/components/ui/Campo';
import { SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutAdmin } from '@/components/ui/Layout';

export function PrazosConfigPage() {
  const queryClient = useQueryClient();

  const { data: config, isLoading } = useQuery({
    queryKey: queryKeys.prazos.config(),
    queryFn: obterConfigPrazos,
  });

  const [etapas, setEtapas] = useState<ConfigEtapaPrazo[]>([]);
  const [antecedencia, setAntecedencia] = useState('2');
  const [salvando, setSalvando] = useState(false);

  const [novaDataFeriado, setNovaDataFeriado] = useState('');
  const [novaDescFeriado, setNovaDescFeriado] = useState('');
  const [salvandoFeriado, setSalvandoFeriado] = useState(false);

  useEffect(() => {
    if (!config) return;
    setEtapas(config.etapas);
    setAntecedencia(String(config.antecedenciaAlertaDias ?? 2));
  }, [config]);

  async function handleSalvarConfig(e: FormEvent) {
    e.preventDefault();
    const antNum = Number.parseInt(antecedencia, 10);
    if (!Number.isInteger(antNum) || antNum < 0 || antNum > 30) {
      toast.error('Informe a antecedência entre 0 e 30 dias.');
      return;
    }

    setSalvando(true);
    try {
      await salvarConfigPrazos({ etapas, antecedenciaAlertaDias: antNum });
      await queryClient.invalidateQueries({ queryKey: queryKeys.prazos.all });
      toast.success('Configuração de prazos salva. Projetos já em andamento mantêm seus prazos atuais.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar configuração.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleAdicionarFeriado(e: FormEvent) {
    e.preventDefault();
    if (!novaDataFeriado || !novaDescFeriado.trim()) {
      toast.error('Informe a data e o nome do feriado.');
      return;
    }
    setSalvandoFeriado(true);
    try {
      await adicionarFeriado(novaDataFeriado, novaDescFeriado.trim());
      setNovaDataFeriado('');
      setNovaDescFeriado('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.prazos.all });
      toast.success('Feriado adicionado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao adicionar feriado.');
    } finally {
      setSalvandoFeriado(false);
    }
  }

  async function handleRemoverFeriado(dataIso: string) {
    if (!window.confirm(`Remover o feriado de ${formatarData(dataIso)}?`)) return;
    try {
      await removerFeriado(dataIso);
      await queryClient.invalidateQueries({ queryKey: queryKeys.prazos.all });
      toast.success('Feriado removido.');
    } catch {
      toast.error('Não foi possível remover o feriado.');
    }
  }

  return (
    <LayoutAdmin>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-azul">Configuração de prazos e feriados</h1>
          <p className="mt-1 text-sm text-texto/75">
            Defina os prazos padrão por etapa (deixe vazio quando não houver prazo) e os feriados
            considerados na contagem de dias úteis (fuso America/Sao_Paulo).
          </p>
        </div>

        {isLoading ? (
          <SkeletonBloco linhas={5} />
        ) : (
          <>
            <Bloco
              titulo="Prazos e responsáveis por etapa"
              subtitulo="Alterar estes valores afeta apenas novas entradas em cada etapa; prazos já calculados não mudam."
            >
              <form onSubmit={handleSalvarConfig} className="space-y-5">
                <div className="max-w-xs">
                  <CampoInput
                    id="antecedencia-alerta"
                    label='Antecedência para "Vence em breve" (dias)'
                    type="number"
                    min={0}
                    max={30}
                    value={antecedencia}
                    onChange={(e) => setAntecedencia(e.target.value)}
                    dica="Padrão inicial: 2 dias antes do vencimento."
                  />
                </div>

                <div className="space-y-3">
                  {etapas.map((et, idx) => (
                    <div
                      key={et.status}
                      className="grid grid-cols-1 gap-3 rounded-[12px] border border-linha bg-nevoa/60 p-4 sm:grid-cols-12 sm:items-end"
                    >
                      <div className="sm:col-span-3">
                        <p className="text-xs font-bold tracking-wide text-azul uppercase">
                          {LABEL_STATUS_HOMOLOGACAO[et.status]}
                        </p>
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`dias-${et.status}`}
                          className="mb-1 block text-xs font-semibold text-texto"
                        >
                          Prazo (dias)
                        </label>
                        <input
                          id={`dias-${et.status}`}
                          type="number"
                          min={1}
                          value={et.dias ?? ''}
                          placeholder="Sem prazo"
                          onChange={(e) => {
                            const val = e.target.value;
                            const num = val ? Number.parseInt(val, 10) : null;
                            setEtapas((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, dias: num && num > 0 ? num : null }
                                  : item,
                              ),
                            );
                          }}
                          className="min-h-[40px] w-full rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`contagem-${et.status}`}
                          className="mb-1 block text-xs font-semibold text-texto"
                        >
                          Tipo de contagem
                        </label>
                        <select
                          id={`contagem-${et.status}`}
                          value={et.tipo_contagem}
                          onChange={(e) => {
                            const tc = e.target.value === 'corridos' ? 'corridos' : 'uteis';
                            setEtapas((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, tipo_contagem: tc } : item,
                              ),
                            );
                          }}
                          className="min-h-[40px] w-full rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none"
                        >
                          <option value="uteis">Dias úteis</option>
                          <option value="corridos">Dias corridos</option>
                        </select>
                      </div>

                      <div className="sm:col-span-4">
                        <label
                          htmlFor={`resp-${et.status}`}
                          className="mb-1 block text-xs font-semibold text-texto"
                        >
                          Responsável sugerido
                        </label>
                        <input
                          id={`resp-${et.status}`}
                          type="text"
                          value={et.responsavel_padrao ?? ''}
                          onChange={(e) => {
                            const resp = e.target.value;
                            setEtapas((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, responsavel_padrao: resp } : item,
                              ),
                            );
                          }}
                          placeholder="Ex.: Engenheiro, Celesc..."
                          className="min-h-[40px] w-full rounded-[12px] border border-linha bg-white px-3 text-sm text-texto focus:border-azul focus:outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <Botao type="submit" carregando={salvando}>
                    <Save className="h-4 w-4" />
                    Salvar configuração de prazos
                  </Botao>
                </div>
              </form>
            </Bloco>

            <Bloco
              titulo="Feriados cadastrados"
              subtitulo="Feriados nacionais, estaduais ou municipais pulados na contagem de dias úteis."
              fundo="nevoa"
            >
              <form
                onSubmit={handleAdicionarFeriado}
                className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-3">
                  <CampoInput
                    id="novo-feriado-data"
                    label="Data"
                    type="date"
                    value={novaDataFeriado}
                    onChange={(e) => setNovaDataFeriado(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-7">
                  <CampoInput
                    id="novo-feriado-desc"
                    label="Descrição"
                    value={novaDescFeriado}
                    onChange={(e) => setNovaDescFeriado(e.target.value)}
                    placeholder="Ex.: Confraternização Universal, Feriado Municipal Videira..."
                  />
                </div>
                <div className="sm:col-span-2">
                  <Botao type="submit" carregando={salvandoFeriado} className="w-full">
                    <Plus className="h-4 w-4" />
                    Adicionar
                  </Botao>
                </div>
              </form>

              {!config?.feriados.length ? (
                <p className="text-sm text-texto/65">Nenhum feriado cadastrado ainda.</p>
              ) : (
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {config.feriados.map((f) => (
                    <li
                      key={f.data}
                      className="flex items-center justify-between gap-2 rounded-[12px] border border-linha bg-white px-3.5 py-2.5 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Calendar className="h-4 w-4 shrink-0 text-azul" />
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-bold text-azul">
                            {formatarData(f.data)}
                          </p>
                          <p className="truncate text-xs text-texto">{f.descricao}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRemoverFeriado(f.data)}
                        aria-label={`Remover feriado ${f.descricao}`}
                        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Bloco>
          </>
        )}
      </div>
    </LayoutAdmin>
  );
}
