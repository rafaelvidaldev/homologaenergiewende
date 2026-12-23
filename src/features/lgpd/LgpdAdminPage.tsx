import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Download,
  FileText,
  Shield,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatarData, formatarDataHora, LABEL_STATUS_HOMOLOGACAO } from '@/domain/formatadores';
import { protegerCelulaPlanilha } from '@/domain/seguranca';
import type { StatusHomologacao } from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
import {
  atualizarPedidoTitular,
  criarPedidoTitular,
  descartarProjetoLgpd,
  exportarDadosTitular,
  marcarNaoDescartarProjeto,
  obterPainelLgpd,
  registrarIncidenteLgpd,
  salvarConfigGuarda,
  salvarDocumentoLegal,
  type CandidatoDescarte,
  type ConfigGuardaLgpd,
  type PedidoTitularLgpd,
} from '@/services/lgpd';
import { listarProjetosAdmin } from '@/services/projetos';
import { Bloco } from '@/components/ui/Bloco';
import { Botao } from '@/components/ui/Botao';
import { CampoInput, CampoSelect, CampoTextarea } from '@/components/ui/Campo';
import { SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutAdmin } from '@/components/ui/Layout';
import { AbasDeslizantes } from '@/components/ui/MicroInteracoes';
import { Modal } from '@/components/ui/Modal';
import { SeloDestaque } from '@/components/ui/Selo';

type AbaLgpd = 'textos' | 'guarda' | 'descarte' | 'pedidos' | 'incidentes';

