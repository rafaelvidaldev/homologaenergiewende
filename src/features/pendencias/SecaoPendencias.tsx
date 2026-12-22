import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  MessageSquare,
  Plus,
  RotateCcw,
  Upload,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  formatarData,
  formatarDataHora,
  LABEL_STATUS_HOMOLOGACAO,
} from '@/domain/formatadores';
import type {
  CategoriaAnexo,
  Projeto,
  ProjetoAnexo,
  ProjetoPendencia,
  TipoPendencia,
} from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
import { ACCEPT_ANEXOS, uploadAnexoProjeto } from '@/services/anexos';
import {
  abrirPendencia,
  cancelarPendencia,
  confirmarRetornoStatusPendencia,
  LABEL_TIPO_PENDENCIA,
  reabrirPendencia,
  resolverPendencia,
  responderPendencia,
} from '@/services/pendencias';
import { AnexoCard } from '@/components/ui/AnexoCard';
import { Bloco } from '@/components/ui/Bloco';
import { Botao } from '@/components/ui/Botao';
import { CampoInput, CampoSelect, CampoTextarea } from '@/components/ui/Campo';
import { Modal } from '@/components/ui/Modal';
import { SeloDestaque } from '@/components/ui/Selo';
import { useAuth } from '@/features/auth/AuthContext';

interface SecaoPendenciasProps {
  projeto: Projeto;
  pendencias: ProjetoPendencia[];
  anexos: ProjetoAnexo[];
}

