import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  MessageCircle,
  Plus,
  Save,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  formatarDocumento,
  limparDocumento,
} from '@/domain/documento';
import {
  formatarCep,
  formatarDataHora,
  formatarNumero,
  formatarNumeroFlexivel,
  formatarTelefone,
  LABEL_CATEGORIA_ANEXO,
  LABEL_STATUS_HOMOLOGACAO,
  limparDigitos,
} from '@/domain/formatadores';
import { calcularPotencias } from '@/domain/potencias';
import {
  CATEGORIAS_ANEXO_ADMIN,
  type CategoriaAnexoAdmin,
  type Equipamento,
  type ProjetoAnexo,
  type StatusHomologacao,
  type TipoEquipamento,
  type TipoInstalacao,
  type TipoLigacao,
  type TipoPessoa,
  type TipoTelhado,
} from '@/domain/types';
import {
  validarParaEnvio,
  type AvisoValidacaoEnvio,
  type ErroValidacaoEnvio,
} from '@/domain/validacaoEnvio';
import { queryKeys } from '@/lib/queryKeys';
import {
  gerarSnapshotEquipamento,
  listarEquipamentos,
} from '@/services/equipamentos';
import {
  adicionarAnexoProjeto,
  alterarStatusAdmin,
  atualizarProjeto,
  buscarCepViaCep,
  cancelarProjeto,
  criarProjeto,
  enviarProjetoParaEngenheiro,
  excluirAnexoProjeto,
  excluirRascunho,
  marcarVisto,
  montarLinkWhatsAppEngenheiro,
  obterProjetoDetalhe,
  type ItemProjetoInput,
  type ProjetoSalvarPayload,
} from '@/services/projetos';
import { AnexoCard } from '@/components/ui/AnexoCard';
import { Bloco } from '@/components/ui/Bloco';
import { Botao } from '@/components/ui/Botao';
import { CampoInput, CampoSelect, CampoTextarea } from '@/components/ui/Campo';
import { SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutAdmin } from '@/components/ui/Layout';
import { Modal } from '@/components/ui/Modal';
import { SeloStatus } from '@/components/ui/Selo';
import { EquipamentoForm } from '@/features/admin-equipamentos/EquipamentoForm';
import { MapaLocalizacao } from './MapaLocalizacao';

interface AnexoPendente {
  idLocal: string;
  categoria: CategoriaAnexoAdmin;
  file: File;
}

