import { describe, expect, it } from 'vitest';
import { calcularPotencias, ROTULO_REFERENCIA_POTENCIA } from '../potencias';
import type { ProjetoItem } from '../types';

describe('potencias', () => {
  it('calcula sistema híbrido com módulos, inversor e baterias', () => {
    const itens: ProjetoItem[] = [
      {
        equipamento_id: 'mod-1',
        quantidade: 12,
        snapshot: {
          tipo: 'modulo',
          marca: 'Canadian',
          modelo: 'HiKu7',
          potencia_wp: 620,
        },
      },
      {
        equipamento_id: 'inv-1',
        quantidade: 1,
        snapshot: {
          tipo: 'inversor',
          marca: 'Deye',
          modelo: 'SUN-6K',
          potencia_nominal_kw: 6,
          tipo_inversor: 'hibrido',
          fases: 'trifasico',
        },
      },
      {
        equipamento_id: 'bat-1',
        quantidade: 2,
        snapshot: {
          tipo: 'bateria',
          marca: 'Deye',
          modelo: 'SE-G5.1 Pro',
          capacidade_kwh: 5.12,
          potencia_nominal_kw: 2.5,
          tecnologia: 'LFP',
        },
      },
    ];

    const resumo = calcularPotencias(itens);

    expect(resumo.potenciaModulosKwp).toBe(7.44);
    expect(resumo.potenciaInversoresKw).toBe(6);
    expect(resumo.relacaoCcCa).toBe(1.24);
    expect(resumo.capacidadeBateriasKwh).toBe(10.24);
    expect(resumo.potenciaBateriasKw).toBe(5);
    expect(resumo.potenciaReferenciaKw).toBe(6);
    expect(resumo.rotuloReferencia).toBe(ROTULO_REFERENCIA_POTENCIA);
    expect(resumo.totalModulos).toBe(12);
    expect(resumo.totalInversores).toBe(1);
    expect(resumo.totalBaterias).toBe(2);
  });

  it('calcula sistema com múltiplos microinversores', () => {
    const itens: ProjetoItem[] = [
      {
        equipamento_id: 'mod-1',
        quantidade: 16,
        snapshot: {
          tipo: 'modulo',
          marca: 'Jinko',
          modelo: 'Tiger Neo',
          potencia_wp: 550,
        },
      },
      {
        equipamento_id: 'micro-1',
        quantidade: 4,
        snapshot: {
          tipo: 'inversor',
          marca: 'Hoymiles',
          modelo: 'HMS-2000-4T',
          potencia_nominal_kw: 2,
          tipo_inversor: 'microinversor',
          fases: 'bifasico',
        },
      },
    ];

    const resumo = calcularPotencias(itens);

    expect(resumo.potenciaModulosKwp).toBe(8.8);
    expect(resumo.potenciaInversoresKw).toBe(8);
    expect(resumo.relacaoCcCa).toBe(1.1);
    expect(resumo.capacidadeBateriasKwh).toBe(0);
    expect(resumo.potenciaBateriasKw).toBe(0);
    expect(resumo.potenciaReferenciaKw).toBe(8);
  });

  it('usa potência dos módulos como referência quando for menor que a dos inversores', () => {
    const itens: ProjetoItem[] = [
      {
        equipamento_id: 'mod-1',
        quantidade: 8,
        snapshot: {
          tipo: 'modulo',
          marca: 'Marca',
          modelo: 'Modelo',
          potencia_wp: 550,
        },
      },
      {
        equipamento_id: 'inv-1',
        quantidade: 1,
        snapshot: {
          tipo: 'inversor',
          marca: 'Marca',
          modelo: 'Modelo',
          potencia_nominal_kw: 5,
          tipo_inversor: 'string',
          fases: 'monofasico',
        },
      },
    ];

    const resumo = calcularPotencias(itens);
    expect(resumo.potenciaModulosKwp).toBe(4.4);
    expect(resumo.potenciaInversoresKw).toBe(5);
    expect(resumo.potenciaReferenciaKw).toBe(4.4);
  });

  it('retorna nulos quando não há módulos ou inversores', () => {
    const resumo = calcularPotencias([]);
    expect(resumo.potenciaModulosKwp).toBe(0);
    expect(resumo.potenciaInversoresKw).toBe(0);
    expect(resumo.relacaoCcCa).toBeNull();
    expect(resumo.potenciaReferenciaKw).toBeNull();
  });
});
