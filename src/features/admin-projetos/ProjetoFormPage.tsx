import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  CloudOff,
  Clock,
  Loader2,
  MessageCircle,
  Plus,
  RotateCcw,
  Save,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatarDocumento, limparDocumento } from '@/domain/documento';
import { aplicarMascaraComCursor, formatarUcDigitada } from '@/domain/mascaras';
import {
  classificarItemHistorico,
  exibirCodigoProjeto,
  formatarCep,
  formatarDataHora,
  formatarNumero,
  formatarNumeroFlexivel,
  formatarTelefone,
  LABEL_CATEGORIA_ANEXO,
  LABEL_CLASSIFICACAO_UC,
  LABEL_SITUACAO_AMBIENTAL,
  LABEL_STATUS_HOMOLOGACAO,
  limparDigitos,
  normalizarDataIso,
} from '@/domain/formatadores';
import type { DemarcacaoMapa } from '@/domain/geometria';
import { calcularPotencias } from '@/domain/potencias';
import {
  CATEGORIAS_ANEXO_ADMIN,
  type CategoriaAnexoAdmin,
  type ClassificacaoUc,
  type Equipamento,
  type ProjetoAnexo,
  type SituacaoAmbiental,
  type StatusHomologacao,
  type TipoEquipamento,
  type TipoInstalacao,
  type TipoLigacao,
  type TipoPessoa,
  type TipoTelhado,
  type UnidadeBeneficiaria,
} from '@/domain/types';
import {
  validarCampoProjeto,
  validarParaEnvio,
  validarQuantidadeEquipamento,
  type AvisoValidacaoEnvio,
  type ErroValidacaoEnvio,
} from '@/domain/validacaoEnvio';
import { queryKeys } from '@/lib/queryKeys';
import {
  anexoOfflineParaFile,
  carregarRascunhoLocal,
  criarChaveRascunhoNovo,
  criarChaveRascunhoProjeto,
  enfileirarAnexoOffline,
  limparAnexosOfflineDoRascunho,
  listarAnexosOffline,
  removerAnexoOffline,
  removerRascunhoLocal,
  salvarRascunhoLocal,
  temDadosPreenchidosNoPayload,
  type AnexoOfflineFila,
} from '@/lib/rascunhoLocal';
import { useStatusConexao } from '@/lib/useStatusConexao';
import { ACCEPT_ANEXOS } from '@/services/anexos';
import { gerarSnapshotEquipamento, listarEquipamentos } from '@/services/equipamentos';
import { ajustarPrazoProjeto } from '@/services/prazos';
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
  geocodificarReversoNominatim,
  marcarVisto,
  montarLinkWhatsAppEngenheiro,
  obterProjetoDetalhe,
  type EnderecoReversoNominatim,
  type ItemProjetoInput,
  type ProjetoSalvarPayload,
} from '@/services/projetos';
import { AnexoCard } from '@/components/ui/AnexoCard';
import { Bloco } from '@/components/ui/Bloco';
import { Botao } from '@/components/ui/Botao';
import { CampoInput, CampoSelect, CampoTextarea } from '@/components/ui/Campo';
import { SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutAdmin } from '@/components/ui/Layout';
import { AbasDeslizantes, BotaoSegurarConfirmar } from '@/components/ui/MicroInteracoes';
import { Modal } from '@/components/ui/Modal';
import { SeloDestaque, SeloStatus } from '@/components/ui/Selo';
import { StepperHomologacao } from '@/components/ui/StepperHomologacao';
import { EquipamentoForm } from '@/features/admin-equipamentos/EquipamentoForm';
import { SecaoPendencias } from '@/features/pendencias/SecaoPendencias';
import { ComboboxEquipamento } from './ComboboxEquipamento';
import { MapaLocalizacao } from './MapaLocalizacao';
import { SecaoCreditosEnergia } from './SecaoCreditosEnergia';
import { SecaoLinkCliente } from './SecaoLinkCliente';

type StatusAutosave = 'salvo' | 'pendente' | 'salvando' | 'offline' | 'revisao';

const SECOES_NAVEGACAO = [
  { id: 'secao-cliente', label: '1. Cliente' },
  { id: 'secao-uc', label: '2. UC e padrão' },
  { id: 'secao-endereco', label: '3. Endereço e mapa' },
  { id: 'secao-instalacao', label: '4. Instalação' },
  { id: 'secao-equipamentos', label: '5. Equipamentos' },
  { id: 'secao-anexos', label: '6. Anexos' },
  { id: 'secao-recado', label: '7. Recado' },
] as const;