export function LgpdAdminPage() {
  const queryClient = useQueryClient();
  const [aba, setAba] = useState<AbaLgpd>('textos');

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.lgpd.painel(),
    queryFn: obterPainelLgpd,
  });

  const { data: projetos = [] } = useQuery({
    queryKey: queryKeys.projetos.lista({ status: 'todos', busca: '' }),
    queryFn: () => listarProjetosAdmin(),
  });

  // Textos legais
  const [avisoTexto, setAvisoTexto] = useState('');
  const [avisoPub, setAvisoPub] = useState(false);
  const [termoTexto, setTermoTexto] = useState('');
  const [termoPub, setTermoPub] = useState(false);

  // Guarda
  const [guarda, setGuarda] = useState<ConfigGuardaLgpd>({
    dias_documentos_cliente: null,
    dias_dados_projeto: null,
    dias_rascunhos: null,
    dias_registros_acesso: null,
    dias_acesso_engenheiro_pos_conclusao: null,
    descarte_habilitado: false,
  });

  // Modal de descarte
  const [descarteAlvo, setDescarteAlvo] = useState<CandidatoDescarte | null>(null);
  const [descarteCodigo, setDescarteCodigo] = useState('');
  const [descarteMotivo, setDescarteMotivo] = useState('');
  const [removerTextoLivre, setRemoverTextoLivre] = useState(true);
  const [removerDocsEng, setRemoverDocsEng] = useState(false);

  // Novo pedido do titular
  const [pedidoProjId, setPedidoProjId] = useState('');
  const [pedidoTipo, setPedidoTipo] = useState<PedidoTitularLgpd['tipo']>('acesso');
  const [pedidoPrazo, setPedidoPrazo] = useState('');
  const [pedidoObs, setPedidoObs] = useState('');

  // Novo incidente
  const [incOQue, setIncOQue] = useState('');
  const [incQuando, setIncQuando] = useState('');
  const [incDados, setIncDados] = useState('');
  const [incPessoas, setIncPessoas] = useState('');
  const [incMedidas, setIncMedidas] = useState('');
  const [incComunicacao, setIncComunicacao] = useState('');

  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!data) return;
    const aviso = data.documentos.find((d) => d.tipo === 'aviso_privacidade');
    const termo = data.documentos.find((d) => d.tipo === 'termo_uso_dados');
    if (aviso) {
      setAvisoTexto(aviso.conteudo);
      setAvisoPub(aviso.publicado);
    }
    if (termo) {
      setTermoTexto(termo.conteudo);
      setTermoPub(termo.publicado);
    }
    if (data.guarda) {
      setGuarda(data.guarda);
    }
  }, [data]);

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: queryKeys.lgpd.all });
  }

  async function handleSalvarDoc(
    tipo: 'aviso_privacidade' | 'termo_uso_dados',
    conteudo: string,
    publicar: boolean,
    novaVersao: boolean,
  ) {
    if (publicar && !conteudo.trim()) {
      toast.error('Preencha o texto jurídico antes de publicar.');
      return;
    }
    setSalvando(true);
    try {
      await salvarDocumentoLegal({ tipo, conteudo, publicar, novaVersao });
      await refresh();
      toast.success('Documento salvo.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar documento.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleSalvarGuarda(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      await salvarConfigGuarda(guarda);
      await refresh();
      toast.success('Configuração de guarda salva.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar guarda.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleConfirmarDescarte(e: FormEvent) {
    e.preventDefault();
    if (!descarteAlvo) return;
    setSalvando(true);
    try {
      await descartarProjetoLgpd({
        projetoId: descarteAlvo.id,
        codigoConfirmacao: descarteCodigo.trim(),
        motivo: descarteMotivo.trim(),
        removerTextoLivre,
        removerDocsEngenharia: removerDocsEng,
      });
      setDescarteAlvo(null);
      setDescarteCodigo('');
      setDescarteMotivo('');
      await refresh();
      await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
      toast.success('Descarte e anonimização concluídos.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao descartar projeto.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleExportarTitular(projetoId: string, formato: 'json' | 'csv') {
    try {
      const dados = await exportarDadosTitular(projetoId);
      const nomeArq = `dados-titular-${new Date().toISOString().slice(0, 10)}.${formato}`;
      let conteudo = '';
      let mime = 'application/json';

      if (formato === 'json') {
        conteudo = JSON.stringify(dados, null, 2);
      } else {
        mime = 'text/csv;charset=utf-8';
        const titular = (dados.titular ?? {}) as Record<string, unknown>;
        const linhas = Object.entries(titular).map(([k, v]) => {
          const campoSeguro = protegerCelulaPlanilha(k).replace(/"/g, '""');
          const valorSeguro = protegerCelulaPlanilha(v == null ? '' : String(v)).replace(/"/g, '""');
          return `"${campoSeguro}","${valorSeguro}"`;
        });
        conteudo = ['"campo","valor"', ...linhas].join('\n');
      }

      const blob = new Blob([conteudo], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nomeArq;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast.info('Confirme a identidade do titular antes de entregar o arquivo.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao exportar dados.');
    }
  }

  return (
    <LayoutAdmin>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-azul">
              <Shield className="h-6 w-6" />
              Governança de Dados e Privacidade
            </h1>
            <p className="mt-1 text-sm text-texto/75">
              Ferramentas para textos legais, prazos de guarda, descarte seguro, pedidos de titulares
              e registro de incidentes.
            </p>
          </div>
        </div>

        <AbasDeslizantes
          opcoes={[
            { valor: 'textos' as AbaLgpd, label: 'Textos legais' },
            { valor: 'guarda' as AbaLgpd, label: 'Guarda e acesso' },
            { valor: 'descarte' as AbaLgpd, label: 'Revisão e descarte' },
            { valor: 'pedidos' as AbaLgpd, label: 'Pedidos do titular' },
            { valor: 'incidentes' as AbaLgpd, label: 'Incidentes' },
          ]}
          valor={aba}
          onChange={setAba}
          ariaLabel="Seções de governança"
        />

        {isLoading ? (
          <SkeletonBloco linhas={5} />
        ) : (
          <>
            {aba === 'textos' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Bloco
                  titulo="Aviso de privacidade (/privacidade)"
                  subtitulo="Público apenas quando publicado. Inclua controlador, dados, finalidade, compartilhamento (engenheiro, Celesc, hospedagem), prazos, direitos e canal de contato."
                >
                  <div className="space-y-3">
                    {!avisoTexto.trim() && (
                      <p className="rounded-[10px] border border-sol bg-sol-claro/60 px-3 py-2 text-xs text-texto">
                        Marcador pendente: cole o texto jurídico antes de publicar.
                      </p>
                    )}
                    <CampoTextarea
                      id="aviso-privacidade-txt"
                      label="Texto do aviso de privacidade"
                      rows={10}
                      value={avisoTexto}
                      onChange={(e) => setAvisoTexto(e.target.value)}
                      placeholder="Controlador: EnergieWende (Eletrovan Ltda.)..."
                    />
                    <label className="flex items-center gap-2 text-xs font-semibold text-texto">
                      <input
                        type="checkbox"
                        checked={avisoPub}
                        onChange={(e) => setAvisoPub(e.target.checked)}
                        className="h-4 w-4 accent-azul"
                      />
                      Publicar na página /privacidade
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Botao
                        tamanho="sm"
                        carregando={salvando}
                        onClick={() =>
                          void handleSalvarDoc('aviso_privacidade', avisoTexto, avisoPub, false)
                        }
                      >
                        Salvar aviso
                      </Botao>
                      <Botao
                        variante="secundario"
                        tamanho="sm"
                        carregando={salvando}
                        onClick={() =>
                          void handleSalvarDoc('aviso_privacidade', avisoTexto, avisoPub, true)
                        }
                      >
                        Publicar nova versão
                      </Botao>
                    </div>
                  </div>
                </Bloco>

                <Bloco
                  titulo="Termo de uso e confidencialidade"
                  subtitulo="Exibido no primeiro acesso para admin e engenheiro. Nova versão solicita novo aceite. Sem texto publicado, ninguém é bloqueado."
                >
                  <div className="space-y-3">
                    {!termoTexto.trim() && (
                      <p className="rounded-[10px] border border-sol bg-sol-claro/60 px-3 py-2 text-xs text-texto">
                        Marcador pendente: cole o texto do termo antes de publicar.
                      </p>
                    )}
                    <CampoTextarea
                      id="termo-uso-txt"
                      label="Texto do termo de confidencialidade"
                      rows={10}
                      value={termoTexto}
                      onChange={(e) => setTermoTexto(e.target.value)}
                      placeholder="Compromisso de confidencialidade e uso exclusivo para homologação..."
                    />
                    <label className="flex items-center gap-2 text-xs font-semibold text-texto">
                      <input
                        type="checkbox"
                        checked={termoPub}
                        onChange={(e) => setTermoPub(e.target.checked)}
                        className="h-4 w-4 accent-azul"
                      />
                      Exigir aceite no acesso
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Botao
                        tamanho="sm"
                        carregando={salvando}
                        onClick={() =>
                          void handleSalvarDoc('termo_uso_dados', termoTexto, termoPub, false)
                        }
                      >
                        Salvar termo
                      </Botao>
                      <Botao
                        variante="secundario"
                        tamanho="sm"
                        carregando={salvando}
                        onClick={() =>
                          void handleSalvarDoc('termo_uso_dados', termoTexto, termoPub, true)
                        }
                      >
                        Publicar nova versão
                      </Botao>
                    </div>
                  </div>
                </Bloco>
              </div>
            )}

            {aba === 'guarda' && (
              <Bloco
                titulo="Prazos de guarda e acesso pós-conclusão"
                subtitulo="Deixe vazio para não vencer. Projetos só entram em revisão para descarte quando o prazo estiver preenchido."
              >
                <form onSubmit={handleSalvarGuarda} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <CampoInput
                      id="guarda-docs"
                      label="Documentos do cliente (dias após Ligado/Cancelado)"
                      type="number"
                      min={1}
                      value={guarda.dias_documentos_cliente ?? ''}
                      onChange={(e) =>
                        setGuarda((g) => ({
                          ...g,
                          dias_documentos_cliente: e.target.value ? Number(e.target.value) : null,
                        }))
                      }
                      placeholder="Vazio (não vence)"
                    />
                    <CampoInput
                      id="guarda-dados"
                      label="Dados do projeto (dias após Ligado/Cancelado)"
                      type="number"
                      min={1}
                      value={guarda.dias_dados_projeto ?? ''}
                      onChange={(e) =>
                        setGuarda((g) => ({
                          ...g,
                          dias_dados_projeto: e.target.value ? Number(e.target.value) : null,
                        }))
                      }
                      placeholder="Vazio (não vence)"
                    />
                    <CampoInput
                      id="guarda-rascunhos"
                      label="Rascunhos parados (dias após última edição)"
                      type="number"
                      min={1}
                      value={guarda.dias_rascunhos ?? ''}
                      onChange={(e) =>
                        setGuarda((g) => ({
                          ...g,
                          dias_rascunhos: e.target.value ? Number(e.target.value) : null,
                        }))
                      }
                      placeholder="Vazio (não vence)"
                    />
                    <CampoInput
                      id="guarda-acessos"
                      label="Registros de acesso a anexos (dias)"
                      type="number"
                      min={1}
                      value={guarda.dias_registros_acesso ?? ''}
                      onChange={(e) =>
                        setGuarda((g) => ({
                          ...g,
                          dias_registros_acesso: e.target.value ? Number(e.target.value) : null,
                        }))
                      }
                      placeholder="Vazio (não vence)"
                    />
                    <CampoInput
                      id="guarda-eng"
                      label="Acesso do engenheiro após Ligado/Cancelado (dias)"
                      type="number"
                      min={0}
                      value={guarda.dias_acesso_engenheiro_pos_conclusao ?? ''}
                      onChange={(e) =>
                        setGuarda((g) => ({
                          ...g,
                          dias_acesso_engenheiro_pos_conclusao: e.target.value
                            ? Number(e.target.value)
                            : null,
                        }))
                      }
                      placeholder="Desligado"
                      dica="Após esse prazo, o engenheiro deixa de ver dados pessoais e docs do cliente."
                    />
                  </div>

                  <label className="flex items-center gap-2 rounded-[12px] border border-sol bg-sol-claro/40 p-3 text-xs font-semibold text-texto">
                    <input
                      type="checkbox"
                      checked={guarda.descarte_habilitado}
                      onChange={(e) =>
                        setGuarda((g) => ({ ...g, descarte_habilitado: e.target.checked }))
                      }
                      className="h-4 w-4 accent-azul"
                    />
                    Habilitar execução manual de descarte nesta instância (inicia desligado por segurança)
                  </label>

                  <Botao type="submit" carregando={salvando}>
                    Salvar configuração de guarda
                  </Botao>
                </form>
              </Bloco>
            )}

            {aba === 'descarte' && (
              <div className="space-y-6">
                <Bloco
                  titulo={`Projetos vencidos para revisão (${data?.candidatosDescarte.length ?? 0})`}
                  subtitulo="Nada é apagado automaticamente. Backups do banco Neon mantêm histórico pelo período de retenção configurado no provedor."
                >
                  {!data?.candidatosDescarte.length ? (
                    <p className="text-sm text-texto/65">
                      Nenhum projeto com prazo de guarda vencido no momento.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {data.candidatosDescarte.map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-linha bg-nevoa/50 p-4 text-sm"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-azul">
                                {p.codigo}
                              </span>
                              <SeloDestaque
                                texto={LABEL_STATUS_HOMOLOGACAO[p.status as StatusHomologacao] ?? p.status}
                                variante="neutro"
                              />
                              {p.nao_descartar && (
                                <SeloDestaque texto="Protegido (não descartar)" variante="atualizado" />
                              )}
                            </div>
                            <p className="mt-1 text-xs text-texto/75">
                              {p.cidade}/{p.uf} · Última atualização: {formatarData(p.updated_at)}
                            </p>
                            {p.nao_descartar && p.nao_descartar_motivo && (
                              <p className="mt-1 text-xs text-azul">
                                Motivo: {p.nao_descartar_motivo}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <Botao
                              variante="secundario"
                              tamanho="sm"
                              onClick={async () => {
                                if (p.nao_descartar) {
                                  await marcarNaoDescartarProjeto({
                                    projetoId: p.id,
                                    naoDescartar: false,
                                    motivo: '',
                                  });
                                } else {
                                  const mot = window.prompt(
                                    'Motivo para marcar como "não descartar" (ex.: obrigação legal ou disputa):',
                                  );
                                  if (!mot?.trim()) return;
                                  await marcarNaoDescartarProjeto({
                                    projetoId: p.id,
                                    naoDescartar: true,
                                    motivo: mot.trim(),
                                  });
                                }
                                await refresh();
                              }}
                            >
                              {p.nao_descartar ? 'Remover proteção' : 'Não descartar'}
                            </Botao>

                            {!p.nao_descartar && (
                              <Botao
                                variante="contorno"
                                tamanho="sm"
                                disabled={!guarda.descarte_habilitado}
                                onClick={() => setDescarteAlvo(p)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Revisar para descarte
                              </Botao>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Bloco>

                <Bloco titulo="Histórico de descartes realizados" fundo="nevoa">
                  {!data?.descartes.length ? (
                    <p className="text-sm text-texto/65">Nenhum descarte executado.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {data.descartes.map((d) => (
                        <li
                          key={d.id}
                          className="rounded-[10px] border border-linha bg-white px-3.5 py-2.5"
                        >
                          <strong className="text-azul">{d.codigo_projeto}</strong> · por{' '}
                          {d.responsavel_nome} em {formatarDataHora(d.descartado_em)} — Motivo:{' '}
                          {d.motivo}
                        </li>
                      ))}
                    </ul>
                  )}
                </Bloco>
              </div>
            )}

            {aba === 'pedidos' && (
              <div className="space-y-6">
                <Bloco
                  titulo="Registrar pedido do titular"
                  subtitulo="Sempre confirme a identidade do solicitante antes de entregar qualquer dado."
                >
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setSalvando(true);
                      try {
                        await criarPedidoTitular({
                          projetoId: pedidoProjId || null,
                          tipo: pedidoTipo,
                          prazo: pedidoPrazo || null,
                          resposta: pedidoObs || null,
                        });
                        setPedidoObs('');
                        await refresh();
                        toast.success('Pedido registrado.');
                      } finally {
                        setSalvando(false);
                      }
                    }}
                    className="grid grid-cols-1 gap-3 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-4">
                      <CampoSelect
                        id="pedido-proj"
                        label="Projeto relacionado"
                        value={pedidoProjId}
                        onChange={(e) => setPedidoProjId(e.target.value)}
                      >
                        <option value="">Selecione (opcional)...</option>
                        {projetos.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.codigo} — {p.nome}
                          </option>
                        ))}
                      </CampoSelect>
                    </div>
                    <div className="sm:col-span-3">
                      <CampoSelect
                        id="pedido-tipo"
                        label="Tipo"
                        value={pedidoTipo}
                        onChange={(e) =>
                          setPedidoTipo(e.target.value as PedidoTitularLgpd['tipo'])
                        }
                      >
                        <option value="acesso">Acesso</option>
                        <option value="correcao">Correção</option>
                        <option value="eliminacao">Eliminação</option>
                        <option value="informacao">Informação</option>
                      </CampoSelect>
                    </div>
                    <div className="sm:col-span-3">
                      <CampoInput
                        id="pedido-prazo"
                        label="Prazo definido pelo admin"
                        type="date"
                        value={pedidoPrazo}
                        onChange={(e) => setPedidoPrazo(e.target.value)}
                      />
                    </div>
                    <div className="flex items-end sm:col-span-2">
                      <Botao type="submit" carregando={salvando} className="w-full">
                        Registrar
                      </Botao>
                    </div>
                    <div className="sm:col-span-12">
                      <CampoInput
                        id="pedido-obs"
                        label="Observação / Resposta inicial"
                        value={pedidoObs}
                        onChange={(e) => setPedidoObs(e.target.value)}
                      />
                    </div>
                  </form>
                </Bloco>

                <Bloco titulo="Pedidos registrados" fundo="nevoa">
                  {!data?.pedidos.length ? (
                    <p className="text-sm text-texto/65">Nenhum pedido registrado.</p>
                  ) : (
                    <div className="space-y-3">
                      {data.pedidos.map((ped) => (
                        <div
                          key={ped.id}
                          className="rounded-[12px] border border-linha bg-white p-4 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-azul">
                              {ped.tipo.toUpperCase()} ·{' '}
                              {ped.projeto_codigo || 'Sem projeto vinculado'}
                            </span>
                            <span>
                              Pedido em {formatarData(ped.data_pedido)}
                              {ped.prazo ? ` · Prazo: ${formatarData(ped.prazo)}` : ''}
                            </span>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <select
                              value={ped.situacao}
                              onChange={async (e) => {
                                await atualizarPedidoTitular({
                                  pedidoId: ped.id,
                                  situacao: e.target.value as PedidoTitularLgpd['situacao'],
                                  resposta: ped.resposta,
                                });
                                await refresh();
                              }}
                              className="rounded-[8px] border border-linha px-2 py-1 text-xs"
                            >
                              <option value="aberto">Aberto</option>
                              <option value="em_andamento">Em andamento</option>
                              <option value="atendido">Atendido</option>
                              <option value="recusado">Recusado</option>
                            </select>
                            {ped.projeto_id && (
                              <>
                                <Botao
                                  variante="secundario"
                                  tamanho="sm"
                                  onClick={() => void handleExportarTitular(ped.projeto_id!, 'json')}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  Exportar JSON
                                </Botao>
                                <Botao
                                  variante="secundario"
                                  tamanho="sm"
                                  onClick={() => void handleExportarTitular(ped.projeto_id!, 'csv')}
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  Exportar CSV
                                </Botao>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Bloco>
              </div>
            )}

            {aba === 'incidentes' && (
              <div className="space-y-6">
                <Bloco
                  titulo="Registrar incidente de segurança"
                  subtitulo="Registros de incidente são mantidos por pelo menos 5 anos e nunca entram no descarte. Em caso de risco relevante, acione o jurídico no mesmo dia (Resolução CD/ANPD nº 15/2024: prazo geral de 3 dias úteis)."
                >
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setSalvando(true);
                      try {
                        await registrarIncidenteLgpd({
                          o_que_aconteceu: incOQue,
                          quando_soubemos: incQuando,
                          dados_afetados: incDados,
                          pessoas_afetadas: incPessoas,
                          medidas_tomadas: incMedidas,
                          comunicacao_decisao: incComunicacao,
                        });
                        setIncOQue('');
                        setIncQuando('');
                        setIncDados('');
                        setIncPessoas('');
                        setIncMedidas('');
                        setIncComunicacao('');
                        await refresh();
                        toast.success('Incidente registrado.');
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : 'Erro ao registrar.');
                      } finally {
                        setSalvando(false);
                      }
                    }}
                    className="space-y-3"
                  >
                    <CampoTextarea
                      id="inc-oque"
                      label="O que aconteceu"
                      obrigatorio
                      value={incOQue}
                      onChange={(e) => setIncOQue(e.target.value)}
                    />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <CampoInput
                        id="inc-quando"
                        label="Quando soubemos"
                        obrigatorio
                        type="datetime-local"
                        value={incQuando}
                        onChange={(e) => setIncQuando(e.target.value)}
                      />
                      <CampoInput
                        id="inc-dados"
                        label="Dados afetados"
                        value={incDados}
                        onChange={(e) => setIncDados(e.target.value)}
                      />
                    </div>
                    <CampoInput
                      id="inc-pessoas"
                      label="Pessoas afetadas"
                      value={incPessoas}
                      onChange={(e) => setIncPessoas(e.target.value)}
                    />
                    <CampoTextarea
                      id="inc-medidas"
                      label="Medidas tomadas"
                      value={incMedidas}
                      onChange={(e) => setIncMedidas(e.target.value)}
                    />
                    <CampoTextarea
                      id="inc-comunicacao"
                      label="Decisão sobre comunicar ANPD / titulares"
                      value={incComunicacao}
                      onChange={(e) => setIncComunicacao(e.target.value)}
                    />
                    <Botao type="submit" carregando={salvando}>
                      <ShieldAlert className="h-4 w-4" />
                      Registrar incidente
                    </Botao>
                  </form>
                </Bloco>

                <Bloco titulo="Incidentes registrados" fundo="nevoa">
                  {!data?.incidentes.length ? (
                    <p className="text-sm text-texto/65">Nenhum incidente registrado.</p>
                  ) : (
                    <ul className="space-y-3 text-xs">
                      {data.incidentes.map((inc) => (
                        <li
                          key={inc.id}
                          className="rounded-[12px] border border-linha bg-white p-4"
                        >
                          <div className="flex flex-wrap justify-between gap-2">
                            <strong className="text-azul">
                              Detectado em {formatarDataHora(inc.quando_soubemos)}
                            </strong>
                            <span className="text-texto/65">Por {inc.autor_nome}</span>
                          </div>
                          <p className="mt-1.5 text-sm text-texto">{inc.o_que_aconteceu}</p>
                          {inc.medidas_tomadas && (
                            <p className="mt-1 text-texto/80">
                              <strong>Medidas:</strong> {inc.medidas_tomadas}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </Bloco>
              </div>
            )}
          </>
        )}
      </div>

      <Modal
        aberto={Boolean(descarteAlvo)}
        titulo={`Confirmar descarte — ${descarteAlvo?.codigo ?? ''}`}
        largura="md"
        fecharAoClicarFora={false}
        onFechar={() => setDescarteAlvo(null)}
      >
        {descarteAlvo && (
          <form onSubmit={handleConfirmarDescarte} className="space-y-4 text-xs text-texto">
            <div className="rounded-[12px] border border-sol bg-sol-claro/60 p-3">
              <p className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4" />
                O que será removido permanentemente:
              </p>
              <ul className="mt-1 list-disc pl-5 space-y-0.5">
                <li>Documentos enviados do cliente no armazenamento;</li>
                <li>Nome, CPF/CNPJ, data de nascimento, e-mail, telefone, UC, endereço e coordenadas;</li>
                <li>Link público do cliente será desativado.</li>
                <li>Permanecem: código, cidade, equipamentos, potência, status e datas.</li>
              </ul>
            </div>

            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={removerTextoLivre}
                onChange={(e) => setRemoverTextoLivre(e.target.checked)}
                className="h-4 w-4 accent-azul"
              />
              Remover/anonimizar textos livres (observações, pendências, histórico)
            </label>

            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={removerDocsEng}
                onChange={(e) => setRemoverDocsEng(e.target.checked)}
                className="h-4 w-4 accent-azul"
              />
              Remover também documentos produzidos pela engenharia
            </label>

            <CampoInput
              id="descarte-motivo"
              label="Motivo do descarte"
              obrigatorio
              value={descarteMotivo}
              onChange={(e) => setDescarteMotivo(e.target.value)}
            />

            <CampoInput
              id="descarte-codigo"
              label={`Digite ${descarteAlvo.codigo} para confirmar`}
              obrigatorio
              value={descarteCodigo}
              onChange={(e) => setDescarteCodigo(e.target.value)}
              placeholder={descarteAlvo.codigo}
            />

            <div className="flex justify-end gap-2">
              <Botao variante="secundario" onClick={() => setDescarteAlvo(null)}>
                Cancelar
              </Botao>
              <Botao type="submit" carregando={salvando}>
                Executar descarte
              </Botao>
            </div>
          </form>
        )}
      </Modal>
    </LayoutAdmin>
  );
}
