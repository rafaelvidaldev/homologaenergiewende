import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  FileText,
  MessageCircle,
  Pencil,
  Printer,
  Square,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatarDocumento } from '@/domain/documento';
import {
  gerarBlocoAmbiental,
  gerarBlocoCliente,
  gerarBlocoCreditos,
  gerarBlocoEndereco,
  gerarBlocoEquipamentos,
  gerarBlocoInstalacao,
  gerarBlocoLocalizacao,
  gerarBlocoRecado,
  gerarBlocoUc,
  gerarFichaCompleta,
} from '@/domain/fichaTexto';
import {
  gerarMemorialDescritivo,
  gerarMemorialDescritivoHtml,
} from '@/domain/memorialDescritivo';
import {
  classificarItemHistorico,
  formatarCoordenada,
  formatarData,
  formatarDataHora,
  formatarNumero,
  formatarNumeroFlexivel,
  LABEL_CATEGORIA_ANEXO,
  LABEL_SITUACAO_AMBIENTAL,
  LABEL_STATUS_HOMOLOGACAO,
  LABEL_TIPO_INVERSOR,
  LABEL_TIPO_LIGACAO,
  normalizarDataIso,
} from '@/domain/formatadores';
import { converterLatLngParaUtm, formatarUtmCompleto } from '@/domain/utm';
import { CORES_DEMARCACAO } from '@/domain/geometria';
import { calcularPotencias } from '@/domain/potencias';
import { calcularSlaProjeto } from '@/domain/sla';
import {
  CATEGORIAS_ANEXO_ENGENHARIA,
  type CategoriaAnexoEngenharia,
  type ChecklistEngenheiro,
  type ProjetoItem,
  type StatusHomologacao,
  type TipoEquipamento,
} from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
import { ACCEPT_ANEXOS, obterUrlAssinada } from '@/services/anexos';
import {
  adicionarAnexoProjeto,
  atualizarChecklistEngenheiro,
  atualizarHomologacao,
  confirmarRevisoesEngenheiro,
  marcarVisto,
  montarLinkWhatsAppEnergieWende,
  obterProjetoDetalhe,
} from '@/services/projetos';
import { AnexoCard } from '@/components/ui/AnexoCard';
import { Bloco } from '@/components/ui/Bloco';
import { Botao } from '@/components/ui/Botao';
import { CampoInput, CampoSelect, CampoTextarea } from '@/components/ui/Campo';
import { EstadoVazio, SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutEngenheiro } from '@/components/ui/Layout';
import { BotaoIma, BotaoProgresso } from '@/components/ui/MicroInteracoes';
import { Modal } from '@/components/ui/Modal';
import { SeloDestaque, SeloStatus } from '@/components/ui/Selo';
import { StepperHomologacao } from '@/components/ui/StepperHomologacao';
import { useAuth } from '@/features/auth/AuthContext';
import type { ProgressoZip } from './baixarTudo';
import { CampoCopiavel, CelulaCopiavel } from './CampoCopiavel';
import {
  CAMPOS_CLIENTE,
  CAMPOS_ENDERECO,
  CAMPOS_INSTALACAO,
  CAMPOS_LOCALIZACAO,
  CAMPOS_UC,
} from './fichaConfig';
import { MiniMapaSatelite } from './MiniMapaSatelite';
import { SecaoPendencias } from '@/features/pendencias/SecaoPendencias';

const STATUS_ENGENHARIA: Exclude<StatusHomologacao, 'rascunho'>[] = [
  'enviado',
  'em_analise',
  'pendencia',
  'protocolado',
  'aprovado',
  'vistoria',
  'ligado',
  'cancelado',
];

const ITENS_CHECKLIST_ENGENHARIA: {
  chave: keyof ChecklistEngenheiro;
  label: string;
}[] = [
  { chave: 'fatura_conferida', label: 'Fatura da Celesc e nº da UC conferidos' },
  { chave: 'coordenadas_conferidas', label: 'Coordenadas geográficas / UTM conferidas no mapa' },
  { chave: 'art_emitida', label: 'ART emitida e anexada' },
  { chave: 'diagrama_unifilar_pronto', label: 'Diagrama unifilar pronto' },
  { chave: 'memorial_pronto', label: 'Memorial descritivo pronto' },
  { chave: 'protocolado_celesc', label: 'Processo protocolado no portal da Celesc' },
];

function itemChecklistMarcado(checklist: ChecklistEngenheiro, chave: keyof ChecklistEngenheiro): boolean {
  if (chave === 'diagrama_unifilar_pronto' || chave === 'memorial_pronto') {
    if (checklist[chave] !== undefined) return Boolean(checklist[chave]);
    return Boolean(checklist.diagrama_pronto);
  }
  return Boolean(checklist[chave]);
}

function BotaoCopiarBloco({ texto, rotulo = 'Copiar bloco' }: { texto: string; rotulo?: string }) {
  if (!texto) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          toast.success('Copiado');
        } catch {
          toast.error('Não foi possível copiar.');
        }
      }}
      className="no-print inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-linha bg-nevoa px-3 py-1.5 text-xs font-semibold text-azul hover:border-azul hover:bg-azul hover:text-white"
    >
      <Copy className="h-3.5 w-3.5" />
      {rotulo}
    </button>
  );
}

