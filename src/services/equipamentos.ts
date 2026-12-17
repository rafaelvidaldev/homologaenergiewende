import type {
  Equipamento,
  EquipamentoSnapshot,
  TipoEquipamento,
  TipoInversor,
  TipoLigacao,
} from '@/domain/types';
import type { FiltroEquipamentos } from '@/lib/queryKeys';
import { getSupabaseClient } from '@/lib/supabase';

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
  const supabase = getSupabaseClient();
  let query = supabase
    .from('equipamentos')
    .select('*')
    .order('ativo', { ascending: false })
    .order('marca', { ascending: true })
    .order('modelo', { ascending: true });

  if (filtros.tipo) {
    query = query.eq('tipo', filtros.tipo);
  }

  if (filtros.apenasAtivos) {
    query = query.eq('ativo', true);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Erro ao carregar equipamentos: ${error.message}`);
  }

  let lista = (data ?? []) as Equipamento[];
  const termo = filtros.busca?.trim().toLowerCase();
  if (termo) {
    lista = lista.filter((eq) =>
      [eq.marca, eq.modelo, eq.codigo ?? '', eq.registro_inmetro ?? '']
        .join(' ')
        .toLowerCase()
        .includes(termo),
    );
  }

  return lista;
}

export async function criarEquipamento(input: EquipamentoInput): Promise<Equipamento> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('equipamentos')
    .insert({
      tipo: input.tipo,
      marca: input.marca.trim(),
      modelo: input.modelo.trim(),
      codigo: input.codigo?.trim() || null,
      registro_inmetro: input.registro_inmetro?.trim() || null,
      potencia_wp: input.tipo === 'modulo' ? input.potencia_wp ?? null : null,
      potencia_nominal_kw:
        input.tipo === 'inversor' || input.tipo === 'bateria'
          ? input.potencia_nominal_kw ?? null
          : null,
      tipo_inversor: input.tipo === 'inversor' ? input.tipo_inversor ?? null : null,
      fases: input.tipo === 'inversor' ? input.fases ?? null : null,
      capacidade_kwh: input.tipo === 'bateria' ? input.capacidade_kwh ?? null : null,
      tensao_nominal_v: input.tipo === 'bateria' ? input.tensao_nominal_v ?? null : null,
      tecnologia: input.tipo === 'bateria' ? input.tecnologia?.trim() || null : null,
      datasheet_path: input.datasheet_path ?? null,
      certificado_inmetro_path: input.certificado_inmetro_path ?? null,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Erro ao cadastrar equipamento: ${error?.message ?? 'desconhecido'}`);
  }

  return data as Equipamento;
}

export async function atualizarEquipamento(
  id: string,
  input: Partial<EquipamentoInput>,
): Promise<Equipamento> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('equipamentos')
    .update(input)
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Erro ao atualizar equipamento: ${error?.message ?? 'desconhecido'}`);
  }

  return data as Equipamento;
}

export async function alternarAtivoEquipamento(id: string, ativo: boolean): Promise<Equipamento> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('equipamentos')
    .update({ ativo })
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Erro ao alterar status do equipamento: ${error?.message ?? 'desconhecido'}`);
  }

  return data as Equipamento;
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