export function ProjetoFormPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const rascunhoParam = searchParams.get('rascunho');

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useStatusConexao();

  // ID real no servidor (pode nascer após o primeiro autosave de um projeto novo)
  const [projetoIdServidor, setProjetoIdServidor] = useState<string | null>(id ?? null);
  const projetoIdRef = useRef<string | null>(id ?? null);

  // Chave estável para armazenamento local criptografado (impede duplicação)
  const chaveLocalRef = useRef<string>(
    id ? criarChaveRascunhoProjeto(id) : criarChaveRascunhoNovo(rascunhoParam ?? undefined),
  );

  const ehEdicaoServidor = Boolean(projetoIdServidor);

  const { data: detalhe, isLoading: carregandoDetalhe } = useQuery({
    queryKey: queryKeys.projetos.detalhe(projetoIdServidor ?? 'novo'),
    queryFn: () => obterProjetoDetalhe(projetoIdServidor!),
    enabled: Boolean(projetoIdServidor),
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
  const [classificacaoUc, setClassificacaoUc] = useState<ClassificacaoUc | ''>('');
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
  const [demarcacoes, setDemarcacoes] = useState<DemarcacaoMapa[]>([]);

  const [tipoInstalacao, setTipoInstalacao] = useState<TipoInstalacao | ''>('telhado');
  const [tipoTelhado, setTipoTelhado] = useState<TipoTelhado | ''>('');
  const [situacaoAmbiental, setSituacaoAmbiental] = useState<SituacaoAmbiental | ''>('');
  const [observacoesAmbiental, setObservacoesAmbiental] = useState('');
  const [beneficiarias, setBeneficiarias] = useState<UnidadeBeneficiaria[]>([]);
  const [observacoes, setObservacoes] = useState('');

  const [itens, setItens] = useState<ItemProjetoInput[]>([]);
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
  const [anexosOffline, setAnexosOffline] = useState<AnexoOfflineFila[]>([]);
  const [enviandoAnexo, setEnviandoAnexo] = useState(false);

  const [modalEqAberto, setModalEqAberto] = useState(false);
  const [tipoModalEq, setTipoModalEq] = useState<TipoEquipamento>('modulo');

  const [errosEnvio, setErrosEnvio] = useState<ErroValidacaoEnvio[]>([]);
  const [errosCampoBlur, setErrosCampoBlur] = useState<Record<string, string>>({});
  const [avisosEnvio, setAvisosEnvio] = useState<AvisoValidacaoEnvio[]>([]);
  const [modalAvisosAberto, setModalAvisosAberto] = useState(false);
  const [erroQtdEquipamento, setErroQtdEquipamento] = useState<
    Partial<Record<TipoEquipamento, string>>
  >({});
  const [erroCepConsulta, setErroCepConsulta] = useState<string | null>(null);
  const [salvandoManual, setSalvandoManual] = useState(false);

  // Controle de autosave, revisão e proteção contra saída
  const [inicializado, setInicializado] = useState(false);
  const [statusAutosave, setStatusAutosave] = useState<StatusAutosave>('salvo');
  const [ultimoSalvamentoEm, setUltimoSalvamentoEm] = useState<string | null>(null);
  const [recuperadoLocalmente, setRecuperadoLocalmente] = useState(false);
  const [temRevisaoNaoPublicada, setTemRevisaoNaoPublicada] = useState(false);

  const ultimaAssinaturaSalvaServidorRef = useRef<string>('');
  const syncEmAndamentoRef = useRef(false);
  const permitirSaidaSemBloqueioRef = useRef(false);
  const vistoAdminEnviadoRef = useRef<string | null>(null);

  // Admin status panel (edição)
  const [novoStatusAdmin, setNovoStatusAdmin] = useState<StatusHomologacao>('rascunho');
  const [pendenciaAdmin, setPendenciaAdmin] = useState('');
  const [protocoloAdmin, setProtocoloAdmin] = useState('');
  const [dataProtocoloAdmin, setDataProtocoloAdmin] = useState('');
  const [salvandoStatus, setSalvandoStatus] = useState(false);

  // Ajuste manual de prazo da etapa atual (Etapa 2)
  const [novaDataPrazo, setNovaDataPrazo] = useState('');
  const [responsavelPrazo, setResponsavelPrazo] = useState('');
  const [motivoAjustePrazo, setMotivoAjustePrazo] = useState('');
  const [salvandoAjustePrazo, setSalvandoAjustePrazo] = useState(false);

  // Sugestão de endereço vinda do pino no mapa e controle de busca automática de CEP
  const [enderecoSugeridoMapa, setEnderecoSugeridoMapa] = useState<EnderecoReversoNominatim | null>(
    null,
  );
  const [avisoCidadeMapa, setAvisoCidadeMapa] = useState<string | null>(null);
  const ultimoCepBuscadoRef = useRef<string>('');

  const projetoJaEnviado = Boolean(detalhe?.projeto && detalhe.projeto.status !== 'rascunho');

  const errosPorCampo = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const [k, v] of Object.entries(errosCampoBlur)) {
      if (v) mapa.set(k, v);
    }
    for (const err of errosEnvio) {
      if (!mapa.has(err.campo)) {
        mapa.set(err.campo, err.mensagem);
      }
    }
    if (erroCepConsulta) {
      mapa.set('cep', erroCepConsulta);
    }
    return mapa;
  }, [errosEnvio, errosCampoBlur, erroCepConsulta]);

  const montarPayload = useCallback((): ProjetoSalvarPayload => {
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
      classificacao_uc: classificacaoUc || null,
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
      demarcacoes,
      tipo_instalacao: tipoInstalacao || null,
      tipo_telhado: tipoInstalacao === 'telhado' && tipoTelhado ? tipoTelhado : null,
      situacao_ambiental: tipoInstalacao === 'solo' && situacaoAmbiental ? situacaoAmbiental : null,
      observacoes_ambiental: tipoInstalacao === 'solo' ? observacoesAmbiental.trim() || null : null,
      beneficiarias,
      observacoes: observacoes.trim() || null,
    };
  }, [
    tipoPessoa,
    nome,
    documento,
    dataNascimento,
    email,
    telefone,
    numeroUc,
    distribuidora,
    tipoLigacao,
    classificacaoUc,
    disjuntorGeralA,
    cep,
    logradouro,
    numero,
    complemento,
    bairro,
    cidade,
    uf,
    latitude,
    longitude,
    demarcacoes,
    tipoInstalacao,
    tipoTelhado,
    situacaoAmbiental,
    observacoesAmbiental,
    beneficiarias,
    observacoes,
  ]);

  const aplicarDadosNoFormulario = useCallback(
    (p: ProjetoSalvarPayload, itensCarregados: ItemProjetoInput[]) => {
      setTipoPessoa(p.tipo_pessoa);
      setNome(p.nome);
      setDocumento(formatarDocumento(p.documento, p.tipo_pessoa));
      setDataNascimento(normalizarDataIso(p.data_nascimento));
      setEmail(p.email);
      setTelefone(formatarTelefone(p.telefone));
      setNumeroUc(p.numero_uc);
      setDistribuidora(p.distribuidora || 'Celesc');
      setTipoLigacao(p.tipo_ligacao ?? '');
      setClassificacaoUc(p.classificacao_uc ?? '');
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
      setDemarcacoes(Array.isArray(p.demarcacoes) ? p.demarcacoes : []);
      setTipoInstalacao(p.tipo_instalacao ?? '');
      setTipoTelhado(p.tipo_telhado ?? '');
      setSituacaoAmbiental(p.situacao_ambiental ?? '');
      setObservacoesAmbiental(p.observacoes_ambiental ?? '');
      setBeneficiarias(Array.isArray(p.beneficiarias) ? p.beneficiarias : []);
      setObservacoes(p.observacoes ?? '');
      setItens(itensCarregados);
    },
    [],
  );

  // --------------------------------------------------------------------------
  // 1. Inicialização: carrega do servidor e/ou recupera rascunho local seguro
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (inicializado) return;
    if (id && carregandoDetalhe) return;

    let cancelado = false;

    async function inicializar() {
      const chave = chaveLocalRef.current;
      const [rascunhoLocal, filaOffline] = await Promise.all([
        carregarRascunhoLocal(chave),
        listarAnexosOffline(chave),
      ]);

      if (cancelado) return;
      setAnexosOffline(filaOffline);

      if (id && detalhe) {
        const p = detalhe.projeto;
        const payloadServidor: ProjetoSalvarPayload = {
          tipo_pessoa: p.tipo_pessoa,
          nome: p.nome,
          documento: p.documento,
          data_nascimento: p.data_nascimento,
          email: p.email,
          telefone: p.telefone,
          numero_uc: p.numero_uc,
          distribuidora: p.distribuidora || 'Celesc',
          tipo_ligacao: p.tipo_ligacao,
          classificacao_uc: p.classificacao_uc ?? null,
          disjuntor_geral_a: p.disjuntor_geral_a,
          cep: p.cep,
          logradouro: p.logradouro,
          numero: p.numero,
          complemento: p.complemento,
          bairro: p.bairro,
          cidade: p.cidade,
          uf: p.uf || 'SC',
          latitude: p.latitude != null ? Number(p.latitude) : null,
          longitude: p.longitude != null ? Number(p.longitude) : null,
          demarcacoes: Array.isArray(p.demarcacoes) ? p.demarcacoes : [],
          tipo_instalacao: p.tipo_instalacao,
          tipo_telhado: p.tipo_telhado,
          situacao_ambiental: p.situacao_ambiental ?? null,
          observacoes_ambiental: p.observacoes_ambiental ?? null,
          beneficiarias: Array.isArray(p.beneficiarias) ? p.beneficiarias : [],
          observacoes: p.observacoes,
        };
        const itensServidor: ItemProjetoInput[] = detalhe.itens.map((i) => ({
          equipamento_id: i.equipamento_id,
          quantidade: i.quantidade,
          snapshot: i.snapshot,
        }));

        ultimaAssinaturaSalvaServidorRef.current = JSON.stringify({
          payload: payloadServidor,
          itens: itensServidor,
        });

        setNovoStatusAdmin(p.status);
        setPendenciaAdmin(p.pendencia ?? '');
        setProtocoloAdmin(p.protocolo_celesc ?? '');
        setDataProtocoloAdmin(normalizarDataIso(p.data_protocolo));
        setNovaDataPrazo(normalizarDataIso(p.etapa_prazo_em));
        setResponsavelPrazo(p.etapa_responsavel ?? '');
        setUltimoSalvamentoEm(p.updated_at);

        // Verifica se há rascunho local mais recente (falha de rede ou revisão em rascunho)
        const localMaisRecente =
          rascunhoLocal &&
          (rascunhoLocal.pendenteSincronizacao ||
            rascunhoLocal.modoRevisao ||
            new Date(rascunhoLocal.salvoEm).getTime() > new Date(p.updated_at).getTime());

        if (localMaisRecente && rascunhoLocal) {
          aplicarDadosNoFormulario(rascunhoLocal.payload, rascunhoLocal.itens);
          setUltimoSalvamentoEm(rascunhoLocal.salvoEm);
          setRecuperadoLocalmente(true);
          if (p.status !== 'rascunho') {
            setTemRevisaoNaoPublicada(true);
            setStatusAutosave('revisao');
          } else {
            setStatusAutosave(online ? 'pendente' : 'offline');
          }
        } else {
          aplicarDadosNoFormulario(payloadServidor, itensServidor);
          setStatusAutosave('salvo');
        }

        const temAtualizacaoEngenheiro =
          Boolean(p.atualizado_engenheiro_em) &&
          (!p.visto_admin_em ||
            new Date(p.atualizado_engenheiro_em!).getTime() >
              new Date(p.visto_admin_em).getTime());

        if (temAtualizacaoEngenheiro && vistoAdminEnviadoRef.current !== p.id) {
          vistoAdminEnviadoRef.current = p.id;
          void marcarVisto(p.id, 'admin').then((res) => {
            if (res.updated) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.projetos.lista({ status: 'todos', busca: '' }),
              });
            }
          });
        }
      } else if (!id) {
        if (rascunhoLocal) {
          aplicarDadosNoFormulario(rascunhoLocal.payload, rascunhoLocal.itens);
          setUltimoSalvamentoEm(rascunhoLocal.salvoEm);
          setRecuperadoLocalmente(true);
          setStatusAutosave(online ? 'pendente' : 'offline');
        } else {
          ultimaAssinaturaSalvaServidorRef.current = JSON.stringify({
            payload: montarPayload(),
            itens: [],
          });
          setStatusAutosave('salvo');
        }
      }

      setInicializado(true);
    }

    void inicializar();
    return () => {
      cancelado = true;
    };
  }, [id, detalhe, carregandoDetalhe, inicializado, aplicarDadosNoFormulario, montarPayload, online, queryClient]);

  // --------------------------------------------------------------------------
  // 2. Preservar e restaurar posição de rolagem
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!inicializado) return;
    const chaveScroll = `ew_scroll_${chaveLocalRef.current}`;
    const salvo = sessionStorage.getItem(chaveScroll);
    if (salvo) {
      const y = Number.parseInt(salvo, 10);
      if (Number.isFinite(y) && y > 0) {
        window.requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
      }
    }

    let timer: number | null = null;
    const onScroll = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        sessionStorage.setItem(chaveScroll, String(Math.round(window.scrollY)));
      }, 250);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
    };
  }, [inicializado]);

  // --------------------------------------------------------------------------
  // 3. Sincronização com o servidor (rascunhos e anexos offline, sem duplicar)
  // --------------------------------------------------------------------------
  const sincronizarComServidor = useCallback(
    async (opcoes?: { forcarPublicacaoRevisao?: boolean; silencioso?: boolean }): Promise<string | null> => {
      if (syncEmAndamentoRef.current) return projetoIdRef.current;
      if (!navigator.onLine) {
        setStatusAutosave('offline');
        return projetoIdRef.current;
      }

      const payload = montarPayload();
      const assinaturaAtual = JSON.stringify({ payload, itens });

      // Em projetos já enviados, o autosave NUNCA publica automaticamente
      if (projetoJaEnviado && !opcoes?.forcarPublicacaoRevisao) {
        return projetoIdRef.current;
      }

      // Evita criar rascunho vazio no servidor se nada foi preenchido
      if (
        !projetoIdRef.current &&
        !temDadosPreenchidosNoPayload(payload, itens, anexosOffline)
      ) {
        return null;
      }

      syncEmAndamentoRef.current = true;
      setStatusAutosave('salvando');

      try {
        let idAtual = projetoIdRef.current;

        if (idAtual) {
          await atualizarProjeto(idAtual, payload, itens);
        } else {
          const criado = await criarProjeto(payload, itens);
          idAtual = criado.id;
          projetoIdRef.current = criado.id;
          setProjetoIdServidor(criado.id);

          // Atualiza a URL sem recarregar a página e migra a chave local
          const chaveAntiga = chaveLocalRef.current;
          const chaveNova = criarChaveRascunhoProjeto(criado.id);
          chaveLocalRef.current = chaveNova;
          removerRascunhoLocal(chaveAntiga);
          window.history.replaceState(null, '', `/admin/projetos/${criado.id}`);
        }

        // Envia anexos que ficaram na fila offline/local
        const filaAtual = [
          ...(await listarAnexosOffline(chaveLocalRef.current)),
          ...anexosOffline,
        ];
        const vistos = new Set<string>();
        const filaUnica = filaAtual.filter((a) => {
          if (vistos.has(a.idLocal)) return false;
          vistos.add(a.idLocal);
          return true;
        });

        for (const anexoPend of filaUnica) {
          const file = anexoOfflineParaFile(anexoPend);
          await adicionarAnexoProjeto(idAtual, anexoPend.categoria, file, 'admin');
          await removerAnexoOffline(anexoPend.idLocal);
        }

        if (filaUnica.length > 0) {
          setAnexosOffline([]);
        }

        ultimaAssinaturaSalvaServidorRef.current = assinaturaAtual;
        removerRascunhoLocal(chaveLocalRef.current);
        setTemRevisaoNaoPublicada(false);
        setRecuperadoLocalmente(false);
        setUltimoSalvamentoEm(new Date().toISOString());
        setStatusAutosave('salvo');

        void queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
        void queryClient.invalidateQueries({ queryKey: queryKeys.projetos.detalhe(idAtual) });

        return idAtual;
      } catch (err) {
        setStatusAutosave(navigator.onLine ? 'pendente' : 'offline');
        if (!opcoes?.silencioso) {
          toast.error(
            err instanceof Error
              ? err.message
              : 'Sem conexão estável. Alterações mantidas com segurança neste aparelho.',
          );
        }
        return projetoIdRef.current;
      } finally {
        syncEmAndamentoRef.current = false;
      }
    },
    [montarPayload, itens, projetoJaEnviado, anexosOffline, queryClient],
  );

  // --------------------------------------------------------------------------
  // 4. Autosave progressivo (local imediato criptografado + servidor em 2s)
  // --------------------------------------------------------------------------
  const assinaturaFormulario = useMemo(
    () => JSON.stringify({ payload: montarPayload(), itens }),
    [montarPayload, itens],
  );

  const temAlteracaoNaoSincronizada =
    inicializado &&
    (assinaturaFormulario !== ultimaAssinaturaSalvaServidorRef.current ||
      anexosOffline.length > 0);

  useEffect(() => {
    if (!inicializado) return;
    if (!temAlteracaoNaoSincronizada) {
      if (!temRevisaoNaoPublicada) {
        setStatusAutosave('salvo');
      }
      return;
    }

    const payload = montarPayload();
    if (!projetoIdRef.current && !temDadosPreenchidosNoPayload(payload, itens, anexosOffline)) {
      return;
    }

    if (projetoJaEnviado) {
      setTemRevisaoNaoPublicada(true);
      setStatusAutosave('revisao');
    } else {
      setStatusAutosave(online ? 'pendente' : 'offline');
    }

    // 1) Salva localmente (criptografado) em 450 ms
    const timerLocal = window.setTimeout(() => {
      const agora = new Date().toISOString();
      void salvarRascunhoLocal({
        chave: chaveLocalRef.current,
        projetoIdServidor: projetoIdRef.current,
        modoRevisao: projetoJaEnviado,
        payload,
        itens,
        salvoEm: agora,
        pendenteSincronizacao: true,
      }).then(() => {
        setUltimoSalvamentoEm(agora);
      });
    }, 450);

    // 2) Se for rascunho e estiver online, sincroniza em segundo plano após 2 s
    let timerServidor: number | null = null;
    if (!projetoJaEnviado && online) {
      timerServidor = window.setTimeout(() => {
        void sincronizarComServidor({ silencioso: true });
      }, 2000);
    }

    return () => {
      window.clearTimeout(timerLocal);
      if (timerServidor) window.clearTimeout(timerServidor);
    };
  }, [
    inicializado,
    temAlteracaoNaoSincronizada,
    temRevisaoNaoPublicada,
    montarPayload,
    itens,
    anexosOffline,
    projetoJaEnviado,
    online,
    sincronizarComServidor,
  ]);

  // Sincronização automática quando a conexão volta (campo / área rural)
  const estavaOfflineRef = useRef(!online);
  useEffect(() => {
    if (!online) {
      estavaOfflineRef.current = true;
      if (temAlteracaoNaoSincronizada && !projetoJaEnviado) {
        setStatusAutosave('offline');
      }
      return;
    }

    if (estavaOfflineRef.current && inicializado && !projetoJaEnviado && temAlteracaoNaoSincronizada) {
      estavaOfflineRef.current = false;
      toast.info('Conexão restabelecida. Sincronizando rascunho...');
      void sincronizarComServidor({ silencioso: true }).then((syncId) => {
        if (syncId) {
          toast.success('Rascunho sincronizado com o servidor.');
        }
      });
    } else {
      estavaOfflineRef.current = false;
    }
  }, [online, inicializado, projetoJaEnviado, temAlteracaoNaoSincronizada, sincronizarComServidor]);

  // --------------------------------------------------------------------------
  // 5. Proteção contra saída acidental (beforeunload + React Router blocker)
  // --------------------------------------------------------------------------
  const deveProtegerSaida =
    !permitirSaidaSemBloqueioRef.current &&
    (statusAutosave === 'pendente' ||
      statusAutosave === 'salvando' ||
      temRevisaoNaoPublicada ||
      anexosOffline.length > 0);

  useEffect(() => {
    if (!deveProtegerSaida) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [deveProtegerSaida]);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      deveProtegerSaida && currentLocation.pathname !== nextLocation.pathname,
  );

  const resumoPotencias = useMemo(() => calcularPotencias(itens), [itens]);

  const enderecoParaBusca = useMemo(() => {
    return [logradouro, numero, bairro, cidade, uf, 'Brasil'].filter(Boolean).join(', ');
  }, [logradouro, numero, bairro, cidade, uf]);

  // --------------------------------------------------------------------------
  // Handlers de preenchimento e ações
  // --------------------------------------------------------------------------
  function validarCampoAoSair(campo: string, overrides?: Partial<ProjetoSalvarPayload>) {
    const payload = { ...montarPayload(), ...overrides };
    const erro = validarCampoProjeto(campo, payload);
    setErrosCampoBlur((prev) => {
      if (!erro) {
        if (!(campo in prev)) return prev;
        const copia = { ...prev };
        delete copia[campo];
        return copia;
      }
      return { ...prev, [campo]: erro };
    });
    if (!erro) {
      setErrosEnvio((prev) => prev.filter((e) => e.campo !== campo));
    }
  }

  function aplicarInputComMascara(
    e: React.ChangeEvent<HTMLInputElement>,
    formatador: (valor: string) => string,
    setter: (valor: string) => void,
    ehSignificativo?: (char: string) => boolean,
  ) {
    const input = e.target;
    const { valor, cursor } = aplicarMascaraComCursor(
      input.value,
      input.selectionStart,
      formatador,
      ehSignificativo,
    );
    setter(valor);
    window.requestAnimationFrame(() => {
      if (document.activeElement === input) {
        input.setSelectionRange(cursor, cursor);
      }
    });
  }

  async function consultarCepPorDigitos(digitos: string) {
    if (digitos.length !== 8 || !online) return;
    ultimoCepBuscadoRef.current = digitos;
    setErroCepConsulta(null);
    setBuscandoCep(true);
    try {
      const dados = await buscarCepViaCep(digitos);
      if (!dados) {
        setErroCepConsulta('CEP não encontrado. Preencha o endereço manualmente.');
        return;
      }
      if (dados.logradouro) setLogradouro(dados.logradouro);
      if (dados.bairro) setBairro(dados.bairro);
      if (dados.localidade) setCidade(dados.localidade);
      if (dados.uf) setUf(dados.uf);
      toast.success(
        dados.logradouro
          ? 'Endereço preenchido pelo CEP.'
          : 'CEP geral da cidade: Cidade e UF preenchidas. Complete o restante manualmente.',
      );
    } catch {
      setErroCepConsulta('Não foi possível consultar o CEP. Preencha o endereço manualmente.');
    } finally {
      setBuscandoCep(false);
    }
  }

  async function handleCepBlur() {
    setErroCepConsulta(null);
    validarCampoAoSair('cep');
    const digitos = limparDigitos(cep);
    if (digitos.length !== 8 || !online || digitos === ultimoCepBuscadoRef.current) return;
    await consultarCepPorDigitos(digitos);
  }

  async function handleMapaCoordenadasAlteradas(lat: number, lng: number) {
    setLatitude(lat);
    setLongitude(lng);
    if (!online) return;

    const rev = await geocodificarReversoNominatim(lat, lng);
    if (!rev) return;

    const cidadeAtualNorm = cidade.trim().toLowerCase();
    const cidadeEncNorm = (rev.cidade ?? '').trim().toLowerCase();
    if (cidadeAtualNorm && cidadeEncNorm && cidadeAtualNorm !== cidadeEncNorm) {
      setAvisoCidadeMapa(
        `Atenção: o ponto marcado parece estar em ${rev.cidade}, diferente da cidade informada (${cidade}).`,
      );
    } else {
      setAvisoCidadeMapa(null);
    }

    // Preenche campos vazios automaticamente (número é apenas sugestão se vazio)
    if (!logradouro.trim() && rev.logradouro) setLogradouro(rev.logradouro);
    if (!bairro.trim() && rev.bairro) setBairro(rev.bairro);
    if (!cidade.trim() && rev.cidade) setCidade(rev.cidade);
    if (!uf.trim() && rev.uf) setUf(rev.uf);
    if (!limparDigitos(cep) && rev.cep) {
      ultimoCepBuscadoRef.current = rev.cep;
      setCep(formatarCep(rev.cep));
    }

    // Verifica se há diferenças em campos já preenchidos (ou sugestão de número)
    const temConflito = Boolean(
      (rev.logradouro && logradouro.trim() && rev.logradouro.toLowerCase() !== logradouro.trim().toLowerCase()) ||
        (rev.bairro && bairro.trim() && rev.bairro.toLowerCase() !== bairro.trim().toLowerCase()) ||
        (rev.cidade && cidade.trim() && rev.cidade.toLowerCase() !== cidade.trim().toLowerCase()) ||
        (rev.cep && limparDigitos(cep) && rev.cep !== limparDigitos(cep)) ||
        (rev.numero && rev.numero !== numero.trim()),
    );

    if (temConflito) {
      setEnderecoSugeridoMapa(rev);
    } else {
      setEnderecoSugeridoMapa(null);
    }
  }

  function adicionarItemDoCatalogo(tipo: TipoEquipamento) {
    const eqId = selecionadoEquipamento[tipo];
    const eq = catalogo.find((c) => c.id === eqId);
    if (!eq) {
      toast.error('Selecione um equipamento do catálogo.');
      return;
    }

    const validacaoQtd = validarQuantidadeEquipamento(qtdEquipamento[tipo]);
    if (!validacaoQtd.valida || validacaoQtd.valor == null) {
      const msg = validacaoQtd.erro ?? 'Informe uma quantidade inteira a partir de 1.';
      setErroQtdEquipamento((prev) => ({ ...prev, [tipo]: msg }));
      toast.error(msg);
      return;
    }
    setErroQtdEquipamento((prev) => ({ ...prev, [tipo]: undefined }));

    const qtd = validacaoQtd.valor;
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

  function atualizarQuantidadeItem(equipamentoId: string, valorBruto: string) {
    const validacao = validarQuantidadeEquipamento(valorBruto);
    if (!validacao.valida || validacao.valor == null) {
      toast.error(validacao.erro ?? 'Informe uma quantidade inteira a partir de 1.');
      return;
    }
    setItens((prev) =>
      prev.map((i) =>
        i.equipamento_id === equipamentoId ? { ...i, quantidade: validacao.valor! } : i,
      ),
    );
  }

  function removerItem(equipamentoId: string) {
    const alvo = itens.find((i) => i.equipamento_id === equipamentoId);
    const nomeItem = alvo ? `${alvo.snapshot.marca} ${alvo.snapshot.modelo}` : 'este equipamento';
    if (!window.confirm(`Deseja remover "${nomeItem}" do projeto?`)) return;
    setItens((prev) => prev.filter((i) => i.equipamento_id !== equipamentoId));
  }

  async function handleArquivosSelecionados(
    fileList: FileList | null,
    categoriaForcada?: CategoriaAnexoAdmin,
  ) {
    if (!fileList || fileList.length === 0) return;
    const arquivos = Array.from(fileList);
    const categoria = categoriaForcada ?? categoriaUpload;

    if (online && projetoIdRef.current && !projetoJaEnviado) {
      setEnviandoAnexo(true);
      try {
        for (const file of arquivos) {
          await adicionarAnexoProjeto(projetoIdRef.current, categoria, file, 'admin');
        }
        await queryClient.invalidateQueries({
          queryKey: queryKeys.projetos.detalhe(projetoIdRef.current),
        });
        toast.success(
          arquivos.length === 1 ? 'Anexo enviado.' : `${arquivos.length} anexos enviados.`,
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erro ao enviar anexo.');
      } finally {
        setEnviandoAnexo(false);
      }
    } else {
      const novos: AnexoOfflineFila[] = [];
      for (const file of arquivos) {
        const salvo = await enfileirarAnexoOffline(chaveLocalRef.current, categoria, file);
        novos.push(salvo);
      }
      setAnexosOffline((prev) => [...prev, ...novos]);
      toast.success(
        online
          ? 'Arquivo guardado na revisão local. Será enviado ao salvar/publicar.'
          : 'Arquivo salvo localmente neste aparelho. Será enviado quando a internet voltar.',
      );
    }
  }

  async function handleRemoverAnexoOffline(item: AnexoOfflineFila) {
    if (!window.confirm(`Remover o anexo "${item.nomeOriginal}" da fila?`)) return;
    await removerAnexoOffline(item.idLocal);
    setAnexosOffline((prev) => prev.filter((a) => a.idLocal !== item.idLocal));
  }

  async function handleExcluirAnexoSalvo(anexo: ProjetoAnexo) {
    if (!projetoIdRef.current) return;
    if (!window.confirm(`Excluir permanentemente o anexo "${anexo.nome_original}"?`)) return;
    try {
      await excluirAnexoProjeto(anexo);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projetos.detalhe(projetoIdRef.current),
      });
      toast.success('Anexo removido.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao remover anexo.');
    }
  }

  async function handleSalvarRascunhoManual() {
    setSalvandoManual(true);
    try {
      const payload = montarPayload();
      const agora = new Date().toISOString();

      await salvarRascunhoLocal({
        chave: chaveLocalRef.current,
        projetoIdServidor: projetoIdRef.current,
        modoRevisao: projetoJaEnviado,
        payload,
        itens,
        salvoEm: agora,
        pendenteSincronizacao: true,
      });
      setUltimoSalvamentoEm(agora);

      if (!online) {
        setStatusAutosave('offline');
        toast.success('Rascunho salvo localmente neste aparelho (sem conexão).');
        return;
      }

      if (projetoJaEnviado) {
        setTemRevisaoNaoPublicada(true);
        setStatusAutosave('revisao');
        toast.success('Revisão salva como rascunho. Clique em "Publicar alterações" quando concluir.');
        return;
      }

      const syncId = await sincronizarComServidor({ silencioso: false });
      if (syncId) {
        toast.success('Rascunho salvo.');
      }
    } finally {
      setSalvandoManual(false);
    }
  }

  async function handlePublicarRevisao() {
    if (!online) {
      toast.error('Conecte-se à internet para publicar as alterações no projeto enviado.');
      return;
    }
    if (!window.confirm('Confirmar e publicar as alterações neste projeto já enviado ao engenheiro?')) {
      return;
    }
    setSalvandoManual(true);
    try {
      const syncId = await sincronizarComServidor({
        forcarPublicacaoRevisao: true,
        silencioso: false,
      });
      if (syncId) {
        toast.success('Alterações publicadas no projeto.');
      }
    } finally {
      setSalvandoManual(false);
    }
  }

  async function handleDescartarRevisao() {
    if (!detalhe) return;
    if (!window.confirm('Descartar todas as alterações não publicadas e voltar para a versão atual?')) {
      return;
    }
    removerRascunhoLocal(chaveLocalRef.current);
    await limparAnexosOfflineDoRascunho(chaveLocalRef.current);
    setAnexosOffline([]);
    const p = detalhe.projeto;
    aplicarDadosNoFormulario(
      {
        tipo_pessoa: p.tipo_pessoa,
        nome: p.nome,
        documento: p.documento,
        data_nascimento: p.data_nascimento,
        email: p.email,
        telefone: p.telefone,
        numero_uc: p.numero_uc,
        distribuidora: p.distribuidora || 'Celesc',
        tipo_ligacao: p.tipo_ligacao,
        classificacao_uc: p.classificacao_uc ?? null,
        disjuntor_geral_a: p.disjuntor_geral_a,
        cep: p.cep,
        logradouro: p.logradouro,
        numero: p.numero,
        complemento: p.complemento,
        bairro: p.bairro,
        cidade: p.cidade,
        uf: p.uf || 'SC',
        latitude: p.latitude != null ? Number(p.latitude) : null,
        longitude: p.longitude != null ? Number(p.longitude) : null,
        demarcacoes: Array.isArray(p.demarcacoes) ? p.demarcacoes : [],
        tipo_instalacao: p.tipo_instalacao,
        tipo_telhado: p.tipo_telhado,
        situacao_ambiental: p.situacao_ambiental ?? null,
        observacoes_ambiental: p.observacoes_ambiental ?? null,
        beneficiarias: Array.isArray(p.beneficiarias) ? p.beneficiarias : [],
        observacoes: p.observacoes,
      },
      detalhe.itens.map((i) => ({
        equipamento_id: i.equipamento_id,
        quantidade: i.quantidade,
        snapshot: i.snapshot,
      })),
    );
    setTemRevisaoNaoPublicada(false);
    setRecuperadoLocalmente(false);
    setStatusAutosave('salvo');
    toast.success('Revisão descartada.');
  }

  async function executarEnvioFinal() {
    setModalAvisosAberto(false);
    setSalvandoManual(true);
    try {
      const syncId = await sincronizarComServidor({
        forcarPublicacaoRevisao: true,
        silencioso: false,
      });
      if (!syncId) return;

      await enviarProjetoParaEngenheiro(syncId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.detalhe(syncId) });
      toast.success('Projeto enviado para o engenheiro.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível enviar o projeto.');
    } finally {
      setSalvandoManual(false);
    }
  }

  async function handleEnviarParaEngenheiro() {
    if (!online) {
      toast.error('Você está offline. O rascunho está salvo localmente e pode ser enviado assim que a internet voltar.');
      return;
    }

    const payload = montarPayload();
    const anexosCombinados = [
      ...(detalhe?.anexos ?? []).map((a) => ({ categoria: a.categoria })),
      ...anexosOffline.map((p) => ({ categoria: p.categoria })),
    ];

    let cidadeDoPino: string | null = null;
    if (payload.latitude != null && payload.longitude != null && payload.cidade.trim()) {
      const rev = await geocodificarReversoNominatim(payload.latitude, payload.longitude);
      cidadeDoPino = rev?.cidade ?? null;
    }

    const validacao = validarParaEnvio(payload, itens, anexosCombinados, { cidadeDoPino });
    setErrosEnvio(validacao.erros);
    setAvisosEnvio(validacao.avisos);

    if (!validacao.podeEnviar) {
      toast.error('Revise os campos destacados antes de enviar ao engenheiro.');
      const primeiro = validacao.erros[0];
      if (primeiro) {
        window.requestAnimationFrame(() => rolarAteCampo(primeiro.campo));
      }
      return;
    }

    if (validacao.avisos.length > 0) {
      setModalAvisosAberto(true);
      return;
    }

    if (
      !window.confirm(
        'Enviar este projeto para o engenheiro agora? Ele ficará visível imediatamente no painel da engenharia.',
      )
    ) {
      return;
    }

    await executarEnvioFinal();
  }

  async function handleAjustarPrazo() {
    if (!projetoIdRef.current) return;
    if (!motivoAjustePrazo.trim()) {
      toast.error('Informe o motivo do ajuste de prazo.');
      return;
    }
    setSalvandoAjustePrazo(true);
    try {
      await ajustarPrazoProjeto({
        projetoId: projetoIdRef.current,
        novaData: novaDataPrazo || null,
        responsavel: responsavelPrazo.trim() || null,
        motivo: motivoAjustePrazo.trim(),
      });
      setMotivoAjustePrazo('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projetos.detalhe(projetoIdRef.current),
      });
      toast.success('Prazo da etapa atualizado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao ajustar prazo.');
    } finally {
      setSalvandoAjustePrazo(false);
    }
  }

  async function handleAlterarStatusAdmin() {
    if (!projetoIdRef.current) return;
    if (novoStatusAdmin === 'protocolado' && (!protocoloAdmin.trim() || !dataProtocoloAdmin)) {
      toast.error('Para marcar como Protocolado, informe o número e a data do protocolo.');
      return;
    }
    setSalvandoStatus(true);
    try {
      await alterarStatusAdmin(
        projetoIdRef.current,
        novoStatusAdmin,
        pendenciaAdmin,
        protocoloAdmin.trim() || null,
        dataProtocoloAdmin || null,
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projetos.detalhe(projetoIdRef.current),
      });
      toast.success('Status atualizado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao atualizar status.');
    } finally {
      setSalvandoStatus(false);
    }
  }

  async function handleCancelarProjeto() {
    if (!projetoIdRef.current) return;
    try {
      await cancelarProjeto(projetoIdRef.current);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      toast.success('Projeto cancelado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao cancelar projeto.');
    }
  }

  async function handleExcluirRascunho() {
    if (!projetoIdRef.current || !detalhe) return;
    try {
      permitirSaidaSemBloqueioRef.current = true;
      removerRascunhoLocal(chaveLocalRef.current);
      await limparAnexosOfflineDoRascunho(chaveLocalRef.current);
      await excluirRascunho(projetoIdRef.current, detalhe.anexos);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      toast.success('Rascunho excluído.');
      navigate('/admin', { replace: true });
    } catch (err) {
      permitirSaidaSemBloqueioRef.current = false;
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

  const progressoPorSecao = useMemo(() => {
    const payload = montarPayload();
    const pendencias = validarParaEnvio(payload, itens, []);
    const erros = pendencias.erros;
    const contar = (campos: readonly string[]) =>
      erros.filter((e) => campos.includes(e.campo)).length;

    const anexosCats = new Set<string>([
      ...(detalhe?.anexos ?? []).map((a) => a.categoria),
      ...anexosOffline.map((a) => a.categoria),
    ]);
    const fixosAnexos = ['fatura', 'documento_cliente', 'procuracao', 'foto_padrao'].filter(
      (c) => anexosCats.has(c),
    ).length;

    return {
      'secao-cliente': contar(['nome', 'documento', 'data_nascimento', 'email', 'telefone']),
      'secao-uc': contar(['numero_uc', 'tipo_ligacao']),
      'secao-endereco': contar(['cep', 'logradouro', 'numero', 'bairro', 'cidade', 'uf', 'coordenadas']),
      'secao-instalacao': contar(['tipo_instalacao', 'tipo_telhado']),
      'secao-equipamentos': contar(['equipamentos_modulos', 'equipamentos_inversores']),
      'secao-anexos': fixosAnexos,
      'secao-recado': 0,
    };
  }, [montarPayload, itens, detalhe?.anexos, anexosOffline]);

  if (id && carregandoDetalhe) {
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
  const codigoExibidoTopo = projetoAtual ? exibirCodigoProjeto(projetoAtual.codigo) : null;
  const motivoWhatsApp = projetoAtual?.status === 'pendencia'
    ? 'pendencia_resolvida'
    : projetoAtual?.editado_apos_envio
      ? 'editado'
      : 'novo';
  const linkWhatsApp =
    projetoAtual && projetoAtual.status !== 'rascunho'
      ? montarLinkWhatsAppEngenheiro(projetoAtual, motivoWhatsApp)
      : null;

  function renderIndicadorStatus() {
    if (!online || statusAutosave === 'offline') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sol bg-sol-claro px-3 py-1 text-xs font-semibold text-texto">
          <CloudOff className="h-3.5 w-3.5" />
          Sem conexão — salvo localmente
        </span>
      );
    }
    if (statusAutosave === 'salvando') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-azul">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Salvando...
        </span>
      );
    }
    if (statusAutosave === 'revisao' || temRevisaoNaoPublicada) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sol bg-sol-claro px-3 py-1 text-xs font-semibold text-texto">
          <Clock className="h-3.5 w-3.5" />
          Revisão em rascunho (não publicada)
        </span>
      );
    }
    if (statusAutosave === 'pendente') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-texto/75">
          <Clock className="h-3.5 w-3.5" />
          Alterações pendentes
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-azul">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Todas as alterações salvas
        {ultimoSalvamentoEm ? ` · ${formatarDataHora(ultimoSalvamentoEm)}` : ''}
      </span>
    );
  }

  return (
    <LayoutAdmin>
      <div className="space-y-6 pb-32">
        {/* Banner offline */}
        {!online && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-2.5 rounded-[16px] border border-sol bg-sol-claro px-4 py-3 text-sm text-texto"
          >
            <CloudOff className="h-4 w-4 shrink-0 text-texto" />
            <p>
              <strong>Você está offline.</strong> Pode continuar preenchendo normalmente — seus
              dados e anexos estão protegidos localmente e serão sincronizados automaticamente
              quando a conexão voltar.
            </p>
          </div>
        )}

        {/* Banner de rascunho recuperado */}
        {recuperadoLocalmente && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-azul/30 bg-nevoa px-4 py-3 text-xs text-texto">
            <span>
              Rascunho recuperado automaticamente deste aparelho (último salvamento em{' '}
              <strong>{formatarDataHora(ultimoSalvamentoEm)}</strong>).
            </span>
          </div>
        )}

        {/* Banner de revisão em rascunho para projetos já enviados */}
        {projetoJaEnviado && temRevisaoNaoPublicada && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-sol bg-sol-claro px-4 py-3 text-sm text-texto">
            <p>
              <strong>Revisão em rascunho:</strong> este projeto já foi enviado ao engenheiro.
              Suas edições ficam guardadas localmente até você clicar em{' '}
              <strong>Publicar alterações</strong>.
            </p>
            <div className="flex flex-wrap gap-2">
              <Botao variante="secundario" tamanho="sm" onClick={() => void handleDescartarRevisao()}>
                <RotateCcw className="h-3.5 w-3.5" />
                Descartar revisão
              </Botao>
              <Botao tamanho="sm" carregando={salvandoManual} onClick={() => void handlePublicarRevisao()}>
                Publicar alterações
              </Botao>
            </div>
          </div>
        )}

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
                {codigoExibidoTopo
                  ? codigoExibidoTopo === 'Rascunho'
                    ? 'Rascunho de projeto'
                    : `Projeto ${codigoExibidoTopo}`
                  : 'Novo projeto'}
              </h1>
              {projetoAtual && <SeloStatus status={projetoAtual.status} />}
              {projetoAtual?.editado_apos_envio && (
                <SeloDestaque
                  texto={`Editado após o envio (v${projetoAtual.versao ?? 1})`}
                  variante="novo"
                />
              )}
            </div>
            <div className="pt-0.5">{renderIndicadorStatus()}</div>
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

        {/* Grade 3 colunas em telas grandes: etapas à esquerda, formulário no centro, resumo à direita */}
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[230px_minmax(0,1fr)_300px] xl:items-start">
          {/* Coluna esquerda: etapas do cadastro sem rolagem horizontal nem corte */}
          <aside className="no-print xl:sticky xl:top-20">
            <nav
              aria-label="Seções do cadastro"
              className="grid grid-cols-2 gap-1.5 rounded-[16px] border border-linha bg-white p-3 sm:grid-cols-4 xl:grid-cols-1"
            >
              <p className="col-span-full hidden px-1 pb-1 text-xs font-bold uppercase tracking-wide text-texto/65 xl:block">
                Etapas do cadastro
              </p>
              {SECOES_NAVEGACAO.map((sec) => {
                const faltam = progressoPorSecao[sec.id];
                const ehObrigatoria = sec.id !== 'secao-anexos' && sec.id !== 'secao-recado';
                const textoStatus = ehObrigatoria
                  ? faltam === 0
                    ? 'completa'
                    : faltam === 1
                      ? 'falta 1'
                      : `faltam ${faltam}`
                  : sec.id === 'secao-anexos'
                    ? `${faltam}/4`
                    : 'opcional';
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => rolarAteCampo(sec.id)}
                    className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-1.5 rounded-[10px] border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors hover:border-azul hover:bg-white sm:min-h-[38px] ${
                      ehObrigatoria && faltam === 0
                        ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950'
                        : 'border-linha bg-nevoa text-azul'
                    }`}
                  >
                    <span className="truncate">{sec.label}</span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                        ehObrigatoria && faltam > 0
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-white text-azul/85'
                      }`}
                    >
                      {textoStatus}
                    </span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Coluna central: situação/pendências/histórico no topo (se enviado) + formulário */}
          <div className="min-w-0 space-y-6">
            {projetoJaEnviado && detalhe && (
              <div className="space-y-4">
                <StepperHomologacao
                  status={detalhe.projeto.status}
                  statusAnteriorPendencia={detalhe.projeto.status_antes_pendencia}
                  historico={detalhe.historico}
                  enviadoEm={detalhe.projeto.enviado_em}
                  etapaInicioEm={detalhe.projeto.etapa_inicio_em}
                  etapaResponsavel={detalhe.projeto.etapa_responsavel}
                  pendenciasAbertas={
                    (detalhe.pendencias ?? []).filter(
                      (p) => p.situacao === 'aberta' || p.situacao === 'respondida',
                    ).length
                  }
                />

                <SecaoPendencias
                  projeto={detalhe.projeto}
                  pendencias={detalhe.pendencias ?? []}
                  anexos={detalhe.anexos}
                />

                {detalhe.historico.length > 0 && (
                  <Bloco
                    titulo="Histórico recente"
                    subtitulo="Últimas movimentações deste projeto."
                  >
                    <ol className="space-y-2">
                      {detalhe.historico.slice(0, 4).map((h) => {
                        const info = classificarItemHistorico(h);
                        return (
                          <li
                            key={h.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-linha bg-nevoa/50 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-semibold text-azul">{info.titulo}</span>
                              {h.comentario && (
                                <span className="ml-2 text-texto/80">— {h.comentario}</span>
                              )}
                            </div>
                            <span className="text-texto/65">
                              {h.autor_nome || (h.autor_papel === 'engenheiro' ? 'Engenheiro' : 'Admin')} ·{' '}
                              {formatarDataHora(h.created_at)}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </Bloco>
                )}
              </div>
            )}

        {/* Lista de pendências de validação ao tentar enviar */}
        {errosEnvio.length > 0 && (
          <div role="alert" className="rounded-[16px] border border-sol bg-sol-claro p-5">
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
        <Bloco id="secao-cliente" titulo="1. Cliente">
          <div className="mb-4">
            <AbasDeslizantes
              opcoes={[
                { valor: 'fisica' as TipoPessoa, label: 'Pessoa física' },
                { valor: 'juridica' as TipoPessoa, label: 'Pessoa jurídica' },
              ]}
              valor={tipoPessoa}
              onChange={(tp) => {
                setTipoPessoa(tp);
                setDocumento(formatarDocumento(documento, tp));
              }}
              ariaLabel="Tipo de pessoa"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <CampoInput
              id="nome"
              label={tipoPessoa === 'juridica' ? 'Razão social' : 'Nome completo'}
              obrigatorio
              erro={errosPorCampo.get('nome')}
              dica="Conforme consta na fatura da Celesc ou documento oficial."
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              onBlur={() => validarCampoAoSair('nome')}
              placeholder={tipoPessoa === 'juridica' ? 'Empresa Ltda' : 'João da Silva'}
            />

            <CampoInput
              id="documento"
              label={tipoPessoa === 'juridica' ? 'CNPJ' : 'CPF'}
              obrigatorio
              erro={errosPorCampo.get('documento')}
              dica={
                tipoPessoa === 'juridica'
                  ? 'Aceita CNPJ numérico e alfanumérico (Receita Federal).'
                  : 'Apenas números; os dígitos verificadores são validados automaticamente.'
              }
              inputMode={tipoPessoa === 'juridica' ? 'text' : 'numeric'}
              value={documento}
              onChange={(e) =>
                aplicarInputComMascara(
                  e,
                  (v) => formatarDocumento(v, tipoPessoa),
                  setDocumento,
                  tipoPessoa === 'juridica' ? (c) => /[a-zA-Z0-9]/.test(c) : (c) => /\d/.test(c),
                )
              }
              onBlur={() => validarCampoAoSair('documento')}
              placeholder={tipoPessoa === 'juridica' ? '00.000.000/0001-00' : '000.000.000-00'}
            />

            {tipoPessoa === 'fisica' && (
              <CampoInput
                id="data_nascimento"
                label="Data de nascimento"
                obrigatorio
                erro={errosPorCampo.get('data_nascimento')}
                dica="Obrigatória para pessoa física no portal da Celesc."
                type="date"
                value={dataNascimento}
                onChange={(e) => setDataNascimento(e.target.value)}
                onBlur={() => validarCampoAoSair('data_nascimento')}
              />
            )}

            <CampoInput
              id="email"
              label="E-mail (opcional)"
              erro={errosPorCampo.get('email')}
              dica="Opcional. Usado caso a distribuidora precise contatar o titular."
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => validarCampoAoSair('email')}
              placeholder="cliente@email.com (opcional)"
            />

            <CampoInput
              id="telefone"
              label="Telefone / WhatsApp (opcional)"
              erro={errosPorCampo.get('telefone')}
              dica="Opcional. Fixo (10 dígitos) ou celular (11 dígitos) com DDD."
              inputMode="tel"
              value={telefone}
              onChange={(e) =>
                aplicarInputComMascara(e, formatarTelefone, setTelefone, (c) => /\d/.test(c))
              }
              onBlur={() => validarCampoAoSair('telefone')}
              placeholder="(49) 99999-0000 (opcional)"
            />
          </div>
        </Bloco>

        {/* 2. Unidade consumidora e padrão */}
        <Bloco id="secao-uc" titulo="2. Unidade consumidora e padrão">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <CampoInput
              id="numero_uc"
              label="Nº da UC"
              obrigatorio
              erro={errosPorCampo.get('numero_uc')}
              dica="Código da unidade consumidora (aceita pontos e hífen)."
              inputMode="decimal"
              value={numeroUc}
              onChange={(e) =>
                aplicarInputComMascara(
                  e,
                  formatarUcDigitada,
                  setNumeroUc,
                  (c) => /[\d.-]/.test(c),
                )
              }
              onBlur={() => validarCampoAoSair('numero_uc')}
              placeholder="0.000.000.000-00"
            />

            <CampoInput
              id="distribuidora"
              label="Distribuidora"
              dica="Concessionária local (padrão: Celesc)."
              value={distribuidora}
              onChange={(e) => setDistribuidora(e.target.value)}
              placeholder="Celesc"
            />

            <CampoSelect
              id="tipo_ligacao"
              label="Tipo de ligação"
              obrigatorio
              erro={errosPorCampo.get('tipo_ligacao')}
              dica="Tipo de fornecimento informado na fatura."
              value={tipoLigacao}
              onChange={(e) => setTipoLigacao(e.target.value as TipoLigacao | '')}
            >
              <option value="">Selecione...</option>
              <option value="monofasico">Monofásico</option>
              <option value="bifasico">Bifásico</option>
              <option value="trifasico">Trifásico</option>
            </CampoSelect>

            <CampoSelect
              id="classificacao_uc"
              label="Classificação da UC (opcional)"
              dica="Classe de consumo (residencial, rural, comercial...)."
              value={classificacaoUc}
              onChange={(e) => setClassificacaoUc(e.target.value as ClassificacaoUc | '')}
            >
              <option value="">Não informada</option>
              {(Object.keys(LABEL_CLASSIFICACAO_UC) as ClassificacaoUc[]).map((cl) => (
                <option key={cl} value={cl}>
                  {LABEL_CLASSIFICACAO_UC[cl]}
                </option>
              ))}
            </CampoSelect>

            <CampoInput
              id="disjuntor_geral_a"
              label="Disjuntor geral (A)"
              dica="Opcional. Corrente nominal do disjuntor do padrão."
              inputMode="numeric"
              value={disjuntorGeralA}
              onChange={(e) => setDisjuntorGeralA(limparDigitos(e.target.value))}
              placeholder="Opcional (ex.: 50)"
            />
          </div>
        </Bloco>

        {/* 3. Endereço e localização */}
        <Bloco id="secao-endereco" titulo="3. Endereço e localização">
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
              <div className="sm:col-span-2">
                <CampoInput
                  id="cep"
                  label="CEP"
                  obrigatorio
                  erro={errosPorCampo.get('cep')}
                  inputMode="numeric"
                  value={cep}
                  onChange={(e) => {
                    const input = e.target;
                    const { valor, cursor } = aplicarMascaraComCursor(
                      input.value,
                      input.selectionStart,
                      formatarCep,
                      (c) => /\d/.test(c),
                    );
                    setCep(valor);
                    window.requestAnimationFrame(() => {
                      if (document.activeElement === input) {
                        input.setSelectionRange(cursor, cursor);
                      }
                    });
                    const dig = limparDigitos(valor);
                    if (dig.length === 8 && dig !== ultimoCepBuscadoRef.current) {
                      void consultarCepPorDigitos(dig);
                    }
                  }}
                  onBlur={() => void handleCepBlur()}
                  placeholder="Ex.: 89560-010"
                  dica={buscandoCep ? 'Consultando ViaCEP...' : 'Busca automática ao completar 8 dígitos'}
                />
              </div>

              <div className="sm:col-span-3">
                <CampoInput
                  id="logradouro"
                  label="Logradouro"
                  obrigatorio
                  erro={errosPorCampo.get('logradouro')}
                  dica="Rua, avenida, rodovia ou estrada rural do imóvel."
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
                  erro={errosPorCampo.get('numero')}
                  dica='Use "S/N" se rural.'
                  value={numero}
                  onChange={(e) => setNumero(e.target.value)}
                  placeholder="123"
                />
              </div>

              <div className="sm:col-span-2">
                <CampoInput
                  id="complemento"
                  label="Complemento"
                  dica="Opcional. Apto, lote, bloco ou referência."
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
                  erro={errosPorCampo.get('bairro')}
                  dica="Bairro, distrito ou linha/comunidade rural."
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
                  erro={errosPorCampo.get('cidade')}
                  dica="Município da obra."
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
                  erro={errosPorCampo.get('uf')}
                  dica="Sigla (2 letras)."
                  maxLength={2}
                  value={uf}
                  onChange={(e) => setUf(e.target.value.toUpperCase())}
                  placeholder="SC"
                />
              </div>
            </div>

            {errosPorCampo.get('coordenadas') && (
              <p className="text-xs font-medium text-red-700">
                {errosPorCampo.get('coordenadas')}
              </p>
            )}

            {avisoCidadeMapa && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-[12px] border border-sol bg-sol-claro px-3.5 py-2.5 text-xs font-medium text-texto"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-azul" />
                <span>{avisoCidadeMapa}</span>
              </div>
            )}

            {enderecoSugeridoMapa && (
              <div className="rounded-[12px] border border-azul/30 bg-nevoa p-3.5 text-xs">
                <p className="font-bold text-azul">
                  Endereço encontrado para o ponto marcado no mapa
                </p>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-[10px] border border-linha bg-white p-2.5">
                    <p className="font-semibold text-texto/65">Atual no cadastro</p>
                    <p className="mt-1 text-texto">
                      {[logradouro, numero, bairro, cidade && uf ? `${cidade}/${uf}` : cidade]
                        .filter(Boolean)
                        .join(', ') || 'Não preenchido'}
                    </p>
                  </div>
                  <div className="rounded-[10px] border border-azul/30 bg-white p-2.5">
                    <p className="font-semibold text-azul">Encontrado no mapa</p>
                    <p className="mt-1 text-texto">
                      {[
                        enderecoSugeridoMapa.logradouro,
                        enderecoSugeridoMapa.numero
                          ? `${enderecoSugeridoMapa.numero} (sugestão)`
                          : null,
                        enderecoSugeridoMapa.bairro,
                        enderecoSugeridoMapa.cidade && enderecoSugeridoMapa.uf
                          ? `${enderecoSugeridoMapa.cidade}/${enderecoSugeridoMapa.uf}`
                          : enderecoSugeridoMapa.cidade,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Botao
                    type="button"
                    tamanho="sm"
                    onClick={() => {
                      if (enderecoSugeridoMapa.logradouro) {
                        setLogradouro(enderecoSugeridoMapa.logradouro);
                      }
                      if (enderecoSugeridoMapa.bairro) setBairro(enderecoSugeridoMapa.bairro);
                      if (enderecoSugeridoMapa.cidade) setCidade(enderecoSugeridoMapa.cidade);
                      if (enderecoSugeridoMapa.uf) setUf(enderecoSugeridoMapa.uf);
                      if (enderecoSugeridoMapa.cep) {
                        ultimoCepBuscadoRef.current = enderecoSugeridoMapa.cep;
                        setCep(formatarCep(enderecoSugeridoMapa.cep));
                      }
                      if (enderecoSugeridoMapa.numero && !numero.trim()) {
                        setNumero(enderecoSugeridoMapa.numero);
                      }
                      setEnderecoSugeridoMapa(null);
                      setAvisoCidadeMapa(null);
                      toast.success('Endereço atualizado a partir do mapa.');
                    }}
                  >
                    Aplicar endereço encontrado
                  </Botao>
                  <Botao
                    type="button"
                    tamanho="sm"
                    variante="secundario"
                    onClick={() => setEnderecoSugeridoMapa(null)}
                  >
                    Manter atual
                  </Botao>
                </div>
              </div>
            )}

            <MapaLocalizacao
              latitude={latitude}
              longitude={longitude}
              enderecoParaBusca={enderecoParaBusca}
              demarcacoes={demarcacoes}
              onChange={({ latitude: lat, longitude: lng }) => {
                void handleMapaCoordenadasAlteradas(lat, lng);
              }}
              onChangeDemarcacoes={setDemarcacoes}
            />
          </div>
        </Bloco>

        {/* 4. Instalação e documentação ambiental (solo) */}
        <Bloco id="secao-instalacao" titulo="4. Instalação">
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <CampoSelect
                id="tipo_instalacao"
                label="Tipo de instalação"
                obrigatorio
                erro={errosPorCampo.get('tipo_instalacao')}
                dica='Onde os módulos serão fixados. "Solo" libera o bloco de documentação ambiental.'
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
                <option value="carport">Carport</option>
                <option value="outro">Outros</option>
                {tipoInstalacao === 'laje' && <option value="laje">Laje</option>}
              </CampoSelect>

              {tipoInstalacao === 'telhado' && (
                <CampoSelect
                  id="tipo_telhado"
                  label="Tipo de telhado"
                  obrigatorio
                  erro={errosPorCampo.get('tipo_telhado')}
                  dica="Material da cobertura onde será instalada a estrutura."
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

            {tipoInstalacao === 'solo' && (
              <div className="space-y-4 rounded-[12px] border border-sol bg-sol-claro/40 p-4">
                <div>
                  <h3 className="text-sm font-bold text-azul">
                    Documentação ambiental (instalação em solo)
                  </h3>
                  <p className="mt-0.5 text-xs text-texto/75">
                    Os documentos abaixo são opcionais no cadastro inicial e podem ser anexados
                    posteriormente. A necessidade efetiva será avaliada pelo engenheiro conforme a
                    legislação aplicável.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <CampoSelect
                    id="situacao_ambiental"
                    label="Situação da documentação ambiental"
                    dica="Informe se já possui licença/dispensa ou se depende de avaliação técnica."
                    value={situacaoAmbiental}
                    onChange={(e) =>
                      setSituacaoAmbiental(e.target.value as SituacaoAmbiental | '')
                    }
                  >
                    <option value="">Selecione (opcional)...</option>
                    {(Object.keys(LABEL_SITUACAO_AMBIENTAL) as SituacaoAmbiental[]).map((sit) => (
                      <option key={sit} value={sit}>
                        {LABEL_SITUACAO_AMBIENTAL[sit]}
                      </option>
                    ))}
                  </CampoSelect>

                  <div className="flex flex-wrap items-end gap-2">
                    <label
                      htmlFor="upload-certidao-ambiental"
                      className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-[12px] border border-azul bg-white px-3.5 text-xs font-semibold text-azul hover:bg-nevoa"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Anexar certidão ambiental
                    </label>
                    <input
                      id="upload-certidao-ambiental"
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*"
                      className="sr-only"
                      disabled={enviandoAnexo}
                      onChange={(e) => {
                        const prev = categoriaUpload;
                        setCategoriaUpload('certidao_ambiental');
                        void (async () => {
                          if (!e.target.files?.length) return;
                          const arquivos = Array.from(e.target.files);
                          if (online && projetoIdRef.current && !projetoJaEnviado) {
                            setEnviandoAnexo(true);
                            try {
                              for (const f of arquivos) {
                                await adicionarAnexoProjeto(
                                  projetoIdRef.current,
                                  'certidao_ambiental',
                                  f,
                                  'admin',
                                );
                              }
                              await queryClient.invalidateQueries({
                                queryKey: queryKeys.projetos.detalhe(projetoIdRef.current),
                              });
                              toast.success('Certidão ambiental anexada.');
                            } catch (err) {
                              toast.error(
                                err instanceof Error ? err.message : 'Erro ao enviar certidão.',
                              );
                            } finally {
                              setEnviandoAnexo(false);
                            }
                          } else {
                            for (const f of arquivos) {
                              const salvo = await enfileirarAnexoOffline(
                                chaveLocalRef.current,
                                'certidao_ambiental',
                                f,
                              );
                              setAnexosOffline((curr) => [...curr, salvo]);
                            }
                            toast.success('Certidão ambiental salva na fila local.');
                          }
                          setCategoriaUpload(prev);
                        })();
                        e.target.value = '';
                      }}
                    />

                    <label
                      htmlFor="upload-licenca-ambiental"
                      className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-[12px] border border-azul bg-white px-3.5 text-xs font-semibold text-azul hover:bg-nevoa"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Anexar licença / dispensa
                    </label>
                    <input
                      id="upload-licenca-ambiental"
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*"
                      className="sr-only"
                      disabled={enviandoAnexo}
                      onChange={(e) => {
                        void (async () => {
                          if (!e.target.files?.length) return;
                          const arquivos = Array.from(e.target.files);
                          if (online && projetoIdRef.current && !projetoJaEnviado) {
                            setEnviandoAnexo(true);
                            try {
                              for (const f of arquivos) {
                                await adicionarAnexoProjeto(
                                  projetoIdRef.current,
                                  'licenca_ambiental',
                                  f,
                                  'admin',
                                );
                              }
                              await queryClient.invalidateQueries({
                                queryKey: queryKeys.projetos.detalhe(projetoIdRef.current),
                              });
                              toast.success('Licença / dispensa ambiental anexada.');
                            } catch (err) {
                              toast.error(
                                err instanceof Error ? err.message : 'Erro ao enviar documento.',
                              );
                            } finally {
                              setEnviandoAnexo(false);
                            }
                          } else {
                            for (const f of arquivos) {
                              const salvo = await enfileirarAnexoOffline(
                                chaveLocalRef.current,
                                'licenca_ambiental',
                                f,
                              );
                              setAnexosOffline((curr) => [...curr, salvo]);
                            }
                            toast.success('Documento ambiental salvo na fila local.');
                          }
                        })();
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>

                <CampoTextarea
                  id="observacoes_ambiental"
                  label="Observações sobre documentação ambiental"
                  value={observacoesAmbiental}
                  onChange={(e) => setObservacoesAmbiental(e.target.value)}
                  placeholder="Informe protocolo em andamento, área de supressão, proximidade de APP, etc. (opcional)"
                />
              </div>
            )}
          </div>
        </Bloco>

        {/* Seção opcional recolhível: Distribuição de créditos de energia */}
        <SecaoCreditosEnergia
          beneficiarias={beneficiarias}
          onChange={setBeneficiarias}
          erro={errosPorCampo.get('secao-creditos')}
        />

        {/* 5. Equipamentos */}
        <Bloco
          id="secao-equipamentos"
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
                const opcoes = catalogo.filter((eq) => eq.tipo === tipo);
                const itensDoTipo = itens.filter((i) => i.snapshot.tipo === tipo);
                const erroSecao = errosPorCampo.get(idAncora);

                return (
                  <div
                    key={tipo}
                    id={idAncora}
                    className={`rounded-[12px] border p-4 ${
                      erroSecao ? 'border-red-500 bg-red-50/30' : 'border-linha bg-nevoa/50'
                    }`}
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

                    {erroSecao && <p className="mb-2 text-xs font-medium text-red-700">{erroSecao}</p>}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                      <ComboboxEquipamento
                        opcoes={opcoes}
                        valor={selecionadoEquipamento[tipo]}
                        onChange={(eqId) =>
                          setSelecionadoEquipamento((prev) => ({ ...prev, [tipo]: eqId }))
                        }
                        ariaLabel={`Buscar e selecionar ${titulo}`}
                        placeholder={`Buscar ${titulo.toLowerCase()} por marca, modelo ou código...`}
                      />

                      <input
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        value={qtdEquipamento[tipo]}
                        onChange={(e) => {
                          setQtdEquipamento((prev) => ({ ...prev, [tipo]: e.target.value }));
                          if (erroQtdEquipamento[tipo]) {
                            setErroQtdEquipamento((prev) => ({ ...prev, [tipo]: undefined }));
                          }
                        }}
                        aria-label={`Quantidade de ${titulo}`}
                        className={`min-h-[40px] rounded-[12px] border bg-white px-3 text-sm sm:col-span-1 ${
                          erroQtdEquipamento[tipo] ? 'border-red-500' : 'border-linha'
                        }`}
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
                    {erroQtdEquipamento[tipo] && (
                      <p className="mt-1.5 text-xs font-medium text-red-700">
                        {erroQtdEquipamento[tipo]}
                      </p>
                    )}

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
                                step={1}
                                inputMode="numeric"
                                value={item.quantidade}
                                onChange={(e) =>
                                  atualizarQuantidadeItem(item.equipamento_id, e.target.value)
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
          id="secao-anexos"
          titulo="6. Anexos"
          subtitulo="Aceita PDF, XLSX, XLS, CSV, JPG, PNG, WEBP e HEIC até 10 MB por arquivo. Fotos tiradas em campo sem internet ficam salvas no aparelho até a sincronização."
        >
          <div className="space-y-4">
            {/* Lista fixa de documentos recomendados com envio individual */}
            <div className="space-y-2 rounded-[12px] border border-linha bg-nevoa/60 p-3.5">
              <p className="text-xs font-bold text-azul">
                Documentos recomendados (não bloqueiam o envio se faltarem)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  [
                    'fatura',
                    'documento_cliente',
                    'procuracao',
                    'foto_padrao',
                  ] as CategoriaAnexoAdmin[]
                ).map((cat) => {
                  const qtdSalvos = (detalhe?.anexos ?? []).filter(
                    (a) => a.categoria === cat,
                  ).length;
                  const qtdFila = anexosOffline.filter((a) => a.categoria === cat).length;
                  const totalCat = qtdSalvos + qtdFila;
                  const anexado = totalCat > 0;
                  const inputId = `upload-fixo-${cat}`;

                  return (
                    <div
                      key={cat}
                      className={`flex items-center justify-between gap-2 rounded-[10px] border px-3 py-2.5 text-xs ${
                        anexado
                          ? 'border-azul/30 bg-white'
                          : 'border-sol bg-sol-claro/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-texto">
                          {LABEL_CATEGORIA_ANEXO[cat]}
                        </p>
                        <p className={anexado ? 'text-azul font-medium' : 'text-texto/75'}>
                          {anexado
                            ? `Anexado (${totalCat})`
                            : 'Faltando'}
                        </p>
                      </div>
                      <label
                        htmlFor={inputId}
                        className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border border-azul bg-white px-2.5 font-semibold text-azul hover:bg-nevoa"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {anexado ? 'Adicionar' : 'Enviar'}
                      </label>
                      <input
                        id={inputId}
                        type="file"
                        multiple
                        accept={ACCEPT_ANEXOS}
                        className="sr-only"
                        disabled={enviandoAnexo}
                        onChange={(e) => {
                          void handleArquivosSelecionados(e.target.files, cat);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <CampoSelect
                id="categoria-anexo"
                label="Outros tipos de documento"
                dica="Selecione o tipo de documento antes de anexar."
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
                  accept={ACCEPT_ANEXOS}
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

            {/* Anexos na fila local/offline (persistem no IndexedDB) */}
            {anexosOffline.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-azul">
                  Anexos salvos localmente aguardando sincronização ({anexosOffline.length}):
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {anexosOffline.map((pend) => (
                    <div
                      key={pend.idLocal}
                      className="flex items-center justify-between gap-2 rounded-[12px] border border-sol bg-sol-claro/60 px-3 py-2 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-texto">{pend.nomeOriginal}</p>
                        <p className="text-xs text-texto/70">
                          {LABEL_CATEGORIA_ANEXO[pend.categoria]} · aguardando envio
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRemoverAnexoOffline(pend)}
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

            {/* Anexos já salvos no servidor */}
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
        <Bloco id="secao-recado" titulo="7. Recado para o engenheiro">
          <CampoTextarea
            id="observacoes"
            label="Observações gerais"
            dica="Opcional. Recado livre sobre padrão de entrada, acesso ao imóvel, particularidades ou prazo."
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            placeholder="Informações úteis sobre padrão, acesso ao local, preferência do cliente..."
          />
        </Bloco>

        {/* Status, histórico completo e ações extras (apenas na edição) */}
        {ehEdicaoServidor && detalhe && (
          <>
            {!projetoJaEnviado && (
              <SecaoPendencias
                projeto={detalhe.projeto}
                pendencias={detalhe.pendencias ?? []}
                anexos={detalhe.anexos}
              />
            )}
            <SecaoLinkCliente projeto={detalhe.projeto} />
            <Bloco titulo="Status e histórico da homologação" fundo="nevoa">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-3">
                {detalhe.projeto.status === 'rascunho' ? (
                  <div className="space-y-3 rounded-[12px] border border-linha bg-white p-4 text-xs text-texto/80">
                    <p>
                      Este projeto ainda está em <strong>rascunho</strong>. Para enviar ao
                      engenheiro, use o botão <strong>Enviar para o engenheiro</strong> na barra
                      inferior (todos os campos obrigatórios serão validados).
                    </p>
                    <BotaoSegurarConfirmar
                      label="Segurar para excluir"
                      labelSegurando="Excluindo rascunho..."
                      icone={<Trash2 className="h-3.5 w-3.5" />}
                      onConfirmar={() => void handleExcluirRascunho()}
                    />
                  </div>
                ) : (
                  <>
                    <CampoSelect
                      id="status-admin"
                      label="Alterar status"
                      value={novoStatusAdmin}
                      onChange={(e) => setNovoStatusAdmin(e.target.value as StatusHomologacao)}
                    >
                      {(Object.keys(LABEL_STATUS_HOMOLOGACAO) as StatusHomologacao[])
                        .filter((st) => st !== 'rascunho')
                        .map((st) => (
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

                    {novoStatusAdmin === 'protocolado' && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <CampoInput
                          id="protocolo-admin"
                          label="Nº do protocolo Celesc"
                          obrigatorio
                          value={protocoloAdmin}
                          onChange={(e) => setProtocoloAdmin(e.target.value)}
                          placeholder="Ex.: 2026123456"
                        />
                        <CampoInput
                          id="data-protocolo-admin"
                          label="Data do protocolo"
                          obrigatorio
                          type="date"
                          value={dataProtocoloAdmin}
                          onChange={(e) => setDataProtocoloAdmin(e.target.value)}
                        />
                      </div>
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
                        <BotaoSegurarConfirmar
                          label="Segurar para cancelar"
                          labelSegurando="Cancelando projeto..."
                          onConfirmar={() => void handleCancelarProjeto()}
                        />
                      )}
                    </div>

                    {detalhe.projeto.status !== 'ligado' &&
                      detalhe.projeto.status !== 'cancelado' && (
                        <div className="mt-4 space-y-3 rounded-[12px] border border-linha bg-white p-3.5">
                          <h3 className="text-xs font-bold tracking-wide text-azul uppercase">
                            Ajustar prazo e responsável da etapa
                          </h3>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <CampoInput
                              id="ajuste-data-prazo"
                              label="Data limite"
                              type="date"
                              value={novaDataPrazo}
                              onChange={(e) => setNovaDataPrazo(e.target.value)}
                            />
                            <CampoInput
                              id="ajuste-responsavel-prazo"
                              label="Com quem está"
                              value={responsavelPrazo}
                              onChange={(e) => setResponsavelPrazo(e.target.value)}
                              placeholder="Ex.: Engenheiro, Celesc, Cliente"
                            />
                          </div>
                          <CampoInput
                            id="ajuste-motivo-prazo"
                            label="Motivo do ajuste"
                            obrigatorio
                            value={motivoAjustePrazo}
                            onChange={(e) => setMotivoAjustePrazo(e.target.value)}
                            placeholder="Registrado no histórico do projeto"
                          />
                          <Botao
                            variante="secundario"
                            tamanho="sm"
                            carregando={salvandoAjustePrazo}
                            onClick={() => void handleAjustarPrazo()}
                          >
                            Salvar ajuste de prazo
                          </Botao>
                        </div>
                      )}
                  </>
                )}
              </div>

              <div>
                <h3 className="text-xs font-bold tracking-wide text-azul uppercase">
                  Histórico de movimentações
                </h3>
                {detalhe.historico.length === 0 ? (
                  <p className="mt-2 text-xs text-texto/65">Sem movimentações registradas.</p>
                ) : (
                  <ol className="mt-3 space-y-2.5">
                    {detalhe.historico.map((h) => {
                      const info = classificarItemHistorico(h);
                      return (
                        <li
                          key={h.id}
                          className="rounded-[12px] border border-linha bg-white px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full border border-linha bg-nevoa px-2 py-0.5 text-[10px] font-bold text-azul">
                                {info.tipo}
                              </span>
                              <span className="font-semibold text-azul">{info.titulo}</span>
                            </div>
                            <span className="text-texto/60">
                              {formatarDataHora(h.created_at)} ·{' '}
                              {h.autor_nome ||
                                (h.autor_papel === 'engenheiro' ? 'Engenheiro' : 'Admin')}
                            </span>
                          </div>
                          {h.comentario && <p className="mt-1 text-texto">{h.comentario}</p>}
                        </li>
                      );
                    })}
                  </ol>
                )}

                {detalhe.revisoes && detalhe.revisoes.length > 0 && (
                  <div className="mt-5">
                    <h3 className="text-xs font-bold tracking-wide text-azul uppercase">
                      Auditoria de edições pós-envio ({detalhe.revisoes.length})
                    </h3>
                    <ol className="mt-2.5 space-y-2.5">
                      {detalhe.revisoes.map((rev) => (
                        <li
                          key={rev.id}
                          className="rounded-[12px] border border-linha bg-white px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-azul">
                              Versão v{rev.versao} · {rev.autor_nome}
                            </span>
                            <span className="text-texto/60">{formatarDataHora(rev.created_at)}</span>
                          </div>
                          <ul className="mt-2 space-y-1">
                            {rev.campos_alterados.map((c) => (
                              <li key={`${rev.id}-${c.campo}`} className="text-texto">
                                <strong>{c.rotulo}:</strong>{' '}
                                <span className="text-texto/60 line-through">{c.antes}</span> →{' '}
                                <span className="font-medium text-azul">{c.depois}</span>
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {detalhe.acessosAnexos && detalhe.acessosAnexos.length > 0 && (
                  <div className="mt-5">
                    <h3 className="text-xs font-bold tracking-wide text-azul uppercase">
                      Registro de acessos aos anexos ({detalhe.acessosAnexos.length})
                    </h3>
                    <ol className="mt-2.5 max-h-64 space-y-2 overflow-y-auto pr-1">
                      {detalhe.acessosAnexos.map((ac) => {
                        const nomeArquivo = ac.path.split('/').pop() ?? ac.path;
                        const labelAcao =
                          ac.acao === 'visualizar'
                            ? 'Visualizou'
                            : ac.acao === 'zip'
                              ? 'Baixou (.zip)'
                              : 'Baixou';
                        return (
                          <li
                            key={ac.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-linha bg-white px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-semibold text-azul">{ac.usuario_nome}</span>{' '}
                              <span className="text-texto/75">· {labelAcao}</span>{' '}
                              <span className="font-mono text-[11px] text-texto/80">
                                {nomeArquivo}
                              </span>
                            </div>
                            <span className="text-texto/60">
                              {formatarDataHora(ac.created_at)}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </div>
            </div>
          </Bloco>
          </>
        )}
          </div>

          {/* Coluna direita (sticky no desktop): resumo do que falta e potências */}
          <aside className="no-print space-y-4 xl:sticky xl:top-20">
            <div className="rounded-[16px] border border-linha bg-white p-4">
              <h2 className="text-sm font-bold text-azul">Resumo do envio</h2>
              <p className="mt-1 text-xs text-texto/70">
                Campos obrigatórios por etapa para liberar o envio ao engenheiro.
              </p>
              <ul className="mt-3 space-y-1.5 text-xs">
                {SECOES_NAVEGACAO.filter(
                  (s) => s.id !== 'secao-anexos' && s.id !== 'secao-recado',
                ).map((sec) => {
                  const faltam = progressoPorSecao[sec.id];
                  return (
                    <li key={`res-${sec.id}`}>
                      <button
                        type="button"
                        onClick={() => rolarAteCampo(sec.id)}
                        className="flex w-full cursor-pointer items-center justify-between rounded-[10px] border border-linha/80 bg-nevoa/60 px-2.5 py-2 text-left hover:border-azul"
                      >
                        <span className="font-semibold text-texto">{sec.label}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-bold ${
                            faltam === 0
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {faltam === 0 ? 'Completa' : `Faltam ${faltam}`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-linha/70 pt-3">
                <div className="rounded-[10px] bg-nevoa p-2.5">
                  <p className="text-xs text-texto/70">Módulos</p>
                  <p className="text-sm font-bold text-azul">
                    {formatarNumero(resumoPotencias.potenciaModulosKwp, 2)} kWp
                  </p>
                </div>
                <div className="rounded-[10px] bg-nevoa p-2.5">
                  <p className="text-xs text-texto/70">Inversores</p>
                  <p className="text-sm font-bold text-azul">
                    {formatarNumero(resumoPotencias.potenciaInversoresKw, 2)} kW
                  </p>
                </div>
                <div className="rounded-[10px] bg-nevoa p-2.5">
                  <p className="text-xs text-texto/70">Relação CC/CA</p>
                  <p className="text-sm font-bold text-azul">
                    {resumoPotencias.relacaoCcCa != null
                      ? formatarNumero(resumoPotencias.relacaoCcCa, 2)
                      : '—'}
                  </p>
                </div>
                <div className="rounded-[10px] bg-nevoa p-2.5">
                  <p className="text-xs text-texto/70">Baterias</p>
                  <p className="text-sm font-bold text-azul">
                    {formatarNumero(resumoPotencias.capacidadeBateriasKwh, 2)} kWh
                  </p>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Rodapé fixo com indicador discreto + ações claramente diferenciadas */}
      <div className="no-print fixed right-0 bottom-0 left-0 z-40 border-t border-linha bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="hidden sm:block">{renderIndicadorStatus()}</div>

          <div className="flex w-full justify-end gap-2 sm:w-auto">
            {projetoJaEnviado ? (
              <>
                <Botao
                  variante="secundario"
                  carregando={salvandoManual}
                  onClick={() => void handleSalvarRascunhoManual()}
                  className="flex-1 sm:flex-none"
                >
                  <Save className="h-4 w-4" />
                  Salvar revisão
                </Botao>
                <Botao
                  carregando={salvandoManual}
                  disabled={!temRevisaoNaoPublicada && anexosOffline.length === 0}
                  onClick={() => void handlePublicarRevisao()}
                  className="flex-1 sm:flex-none"
                >
                  Publicar alterações
                </Botao>
              </>
            ) : (
              <>
                <Botao
                  variante="secundario"
                  carregando={salvandoManual}
                  onClick={() => void handleSalvarRascunhoManual()}
                  className="flex-1 sm:flex-none"
                >
                  <Save className="h-4 w-4" />
                  Salvar rascunho
                </Botao>
                <Botao
                  carregando={salvandoManual}
                  onClick={() => void handleEnviarParaEngenheiro()}
                  className="flex-1 sm:flex-none"
                >
                  <Send className="h-4 w-4" />
                  Enviar para o engenheiro
                </Botao>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Modal de cadastro rápido de equipamento (protegido contra clique fora) */}
      <Modal
        aberto={modalEqAberto}
        titulo="Cadastrar novo equipamento"
        fecharAoClicarFora={false}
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

      {/* Modal de alertas amarelos antes do envio */}
      <Modal
        aberto={modalAvisosAberto}
        titulo="Confira os alertas antes de enviar"
        largura="md"
        fecharAoClicarFora={false}
        onFechar={() => setModalAvisosAberto(false)}
      >
        <div className="space-y-4 text-sm text-texto">
          <p className="text-texto/80">
            Nenhum dos itens abaixo impede o envio, mas vale revisar antes de mandar para o
            engenheiro:
          </p>
          <ul className="space-y-2 rounded-[12px] border border-sol bg-sol-claro/60 p-4 text-xs">
            {avisosEnvio.map((av, idx) => (
              <li key={`${av.categoria}-${idx}`} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-texto" />
                <span>{av.mensagem}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Botao
              variante="secundario"
              onClick={() => {
                setModalAvisosAberto(false);
                const primeiro = avisosEnvio.find((a) => a.campo)?.campo;
                if (primeiro) rolarAteCampo(primeiro);
              }}
            >
              Revisar
            </Botao>
            <Botao carregando={salvandoManual} onClick={() => void executarEnvioFinal()}>
              Enviar mesmo assim
            </Botao>
          </div>
        </div>
      </Modal>

      {/* Modal de proteção contra saída acidental (React Router blocker) */}
      <Modal
        aberto={blocker.state === 'blocked'}
        titulo="Existem alterações pendentes"
        largura="md"
        fecharAoClicarFora={false}
        onFechar={() => blocker.reset?.()}
      >
        <div className="space-y-4 text-sm text-texto">
          <p>
            {projetoJaEnviado
              ? 'Você tem uma revisão em rascunho ainda não publicada. Ela continuará salva localmente neste aparelho caso saia agora.'
              : 'Existem alterações que ainda estão sendo sincronizadas. Seus dados continuam salvos localmente, mas deseja sair desta página agora?'}
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Botao variante="secundario" onClick={() => blocker.reset?.()}>
              Continuar preenchendo
            </Botao>
            <Botao
              variante="contorno"
              onClick={() => {
                blocker.proceed?.();
              }}
            >
              Sair mesmo assim
            </Botao>
          </div>
        </div>
      </Modal>
    </LayoutAdmin>
  );
}