export function SecaoPendencias({ projeto, pendencias, anexos }: SecaoPendenciasProps) {
  const { sessao } = useAuth();
  const queryClient = useQueryClient();

  const [abrirModal, setAbrirModal] = useState(false);
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [tipo, setTipo] = useState<TipoPendencia>('documento');
  const [responsavel, setResponsavel] = useState('EnergieWende');
  const [prazoEm, setPrazoEm] = useState('');
  const [salvandoNova, setSalvandoNova] = useState(false);

  const [respostaAbertaId, setRespostaAbertaId] = useState<string | null>(null);
  const [textoResposta, setTextoResposta] = useState('');
  const [arquivoResposta, setArquivoResposta] = useState<File | null>(null);
  const [enviandoResp, setEnviandoResp] = useState(false);
  const [processandoId, setProcessandoId] = useState<string | null>(null);

  const [sugerirRetornoStatus, setSugerirRetornoStatus] = useState<string | null>(null);

  const podeAbrir =
    projeto.status !== 'rascunho' &&
    projeto.status !== 'ligado' &&
    projeto.status !== 'cancelado';

  const aguardandoResposta = pendencias.filter((p) => p.situacao === 'aberta');
  const aguardandoConferencia = pendencias.filter((p) => p.situacao === 'respondida');
  const encerradas = pendencias.filter(
    (p) => p.situacao === 'resolvida' || p.situacao === 'cancelada',
  );
  const emAndamentoTotal = aguardandoResposta.length + aguardandoConferencia.length;

  const mostrarAvisoRetornoPendente =
    projeto.status === 'pendencia' &&
    emAndamentoTotal === 0 &&
    Boolean(projeto.status_antes_pendencia || sugerirRetornoStatus);

  async function invalidarProjeto() {
    await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.detalhe(projeto.id) });
    await queryClient.invalidateQueries({ queryKey: queryKeys.projetos.all });
  }

  async function handleAbrir(e: FormEvent) {
    e.preventDefault();
    if (!titulo.trim() || !responsavel.trim()) {
      toast.error('Informe título e responsável pela pendência.');
      return;
    }
    setSalvandoNova(true);
    try {
      await abrirPendencia({
        projetoId: projeto.id,
        titulo: titulo.trim(),
        descricao: descricao.trim(),
        tipo,
        responsavel: responsavel.trim(),
        prazoEm: prazoEm || null,
      });
      setTitulo('');
      setDescricao('');
      setPrazoEm('');
      setAbrirModal(false);
      await invalidarProjeto();
      toast.success('Pendência aberta.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao abrir pendência.');
    } finally {
      setSalvandoNova(false);
    }
  }

  async function handleResponder(pendenciaId: string) {
    if (!textoResposta.trim() && !arquivoResposta) {
      toast.error('Escreva uma resposta ou selecione um arquivo.');
      return;
    }
    setEnviandoResp(true);
    try {
      if (arquivoResposta) {
        const categoriaPadrao: CategoriaAnexo =
          sessao?.perfil.papel === 'engenheiro' ? 'outro_engenharia' : 'outro_admin';
        await uploadAnexoProjeto(projeto.id, categoriaPadrao, arquivoResposta, pendenciaId);
      }
      await responderPendencia({
        pendenciaId,
        texto: textoResposta.trim() || 'Anexo enviado na pendência.',
      });
      setRespostaAbertaId(null);
      setTextoResposta('');
      setArquivoResposta(null);
      await invalidarProjeto();
      toast.success('Resposta registrada.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao responder pendência.');
    } finally {
      setEnviandoResp(false);
    }
  }

  async function handleResolver(pend: ProjetoPendencia) {
    setProcessandoId(pend.id);
    try {
      const res = await resolverPendencia(pend.id);
      await invalidarProjeto();
      if (res.sugerirRetornoStatus) {
        setSugerirRetornoStatus(res.sugerirRetornoStatus);
      }
      toast.success('Pendência resolvida.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao resolver pendência.');
    } finally {
      setProcessandoId(null);
    }
  }

  async function handleCancelar(pend: ProjetoPendencia) {
    const motivo = window.prompt(`Motivo do cancelamento da pendência "${pend.titulo}":`);
    if (!motivo || !motivo.trim()) return;
    setProcessandoId(pend.id);
    try {
      const res = await cancelarPendencia(pend.id, motivo.trim());
      await invalidarProjeto();
      if (res.sugerirRetornoStatus) {
        setSugerirRetornoStatus(res.sugerirRetornoStatus);
      }
      toast.success('Pendência cancelada.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao cancelar pendência.');
    } finally {
      setProcessandoId(null);
    }
  }

  async function handleReabrir(pend: ProjetoPendencia) {
    setProcessandoId(pend.id);
    try {
      await reabrirPendencia(pend.id);
      setSugerirRetornoStatus(null);
      await invalidarProjeto();
      toast.success('Pendência reaberta.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao reabrir pendência.');
    } finally {
      setProcessandoId(null);
    }
  }

  async function handleConfirmarRetorno() {
    setProcessandoId('retorno');
    try {
      await confirmarRetornoStatusPendencia(projeto.id);
      setSugerirRetornoStatus(null);
      await invalidarProjeto();
      toast.success('Status retornado com sucesso.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível retornar o status.');
    } finally {
      setProcessandoId(null);
    }
  }

  function podeGerenciar(pend: ProjetoPendencia): boolean {
    if (!sessao) return false;
    return sessao.perfil.papel === 'admin' || pend.autor_id === sessao.perfil.id;
  }

  function renderListaPendencias(lista: ProjetoPendencia[]) {
    return (
      <div className="space-y-3">
        {lista.map((pend) => {
          const anexosDaPend = anexos.filter((a) => a.pendencia_id === pend.id);
          const encerrada = pend.situacao === 'resolvida' || pend.situacao === 'cancelada';

          return (
            <div
              key={pend.id}
              className="rounded-[12px] border border-linha bg-white p-4 text-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-azul">{pend.titulo}</span>
                    <SeloDestaque texto={LABEL_TIPO_PENDENCIA[pend.tipo]} variante="neutro" />
                    <SeloDestaque texto={`Com: ${pend.responsavel}`} variante="novo" />
                    {pend.prazo_em && (
                      <span className="text-xs font-medium text-texto/75">
                        Prazo: {formatarData(pend.prazo_em)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-texto/65">
                    Aberta por {pend.autor_nome} em {formatarDataHora(pend.created_at)}
                  </p>
                </div>

                <div className="no-print flex flex-wrap items-center gap-1.5">
                  {!encerrada && (
                    <Botao
                      variante="secundario"
                      tamanho="sm"
                      onClick={() => {
                        setRespostaAbertaId(respostaAbertaId === pend.id ? null : pend.id);
                        setTextoResposta('');
                        setArquivoResposta(null);
                      }}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Responder
                    </Botao>
                  )}
                  {!encerrada && podeGerenciar(pend) && (
                    <>
                      <Botao
                        tamanho="sm"
                        disabled={processandoId === pend.id}
                        onClick={() => void handleResolver(pend)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Resolver
                      </Botao>
                      <Botao
                        variante="contorno"
                        tamanho="sm"
                        disabled={processandoId === pend.id}
                        onClick={() => void handleCancelar(pend)}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancelar
                      </Botao>
                    </>
                  )}
                  {encerrada && podeGerenciar(pend) && (
                    <Botao
                      variante="fantasma"
                      tamanho="sm"
                      disabled={processandoId === pend.id}
                      onClick={() => void handleReabrir(pend)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reabrir
                    </Botao>
                  )}
                </div>
              </div>

              {pend.descricao && (
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-texto">
                  {pend.descricao}
                </p>
              )}

              {pend.situacao === 'cancelada' && pend.motivo_cancelamento && (
                <p className="mt-2 rounded-[8px] bg-nevoa px-3 py-1.5 text-xs text-texto/80">
                  <strong>Motivo do cancelamento:</strong> {pend.motivo_cancelamento}
                </p>
              )}

              {pend.respostas && pend.respostas.length > 0 && (
                <div className="mt-3 space-y-1.5 border-t border-linha/70 pt-2.5">
                  {pend.respostas.map((resp) => (
                    <div key={resp.id} className="rounded-[8px] bg-nevoa/70 px-3 py-2 text-xs">
                      <div className="flex flex-wrap justify-between gap-2 text-texto/70">
                        <strong className="text-azul">{resp.autor_nome}</strong>
                        <span>{formatarDataHora(resp.created_at)}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-texto">{resp.texto}</p>
                    </div>
                  ))}
                </div>
              )}

              {anexosDaPend.length > 0 && (
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {anexosDaPend.map((a) => (
                    <AnexoCard key={a.id} anexo={a} />
                  ))}
                </div>
              )}

              {respostaAbertaId === pend.id && (
                <div className="no-print mt-3 space-y-3 rounded-[12px] border border-azul/20 bg-nevoa p-3.5">
                  <CampoTextarea
                    id={`resp-${pend.id}`}
                    label="Registrar resposta"
                    value={textoResposta}
                    onChange={(e) => setTextoResposta(e.target.value)}
                    placeholder="Descreva o retorno ou o que foi corrigido (para Celesc/cliente sem login, informe quem respondeu)."
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-linha bg-white px-3 py-1.5 text-xs font-semibold text-azul hover:bg-nevoa">
                      <Upload className="h-3.5 w-3.5" />
                      {arquivoResposta ? arquivoResposta.name : 'Anexar arquivo (opcional)'}
                      <input
                        type="file"
                        accept={ACCEPT_ANEXOS}
                        className="sr-only"
                        onChange={(e) => setArquivoResposta(e.target.files?.[0] ?? null)}
                      />
                    </label>
                    <div className="flex gap-2">
                      <Botao
                        variante="fantasma"
                        tamanho="sm"
                        onClick={() => setRespostaAbertaId(null)}
                      >
                        Cancelar
                      </Botao>
                      <Botao
                        tamanho="sm"
                        carregando={enviandoResp}
                        onClick={() => void handleResponder(pend.id)}
                      >
                        Enviar resposta
                      </Botao>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <Bloco
      titulo={`Pendências (${emAndamentoTotal} em andamento)`}
      acao={
        podeAbrir ? (
          <Botao tamanho="sm" onClick={() => setAbrirModal(true)} className="no-print">
            <Plus className="h-3.5 w-3.5" />
            Abrir pendência
          </Botao>
        ) : undefined
      }
      className="lg:col-span-2"
    >
      <div className="space-y-4">
        {projeto.pendencia?.trim() && (
          <div className="rounded-[12px] border border-linha bg-nevoa p-3.5 text-xs">
            <p className="font-bold text-azul">Pendência anterior (texto legado)</p>
            <p className="mt-1 whitespace-pre-line text-texto">{projeto.pendencia}</p>
          </div>
        )}

        {mostrarAvisoRetornoPendente && (
          <div
            role="status"
            className="no-print flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-sol bg-sol-claro p-4 text-xs text-texto"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Todas as pendências foram encerradas. Deseja retornar o projeto para{' '}
                <strong>
                  {
                    LABEL_STATUS_HOMOLOGACAO[
                      ((sugerirRetornoStatus || projeto.status_antes_pendencia || 'em_analise') as keyof typeof LABEL_STATUS_HOMOLOGACAO)
                    ]
                  }
                </strong>
                ?
              </p>
            </div>
            <Botao
              tamanho="sm"
              carregando={processandoId === 'retorno'}
              onClick={() => void handleConfirmarRetorno()}
            >
              Confirmar retorno
            </Botao>
          </div>
        )}

        {aguardandoResposta.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold tracking-wide text-azul uppercase">
              Aguardando resposta ({aguardandoResposta.length})
            </h3>
            {renderListaPendencias(aguardandoResposta)}
          </div>
        )}

        {aguardandoConferencia.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold tracking-wide text-azul uppercase">
              Aguardando conferência ({aguardandoConferencia.length})
            </h3>
            {renderListaPendencias(aguardandoConferencia)}
          </div>
        )}

        {encerradas.length > 0 && (
          <details className="rounded-[12px] border border-linha bg-nevoa/40 p-3">
            <summary className="cursor-pointer text-xs font-semibold text-azul">
              Pendências resolvidas ou canceladas ({encerradas.length})
            </summary>
            <div className="mt-3">{renderListaPendencias(encerradas)}</div>
          </details>
        )}

        {pendencias.length === 0 && !projeto.pendencia?.trim() && (
          <p className="text-sm text-texto/65">Nenhuma pendência registrada neste projeto.</p>
        )}
      </div>

      <Modal
        aberto={abrirModal}
        titulo="Abrir nova pendência"
        largura="md"
        fecharAoClicarFora={false}
        onFechar={() => setAbrirModal(false)}
      >
        <form onSubmit={handleAbrir} className="space-y-4">
          <CampoInput
            id="pendencia-titulo"
            label="Título"
            obrigatorio
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ex.: Fatura ilegível ou padrão fora de norma"
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CampoSelect
              id="pendencia-tipo"
              label="Tipo"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoPendencia)}
            >
              {(Object.keys(LABEL_TIPO_PENDENCIA) as TipoPendencia[]).map((t) => (
                <option key={t} value={t}>
                  {LABEL_TIPO_PENDENCIA[t]}
                </option>
              ))}
            </CampoSelect>

            <CampoInput
              id="pendencia-responsavel"
              label="Responsável"
              obrigatorio
              value={responsavel}
              onChange={(e) => setResponsavel(e.target.value)}
              placeholder="EnergieWende, Engenheiro, Cliente, Celesc..."
            />
          </div>

          <CampoInput
            id="pendencia-prazo"
            label="Prazo (opcional)"
            type="date"
            value={prazoEm}
            onChange={(e) => setPrazoEm(e.target.value)}
          />

          <CampoTextarea
            id="pendencia-desc"
            label="Descrição"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Explique o que precisa ser providenciado..."
          />

          <div className="flex justify-end gap-2">
            <Botao variante="secundario" onClick={() => setAbrirModal(false)}>
              Cancelar
            </Botao>
            <Botao type="submit" carregando={salvandoNova}>
              Abrir pendência
            </Botao>
          </div>
        </form>
      </Modal>
    </Bloco>
  );
}