export function ProjetoFormPage() {
  const { id } = useParams<{ id: string }>();
  const ehEdicao = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: detalhe, isLoading: carregandoDetalhe } = useQuery({
    queryKey: queryKeys.projetos.detalhe(id ?? 'novo'),
    queryFn: () => obterProjetoDetalhe(id!),
    enabled: ehEdicao,
  });

  const { data: catalogo = [] } = useQuery({
    queryKey: queryKeys.equipamentos.lista({ apenasAtivos: true }),
    queryFn: () => listarEquipamentos({ apenasAtivos: true }),
  });

  // Estado do formulário
  const [tipoPessoa, setTipoPessoa] = useState<TipoPessoa>('fisica');
  const [nome, setNome] = useState('');
  const [documento, setDocumento] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');

  const [numeroUc, setNumeroUc] = useState('');
  const [distribuidora, setDistribuidora] = useState('Celesc');
  const [tipoLigacao, setTipoLigacao] = useState<TipoLigacao | ''>('');
  const [disjuntorGeralA, setDisjuntorGeralA] = useState('');

  const [cep, setCep] = useState('');
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [logradouro, setLogradouro] = useState('');
  const [numero, setNumero] = useState('');
  const [complemento, setComplemento] = useState('');
  const [bairro, setBairro] = useState('');
  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('SC');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);

  const [tipoInstalacao, setTipoInstalacao] = useState<TipoInstalacao | ''>('telhado');
  const [tipoTelhado, setTipoTelhado] = useState<TipoTelhado | ''>('');
  const [observacoes, setObservacoes] = useState('');

  const [itens, setItens] = useState<ItemProjetoInput[]>([]);
  const [buscaEquipamento, setBuscaEquipamento] = useState<Record<TipoEquipamento, string>>({
    modulo: '',
    inversor: '',
    bateria: '',
  });
  const [selecionadoEquipamento, setSelecionadoEquipamento] = useState<
    Record<TipoEquipamento, string>
  >({
    modulo: '',
    inversor: '',
    bateria: '',
  });
  const [qtdEquipamento, setQtdEquipamento] = useState<Record<TipoEquipamento, string>>({
    modulo: '1',
    inversor: '1',
    bateria: '1',
  });

  const [categoriaUpload, setCategoriaUpload] = useState<CategoriaAnexoAdmin>('fatura');
  const [anexosPendentes, setAnexosPendentes] = useState<AnexoPendente[]>([]);
  const [enviandoAnexo, setEnviandoAnexo] = useState(false);

  const [modalEqAberto, setModalEqAberto] = useState(false);
  const [tipoModalEq, setTipoModalEq] = useState<TipoEquipamento>('modulo');

  const [errosEnvio, setErrosEnvio] = useState<ErroValidacaoEnvio[]>([]);
  const [avisosEnvio, setAvisosEnvio] = useState<AvisoValidacaoEnvio[]>([]);
  const [salvando, setSalvando] = useState(false);

  // Admin status panel (edição)
  const [novoStatusAdmin, setNovoStatusAdmin] = useState<StatusHomologacao>('rascunho');
  const [pendenciaAdmin, setPendenciaAdmin] = useState('');
  const [salvandoStatus, setSalvandoStatus] = useState(false);

  const [inicializado, setInicializado] = useState(false);

  useEffect(() => {
    if (!ehEdicao || !detalhe || inicializado) return;

    const p = detalhe.projeto;
    setTipoPessoa(p.tipo_pessoa);
    setNome(p.nome);
    setDocumento(formatarDocumento(p.documento, p.tipo_pessoa));
    setDataNascimento(p.data_nascimento ?? '');
    setEmail(p.email);
    setTelefone(formatarTelefone(p.telefone));
    setNumeroUc(p.numero_uc);
    setDistribuidora(p.distribuidora || 'Celesc');
    setTipoLigacao(p.tipo_ligacao ?? '');
    setDisjuntorGeralA(p.disjuntor_geral_a != null ? String(p.disjuntor_geral_a) : '');
    setCep(formatarCep(p.cep));
    setLogradouro(p.logradouro);
    setNumero(p.numero);
    setComplemento(p.complemento ?? '');
    setBairro(p.bairro);
    setCidade(p.cidade);
    setUf(p.uf || 'SC');
    setLatitude(p.latitude != null ? Number(p.latitude) : null);
    setLongitude(p.longitude != null ? Number(p.longitude) : null);
    setTipoInstalacao(p.tipo_instalacao ?? '');
    setTipoTelhado(p.tipo_telhado ?? '');
    setObservacoes(p.observacoes ?? '');
    setItens(
      detalhe.itens.map((i) => ({
        equipamento_id: i.equipamento_id,
        quantidade: i.quantidade,
        snapshot: i.snapshot,
      })),
    );
    setNovoStatusAdmin(p.status);
    setPendenciaAdmin(p.pendencia ?? '');
    setInicializado(true);

    void marcarVisto(p.id).then(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
    });
  }, [ehEdicao, detalhe, inicializado, queryClient]);

  const resumoPotencias = useMemo(() => calcularPotencias(itens), [itens]);

  const enderecoParaBusca = useMemo(() => {
    return [logradouro, numero, bairro, cidade, uf, 'Brasil'].filter(Boolean).join(', ');
  }, [logradouro, numero, bairro, cidade, uf]);

  async function handleCepBlur() {
    const digitos = limparDigitos(cep);
    if (digitos.length !== 8) return;

    setBuscandoCep(true);
    try {
      const dados = await buscarCepViaCep(digitos);
      if (!dados) {
        toast.error('CEP não encontrado.');
        return;
      }
      if (dados.logradouro) setLogradouro(dados.logradouro);
      if (dados.bairro) setBairro(dados.bairro);
      if (dados.localidade) setCidade(dados.localidade);
      if (dados.uf) setUf(dados.uf);
      toast.success('Endereço preenchido pelo CEP.');
    } catch {
      toast.error('Não foi possível consultar o CEP.');
    } finally {
      setBuscandoCep(false);
    }
  }

  function adicionarItemDoCatalogo(tipo: TipoEquipamento) {
    const eqId = selecionadoEquipamento[tipo];
    const eq = catalogo.find((c) => c.id === eqId);
    if (!eq) {
      toast.error('Selecione um equipamento do catálogo.');
      return;
    }

    const qtd = Math.max(1, Number.parseInt(qtdEquipamento[tipo] || '1', 10) || 1);
    setItens((prev) => {
      const existenteIdx = prev.findIndex((i) => i.equipamento_id === eq.id);
      if (existenteIdx >= 0) {
        return prev.map((item, idx) =>
          idx === existenteIdx ? { ...item, quantidade: item.quantidade + qtd } : item,
        );
      }
      return [
        ...prev,
        {
          equipamento_id: eq.id,
          quantidade: qtd,
          snapshot: gerarSnapshotEquipamento(eq),
        },
      ];
    });
    setSelecionadoEquipamento((prev) => ({ ...prev, [tipo]: '' }));
    setQtdEquipamento((prev) => ({ ...prev, [tipo]: '1' }));
  }

  function atualizarQuantidadeItem(equipamentoId: string, novaQtd: number) {
    if (novaQtd <= 0) {
      setItens((prev) => prev.filter((i) => i.equipamento_id !== equipamentoId));
      return;
    }
    setItens((prev) =>
      prev.map((i) => (i.equipamento_id === equipamentoId ? { ...i, quantidade: novaQtd } : i)),
    );
  }

  function removerItem(equipamentoId: string) {
    setItens((prev) => prev.filter((i) => i.equipamento_id !== equipamentoId));
  }

  function montarPayload(): ProjetoSalvarPayload {
    const disjuntorNum = Number.parseInt(disjuntorGeralA, 10);
    return {
      tipo_pessoa: tipoPessoa,
      nome: nome.trim(),
      documento: limparDocumento(documento),
      data_nascimento: tipoPessoa === 'fisica' && dataNascimento ? dataNascimento : null,
      email: email.trim(),
      telefone: limparDigitos(telefone),
      numero_uc: numeroUc.trim(),
      distribuidora: distribuidora.trim() || 'Celesc',
      tipo_ligacao: tipoLigacao || null,
      disjuntor_geral_a: Number.isFinite(disjuntorNum) && disjuntorNum > 0 ? disjuntorNum : null,
      cep: limparDigitos(cep),
      logradouro: logradouro.trim(),
      numero: numero.trim(),
      complemento: complemento.trim() || null,
      bairro: bairro.trim(),
      cidade: cidade.trim(),
      uf: uf.trim().toUpperCase() || 'SC',
      latitude,
      longitude,
      tipo_instalacao: tipoInstalacao || null,
      tipo_telhado: tipoInstalacao === 'telhado' && tipoTelhado ? tipoTelhado : null,
      observacoes: observacoes.trim() || null,
    };
  }

  async function handleArquivosSelecionados(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const arquivos = Array.from(fileList);

    if (ehEdicao && id) {
      setEnviandoAnexo(true);
      try {
        for (const file of arquivos) {
          await adicionarAnexoProjeto(id, categoriaUpload, file, 'admin');
        }
        await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.detalhe(id) });
        toast.success(
          arquivos.length === 1 ? 'Anexo enviado.' : `${arquivos.length} anexos enviados.`,
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erro ao enviar anexo.');
      } finally {
        setEnviandoAnexo(false);
      }
    } else {
      setAnexosPendentes((prev) => [
        ...prev,
        ...arquivos.map((file) => ({
          idLocal: crypto.randomUUID(),
          categoria: categoriaUpload,
          file,
        })),
      ]);
      toast.success('Arquivo adicionado. Será enviado ao salvar o projeto.');
    }
  }

  async function handleExcluirAnexoSalvo(anexo: ProjetoAnexo) {
    if (!id) return;
    try {
      await excluirAnexoProjeto(anexo);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.detalhe(id) });
      toast.success('Anexo removido.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao remover anexo.');
    }
  }

  async function persistirProjeto(): Promise<string> {
    const payload = montarPayload();
    let projetoId = id;

    if (ehEdicao && projetoId) {
      await atualizarProjeto(projetoId, payload, itens);
    } else {
      const criado = await criarProjeto(payload, itens);
      projetoId = criado.id;
    }

    if (anexosPendentes.length > 0 && projetoId) {
      for (const pend of anexosPendentes) {
        await adicionarAnexoProjeto(projetoId, pend.categoria, pend.file, 'admin');
      }
      setAnexosPendentes([]);
    }

    return projetoId;
  }

  async function handleSalvarRascunho() {
    setSalvando(true);
    try {
      const projetoId = await persistirProjeto();
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      toast.success('Projeto salvo com sucesso.');
      if (!ehEdicao) {
        navigate(`/admin/projetos/${projetoId}`, { replace: true });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível salvar o projeto.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleEnviarParaEngenheiro() {
    const payload = montarPayload();
    const anexosCombinados = [
      ...(detalhe?.anexos ?? []).map((a) => ({ categoria: a.categoria })),
      ...anexosPendentes.map((p) => ({ categoria: p.categoria })),
    ];

    const validacao = validarParaEnvio(payload, itens, anexosCombinados);
    setErrosEnvio(validacao.erros);
    setAvisosEnvio(validacao.avisos);

    if (!validacao.podeEnviar) {
      toast.error('Complete os campos obrigatórios antes de enviar ao engenheiro.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSalvando(true);
    try {
      const projetoId = await persistirProjeto();
      await enviarProjetoParaEngenheiro(projetoId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      toast.success('Projeto enviado para o engenheiro.');
      if (!ehEdicao) {
        navigate(`/admin/projetos/${projetoId}`, { replace: true });
      } else {
        await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.detalhe(projetoId) });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível enviar o projeto.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleAlterarStatusAdmin() {
    if (!id) return;
    setSalvandoStatus(true);
    try {
      await alterarStatusAdmin(id, novoStatusAdmin, pendenciaAdmin);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      toast.success('Status atualizado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao atualizar status.');
    } finally {
      setSalvandoStatus(false);
    }
  }

  async function handleCancelarProjeto() {
    if (!id) return;
    if (!window.confirm('Deseja marcar este projeto como cancelado?')) return;
    try {
      await cancelarProjeto(id);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      toast.success('Projeto cancelado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao cancelar projeto.');
    }
  }

  async function handleExcluirRascunho() {
    if (!id || !detalhe) return;
    if (!window.confirm('Excluir este rascunho e todos os anexos permanentemente?')) return;
    try {
      await excluirRascunho(id, detalhe.anexos);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      toast.success('Rascunho excluído.');
      navigate('/admin', { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao excluir rascunho.');
    }
  }

  function rolarAteCampo(campoId: string) {
    const el = document.getElementById(campoId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus?.();
    }
  }

  if (ehEdicao && carregandoDetalhe) {
    return (
      <LayoutAdmin>
        <div className="space-y-4">
          <SkeletonBloco linhas={4} />
          <SkeletonBloco linhas={4} />
        </div>
      </LayoutAdmin>
    );
  }

  const projetoAtual = detalhe?.projeto;
  const linkWhatsApp =
    projetoAtual && projetoAtual.status !== 'rascunho'
      ? montarLinkWhatsAppEngenheiro(projetoAtual)
      : null;

  return (
    <LayoutAdmin>
      <div className="space-y-6 pb-28">
        {/* Topo */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-azul hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar para projetos
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold text-azul">
                {projetoAtual ? `Projeto ${projetoAtual.codigo}` : 'Novo projeto'}
              </h1>
              {projetoAtual && <SeloStatus status={projetoAtual.status} />}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {linkWhatsApp && (
              <a
                href={linkWhatsApp}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-[12px] border border-azul bg-azul px-4 py-2 text-sm font-semibold text-white hover:bg-azul/90"
              >
                <MessageCircle className="h-4 w-4" />
                Avisar no WhatsApp
              </a>
            )}
            {projetoAtual && projetoAtual.status !== 'rascunho' && (
              <Link
                to={`/painel/projetos/${projetoAtual.id}`}
                className="inline-flex min-h-[42px] items-center rounded-[12px] border border-linha bg-white px-4 py-2 text-sm font-semibold text-azul hover:bg-nevoa"
              >
                Abrir ficha do engenheiro
              </Link>
            )}
          </div>
        </div>

        {/* Lista de pendências de validação ao tentar enviar */}
        {errosEnvio.length > 0 && (
          <div
            role="alert"
            className="rounded-[16px] border border-sol bg-sol-claro p-5"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-texto" />
              <h2 className="text-sm font-bold text-texto">
                Faltam {errosEnvio.length} informações obrigatórias para enviar ao engenheiro
              </h2>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm">
              {errosEnvio.map((err) => (
                <li key={`${err.campo}-${err.mensagem}`}>
                  <button
                    type="button"
                    onClick={() => rolarAteCampo(err.campo)}
                    className="cursor-pointer text-left text-texto underline decoration-azul/50 underline-offset-2 hover:text-azul"
                  >
                    <strong>{err.secao}:</strong> {err.mensagem}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Avisos não bloqueantes */}
        {avisosEnvio.length > 0 && errosEnvio.length === 0 && (
          <div className="rounded-[16px] border border-linha bg-nevoa p-4 text-sm text-texto">
            <p className="font-semibold text-azul">Avisos (não bloqueiam o envio):</p>
            <ul className="mt-1 list-disc pl-5 text-xs text-texto/80">
              {avisosEnvio.map((av) => (
                <li key={av.categoria}>{av.mensagem}</li>
              ))}
            </ul>
          </div>
        )}

        {/* 1. Cliente */}
        <Bloco titulo="1. Cliente">
          <div className="mb-4 flex gap-2">
            {(['fisica', 'juridica'] as TipoPessoa[]).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => {
                  setTipoPessoa(tp);
                  setDocumento(formatarDocumento(documento, tp));
                }}
                className={`min-h-[40px] cursor-pointer rounded-[12px] border px-4 text-sm font-semibold ${
                  tipoPessoa === tp
                    ? 'border-azul bg-azul text-white'
                    : 'border-linha bg-white text-texto hover:bg-nevoa'
                }`}
              >
                {tp === 'fisica' ? 'Pessoa física' : 'Pessoa jurídica'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <CampoInput
              id="nome"
              label={tipoPessoa === 'juridica' ? 'Razão social' : 'Nome completo'}
              obrigatorio
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder={tipoPessoa === 'juridica' ? 'Empresa Ltda' : 'João da Silva'}
            />

            <CampoInput
              id="documento"
              label={tipoPessoa === 'juridica' ? 'CNPJ' : 'CPF'}
              obrigatorio
              inputMode="numeric"
              value={documento}
              onChange={(e) => setDocumento(formatarDocumento(e.target.value, tipoPessoa))}
              placeholder={tipoPessoa === 'juridica' ? '00.000.000/0001-00' : '000.000.000-00'}
            />

            {tipoPessoa === 'fisica' && (
              <CampoInput
                id="data_nascimento"
                label="Data de nascimento"
                obrigatorio
                type="date"
                value={dataNascimento}
                onChange={(e) => setDataNascimento(e.target.value)}
              />
            )}

            <CampoInput
              id="email"
              label="E-mail"
              obrigatorio
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="cliente@email.com"
            />

            <CampoInput
              id="telefone"
              label="Telefone / WhatsApp"
              obrigatorio
              inputMode="numeric"
              value={telefone}
              onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
              placeholder="(49) 99999-0000"
            />
          </div>
        </Bloco>

        {/* 2. Unidade consumidora e padrão */}
        <Bloco titulo="2. Unidade consumidora e padrão">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <CampoInput
              id="numero_uc"
              label="Nº da UC"
              obrigatorio
              inputMode="numeric"
              value={numeroUc}
              onChange={(e) => setNumeroUc(e.target.value)}
              placeholder="12345678"
            />

            <CampoInput
              id="distribuidora"
              label="Distribuidora"
              value={distribuidora}
              onChange={(e) => setDistribuidora(e.target.value)}
              placeholder="Celesc"
            />

            <CampoSelect
              id="tipo_ligacao"
              label="Tipo de ligação"
              obrigatorio
              value={tipoLigacao}
              onChange={(e) => setTipoLigacao(e.target.value as TipoLigacao | '')}
            >
              <option value="">Selecione...</option>
              <option value="monofasico">Monofásico</option>
              <option value="bifasico">Bifásico</option>
              <option value="trifasico">Trifásico</option>
            </CampoSelect>

            <CampoInput
              id="disjuntor_geral_a"
              label="Disjuntor geral (A)"
              inputMode="numeric"
              value={disjuntorGeralA}
              onChange={(e) => setDisjuntorGeralA(limparDigitos(e.target.value))}
              placeholder="Opcional (ex.: 50)"
            />
          </div>
        </Bloco>

        {/* 3. Endereço e localização */}
        <Bloco titulo="3. Endereço e localização">
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
              <div className="sm:col-span-2">
                <CampoInput
                  id="cep"
                  label="CEP"
                  obrigatorio
                  inputMode="numeric"
                  value={cep}
                  onChange={(e) => setCep(formatarCep(e.target.value))}
                  onBlur={() => void handleCepBlur()}
                  placeholder="89560-000"
                  dica={buscandoCep ? 'Consultando ViaCEP...' : 'Preenche o endereço automaticamente'}
                />
              </div>

              <div className="sm:col-span-3">
                <CampoInput
                  id="logradouro"
                  label="Logradouro"
                  obrigatorio
                  value={logradouro}
                  onChange={(e) => setLogradouro(e.target.value)}
                  placeholder="Rua, Avenida ou Estrada"
                />
              </div>

              <div className="sm:col-span-1">
                <CampoInput
                  id="numero"
                  label="Número"
                  obrigatorio
                  value={numero}
                  onChange={(e) => setNumero(e.target.value)}
                  placeholder="123"
                />
              </div>

              <div className="sm:col-span-2">
                <CampoInput
                  id="complemento"
                  label="Complemento"
                  value={complemento}
                  onChange={(e) => setComplemento(e.target.value)}
                  placeholder="Apto, sala, bloco (opcional)"
                />
              </div>

              <div className="sm:col-span-2">
                <CampoInput
                  id="bairro"
                  label="Bairro"
                  obrigatorio
                  value={bairro}
                  onChange={(e) => setBairro(e.target.value)}
                  placeholder="Centro"
                />
              </div>

              <div className="sm:col-span-1">
                <CampoInput
                  id="cidade"
                  label="Cidade"
                  obrigatorio
                  value={cidade}
                  onChange={(e) => setCidade(e.target.value)}
                  placeholder="Videira"
                />
              </div>

              <div className="sm:col-span-1">
                <CampoInput
                  id="uf"
                  label="UF"
                  obrigatorio
                  maxLength={2}
                  value={uf}
                  onChange={(e) => setUf(e.target.value.toUpperCase())}
                  placeholder="SC"
                />
              </div>
            </div>

            <MapaLocalizacao
              latitude={latitude}
              longitude={longitude}
              enderecoParaBusca={enderecoParaBusca}
              onChange={({ latitude: lat, longitude: lng }) => {
                setLatitude(lat);
                setLongitude(lng);
              }}
            />
          </div>
        </Bloco>

        {/* 4. Instalação */}
        <Bloco titulo="4. Instalação">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <CampoSelect
              id="tipo_instalacao"
              label="Tipo de instalação"
              obrigatorio
              value={tipoInstalacao}
              onChange={(e) => {
                const val = e.target.value as TipoInstalacao | '';
                setTipoInstalacao(val);
                if (val !== 'telhado') setTipoTelhado('');
              }}
            >
              <option value="">Selecione...</option>
              <option value="telhado">Telhado</option>
              <option value="solo">Solo</option>
              <option value="laje">Laje</option>
              <option value="carport">Carport</option>
              <option value="outro">Outro</option>
            </CampoSelect>

            {tipoInstalacao === 'telhado' && (
              <CampoSelect
                id="tipo_telhado"
                label="Tipo de telhado"
                obrigatorio
                value={tipoTelhado}
                onChange={(e) => setTipoTelhado(e.target.value as TipoTelhado | '')}
              >
                <option value="">Selecione...</option>
                <option value="ceramico">Cerâmico</option>
                <option value="fibrocimento">Fibrocimento</option>
                <option value="metalico">Metálico</option>
                <option value="outro">Outro</option>
              </CampoSelect>
            )}
          </div>
        </Bloco>

        {/* 5. Equipamentos */}
        <Bloco
          titulo="5. Equipamentos"
          subtitulo="Os dados do equipamento são salvos como snapshot no projeto."
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              {(
                [
                  {
                    tipo: 'modulo' as TipoEquipamento,
                    idAncora: 'equipamentos_modulos',
                    titulo: 'Módulos fotovoltaicos',
                  },
                  {
                    tipo: 'inversor' as TipoEquipamento,
                    idAncora: 'equipamentos_inversores',
                    titulo: 'Inversores',
                  },
                  {
                    tipo: 'bateria' as TipoEquipamento,
                    idAncora: 'equipamentos_baterias',
                    titulo: 'Baterias (opcional)',
                  },
                ]
              ).map(({ tipo, idAncora, titulo }) => {
                const opcoes = catalogo.filter((eq) => {
                  if (eq.tipo !== tipo) return false;
                  const termo = buscaEquipamento[tipo].trim().toLowerCase();
                  if (!termo) return true;
                  return `${eq.marca} ${eq.modelo} ${eq.codigo ?? ''}`.toLowerCase().includes(termo);
                });
                const itensDoTipo = itens.filter((i) => i.snapshot.tipo === tipo);

                return (
                  <div
                    key={tipo}
                    id={idAncora}
                    className="rounded-[12px] border border-linha bg-nevoa/50 p-4"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-azul">{titulo}</h3>
                      <button
                        type="button"
                        onClick={() => {
                          setTipoModalEq(tipo);
                          setModalEqAberto(true);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-azul hover:underline"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Cadastrar novo equipamento
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                      <input
                        type="search"
                        value={buscaEquipamento[tipo]}
                        onChange={(e) =>
                          setBuscaEquipamento((prev) => ({ ...prev, [tipo]: e.target.value }))
                        }
                        placeholder="Filtrar marca ou modelo..."
                        aria-label={`Filtrar ${titulo}`}
                        className="min-h-[40px] rounded-[12px] border border-linha bg-white px-3 text-sm sm:col-span-4"
                      />

                      <select
                        value={selecionadoEquipamento[tipo]}
                        onChange={(e) =>
                          setSelecionadoEquipamento((prev) => ({ ...prev, [tipo]: e.target.value }))
                        }
                        aria-label={`Selecionar ${titulo}`}
                        className="min-h-[40px] rounded-[12px] border border-linha bg-white px-3 text-sm sm:col-span-5"
                      >
                        <option value="">Selecione do catálogo...</option>
                        {opcoes.map((eq) => (
                          <option key={eq.id} value={eq.id}>
                            {eq.marca} {eq.modelo}
                            {eq.potencia_wp ? ` (${formatarNumeroFlexivel(Number(eq.potencia_wp))} Wp)` : ''}
                            {eq.tipo === 'inversor' && eq.potencia_nominal_kw
                              ? ` (${formatarNumeroFlexivel(Number(eq.potencia_nominal_kw))} kW)`
                              : ''}
                            {eq.capacidade_kwh
                              ? ` (${formatarNumeroFlexivel(Number(eq.capacidade_kwh))} kWh)`
                              : ''}
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        min={1}
                        inputMode="numeric"
                        value={qtdEquipamento[tipo]}
                        onChange={(e) =>
                          setQtdEquipamento((prev) => ({ ...prev, [tipo]: e.target.value }))
                        }
                        aria-label={`Quantidade de ${titulo}`}
                        className="min-h-[40px] rounded-[12px] border border-linha bg-white px-3 text-sm sm:col-span-1"
                      />

                      <Botao
                        variante="secundario"
                        tamanho="sm"
                        className="sm:col-span-2"
                        onClick={() => adicionarItemDoCatalogo(tipo)}
                      >
                        Adicionar
                      </Botao>
                    </div>

                    {itensDoTipo.length > 0 && (
                      <ul className="mt-3 space-y-2">
                        {itensDoTipo.map((item) => (
                          <li
                            key={item.equipamento_id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-linha bg-white px-3 py-2 text-sm"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-texto">
                                {item.snapshot.marca} {item.snapshot.modelo}
                              </p>
                              <p className="text-xs text-texto/65">
                                {item.snapshot.potencia_wp
                                  ? `${formatarNumeroFlexivel(Number(item.snapshot.potencia_wp))} Wp`
                                  : null}
                                {item.snapshot.tipo === 'inversor' && item.snapshot.potencia_nominal_kw
                                  ? `${formatarNumeroFlexivel(Number(item.snapshot.potencia_nominal_kw))} kW`
                                  : null}
                                {item.snapshot.capacidade_kwh
                                  ? `${formatarNumeroFlexivel(Number(item.snapshot.capacidade_kwh))} kWh`
                                  : null}
                                {item.snapshot.registro_inmetro
                                  ? ` · Inmetro: ${item.snapshot.registro_inmetro}`
                                  : ''}
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={1}
                                inputMode="numeric"
                                value={item.quantidade}
                                onChange={(e) =>
                                  atualizarQuantidadeItem(
                                    item.equipamento_id,
                                    Number.parseInt(e.target.value, 10) || 1,
                                  )
                                }
                                aria-label="Quantidade"
                                className="h-9 w-16 rounded-[10px] border border-linha px-2 text-center text-sm font-semibold"
                              />
                              <button
                                type="button"
                                onClick={() => removerItem(item.equipamento_id)}
                                aria-label="Remover equipamento"
                                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-linha text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Resumo calculado */}
            <aside className="rounded-[16px] border border-linha bg-nevoa p-4">
              <h3 className="text-sm font-bold text-azul">Resumo calculado</h3>
              <dl className="mt-4 space-y-4">
                <div>
                  <dd className="text-2xl font-bold text-azul">
                    {formatarNumero(resumoPotencias.potenciaModulosKwp, 2)} kWp
                  </dd>
                  <dt className="text-xs text-texto/70">
                    Potência dos módulos ({resumoPotencias.totalModulos} un.)
                  </dt>
                </div>

                <div>
                  <dd className="text-2xl font-bold text-azul">
                    {formatarNumero(resumoPotencias.potenciaInversoresKw, 2)} kW
                  </dd>
                  <dt className="text-xs text-texto/70">
                    Potência nominal dos inversores ({resumoPotencias.totalInversores} un.)
                  </dt>
                </div>

                <div>
                  <dd className="text-xl font-bold text-azul">
                    {resumoPotencias.relacaoCcCa != null
                      ? formatarNumero(resumoPotencias.relacaoCcCa, 2)
                      : '—'}
                  </dd>
                  <dt className="text-xs text-texto/70">Relação CC/CA (módulos ÷ inversores)</dt>
                </div>

                {resumoPotencias.capacidadeBateriasKwh > 0 && (
                  <div>
                    <dd className="text-xl font-bold text-azul">
                      {formatarNumero(resumoPotencias.capacidadeBateriasKwh, 2)} kWh
                    </dd>
                    <dt className="text-xs text-texto/70">
                      Capacidade das baterias
                      {resumoPotencias.potenciaBateriasKw > 0
                        ? ` (${formatarNumero(resumoPotencias.potenciaBateriasKw, 2)} kW)`
                        : ''}
                    </dt>
                  </div>
                )}

                {resumoPotencias.potenciaReferenciaKw != null && (
                  <div className="border-t border-linha pt-3">
                    <dd className="text-xl font-bold text-azul">
                      {formatarNumero(resumoPotencias.potenciaReferenciaKw, 2)} kW
                    </dd>
                    <dt className="text-xs text-texto/70">{resumoPotencias.rotuloReferencia}</dt>
                  </div>
                )}
              </dl>
            </aside>
          </div>
        </Bloco>

        {/* 6. Anexos */}
        <Bloco
          titulo="6. Anexos"
          subtitulo="Aceita PDF, JPG, PNG, WEBP e HEIC até 25 MB por arquivo."
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <CampoSelect
                id="categoria-anexo"
                label="Categoria do arquivo"
                value={categoriaUpload}
                onChange={(e) => setCategoriaUpload(e.target.value as CategoriaAnexoAdmin)}
              >
                {CATEGORIAS_ANEXO_ADMIN.map((cat) => (
                  <option key={cat} value={cat}>
                    {LABEL_CATEGORIA_ANEXO[cat]}
                  </option>
                ))}
              </CampoSelect>

              <div className="flex items-end gap-2 sm:col-span-2">
                <label
                  htmlFor="upload-anexo-arquivo"
                  className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[12px] border border-dashed border-azul bg-nevoa/70 px-4 text-sm font-semibold text-azul hover:bg-nevoa"
                >
                  <Upload className="h-4 w-4" />
                  {enviandoAnexo ? 'Enviando...' : 'Escolher arquivo ou arrastar'}
                </label>
                <input
                  id="upload-anexo-arquivo"
                  type="file"
                  multiple
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*"
                  className="sr-only"
                  disabled={enviandoAnexo}
                  onChange={(e) => {
                    void handleArquivosSelecionados(e.target.files);
                    e.target.value = '';
                  }}
                />

                <label
                  htmlFor="upload-anexo-camera"
                  className="flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-[12px] border border-linha bg-white px-4 text-sm font-semibold text-azul hover:bg-nevoa"
                  title="Tirar foto com a câmera"
                >
                  <Camera className="h-4 w-4" />
                  <span className="hidden sm:inline">Câmera</span>
                </label>
                <input
                  id="upload-anexo-camera"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  disabled={enviandoAnexo}
                  onChange={(e) => {
                    void handleArquivosSelecionados(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            {/* Anexos pendentes (antes de criar o projeto) */}
            {anexosPendentes.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-texto/70">
                  Arquivos aguardando salvamento ({anexosPendentes.length}):
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {anexosPendentes.map((pend) => (
                    <div
                      key={pend.idLocal}
                      className="flex items-center justify-between gap-2 rounded-[12px] border border-linha bg-nevoa/60 px-3 py-2 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-texto">{pend.file.name}</p>
                        <p className="text-xs text-texto/65">
                          {LABEL_CATEGORIA_ANEXO[pend.categoria]}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAnexosPendentes((prev) =>
                            prev.filter((p) => p.idLocal !== pend.idLocal),
                          )
                        }
                        aria-label="Remover arquivo da fila"
                        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Anexos já salvos */}
            {detalhe && detalhe.anexos.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {detalhe.anexos.map((anexo) => (
                  <AnexoCard
                    key={anexo.id}
                    anexo={anexo}
                    podeExcluir
                    onExcluir={(a) => void handleExcluirAnexoSalvo(a)}
                  />
                ))}
              </div>
            )}
          </div>
        </Bloco>

        {/* 7. Recado para o engenheiro */}
        <Bloco titulo="7. Recado para o engenheiro">
          <CampoTextarea
            id="observacoes"
            label="Observações gerais"
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            placeholder="Informações úteis sobre padrão, acesso ao local, preferência do cliente..."
          />
        </Bloco>

        {/* Status, histórico e ações extras (apenas na edição) */}
        {ehEdicao && detalhe && (
          <Bloco titulo="Status e histórico da homologação" fundo="nevoa">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-3">
                <CampoSelect
                  id="status-admin"
                  label="Alterar status"
                  value={novoStatusAdmin}
                  onChange={(e) => setNovoStatusAdmin(e.target.value as StatusHomologacao)}
                >
                  {(Object.keys(LABEL_STATUS_HOMOLOGACAO) as StatusHomologacao[]).map((st) => (
                    <option key={st} value={st}>
                      {LABEL_STATUS_HOMOLOGACAO[st]}
                    </option>
                  ))}
                </CampoSelect>

                {novoStatusAdmin === 'pendencia' && (
                  <CampoTextarea
                    id="pendencia-admin"
                    label="Descrição da pendência"
                    value={pendenciaAdmin}
                    onChange={(e) => setPendenciaAdmin(e.target.value)}
                  />
                )}

                <div className="flex flex-wrap gap-2">
                  <Botao
                    variante="contorno"
                    tamanho="sm"
                    carregando={salvandoStatus}
                    onClick={() => void handleAlterarStatusAdmin()}
                  >
                    Atualizar status
                  </Botao>

                  {detalhe.projeto.status !== 'cancelado' && (
                    <Botao variante="perigo" onClick={() => void handleCancelarProjeto()}>
                      Cancelar projeto
                    </Botao>
                  )}

                  {detalhe.projeto.status === 'rascunho' && (
                    <Botao variante="perigo" onClick={() => void handleExcluirRascunho()}>
                      <Trash2 className="h-4 w-4" />
                      Excluir rascunho
                    </Botao>
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold tracking-wide text-azul uppercase">
                  Histórico de movimentações
                </h3>
                {detalhe.historico.length === 0 ? (
                  <p className="mt-2 text-xs text-texto/65">Sem movimentações registradas.</p>
                ) : (
                  <ol className="mt-3 space-y-2.5">
                    {detalhe.historico.map((h) => (
                      <li
                        key={h.id}
                        className="rounded-[12px] border border-linha bg-white px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-azul">
                            {h.status_anterior
                              ? `${LABEL_STATUS_HOMOLOGACAO[h.status_anterior]} → ${LABEL_STATUS_HOMOLOGACAO[h.status_novo]}`
                              : LABEL_STATUS_HOMOLOGACAO[h.status_novo]}
                          </span>
                          <span className="text-texto/60">
                            {formatarDataHora(h.created_at)} ·{' '}
                            {h.autor_papel === 'engenheiro' ? 'Engenheiro' : 'Admin'}
                          </span>
                        </div>
                        {h.comentario && <p className="mt-1 text-texto">{h.comentario}</p>}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          </Bloco>
        )}
      </div>

      {/* Rodapé fixo de ações */}
      <div className="no-print fixed right-0 bottom-0 left-0 z-20 border-t border-linha bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span className="hidden text-xs text-texto/65 sm:inline">
            Você pode salvar como rascunho a qualquer momento.
          </span>
          <div className="flex w-full justify-end gap-2 sm:w-auto">
            <Botao
              variante="secundario"
              carregando={salvando}
              onClick={() => void handleSalvarRascunho()}
              className="flex-1 sm:flex-none"
            >
              <Save className="h-4 w-4" />
              Salvar rascunho
            </Botao>
            <Botao
              carregando={salvando}
              onClick={() => void handleEnviarParaEngenheiro()}
              className="flex-1 sm:flex-none"
            >
              <Send className="h-4 w-4" />
              Enviar para o engenheiro
            </Botao>
          </div>
        </div>
      </div>

      <Modal
        aberto={modalEqAberto}
        titulo="Cadastrar novo equipamento"
        onFechar={() => setModalEqAberto(false)}
      >
        <EquipamentoForm
          tipoInicial={tipoModalEq}
          onCancelar={() => setModalEqAberto(false)}
          onSalvo={(novoEq: Equipamento) => {
            setModalEqAberto(false);
            void queryClient.invalidateQueries({ queryKey: queryKeys.equipamentos.all });
            setItens((prev) => [
              ...prev,
              {
                equipamento_id: novoEq.id,
                quantidade: 1,
                snapshot: gerarSnapshotEquipamento(novoEq),
              },
            ]);
          }}
        />
      </Modal>
    </LayoutAdmin>
  );
}
