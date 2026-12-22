import type { ProjetoPendencia, TipoPendencia } from '@/domain/types';
import { apiRequest } from '@/lib/api';

export const LABEL_TIPO_PENDENCIA: Record<TipoPendencia, string> = {
  documento: 'Documento',
  dado_incorreto: 'Dado incorreto',
  equipamento: 'Equipamento',
  obra: 'Obra',
  celesc: 'Celesc',
  outro: 'Outro',
};

export async function abrirPendencia(input: {
  projetoId: string;
  titulo: string;
  descricao: string;
  tipo: TipoPendencia;
  responsavel: string;
  prazoEm?: string | null;
}): Promise<ProjetoPendencia> {
  return apiRequest<ProjetoPendencia>('/api/pendencias', {
    method: 'POST',
    body: JSON.stringify({ action: 'abrir', ...input }),
  });
}

export async function responderPendencia(input: {
  pendenciaId: string;
  texto: string;
}): Promise<void> {
  await apiRequest('/api/pendencias', {
    method: 'POST',
    body: JSON.stringify({ action: 'responder', ...input }),
  });
}

export async function resolverPendencia(pendenciaId: string): Promise<{
  ok: boolean;
  sugerirRetornoStatus: string | null;
}> {
  return apiRequest('/api/pendencias', {
    method: 'POST',
    body: JSON.stringify({ action: 'resolver', pendenciaId }),
  });
}

export async function cancelarPendencia(
  pendenciaId: string,
  motivo: string,
): Promise<{
  ok: boolean;
  sugerirRetornoStatus: string | null;
}> {
  return apiRequest('/api/pendencias', {
    method: 'POST',
    body: JSON.stringify({ action: 'cancelar', pendenciaId, motivo }),
  });
}

export async function reabrirPendencia(pendenciaId: string): Promise<void> {
  await apiRequest('/api/pendencias', {
    method: 'POST',
    body: JSON.stringify({ action: 'reabrir', pendenciaId }),
  });
}

export async function confirmarRetornoStatusPendencia(projetoId: string): Promise<void> {
  await apiRequest('/api/pendencias', {
    method: 'POST',
    body: JSON.stringify({ action: 'confirmar_retorno', projetoId }),
  });
}
