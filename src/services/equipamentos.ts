import type {
  Equipamento,
  EquipamentoSnapshot,
  TipoEquipamento,
  TipoInversor,
  TipoLigacao,
} from '@/domain/types';
import { apiRequest } from '@/lib/api';
import type { FiltroEquipamentos } from '@/lib/queryKeys';

export interface EquipamentoInput {
  tipo: TipoEquipamento;
  marca: string;
  modelo: string;
  codigo?: string | null;
  registro_inmetro?: string | null;
  potencia_wp?: number | null;
  potencia_nominal_kw?: number | null;
  tipo_inversor?: TipoInversor | null;
  fases?: TipoLigacao | null;
  capacidade_kwh?: number | null;
  tensao_nominal_v?: number | null;
  tecnologia?: string | null;
  datasheet_path?: string | null;
  certificado_inmetro_path?: string | null;
}

export async function listarEquipamentos(
  filtros: FiltroEquipamentos = {},
): Promise<Equipamento[]> {
  const params = new URLSearchParams();
  if (filtros.tipo) params.set('tipo', filtros.tipo);
  if (filtros.apenasAtivos) params.set('apenasAtivos', 'true');
  if (filtros.busca?.trim()) params.set('busca', filtros.busca.trim());
  const qs = params.toString();
  return apiRequest<Equipamento[]>(`/api/equipamentos${qs ? `?${qs}` : ''}`);
}

export async function criarEquipamento(input: EquipamentoInput): Promise<Equipamento> {
  return apiRequest<Equipamento>('/api/equipamentos', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function atualizarEquipamento(
  id: string,
  input: Partial<EquipamentoInput>,
): Promise<Equipamento> {
  return apiRequest<Equipamento>(`/api/equipamentos?id=${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function alternarAtivoEquipamento(id: string, ativo: boolean): Promise<Equipamento> {
  return apiRequest<Equipamento>(`/api/equipamentos?id=${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ ativo }),
  });
}

export function gerarSnapshotEquipamento(eq: Equipamento): EquipamentoSnapshot {
  return {
    tipo: eq.tipo,
    marca: eq.marca,
    modelo: eq.modelo,
    codigo: eq.codigo ?? null,
    registro_inmetro: eq.registro_inmetro ?? null,
    potencia_wp: eq.potencia_wp != null ? Number(eq.potencia_wp) : null,
    potencia_nominal_kw: eq.potencia_nominal_kw != null ? Number(eq.potencia_nominal_kw) : null,
    tipo_inversor: eq.tipo_inversor ?? null,
    fases: eq.fases ?? null,
    capacidade_kwh: eq.capacidade_kwh != null ? Number(eq.capacidade_kwh) : null,
    tensao_nominal_v: eq.tensao_nominal_v != null ? Number(eq.tensao_nominal_v) : null,
    tecnologia: eq.tecnologia ?? null,
    datasheet_path: eq.datasheet_path ?? null,
    certificado_inmetro_path: eq.certificado_inmetro_path ?? null,
  };
}
