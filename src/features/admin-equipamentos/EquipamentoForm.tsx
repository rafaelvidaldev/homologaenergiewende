import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { FileText, Upload } from 'lucide-react';
import type { Equipamento, TipoEquipamento, TipoInversor, TipoLigacao } from '@/domain/types';
import { Botao } from '@/components/ui/Botao';
import { CampoInput, CampoSelect } from '@/components/ui/Campo';
import {
  atualizarEquipamento,
  criarEquipamento,
  type EquipamentoInput,
} from '@/services/equipamentos';
import { uploadArquivoEquipamento } from '@/services/anexos';

interface EquipamentoFormProps {
  tipoInicial?: TipoEquipamento;
  equipamentoEdicao?: Equipamento | null;
  onSalvo: (equipamento: Equipamento) => void;
  onCancelar: () => void;
}

function parseNumeroOpcional(valor: string): number | null {
  const normalizado = valor.replace(',', '.').trim();
  if (!normalizado) return null;
  const num = Number(normalizado);
  return Number.isFinite(num) ? num : null;
}

export function EquipamentoForm({
  tipoInicial = 'modulo',
  equipamentoEdicao,
  onSalvo,
  onCancelar,
}: EquipamentoFormProps) {
  const [tipo, setTipo] = useState<TipoEquipamento>(equipamentoEdicao?.tipo ?? tipoInicial);
  const [marca, setMarca] = useState(equipamentoEdicao?.marca ?? '');
  const [modelo, setModelo] = useState(equipamentoEdicao?.modelo ?? '');
  const [codigo, setCodigo] = useState(equipamentoEdicao?.codigo ?? '');
  const [registroInmetro, setRegistroInmetro] = useState(
    equipamentoEdicao?.registro_inmetro ?? '',
  );

  // Módulo
  const [potenciaWp, setPotenciaWp] = useState(
    equipamentoEdicao?.potencia_wp != null ? String(equipamentoEdicao.potencia_wp) : '',
  );

  // Inversor e Bateria
  const [potenciaNominalKw, setPotenciaNominalKw] = useState(
    equipamentoEdicao?.potencia_nominal_kw != null
      ? String(equipamentoEdicao.potencia_nominal_kw)
      : '',
  );
  const [tipoInversor, setTipoInversor] = useState<TipoInversor>(
    equipamentoEdicao?.tipo_inversor ?? 'string',
  );
  const [fases, setFases] = useState<TipoLigacao>(equipamentoEdicao?.fases ?? 'monofasico');

  // Bateria
  const [capacidadeKwh, setCapacidadeKwh] = useState(
    equipamentoEdicao?.capacidade_kwh != null ? String(equipamentoEdicao.capacidade_kwh) : '',
  );
  const [tensaoNominalV, setTensaoNominalV] = useState(
    equipamentoEdicao?.tensao_nominal_v != null ? String(equipamentoEdicao.tensao_nominal_v) : '',
  );
  const [tecnologia, setTecnologia] = useState(equipamentoEdicao?.tecnologia ?? 'LFP');

  // Arquivos PDF
  const [datasheetFile, setDatasheetFile] = useState<File | null>(null);
  const [certificadoFile, setCertificadoFile] = useState<File | null>(null);

  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);

    if (!marca.trim() || !modelo.trim()) {
      setErro('Informe marca e modelo do equipamento.');
      return;
    }

    const wpNum = parseNumeroOpcional(potenciaWp);
    const kwNum = parseNumeroOpcional(potenciaNominalKw);
    const kwhNum = parseNumeroOpcional(capacidadeKwh);
    const vNum = parseNumeroOpcional(tensaoNominalV);

    if (tipo === 'modulo' && (!wpNum || wpNum <= 0)) {
      setErro('Informe a potência do módulo em Wp.');
      return;
    }

    if (tipo === 'inversor' && (!kwNum || kwNum <= 0)) {
      setErro('Informe a potência nominal CA do inversor em kW.');
      return;
    }

    if (tipo === 'bateria' && (!kwhNum || kwhNum <= 0)) {
      setErro('Informe a capacidade da bateria em kWh.');
      return;
    }

    const payload: EquipamentoInput = {
      tipo,
      marca: marca.trim(),
      modelo: modelo.trim(),
      codigo: codigo.trim() || null,
      registro_inmetro: registroInmetro.trim() || null,
      potencia_wp: tipo === 'modulo' ? wpNum : null,
      potencia_nominal_kw: tipo === 'inversor' || tipo === 'bateria' ? kwNum : null,
      tipo_inversor: tipo === 'inversor' ? tipoInversor : null,
      fases: tipo === 'inversor' ? fases : null,
      capacidade_kwh: tipo === 'bateria' ? kwhNum : null,
      tensao_nominal_v: tipo === 'bateria' ? vNum : null,
      tecnologia: tipo === 'bateria' ? tecnologia.trim() || null : null,
      datasheet_path: equipamentoEdicao?.datasheet_path ?? null,
      certificado_inmetro_path: equipamentoEdicao?.certificado_inmetro_path ?? null,
    };

    setSalvando(true);
    try {
      let salvo: Equipamento;
      if (equipamentoEdicao) {
        salvo = await atualizarEquipamento(equipamentoEdicao.id, payload);
      } else {
        salvo = await criarEquipamento(payload);
      }

      const updatesArquivo: Partial<EquipamentoInput> = {};
      if (datasheetFile) {
        updatesArquivo.datasheet_path = await uploadArquivoEquipamento(
          salvo.id,
          'datasheet',
          datasheetFile,
        );
      }
      if (certificadoFile) {
        updatesArquivo.certificado_inmetro_path = await uploadArquivoEquipamento(
          salvo.id,
          'certificado',
          certificadoFile,
        );
      }

      if (Object.keys(updatesArquivo).length > 0) {
        salvo = await atualizarEquipamento(salvo.id, updatesArquivo);
      }

      toast.success(
        equipamentoEdicao ? 'Equipamento atualizado.' : 'Equipamento cadastrado no catálogo.',
      );
      onSalvo(salvo);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar o equipamento.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <CampoSelect
          id="eq-tipo"
          label="Tipo de equipamento"
          obrigatorio
          dica="Define os campos técnicos obrigatórios para o catálogo."
          value={tipo}
          disabled={Boolean(equipamentoEdicao)}
          onChange={(e) => setTipo(e.target.value as TipoEquipamento)}
        >
          <option value="modulo">Módulo fotovoltaico</option>
          <option value="inversor">Inversor</option>
          <option value="bateria">Bateria</option>
        </CampoSelect>

        <CampoInput
          id="eq-marca"
          label="Marca"
          obrigatorio
          dica="Fabricante do equipamento."
          value={marca}
          onChange={(e) => setMarca(e.target.value)}
          placeholder="Ex.: Canadian, Deye, Hoymiles"
        />

        <CampoInput
          id="eq-modelo"
          label="Modelo"
          obrigatorio
          dica="Nome comercial exato conforme datasheet e Inmetro."
          value={modelo}
          onChange={(e) => setModelo(e.target.value)}
          placeholder="Ex.: HiKu7 620W"
        />

        <CampoInput
          id="eq-codigo"
          label="Código / SKU do fabricante"
          dica="Opcional. Código interno ou referência do fabricante."
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          placeholder="Opcional"
        />

        <CampoInput
          id="eq-inmetro"
          label="Registro Inmetro"
          dica="Número de registro na tabela do Inmetro."
          value={registroInmetro}
          onChange={(e) => setRegistroInmetro(e.target.value)}
          placeholder="Ex.: 004567/2025"
        />

        {tipo === 'modulo' && (
          <CampoInput
            id="eq-wp"
            label="Potência (Wp)"
            obrigatorio
            dica="Potência pico unitária do módulo em Watts-pico."
            inputMode="decimal"
            value={potenciaWp}
            onChange={(e) => setPotenciaWp(e.target.value)}
            placeholder="Ex.: 620"
          />
        )}

        {tipo === 'inversor' && (
          <>
            <CampoInput
              id="eq-kw"
              label="Potência nominal CA (kW)"
              obrigatorio
              dica="Potência nominal de saída CA em quilowatts."
              inputMode="decimal"
              value={potenciaNominalKw}
              onChange={(e) => setPotenciaNominalKw(e.target.value)}
              placeholder="Ex.: 6"
            />
            <CampoSelect
              id="eq-tipo-inversor"
              label="Tipo de inversor"
              dica="String (on-grid), Híbrido (com bateria) ou Microinversor."
              value={tipoInversor}
              onChange={(e) => setTipoInversor(e.target.value as TipoInversor)}
            >
              <option value="string">String</option>
              <option value="hibrido">Híbrido</option>
              <option value="microinversor">Microinversor</option>
            </CampoSelect>
            <CampoSelect
              id="eq-fases"
              label="Fases"
              obrigatorio
              dica="Configuração de fases da saída CA do inversor."
              value={fases}
              onChange={(e) => setFases(e.target.value as TipoLigacao)}
            >
              <option value="monofasico">Monofásico</option>
              <option value="bifasico">Bifásico</option>
              <option value="trifasico">Trifásico</option>
            </CampoSelect>
          </>
        )}

        {tipo === 'bateria' && (
          <>
            <CampoInput
              id="eq-kwh"
              label="Capacidade (kWh)"
              obrigatorio
              dica="Energia nominal armazenada por unidade de bateria."
              inputMode="decimal"
              value={capacidadeKwh}
              onChange={(e) => setCapacidadeKwh(e.target.value)}
              placeholder="Ex.: 5,12"
            />
            <CampoInput
              id="eq-bat-kw"
              label="Potência de carga/descarga (kW)"
              dica="Opcional. Potência contínua de carga ou descarga."
              inputMode="decimal"
              value={potenciaNominalKw}
              onChange={(e) => setPotenciaNominalKw(e.target.value)}
              placeholder="Ex.: 2,5"
            />
            <CampoInput
              id="eq-tensao"
              label="Tensão nominal (V)"
              dica="Opcional. Tensão nominal da bateria (ex.: 51,2 V)."
              inputMode="decimal"
              value={tensaoNominalV}
              onChange={(e) => setTensaoNominalV(e.target.value)}
              placeholder="Ex.: 51,2"
            />
            <CampoInput
              id="eq-tecnologia"
              label="Tecnologia"
              dica="Química das células (ex.: LFP)."
              value={tecnologia}
              onChange={(e) => setTecnologia(e.target.value)}
              placeholder="Ex.: LFP"
            />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-[12px] border border-linha bg-nevoa p-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="eq-datasheet" className="block text-xs font-semibold text-texto">
            Datasheet (PDF)
          </label>
          <label
            htmlFor="eq-datasheet"
            className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-[12px] border border-linha bg-white px-3 text-xs font-medium text-azul hover:bg-nevoa/60"
          >
            <Upload className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {datasheetFile
                ? datasheetFile.name
                : equipamentoEdicao?.datasheet_path
                  ? 'Substituir datasheet atual'
                  : 'Selecionar PDF'}
            </span>
          </label>
          <input
            id="eq-datasheet"
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(e) => setDatasheetFile(e.target.files?.[0] ?? null)}
          />
          {equipamentoEdicao?.datasheet_path && !datasheetFile && (
            <p className="flex items-center gap-1 text-xs text-texto/70">
              <FileText className="h-3.5 w-3.5 text-azul" />
              Datasheet já anexado
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="eq-certificado" className="block text-xs font-semibold text-texto">
            Certificado Inmetro (PDF)
          </label>
          <label
            htmlFor="eq-certificado"
            className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-[12px] border border-linha bg-white px-3 text-xs font-medium text-azul hover:bg-nevoa/60"
          >
            <Upload className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {certificadoFile
                ? certificadoFile.name
                : equipamentoEdicao?.certificado_inmetro_path
                  ? 'Substituir certificado atual'
                  : 'Selecionar PDF'}
            </span>
          </label>
          <input
            id="eq-certificado"
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(e) => setCertificadoFile(e.target.files?.[0] ?? null)}
          />
          {equipamentoEdicao?.certificado_inmetro_path && !certificadoFile && (
            <p className="flex items-center gap-1 text-xs text-texto/70">
              <FileText className="h-3.5 w-3.5 text-azul" />
              Certificado já anexado
            </p>
          )}
        </div>
      </div>

      {erro && (
        <div
          role="alert"
          className="rounded-[12px] border border-sol bg-sol-claro px-3.5 py-2.5 text-sm font-medium text-texto"
        >
          {erro}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Botao variante="secundario" onClick={onCancelar} disabled={salvando}>
          Cancelar
        </Botao>
        <Botao type="submit" carregando={salvando}>
          {equipamentoEdicao ? 'Salvar alterações' : 'Cadastrar equipamento'}
        </Botao>
      </div>
    </form>
  );
}