export function FichaProjetoPage() {
  const { id } = useParams<{ id: string }>();
  const { sessao } = useAuth();
  const queryClient = useQueryClient();

  const { data: detalhe, isLoading, isError } = useQuery({
    queryKey: queryKeys.projetos.detalhe(id ?? ''),
    queryFn: () => obterProjetoDetalhe(id!),
    enabled: Boolean(id),
  });

  // Estado do bloco Status da homologação
  const [statusNovo, setStatusNovo] = useState<Exclude<StatusHomologacao, 'rascunho'>>('em_analise');
  const [pendencia, setPendencia] = useState('');
  const [protocolo, setProtocolo] = useState('');
  const [dataProtocolo, setDataProtocolo] = useState('');
  const [comentario, setComentario] = useState('');
  const [salvandoStatus, setSalvandoStatus] = useState(false);

  // Upload da engenharia
  const [categoriaEng, setCategoriaEng] = useState<CategoriaAnexoEngenharia>('art');
  const [enviandoAnexo, setEnviandoAnexo] = useState(false);

  // Progresso do .zip, checklist e feedback de cópia rápida
  const [progressoZip, setProgressoZip] = useState<ProgressoZip | null>(null);
  const [zipConcluido, setZipConcluido] = useState(false);
  const [copiadoLoc, setCopiadoLoc] = useState<string | null>(null);
  const [confirmandoRevisao, setConfirmandoRevisao] = useState(false);
  const [checklist, setChecklist] = useState<ChecklistEngenheiro>({});
  const [salvandoChecklist, setSalvandoChecklist] = useState(false);
  const [sugerirProtocolado, setSugerirProtocolado] = useState(false);
  const [modalMemorialAberto, setModalMemorialAberto] = useState(false);
  const [responsavelMemorial, setResponsavelMemorial] = useState('');

  const vistoEnviadoRef = useRef<string | null>(null);
  const ultimaSincFormRef = useRef<string | null>(null);

  useEffect(() => {
    if (!id || !detalhe) return;
    const p = detalhe.projeto;
    const chaveSinc = `${id}:${p.updated_at}`;
    if (ultimaSincFormRef.current === chaveSinc) return;
    ultimaSincFormRef.current = chaveSinc;

    if (p.status !== 'rascunho') {
      setStatusNovo(p.status);
    }
    setPendencia(p.pendencia ?? '');
    setProtocolo(p.protocolo_celesc ?? '');
    setDataProtocolo(normalizarDataIso(p.data_protocolo));
    setChecklist(p.checklist_engenharia ?? {});
  }, [id, detalhe]);

  useEffect(() => {
    if (!id || !detalhe || !sessao) return;
    if (vistoEnviadoRef.current === id) return;
    // Admin abrindo pela visão do engenheiro não limpa o selo "Atualizado pelo engenheiro"
    // e não marca visto_engenheiro_em.
    if (sessao.perfil.papel !== 'engenheiro') {
      vistoEnviadoRef.current = id;
      return;
    }
    if (detalhe.projeto.visto_engenheiro_em) {
      vistoEnviadoRef.current = id;
      return;
    }

    vistoEnviadoRef.current = id;
    void marcarVisto(id, 'painel')
      .then((res) => {
        if (res.updated) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.projetos.lista({ status: 'todos', busca: '' }),
          });
        }
      })
      .catch(() => {
        // Silencioso: não bloqueia visualização da ficha
      });
  }, [id, detalhe, sessao, queryClient]);

  const resumoPotencias = useMemo(
    () => calcularPotencias(detalhe?.itens ?? []),
    [detalhe?.itens],
  );

  async function abrirDocumentoAssinado(path: string | null | undefined) {
    if (!path) return;
    try {
      const url = await obterUrlAssinada(path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast.error('Não foi possível abrir o documento.');
    }
  }

  async function handleCopiarTudo() {
    if (!detalhe) return;
    try {
      const texto = gerarFichaCompleta(detalhe.projeto, detalhe.itens);
      await navigator.clipboard.writeText(texto);
      toast.success('Ficha completa copiada');
    } catch {
      toast.error('Não foi possível copiar a ficha.');
    }
  }

  const memorialTexto = useMemo(() => {
    if (!detalhe) return '';
    return gerarMemorialDescritivo(detalhe.projeto, detalhe.itens, {
      responsavelTecnico:
        responsavelMemorial.trim() ||
        (sessao?.perfil.papel === 'engenheiro' ? sessao.perfil.nome : undefined),
    });
  }, [detalhe, responsavelMemorial, sessao?.perfil.nome, sessao?.perfil.papel]);

  const memorialHtml = useMemo(() => {
    if (!detalhe) return '';
    return gerarMemorialDescritivoHtml(detalhe.projeto, detalhe.itens, {
      ocultarBarraAcoes: true,
      responsavelTecnico:
        responsavelMemorial.trim() ||
        (sessao?.perfil.papel === 'engenheiro' ? sessao.perfil.nome : undefined),
    });
  }, [detalhe, responsavelMemorial, sessao?.perfil.nome, sessao?.perfil.papel]);

  async function handleCopiarMemorial() {
    if (!memorialTexto) return;
    try {
      await navigator.clipboard.writeText(memorialTexto);
      toast.success('Memorial descritivo copiado');
    } catch {
      toast.error('Não foi possível copiar o memorial descritivo.');
    }
  }

  function handleBaixarMemorialTxt() {
    if (!detalhe || !memorialTexto) return;
    const blob = new Blob([memorialTexto], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const cod = detalhe.projeto.codigo || 'Rascunho';
    a.download = `${cod}_Memorial-Descritivo.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success('Memorial descritivo (.txt) baixado.');
  }

  function handleImprimirMemorialPdf() {
    if (!detalhe) return;
    const html = gerarMemorialDescritivoHtml(detalhe.projeto, detalhe.itens, {
      responsavelTecnico:
        responsavelMemorial.trim() ||
        (sessao?.perfil.papel === 'engenheiro' ? sessao.perfil.nome : undefined),
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const janela = window.open(url, '_blank', 'noopener,noreferrer');
    if (!janela) {
      toast.error('Permita pop-ups para abrir o memorial para impressão/PDF.');
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function handleBaixarTudo() {
    if (!detalhe || progressoZip) return;
    setProgressoZip({ atual: 0, total: 1, mensagem: 'Preparando arquivos...' });
    try {
      const { baixarTudoZip } = await import('./baixarTudo');
      await baixarTudoZip(detalhe.projeto, detalhe.itens, detalhe.anexos, setProgressoZip);
      setZipConcluido(true);
      window.setTimeout(() => setZipConcluido(false), 1800);
      toast.success('Download do pacote .zip iniciado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao gerar o arquivo .zip.');
    } finally {
      setProgressoZip(null);
    }
  }

  async function handleUploadEngenharia(files: FileList | null) {
    if (!id || !files || files.length === 0) return;
    setEnviandoAnexo(true);
    try {
      const papel = sessao?.perfil.papel ?? 'engenheiro';
      for (const file of Array.from(files)) {
        await adicionarAnexoProjeto(id, categoriaEng, file, papel);
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.detalhe(id) });
      toast.success('Documento da engenharia enviado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível enviar o arquivo.');
    } finally {
      setEnviandoAnexo(false);
    }
  }

  async function handleSalvarStatus(e: FormEvent) {
    e.preventDefault();
    if (!id) return;

    if (statusNovo === 'pendencia' && !pendencia.trim()) {
      toast.error('Descreva a pendência antes de salvar.');
      return;
    }
    if (statusNovo === 'protocolado' && (!protocolo.trim() || !dataProtocolo)) {
      toast.error('Para marcar como Protocolado, informe o número e a data do protocolo.');
      return;
    }

    setSalvandoStatus(true);
    try {
      await atualizarHomologacao({
        projetoId: id,
        status: statusNovo,
        pendencia: pendencia.trim() || null,
        protocolo: protocolo.trim() || null,
        dataProtocolo: dataProtocolo || null,
        comentario: comentario.trim() || null,
      });
      setComentario('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.detalhe(id) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      toast.success('Status da homologação salvo.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar status.');
    } finally {
      setSalvandoStatus(false);
    }
  }

  if (isLoading) {
    return (
      <LayoutEngenheiro>
        <div className="space-y-4">
          <SkeletonBloco linhas={4} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SkeletonBloco />
            <SkeletonBloco />
          </div>
        </div>
      </LayoutEngenheiro>
    );
  }

  if (isError || !detalhe) {
    return (
      <LayoutEngenheiro>
        <EstadoVazio
          titulo="Ficha não encontrada"
          descricao="Este projeto não existe ou ainda está em rascunho."
          acao={
            <Link to="/painel">
              <Botao variante="secundario">Voltar para o painel</Botao>
            </Link>
          }
        />
      </LayoutEngenheiro>
    );
  }

  const { projeto, itens, anexos, historico, revisoes = [], pendencias = [] } = detalhe;
  const revisoesNaoVistas = revisoes.filter((r) => !r.visto_engenheiro);
  const anexosAdmin = anexos.filter((a) => a.enviado_por_papel === 'admin');
  const anexosEngenharia = anexos.filter((a) => a.enviado_por_papel === 'engenheiro');

  const latStr = projeto.latitude != null ? formatarCoordenada(Number(projeto.latitude)) : null;
  const lngStr = projeto.longitude != null ? formatarCoordenada(Number(projeto.longitude)) : null;
  const latLngJunto = latStr && lngStr ? `${latStr}, ${lngStr}` : null;
  const linkGoogleMaps = latStr && lngStr ? `https://maps.google.com/?q=${latStr},${lngStr}` : null;
  const utmLocal =
    projeto.latitude != null && projeto.longitude != null
      ? converterLatLngParaUtm(Number(projeto.latitude), Number(projeto.longitude))
      : null;

  async function copiarLocalizacaoRapida(chave: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiadoLoc(chave);
      toast.success('Copiado');
      window.setTimeout(() => setCopiadoLoc(null), 1500);
    } catch {
      toast.error('Não foi possível copiar.');
    }
  }

  async function handleConfirmarRevisoes() {
    if (!id) return;
    setConfirmandoRevisao(true);
    try {
      await confirmarRevisoesEngenheiro(id);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.detalhe(id) });
      toast.success('Alterações marcadas como revisadas.');
    } catch {
      toast.error('Não foi possível confirmar revisão.');
    } finally {
      setConfirmandoRevisao(false);
    }
  }

  async function handleToggleChecklist(chave: keyof ChecklistEngenheiro) {
    if (!id || salvandoChecklist) return;
    const novoValor = !itemChecklistMarcado(checklist, chave);
    const proximo: ChecklistEngenheiro = {
      ...checklist,
      [chave]: novoValor,
    };
    setChecklist(proximo);
    setSalvandoChecklist(true);
    try {
      await atualizarChecklistEngenheiro(id, proximo);
      void queryClient.invalidateQueries({ queryKey: queryKeys.projetos.detalhe(id) });
      if (chave === 'protocolado_celesc' && novoValor && statusNovo !== 'protocolado') {
        setSugerirProtocolado(true);
      }
    } catch {
      setChecklist(checklist);
      toast.error('Não foi possível salvar o checklist.');
    } finally {
      setSalvandoChecklist(false);
    }
  }

  const slaProjeto = calcularSlaProjeto(projeto);
  const linkWhatsAppEnergieWende = montarLinkWhatsAppEnergieWende(projeto);
  const checklistConcluidos = ITENS_CHECKLIST_ENGENHARIA.filter((i) =>
    itemChecklistMarcado(checklist, i.chave),
  ).length;

  function renderTabelaEquipamentos(tipo: TipoEquipamento, titulo: string) {
    const lista = itens.filter((i: ProjetoItem) => i.snapshot.tipo === tipo);
    if (lista.length === 0) return null;

    return (
      <div className="space-y-2">
        <h3 className="text-xs font-bold tracking-wide text-azul uppercase">{titulo}</h3>
        <div className="overflow-x-auto rounded-[12px] border border-linha">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-linha bg-nevoa text-xs font-semibold text-azul">
                <th className="px-3 py-2">Qtd</th>
                <th className="px-3 py-2">Marca</th>
                <th className="px-3 py-2">Modelo</th>
                <th className="px-3 py-2">Código</th>
                <th className="px-3 py-2">Potência / Especificação</th>
                <th className="px-3 py-2">Inmetro</th>
                <th className="no-print px-3 py-2">Documentos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-linha/70 bg-white">
              {lista.map((item) => {
                const s = item.snapshot;
                let spec = '';
                if (tipo === 'modulo' && s.potencia_wp != null) {
                  spec = `${formatarNumeroFlexivel(Number(s.potencia_wp))} Wp`;
                } else if (tipo === 'inversor' && s.potencia_nominal_kw != null) {
                  const partes = [`${formatarNumeroFlexivel(Number(s.potencia_nominal_kw))} kW`];
                  if (s.fases) partes.push(LABEL_TIPO_LIGACAO[s.fases]);
                  if (s.tipo_inversor) partes.push(LABEL_TIPO_INVERSOR[s.tipo_inversor]);
                  spec = partes.join(' · ');
                } else if (tipo === 'bateria' && s.capacidade_kwh != null) {
                  const partes = [`${formatarNumeroFlexivel(Number(s.capacidade_kwh))} kWh`];
                  if (s.potencia_nominal_kw != null) {
                    partes.push(`${formatarNumeroFlexivel(Number(s.potencia_nominal_kw))} kW`);
                  }
                  if (s.tecnologia) partes.push(s.tecnologia);
                  spec = partes.join(' / ');
                }

                return (
                  <tr key={item.id ?? item.equipamento_id}>
                    <td className="px-2 py-1.5">
                      <CelulaCopiavel valor={String(item.quantidade)} mono />
                    </td>
                    <td className="px-2 py-1.5">
                      <CelulaCopiavel valor={s.marca} />
                    </td>
                    <td className="px-2 py-1.5">
                      <CelulaCopiavel valor={s.modelo} />
                    </td>
                    <td className="px-2 py-1.5">
                      <CelulaCopiavel valor={s.codigo ?? ''} mono />
                    </td>
                    <td className="px-2 py-1.5">
                      <CelulaCopiavel valor={spec} />
                    </td>
                    <td className="px-2 py-1.5">
                      <CelulaCopiavel valor={s.registro_inmetro ?? ''} mono />
                    </td>
                    <td className="no-print px-3 py-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        {s.datasheet_path ? (
                          <button
                            type="button"
                            onClick={() => void abrirDocumentoAssinado(s.datasheet_path)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-azul/30 bg-azul/5 px-2.5 py-1 text-xs font-semibold text-azul hover:bg-azul/10"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Datasheet
                          </button>
                        ) : null}
                        {s.certificado_inmetro_path ? (
                          <button
                            type="button"
                            onClick={() => void abrirDocumentoAssinado(s.certificado_inmetro_path)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-azul/30 bg-azul/5 px-2.5 py-1 text-xs font-semibold text-azul hover:bg-azul/10"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Certificado Inmetro
                          </button>
                        ) : null}
                        {!s.datasheet_path && !s.certificado_inmetro_path && (
                          <span className="text-xs text-texto/45">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <LayoutEngenheiro>
      <div className="space-y-6">
        {/* Cabeçalho institucional exclusivo de impressão A4 */}
        <div className="hidden border-b-2 border-azul pb-4 print:flex print:items-center print:justify-between">
          <div className="flex items-center gap-4">
            <img
              src="/logo-energiewende.png"
              alt="EnergieWende"
              className="h-9 w-auto"
            />
            <div className="border-l border-linha pl-4">
              <p className="text-base font-bold text-azul">
                Ficha Técnica de Homologação — {projeto.codigo}
              </p>
              <p className="text-xs text-texto/80">
                {projeto.nome} · {projeto.cidade}/{projeto.uf} · Status:{' '}
                <strong>{LABEL_STATUS_HOMOLOGACAO[projeto.status]}</strong>
                {projeto.versao && projeto.versao > 1 ? ` · Versão v${projeto.versao}` : ''}
              </p>
            </div>
          </div>
          <div className="text-right text-[11px] text-texto/75">
            <p>Impresso em {formatarData(new Date())}</p>
            {projeto.enviado_em && <p>Enviado em {formatarData(projeto.enviado_em)}</p>}
          </div>
        </div>

        {/* Topo interativo */}
        <div className="no-print flex flex-col gap-4 border-b border-linha pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <Link
              to="/painel"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-azul hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar para a lista
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-sm font-bold text-azul">{projeto.codigo}</span>
              <h1 className="text-2xl font-bold text-texto">{projeto.nome}</h1>
              <SeloStatus status={projeto.status} />
              {projeto.editado_apos_envio && (
                <SeloDestaque
                  texto={`Editado após o envio (v${projeto.versao ?? 1})`}
                  variante="novo"
                />
              )}
              {slaProjeto && (
                <SeloDestaque
                  texto={slaProjeto.texto}
                  variante={
                    slaProjeto.nivel === 'critico' || slaProjeto.nivel === 'atencao'
                      ? 'novo'
                      : 'neutro'
                  }
                />
              )}
            </div>
            <p className="text-sm text-texto/75">
              {projeto.cidade}/{projeto.uf}
              {projeto.enviado_em ? ` · Enviado em ${formatarData(projeto.enviado_em)}` : ''}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {sessao?.perfil.papel === 'admin' && (
              <Link to={`/admin/projetos/${projeto.id}`}>
                <Botao variante="secundario">
                  <Pencil className="h-4 w-4" />
                  Editar projeto
                </Botao>
              </Link>
            )}
            <BotaoIma>
              <Botao onClick={() => void handleCopiarTudo()}>
                <Copy className="h-4 w-4" />
                Copiar tudo
              </Botao>
            </BotaoIma>
            <BotaoProgresso
              label="Baixar tudo (.zip)"
              labelProgresso="Gerando .zip..."
              labelConcluido="Pacote baixado"
              emProgresso={Boolean(progressoZip)}
              progresso={
                progressoZip
                  ? Math.round((progressoZip.atual / Math.max(1, progressoZip.total)) * 100)
                  : undefined
              }
              concluido={zipConcluido}
              icone={<Download className="h-4 w-4" />}
              onClick={() => void handleBaixarTudo()}
            />
            <Botao variante="secundario" onClick={() => setModalMemorialAberto(true)}>
              <FileText className="h-4 w-4" />
              Memorial descritivo
            </Botao>
            <Botao variante="secundario" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Imprimir / PDF
            </Botao>
          </div>
        </div>

        {progressoZip && (
          <div className="no-print rounded-[12px] border border-azul/30 bg-nevoa p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-azul">
              <span>{progressoZip.mensagem}</span>
              <span>
                {progressoZip.atual} / {progressoZip.total}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-linha/60">
              <div
                className="h-full bg-azul transition-all"
                style={{
                  width: `${Math.round((progressoZip.atual / Math.max(1, progressoZip.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Passo a passo visual da homologação */}
        <div className="no-print">
          <StepperHomologacao
            status={projeto.status}
            statusAnteriorPendencia={projeto.status_antes_pendencia}
            historico={detalhe.historico}
            enviadoEm={projeto.enviado_em}
            etapaInicioEm={projeto.etapa_inicio_em}
            etapaResponsavel={projeto.etapa_responsavel}
            pendenciasAbertas={
              (detalhe.pendencias ?? []).filter(
                (p) => p.situacao === 'aberta' || p.situacao === 'respondida',
              ).length
            }
          />
        </div>

        {/* Notificação de alterações pós-envio para o engenheiro */}
        {revisoesNaoVistas.length > 0 && (
          <div
            role="alert"
            className="no-print space-y-3 rounded-[16px] border border-sol bg-sol-claro p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-texto" />
                <div>
                  <h2 className="text-sm font-bold text-texto">
                    Este projeto foi editado após o envio ({revisoesNaoVistas.length}{' '}
                    {revisoesNaoVistas.length === 1 ? 'revisão nova' : 'revisões novas'})
                  </h2>
                  <p className="mt-0.5 text-xs text-texto/80">
                    Confira abaixo exatamente o que foi modificado antes de prosseguir com a
                    análise ou protocolo na Celesc.
                  </p>
                </div>
              </div>
              <Botao
                tamanho="sm"
                carregando={confirmandoRevisao}
                onClick={() => void handleConfirmarRevisoes()}
              >
                Marcar alterações como revisadas
              </Botao>
            </div>

            <div className="space-y-2">
              {revisoesNaoVistas.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-[12px] border border-linha bg-white p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-azul">
                      Versão v{rev.versao} · Alterado por {rev.autor_nome}
                    </strong>
                    <span className="text-texto/60">{formatarDataHora(rev.created_at)}</span>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {rev.campos_alterados.map((c) => (
                      <li key={`${rev.id}-${c.campo}`} className="text-texto">
                        <strong>{c.rotulo}:</strong>{' '}
                        <span className="text-texto/60 line-through">{c.antes}</span> →{' '}
                        <span className="font-semibold text-azul">{c.depois}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Grade bento 2 colunas no desktop, 1 no celular */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <SecaoPendencias projeto={projeto} pendencias={pendencias} anexos={anexos} />

          {/* 1. Cliente */}
          <Bloco
            titulo="1. Cliente"
            acao={<BotaoCopiarBloco texto={gerarBlocoCliente(projeto)} />}
          >
            <div>
              {CAMPOS_CLIENTE.filter((c) => !c.visivel || c.visivel(projeto)).map((campo) => (
                <CampoCopiavel
                  key={campo.chave}
                  rotulo={campo.rotulo(projeto)}
                  valor={campo.valor(projeto)}
                  valorSomenteNumeros={campo.valorSomenteNumeros?.(projeto)}
                />
              ))}
            </div>
          </Bloco>

          {/* 2. Unidade consumidora e padrão */}
          <Bloco
            titulo="2. Unidade consumidora e padrão"
            acao={<BotaoCopiarBloco texto={gerarBlocoUc(projeto)} />}
          >
            <div>
              {CAMPOS_UC.filter((c) => !c.visivel || c.visivel(projeto)).map((campo) => (
                <CampoCopiavel
                  key={campo.chave}
                  rotulo={campo.rotulo(projeto)}
                  valor={campo.valor(projeto)}
                  valorSomenteNumeros={campo.valorSomenteNumeros?.(projeto)}
                />
              ))}
            </div>
          </Bloco>

          {/* 3. Endereço */}
          <Bloco
            titulo="3. Endereço"
            acao={<BotaoCopiarBloco texto={gerarBlocoEndereco(projeto)} />}
          >
            <div>
              {CAMPOS_ENDERECO.filter((c) => !c.visivel || c.visivel(projeto)).map((campo) => (
                <CampoCopiavel
                  key={campo.chave}
                  rotulo={campo.rotulo(projeto)}
                  valor={campo.valor(projeto)}
                  valorSomenteNumeros={campo.valorSomenteNumeros?.(projeto)}
                />
              ))}
            </div>
          </Bloco>

          {/* 4. Localização */}
          <Bloco
            titulo="4. Localização"
            acao={<BotaoCopiarBloco texto={gerarBlocoLocalizacao(projeto)} />}
          >
            <div>
              {CAMPOS_LOCALIZACAO.filter((c) => !c.visivel || c.visivel(projeto)).map((campo) => (
                <CampoCopiavel
                  key={campo.chave}
                  rotulo={campo.rotulo(projeto)}
                  valor={campo.valor(projeto)}
                  valorSomenteNumeros={campo.valorSomenteNumeros?.(projeto)}
                />
              ))}

              {latLngJunto && linkGoogleMaps && utmLocal && (
                <div className="no-print mt-3 flex flex-wrap gap-2">
                  <Botao
                    variante="secundario"
                    tamanho="sm"
                    onClick={() => void copiarLocalizacaoRapida('maps', linkGoogleMaps)}
                  >
                    {copiadoLoc === 'maps' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copiar link Google Maps
                  </Botao>

                  <Botao
                    variante="secundario"
                    tamanho="sm"
                    onClick={() => void copiarLocalizacaoRapida('latlng', latLngJunto)}
                  >
                    {copiadoLoc === 'latlng' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copiar lat, long
                  </Botao>

                  <Botao
                    variante="secundario"
                    tamanho="sm"
                    onClick={() =>
                      void copiarLocalizacaoRapida('utm', formatarUtmCompleto(utmLocal))
                    }
                  >
                    {copiadoLoc === 'utm' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copiar UTM
                  </Botao>

                  <a
                    href={linkGoogleMaps}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[12px] border border-azul px-3 py-1.5 text-xs font-semibold text-azul hover:bg-nevoa"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Abrir no Google Maps
                  </a>
                </div>
              )}

              {projeto.latitude != null && projeto.longitude != null && (
                <MiniMapaSatelite
                  latitude={Number(projeto.latitude)}
                  longitude={Number(projeto.longitude)}
                  demarcacoes={projeto.demarcacoes ?? []}
                />
              )}

              {/* Resumo de demarcações exclusivo para impressão A4 */}
              {projeto.demarcacoes && projeto.demarcacoes.length > 0 && (
                <div className="mt-3 hidden rounded-[10px] border border-linha p-3 text-xs print:block">
                  <p className="font-bold text-azul">
                    Demarcações registradas no mapa ({projeto.demarcacoes.length})
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {projeto.demarcacoes.map((d) => (
                      <li key={d.id}>
                        <strong>{d.rotulo}</strong> ({CORES_DEMARCACAO[d.categoria].label})
                        {d.areaM2 != null ? ` — Área: ${formatarNumero(d.areaM2, 2)} m²` : ''}
                        {d.distanciaM != null
                          ? ` — Distância: ${formatarNumero(d.distanciaM, 2)} m`
                          : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Bloco>

          {/* 5. Instalação e documentação ambiental */}
          <Bloco
            titulo="5. Instalação"
            acao={<BotaoCopiarBloco texto={gerarBlocoInstalacao(projeto)} />}
            className="lg:col-span-2"
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                {CAMPOS_INSTALACAO.filter((c) => !c.visivel || c.visivel(projeto)).map((campo) => (
                  <CampoCopiavel
                    key={campo.chave}
                    rotulo={campo.rotulo(projeto)}
                    valor={campo.valor(projeto)}
                  />
                ))}
              </div>

              {projeto.tipo_instalacao === 'solo' && (
                <div className="rounded-[12px] border border-sol bg-sol-claro/45 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold tracking-wide text-azul uppercase">
                      Documentação ambiental — Instalação em solo
                    </h3>
                    <BotaoCopiarBloco texto={gerarBlocoAmbiental(projeto)} />
                  </div>
                  <p className="mt-1 text-xs text-texto/80">
                    Instalação em solo: avaliar necessidade de licenciamento ambiental ou declaração
                    de dispensa conforme características do projeto e legislação aplicável.
                  </p>
                  <div className="mt-3 space-y-1 text-sm">
                    <p>
                      <strong>Situação:</strong>{' '}
                      {projeto.situacao_ambiental
                        ? LABEL_SITUACAO_AMBIENTAL[projeto.situacao_ambiental]
                        : 'Ainda não avaliada'}
                    </p>
                    {projeto.observacoes_ambiental && (
                      <p className="whitespace-pre-line text-xs text-texto">
                        <strong>Observações:</strong> {projeto.observacoes_ambiental}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </Bloco>

          {/* Distribuição de créditos de energia (exibida apenas quando cadastrada) */}
          {projeto.beneficiarias && projeto.beneficiarias.length > 0 && (
            <Bloco
              titulo={`Distribuição de créditos de energia (${projeto.beneficiarias.length})`}
              acao={<BotaoCopiarBloco texto={gerarBlocoCreditos(projeto)} />}
              className="lg:col-span-2"
            >
              <div className="overflow-x-auto rounded-[12px] border border-linha">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-linha bg-nevoa text-xs font-semibold text-azul">
                      <th className="px-3 py-2">UC</th>
                      <th className="px-3 py-2">Titular</th>
                      <th className="px-3 py-2">CPF / CNPJ</th>
                      <th className="px-3 py-2">Distribuidora</th>
                      <th className="px-3 py-2">Percentual</th>
                      <th className="px-3 py-2">Endereço / Obs.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-linha/70 bg-white">
                    {projeto.beneficiarias.map((b) => (
                      <tr key={b.id}>
                        <td className="px-2 py-1.5">
                          <CelulaCopiavel valor={b.numero_uc} mono />
                        </td>
                        <td className="px-2 py-1.5">
                          <CelulaCopiavel valor={b.titular} />
                        </td>
                        <td className="px-2 py-1.5">
                          <CelulaCopiavel
                            valor={b.documento ? formatarDocumento(b.documento) : ''}
                            mono
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <CelulaCopiavel valor={b.distribuidora} />
                        </td>
                        <td className="px-2 py-1.5">
                          <CelulaCopiavel
                            valor={`${formatarNumeroFlexivel(Number(b.percentual) || 0)}%`}
                            mono
                          />
                        </td>
                        <td className="px-2 py-1.5 text-xs text-texto/80">
                          {[b.endereco, b.observacoes].filter((v) => v?.trim()).join(' · ') || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Bloco>
          )}

          {/* 6. Equipamentos */}
          <Bloco
            titulo="6. Equipamentos"
            subtitulo="Clique em qualquer célula da tabela para copiar."
            acao={<BotaoCopiarBloco texto={gerarBlocoEquipamentos(itens)} />}
            className="lg:col-span-2"
          >
            <div className="space-y-5">
              {renderTabelaEquipamentos('modulo', 'Módulos')}
              {renderTabelaEquipamentos('inversor', 'Inversores')}
              {renderTabelaEquipamentos('bateria', 'Baterias')}

              {/* Resumo calculado */}
              <div className="grid grid-cols-2 gap-3 rounded-[12px] border border-linha bg-nevoa p-4 sm:grid-cols-3 lg:grid-cols-5">
                <div>
                  <p className="text-xl font-bold text-azul">
                    {formatarNumero(resumoPotencias.potenciaModulosKwp, 2)} kWp
                  </p>
                  <p className="text-xs text-texto/70">Potência dos módulos</p>
                </div>

                <div>
                  <p className="text-xl font-bold text-azul">
                    {formatarNumero(resumoPotencias.potenciaInversoresKw, 2)} kW
                  </p>
                  <p className="text-xs text-texto/70">Potência dos inversores</p>
                </div>

                <div>
                  <p className="text-xl font-bold text-azul">
                    {resumoPotencias.relacaoCcCa != null
                      ? formatarNumero(resumoPotencias.relacaoCcCa, 2)
                      : '—'}
                  </p>
                  <p className="text-xs text-texto/70">Relação CC/CA</p>
                </div>

                {resumoPotencias.capacidadeBateriasKwh > 0 && (
                  <div>
                    <p className="text-xl font-bold text-azul">
                      {formatarNumero(resumoPotencias.capacidadeBateriasKwh, 2)} kWh
                    </p>
                    <p className="text-xs text-texto/70">
                      Baterias
                      {resumoPotencias.potenciaBateriasKw > 0
                        ? ` (${formatarNumero(resumoPotencias.potenciaBateriasKw, 2)} kW)`
                        : ''}
                    </p>
                  </div>
                )}

                {resumoPotencias.potenciaReferenciaKw != null && (
                  <div>
                    <p className="text-xl font-bold text-azul">
                      {formatarNumero(resumoPotencias.potenciaReferenciaKw, 2)} kW
                    </p>
                    <p className="text-xs text-texto/70">{resumoPotencias.rotuloReferencia}</p>
                  </div>
                )}
              </div>
            </div>
          </Bloco>

          {/* 7. Anexos */}
          <Bloco titulo="7. Anexos" className="lg:col-span-2">
            <div className="space-y-6">
              <div>
                <h3 className="mb-3 text-xs font-bold tracking-wide text-azul uppercase">
                  Enviados pela EnergieWende ({anexosAdmin.length})
                </h3>
                {anexosAdmin.length === 0 ? (
                  <p className="text-sm text-texto/65">Nenhum anexo enviado pela EnergieWende.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {anexosAdmin.map((a) => (
                      <AnexoCard key={a.id} anexo={a} />
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-linha pt-5">
                <h3 className="mb-3 text-xs font-bold tracking-wide text-azul uppercase">
                  Da engenharia ({anexosEngenharia.length})
                </h3>

                {anexosEngenharia.length > 0 && (
                  <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {anexosEngenharia.map((a) => (
                      <AnexoCard key={a.id} anexo={a} />
                    ))}
                  </div>
                )}

                <div className="no-print grid grid-cols-1 gap-3 rounded-[12px] border border-linha bg-nevoa p-4 sm:grid-cols-3">
                  <CampoSelect
                    id="categoria-engenharia"
                    label="Tipo de documento da engenharia"
                    value={categoriaEng}
                    onChange={(e) => setCategoriaEng(e.target.value as CategoriaAnexoEngenharia)}
                  >
                    {CATEGORIAS_ANEXO_ENGENHARIA.map((cat) => (
                      <option key={cat} value={cat}>
                        {LABEL_CATEGORIA_ANEXO[cat]}
                      </option>
                    ))}
                  </CampoSelect>

                  <div className="flex items-end sm:col-span-2">
                    <label
                      htmlFor="upload-engenharia"
                      className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-[12px] border border-dashed border-azul bg-white px-4 text-sm font-semibold text-azul hover:bg-nevoa/60"
                    >
                      <Upload className="h-4 w-4" />
                      {enviandoAnexo ? 'Enviando documento...' : 'Enviar documento da engenharia'}
                    </label>
                    <input
                      id="upload-engenharia"
                      type="file"
                      multiple
                      accept={ACCEPT_ANEXOS}
                      className="sr-only"
                      disabled={enviandoAnexo}
                      onChange={(e) => {
                        void handleUploadEngenharia(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </Bloco>

          {/* 8. Recado da EnergieWende */}
          <Bloco
            titulo="8. Recado da EnergieWende"
            acao={<BotaoCopiarBloco texto={gerarBlocoRecado(projeto)} />}
            className="lg:col-span-2"
          >
            {projeto.observacoes?.trim() ? (
              <p className="whitespace-pre-line text-sm leading-relaxed text-texto">
                {projeto.observacoes}
              </p>
            ) : (
              <p className="text-sm text-texto/60">Nenhum recado registrado.</p>
            )}
          </Bloco>

          {/* Checklist de conferência da engenharia */}
          <Bloco
            titulo="Checklist de conferência da engenharia"
            subtitulo={`${checklistConcluidos} de ${ITENS_CHECKLIST_ENGENHARIA.length} itens concluídos`}
            className="no-print lg:col-span-2"
          >
            <div className="space-y-3">
              <div className="h-2 w-full overflow-hidden rounded-full bg-nevoa">
                <div
                  className="h-full bg-azul transition-[width] duration-250 ease-out"
                  style={{
                    width: `${Math.round(
                      (checklistConcluidos / ITENS_CHECKLIST_ENGENHARIA.length) * 100,
                    )}%`,
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {ITENS_CHECKLIST_ENGENHARIA.map((item) => {
                  const marcado = itemChecklistMarcado(checklist, item.chave);
                  return (
                    <button
                      key={item.chave}
                      type="button"
                      disabled={salvandoChecklist}
                      onClick={() => void handleToggleChecklist(item.chave)}
                      className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[12px] border px-3.5 py-2 text-left text-xs font-semibold transition-colors ${
                        marcado
                          ? 'border-azul/30 bg-azul/5 text-azul'
                          : 'border-[var(--color-borda-sutil)] bg-white text-texto hover:bg-nevoa'
                      }`}
                    >
                      {marcado ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-azul" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-texto/45" />
                      )}
                      <span className={marcado ? 'line-through opacity-80' : ''}>
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Bloco>

          {/* 9. Status da homologação */}
          <Bloco
            titulo="9. Status da homologação"
            fundo="nevoa"
            className="lg:col-span-2"
          >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <form onSubmit={handleSalvarStatus} className="no-print space-y-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-texto/70">Status atual:</span>
                  <SeloStatus status={projeto.status} />
                </div>

                <CampoSelect
                  id="status-homologacao-eng"
                  label="Novo status"
                  dica="Atualize a etapa atual da homologação na Celesc."
                  value={statusNovo}
                  onChange={(e) =>
                    setStatusNovo(e.target.value as Exclude<StatusHomologacao, 'rascunho'>)
                  }
                >
                  {STATUS_ENGENHARIA.map((st) => (
                    <option key={st} value={st}>
                      {LABEL_STATUS_HOMOLOGACAO[st]}
                    </option>
                  ))}
                </CampoSelect>

                {statusNovo === 'pendencia' && (
                  <CampoTextarea
                    id="pendencia-eng"
                    label="Descrição da pendência"
                    obrigatorio
                    dica="Informe exatamente o que a EnergieWende precisa corrigir ou enviar."
                    value={pendencia}
                    onChange={(e) => setPendencia(e.target.value)}
                    placeholder="Explique o que falta ou precisa ser corrigido pela EnergieWende."
                  />
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <CampoInput
                    id="protocolo-celesc"
                    label="Nº do protocolo Celesc"
                    obrigatorio={statusNovo === 'protocolado'}
                    dica="Protocolo/PEP gerado no portal da distribuidora."
                    value={protocolo}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProtocolo(val);
                      if (val.trim().length > 0 && statusNovo !== 'protocolado') {
                        setSugerirProtocolado(true);
                      }
                    }}
                    placeholder="Opcional (obrigatório se Protocolado)"
                  />
                  <CampoInput
                    id="data-protocolo"
                    label="Data do protocolo"
                    obrigatorio={statusNovo === 'protocolado'}
                    dica="Data em que o pedido foi protocolado."
                    type="date"
                    value={dataProtocolo}
                    onChange={(e) => setDataProtocolo(e.target.value)}
                  />
                </div>

                {sugerirProtocolado && statusNovo !== 'protocolado' && (
                  <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-sol bg-sol-claro/70 px-3.5 py-2.5 text-xs text-texto"
                  >
                    <span>
                      Deseja alterar o status para <strong>Protocolado</strong>?
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Botao
                        variante="fantasma"
                        tamanho="sm"
                        onClick={() => setSugerirProtocolado(false)}
                      >
                        Agora não
                      </Botao>
                      <Botao
                        tamanho="sm"
                        onClick={() => {
                          setStatusNovo('protocolado');
                          setSugerirProtocolado(false);
                        }}
                      >
                        Mudar para Protocolado
                      </Botao>
                    </div>
                  </div>
                )}

                <CampoTextarea
                  id="comentario-eng"
                  label="Comentário para o histórico"
                  dica="Registrado na linha do tempo e visível para a EnergieWende."
                  value={comentario}
                  onChange={(e) => setComentario(e.target.value)}
                  placeholder="Observação opcional sobre o andamento..."
                />

                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                  <Botao type="submit" carregando={salvandoStatus}>
                    Salvar status
                  </Botao>
                  <a
                    href={linkWhatsAppEnergieWende}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-[12px] border border-azul bg-white px-4 py-2 text-sm font-semibold text-azul hover:bg-nevoa"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Avisar EnergieWende no WhatsApp
                  </a>
                </div>
              </form>

              <div>
                <h3 className="text-xs font-bold tracking-wide text-azul uppercase">
                  Linha do tempo do histórico
                </h3>
                {historico.length === 0 ? (
                  <p className="mt-2 text-sm text-texto/65">Sem movimentações registradas.</p>
                ) : (
                  <ol className="mt-3 space-y-2.5">
                    {historico.map((h) => {
                      const info = classificarItemHistorico(h);
                      return (
                        <li
                          key={h.id}
                          className="rounded-[12px] border border-linha bg-white px-4 py-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                              <span className="rounded-full border border-linha bg-nevoa px-2 py-0.5 text-[10px] font-bold text-azul">
                                {info.tipo}
                              </span>
                              <span className="font-bold text-azul">{info.titulo}</span>
                            </div>
                            <span className="text-texto/60">
                              {formatarDataHora(h.created_at)} ·{' '}
                              {h.autor_nome ||
                                (h.autor_papel === 'engenheiro' ? 'Engenheiro' : 'EnergieWende')}
                            </span>
                          </div>
                          {h.comentario && (
                            <p className="mt-1.5 text-sm text-texto">{h.comentario}</p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </div>
          </Bloco>
        </div>
        {/* Rodapé institucional exclusivo de impressão A4 */}
        <footer className="mt-6 hidden border-t border-linha pt-3 text-center text-[10px] text-texto/75 print:block">
          <p>
            <strong>EnergieWende — Eletrovan Ltda.</strong> · Videira/SC · (49) 3566-2831 · Dados
            pessoais de uso exclusivo para homologação na Celesc.
          </p>
          <p className="mt-0.5">
            Homologa EnergieWende · Desenvolvido por ApexCode (www.apexcode.dev.br)
          </p>
        </footer>
      </div>

      <Modal
        aberto={modalMemorialAberto}
        titulo="Memorial descritivo automático"
        largura="xl"
        fecharAoClicarFora
        onFechar={() => setModalMemorialAberto(false)}
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <CampoInput
              id="responsavel-memorial"
              label="Responsável técnico (opcional)"
              placeholder={
                sessao?.perfil.papel === 'engenheiro'
                  ? sessao.perfil.nome
                  : 'Nome do engenheiro responsável'
              }
              value={responsavelMemorial}
              onChange={(e) => setResponsavelMemorial(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Botao type="button" variante="secundario" onClick={() => void handleCopiarMemorial()}>
                <Copy className="h-4 w-4" />
                Copiar texto
              </Botao>
              <Botao type="button" variante="secundario" onClick={handleBaixarMemorialTxt}>
                <Download className="h-4 w-4" />
                Baixar .txt
              </Botao>
              <Botao
                type="button"
                className="col-span-2 sm:col-span-1"
                onClick={handleImprimirMemorialPdf}
              >
                <Printer className="h-4 w-4" />
                Imprimir / PDF
              </Botao>
            </div>
          </div>

          <iframe
            title="Pré-visualização do Memorial Descritivo"
            srcDoc={memorialHtml}
            className="h-[55dvh] w-full rounded-[12px] border border-linha bg-white sm:h-[62vh]"
          />
        </div>
      </Modal>
    </LayoutEngenheiro>
  );
}
