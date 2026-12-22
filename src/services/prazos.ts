import type { StatusHomologacao } from '@/domain/types';
import type { TipoContagemPrazo } from '@/domain/prazos';
import { apiRequest } from '@/lib/api';

export interface ConfigEtapaPrazo {
  status: StatusHomologacao;
  dias: number | null;
  tipo_contagem: TipoContagemPrazo;
  responsavel_padrao: string | null;
  updated_at?: string;
}

export interface FeriadoConfig {
  data: string;
  descricao: string;
}

export interface ConfigPrazosCompleta {
  etapas: ConfigEtapaPrazo[];
  antecedenciaAlertaDias: number;
  feriados: FeriadoConfig[];
}

export async function obterConfigPrazos(): Promise<ConfigPrazosCompleta> {
  return apiRequest<ConfigPrazosCompleta>('/api/prazos', { method: 'GET' });
}

export async function salvarConfigPrazos(input: {
  etapas: ConfigEtapaPrazo[];
  antecedenciaAlertaDias: number;
}): Promise<void> {
  await apiRequest('/api/prazos', {
    method: 'POST',
    body: JSON.stringify({ action: 'salvar_config', ...input }),
  });
}

export async function adicionarFeriado(data: string, descricao: string): Promise<void> {
  await apiRequest('/api/prazos', {
    method: 'POST',
    body: JSON.stringify({ action: 'adicionar_feriado', data, descricao }),
  });
}

export async function removerFeriado(data: string): Promise<void> {
  await apiRequest('/api/prazos', {
    method: 'POST',
    body: JSON.stringify({ action: 'remover_feriado', data }),
  });
}

export async function ajustarPrazoProjeto(input: {
  projetoId: string;
  novaData: string | null;
  responsavel?: string | null;
  motivo: string;
}): Promise<void> {
  await apiRequest('/api/prazos', {
    method: 'POST',
    body: JSON.stringify({ action: 'ajustar_projeto', ...input }),
  });
}
