import type { RespostaPublicaCliente } from '@/domain/linkCliente';
import { apiRequest } from '@/lib/api';

export interface StatusLinkCliente {
  ativo: boolean;
  expira_em: string;
  mensagem_cliente: string | null;
  mensagem_liberada: boolean;
  updated_at?: string;
}

export async function obterStatusLinkCliente(
  projetoId: string,
): Promise<StatusLinkCliente | null> {
  return apiRequest<StatusLinkCliente | null>(
    `/api/acompanhar?projetoId=${encodeURIComponent(projetoId)}`,
    { method: 'GET' },
  );
}

export async function gerarLinkCliente(
  projetoId: string,
  validadeDias = 180,
): Promise<{ link: StatusLinkCliente; token: string }> {
  return apiRequest('/api/acompanhar', {
    method: 'POST',
    body: JSON.stringify({ action: 'gerar', projetoId, validadeDias }),
  });
}

export async function desativarLinkCliente(projetoId: string): Promise<void> {
  await apiRequest('/api/acompanhar', {
    method: 'POST',
    body: JSON.stringify({ action: 'desativar', projetoId }),
  });
}

export async function salvarMensagemLinkCliente(input: {
  projetoId: string;
  mensagem: string | null;
  liberada: boolean;
}): Promise<StatusLinkCliente> {
  return apiRequest<StatusLinkCliente>('/api/acompanhar', {
    method: 'POST',
    body: JSON.stringify({ action: 'salvar_mensagem', ...input }),
  });
}

export async function consultarAcompanhamentoPublico(
  token: string,
): Promise<RespostaPublicaCliente> {
  const resp = await fetch(`/api/acompanhar?token=${encodeURIComponent(token)}`, {
    method: 'GET',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  if (!resp.ok) {
    const err = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Link indisponível ou expirado.');
  }
  return resp.json() as Promise<RespostaPublicaCliente>;
}
