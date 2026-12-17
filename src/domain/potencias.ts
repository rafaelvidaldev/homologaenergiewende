import type { ProjetoItem } from './types';

export const ROTULO_REFERENCIA_POTENCIA = 'Menor entre módulos e inversores (referência)';

export interface ResumoPotencias {
  potenciaModulosKwp: number;
  potenciaInversoresKw: number;
  relacaoCcCa: number | null;
  capacidadeBateriasKwh: number;
  potenciaBateriasKw: number;
  potenciaReferenciaKw: number | null;
  rotuloReferencia: string;
  totalModulos: number;
  totalInversores: number;
  totalBaterias: number;
}

function arredondar(valor: number, casas = 4): number {
  const fator = 10 ** casas;
  return Math.round(valor * fator) / fator;
}

export function calcularPotencias(
  itens: readonly Pick<ProjetoItem, 'quantidade' | 'snapshot'>[],
): ResumoPotencias {
  let somaWp = 0;
  let somaInversoresKw = 0;
  let somaBateriasKwh = 0;
  let somaBateriasKw = 0;
  let totalModulos = 0;
  let totalInversores = 0;
  let totalBaterias = 0;

  for (const item of itens) {
    const qtd = Number(item.quantidade) || 0;
    if (qtd <= 0) continue;

    const { snapshot } = item;

    if (snapshot.tipo === 'modulo') {
      totalModulos += qtd;
      somaWp += qtd * (Number(snapshot.potencia_wp) || 0);
    } else if (snapshot.tipo === 'inversor') {
      totalInversores += qtd;
      somaInversoresKw += qtd * (Number(snapshot.potencia_nominal_kw) || 0);
    } else if (snapshot.tipo === 'bateria') {
      totalBaterias += qtd;
      somaBateriasKwh += qtd * (Number(snapshot.capacidade_kwh) || 0);
      somaBateriasKw += qtd * (Number(snapshot.potencia_nominal_kw) || 0);
    }
  }

  const potenciaModulosKwp = arredondar(somaWp / 1000, 4);
  const potenciaInversoresKw = arredondar(somaInversoresKw, 4);
  const capacidadeBateriasKwh = arredondar(somaBateriasKwh, 4);
  const potenciaBateriasKw = arredondar(somaBateriasKw, 4);

  const relacaoCcCa =
    potenciaModulosKwp > 0 && potenciaInversoresKw > 0
      ? arredondar(potenciaModulosKwp / potenciaInversoresKw, 4)
      : null;

  const potenciaReferenciaKw =
    potenciaModulosKwp > 0 && potenciaInversoresKw > 0
      ? Math.min(potenciaModulosKwp, potenciaInversoresKw)
      : null;

  return {
    potenciaModulosKwp,
    potenciaInversoresKw,
    relacaoCcCa,
    capacidadeBateriasKwh,
    potenciaBateriasKw,
    potenciaReferenciaKw,
    rotuloReferencia: ROTULO_REFERENCIA_POTENCIA,
    totalModulos,
    totalInversores,
    totalBaterias,
  };
}
