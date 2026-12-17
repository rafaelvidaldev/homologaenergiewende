import { useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { formatarDocumento } from '@/domain/documento';
import { formatarNumero } from '@/domain/formatadores';
import type { UnidadeBeneficiaria } from '@/domain/types';
import { Botao } from '@/components/ui/Botao';
import { CampoInput } from '@/components/ui/Campo';

interface SecaoCreditosEnergiaProps {
  beneficiarias: UnidadeBeneficiaria[];
  onChange: (lista: UnidadeBeneficiaria[]) => void;
  erro?: string;
}

export function SecaoCreditosEnergia({
  beneficiarias,
  onChange,
  erro,
}: SecaoCreditosEnergiaProps) {
  // Inicialmente recolhida (expande automaticamente se já houver beneficiárias cadastradas)
  const [aberta, setAberta] = useState(beneficiarias.length > 0);

  const somaPercentual = beneficiarias.reduce(
    (acc, item) => acc + (Number(item.percentual) || 0),
    0,
  );
  const somaArredondada = Math.round(somaPercentual * 100) / 100;
  const excedeu100 = somaArredondada > 100;

  function adicionarBeneficiaria() {
    const restante = Math.max(0, Math.round((100 - somaArredondada) * 100) / 100);
    onChange([
      ...beneficiarias,
      {
        id: crypto.randomUUID(),
        numero_uc: '',
        titular: '',
        documento: '',
        endereco: '',
        distribuidora: 'Celesc',
        percentual: restante > 0 ? restante : 0,
        observacoes: '',
      },
    ]);
    setAberta(true);
  }

  function atualizarCampo(
    id: string,
    campo: keyof UnidadeBeneficiaria,
    valor: string | number,
  ) {
    onChange(
      beneficiarias.map((item) => (item.id === id ? { ...item, [campo]: valor } : item)),
    );
  }

  function removerBeneficiaria(id: string) {
    if (!window.confirm('Remover esta unidade consumidora beneficiária?')) return;
    onChange(beneficiarias.filter((item) => item.id !== id));
  }

  return (
    <section
      id="secao-creditos"
      className={`rounded-[16px] border ${
        erro || excedeu100 ? 'border-red-500 bg-red-50/20' : 'border-linha bg-white'
      } p-5`}
    >
      <button
        type="button"
        onClick={() => setAberta((prev) => !prev)}
        aria-expanded={aberta}
        className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
      >
        <div>
          <h2 className="text-base font-bold text-azul">
            Distribuição de créditos de energia (opcional)
          </h2>
          <p className="mt-0.5 text-xs text-texto/70">
            {beneficiarias.length === 0
              ? 'Clique para cadastrar unidades consumidoras beneficiárias, caso haja rateio de créditos.'
              : `${beneficiarias.length} unidade(s) beneficiária(s) · Total distribuído: ${formatarNumero(somaArredondada, 2)}%`}
          </p>
        </div>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-linha bg-nevoa text-azul">
          {aberta ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {aberta && (
        <div className="mt-4 space-y-4 border-t border-linha/70 pt-4">
          {/* Resumo da soma de percentuais */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-[12px] border p-3.5 text-sm ${
              excedeu100
                ? 'border-red-400 bg-red-50 text-red-800'
                : 'border-linha bg-nevoa text-texto'
            }`}
          >
            <div>
              <span className="text-xs font-medium text-texto/70">Soma dos percentuais</span>
              <p className={`text-lg font-bold ${excedeu100 ? 'text-red-700' : 'text-azul'}`}>
                {formatarNumero(somaArredondada, 2)}%{' '}
                <span className="text-xs font-normal text-texto/70">de 100%</span>
              </p>
              {excedeu100 && (
                <p className="text-xs font-semibold text-red-700">
                  A distribuição não pode ultrapassar 100%. Ajuste os percentuais.
                </p>
              )}
            </div>

            <Botao variante="secundario" tamanho="sm" onClick={adicionarBeneficiaria}>
              <Plus className="h-4 w-4" />
              Adicionar beneficiária
            </Botao>
          </div>

          {erro && <p className="text-xs font-medium text-red-700">{erro}</p>}

          {beneficiarias.length === 0 ? (
            <p className="text-xs text-texto/65">
              Nenhuma unidade beneficiária cadastrada. Esta seção é totalmente opcional e não
              impede o envio do projeto.
            </p>
          ) : (
            <div className="space-y-4">
              {beneficiarias.map((b, idx) => (
                <div
                  key={b.id}
                  className="rounded-[12px] border border-linha bg-nevoa/40 p-4"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-azul">
                      Unidade beneficiária #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removerBeneficiaria(b.id)}
                      aria-label={`Remover beneficiária ${idx + 1}`}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remover
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <CampoInput
                      id={`ben-uc-${b.id}`}
                      label="Nº da UC beneficiária"
                      dica="Código da UC que receberá os créditos."
                      inputMode="numeric"
                      value={b.numero_uc}
                      onChange={(e) => atualizarCampo(b.id, 'numero_uc', e.target.value)}
                      placeholder="12345678"
                    />
                    <CampoInput
                      id={`ben-titular-${b.id}`}
                      label="Nome do titular"
                      dica="Titular conforme fatura da UC beneficiária."
                      value={b.titular}
                      onChange={(e) => atualizarCampo(b.id, 'titular', e.target.value)}
                      placeholder="Nome completo ou razão social"
                    />
                    <CampoInput
                      id={`ben-doc-${b.id}`}
                      label="CPF / CNPJ"
                      dica="Documento do titular desta unidade."
                      inputMode="numeric"
                      value={formatarDocumento(b.documento)}
                      onChange={(e) =>
                        atualizarCampo(b.id, 'documento', e.target.value.replace(/\D/g, ''))
                      }
                      placeholder="000.000.000-00"
                    />
                    <CampoInput
                      id={`ben-dist-${b.id}`}
                      label="Distribuidora"
                      dica="Mesma concessionária da unidade geradora."
                      value={b.distribuidora}
                      onChange={(e) => atualizarCampo(b.id, 'distribuidora', e.target.value)}
                      placeholder="Celesc"
                    />
                    <CampoInput
                      id={`ben-pct-${b.id}`}
                      label="Percentual de créditos (%)"
                      dica="Fração destinada a esta UC (total até 100%)."
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      inputMode="decimal"
                      value={b.percentual === 0 ? '' : String(b.percentual)}
                      onChange={(e) => {
                        const num = Number(e.target.value.replace(',', '.'));
                        atualizarCampo(b.id, 'percentual', Number.isFinite(num) ? num : 0);
                      }}
                      placeholder="Ex.: 50"
                    />
                    <CampoInput
                      id={`ben-end-${b.id}`}
                      label="Endereço"
                      dica="Endereço resumido da beneficiária."
                      value={b.endereco}
                      onChange={(e) => atualizarCampo(b.id, 'endereco', e.target.value)}
                      placeholder="Rua, nº, bairro, cidade"
                    />
                    <div className="sm:col-span-2 lg:col-span-3">
                      <CampoInput
                        id={`ben-obs-${b.id}`}
                        label="Observações adicionais"
                        dica="Opcional. Ordem de prioridade ou observação para a Celesc."
                        value={b.observacoes}
                        onChange={(e) => atualizarCampo(b.id, 'observacoes', e.target.value)}
                        placeholder="Opcional"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
