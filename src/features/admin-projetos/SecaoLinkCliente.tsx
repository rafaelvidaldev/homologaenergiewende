import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Link2, MessageCircle, PowerOff, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { formatarData } from '@/domain/formatadores';
import type { Projeto } from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
import {
  desativarLinkCliente,
  gerarLinkCliente,
  obterStatusLinkCliente,
  salvarMensagemLinkCliente,
} from '@/services/linkCliente';
import { Bloco } from '@/components/ui/Bloco';
import { Botao } from '@/components/ui/Botao';
import { CampoInput, CampoTextarea } from '@/components/ui/Campo';
import { SeloDestaque } from '@/components/ui/Selo';

export function SecaoLinkCliente({ projeto }: { projeto: Projeto }) {
  const queryClient = useQueryClient();

  const { data: statusLink } = useQuery({
    queryKey: queryKeys.linkCliente.porProjeto(projeto.id),
    queryFn: () => obterStatusLinkCliente(projeto.id),
    enabled: projeto.status !== 'rascunho',
  });

  const [validadeDias, setValidadeDias] = useState('180');
  const [linkRecemGerado, setLinkRecemGerado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [processando, setProcessando] = useState(false);

  const [mensagem, setMensagem] = useState<string | null>(null);
  const [liberada, setLiberada] = useState<boolean | null>(null);

  if (projeto.status === 'rascunho') return null;

  const mensagemAtual = mensagem ?? statusLink?.mensagem_cliente ?? '';
  const liberadaAtual = liberada ?? statusLink?.mensagem_liberada ?? false;

  async function handleGerar() {
    if (
      statusLink?.ativo &&
      !window.confirm('Gerar um novo link desativa o link anterior imediatamente. Continuar?')
    ) {
      return;
    }
    setProcessando(true);
    try {
      const dias = Number.parseInt(validadeDias, 10) || 180;
      const res = await gerarLinkCliente(projeto.id, dias);
      const url = `${window.location.origin}/acompanhar/${encodeURIComponent(res.token)}`;
      setLinkRecemGerado(url);
      setCopiado(false);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.linkCliente.porProjeto(projeto.id),
      });
      toast.success('Link público gerado. Copie agora, pois ele não é armazenado em texto claro.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao gerar link.');
    } finally {
      setProcessando(false);
    }
  }

  async function handleDesativar() {
    if (!window.confirm('Desativar o link público do cliente agora?')) return;
    setProcessando(true);
    try {
      await desativarLinkCliente(projeto.id);
      setLinkRecemGerado(null);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.linkCliente.porProjeto(projeto.id),
      });
      toast.success('Link desativado.');
    } catch {
      toast.error('Erro ao desativar link.');
    } finally {
      setProcessando(false);
    }
  }

  async function handleSalvarMensagem() {
    setProcessando(true);
    try {
      await salvarMensagemLinkCliente({
        projetoId: projeto.id,
        mensagem: mensagemAtual.trim() || null,
        liberada: liberadaAtual,
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.linkCliente.porProjeto(projeto.id),
      });
      toast.success('Orientação ao cliente atualizada.');
    } catch {
      toast.error('Erro ao salvar orientação.');
    } finally {
      setProcessando(false);
    }
  }

  const whatsappUrl = linkRecemGerado
    ? `https://wa.me/?text=${encodeURIComponent(
        `Olá! Acompanhe o andamento da homologação do seu sistema solar pela EnergieWende: ${linkRecemGerado}`,
      )}`
    : null;

  return (
    <Bloco
      titulo="Link de acompanhamento do cliente"
      subtitulo="Mostra apenas primeiro nome (PF), cidade, kWp e etapa simplificada. Nunca exibe CPF, endereço, UC ou pendências internas."
      fundo="nevoa"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <SeloDestaque
              texto={statusLink?.ativo ? 'Link ativo' : 'Link desativado'}
              variante={statusLink?.ativo ? 'atualizado' : 'neutro'}
            />
            {statusLink?.ativo && statusLink.expira_em && (
              <span className="text-xs text-texto/75">
                Válido até {formatarData(statusLink.expira_em)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div className="w-28">
              <CampoInput
                id="validade-link-cliente"
                label="Validade (dias)"
                type="number"
                min={1}
                max={730}
                value={validadeDias}
                onChange={(e) => setValidadeDias(e.target.value)}
              />
            </div>
            <Botao
              variante="secundario"
              tamanho="sm"
              carregando={processando}
              onClick={() => void handleGerar()}
            >
              {statusLink?.ativo ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Gerar novo link
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  Gerar link
                </>
              )}
            </Botao>
            {statusLink?.ativo && (
              <Botao
                variante="contorno"
                tamanho="sm"
                disabled={processando}
                onClick={() => void handleDesativar()}
              >
                <PowerOff className="h-3.5 w-3.5" />
                Desativar
              </Botao>
            )}
          </div>
        </div>

        {linkRecemGerado && (
          <div className="space-y-2 rounded-[12px] border border-sol bg-sol-claro/60 p-4 text-xs">
            <p className="font-bold text-texto">
              Link gerado (exibido apenas agora — guarde ou envie ao cliente):
            </p>
            <p className="rounded-[8px] bg-white p-2.5 font-mono break-all text-azul">
              {linkRecemGerado}
            </p>
            <div className="flex flex-wrap gap-2">
              <Botao
                tamanho="sm"
                variante="secundario"
                onClick={async () => {
                  await navigator.clipboard.writeText(linkRecemGerado);
                  setCopiado(true);
                  toast.success('Link copiado');
                }}
              >
                {copiado ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiado ? 'Copiado' : 'Copiar link'}
              </Botao>
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[12px] bg-azul px-3 py-1.5 text-xs font-semibold text-white hover:bg-azul/90"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Enviar ao cliente (WhatsApp)
                </a>
              )}
            </div>
          </div>
        )}

        <div className="space-y-3 rounded-[12px] border border-linha bg-white p-4">
          <CampoTextarea
            id="mensagem-publica-cliente"
            label="Orientação opcional para o cliente (só aparece se liberada abaixo)"
            value={mensagemAtual}
            onChange={(e) => setMensagem(e.target.value)}
            placeholder="Ex.: Precisamos que você assine a procuração enviada no seu WhatsApp."
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-texto">
              <input
                type="checkbox"
                checked={liberadaAtual}
                onChange={(e) => setLiberada(e.target.checked)}
                className="h-4 w-4 accent-azul"
              />
              Liberar este texto na página pública do cliente
            </label>
            <Botao
              variante="secundario"
              tamanho="sm"
              carregando={processando}
              onClick={() => void handleSalvarMensagem()}
            >
              Salvar orientação
            </Botao>
          </div>
        </div>
      </div>
    </Bloco>
  );
}
