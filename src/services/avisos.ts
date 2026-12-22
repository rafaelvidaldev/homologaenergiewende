import { apiRequest } from '@/lib/api';

export interface NotificacaoSistema {
  id: string;
  projeto_id: string | null;
  tipo: string;
  titulo: string;
  mensagem: string;
  lida_em: string | null;
  created_at: string;
}

export interface PreferenciaAviso {
  tipo: string;
  enviar_email: boolean;
}

export interface FalhaDefinitivaEmail {
  id: string;
  destinatario_email: string;
  tipo: string;
  assunto: string;
  tentativas: number;
  ultimo_erro: string | null;
  created_at: string;
}

export interface AvisosPayload {
  notificacoes: NotificacaoSistema[];
  preferencias: PreferenciaAviso[];
  falhasDefinitivas?: FalhaDefinitivaEmail[];
}

export const LABEL_TIPO_AVISO: Record<string, string> = {
  projeto_enviado: 'Projeto enviado para homologação',
  projeto_editado: 'Projeto editado após o envio (agrupado 10 min)',
  status_alterado: 'Alteração de status da homologação',
  anexo_engenharia: 'Documento anexado pela engenharia',
  pendencia_movimentada: 'Pendência aberta, respondida ou encerrada',
  prazo_alerta: 'Prazo vencendo em breve ou vencido',
};

export async function obterAvisos(): Promise<AvisosPayload> {
  return apiRequest<AvisosPayload>('/api/avisos', { method: 'GET' });
}

export async function marcarAvisosLidos(notificacaoId?: string): Promise<void> {
  await apiRequest('/api/avisos', {
    method: 'POST',
    body: JSON.stringify({ action: 'marcar_lidas', ...(notificacaoId ? { notificacaoId } : {}) }),
  });
}

export async function salvarPreferenciasAviso(preferencias: PreferenciaAviso[]): Promise<void> {
  await apiRequest('/api/avisos', {
    method: 'POST',
    body: JSON.stringify({ action: 'salvar_preferencias', preferencias }),
  });
}

export async function solicitarEsqueciSenha(email: string): Promise<{ mensagem: string }> {
  return apiRequest('/api/avisos', {
    method: 'POST',
    body: JSON.stringify({ action: 'esqueci_senha', email }),
  });
}

export async function processarFilaAvisosAdmin(): Promise<{
  processados: number;
  enviados: number;
  falhas: number;
}> {
  return apiRequest('/api/avisos', {
    method: 'POST',
    body: JSON.stringify({ action: 'processar_fila' }),
  });
}
