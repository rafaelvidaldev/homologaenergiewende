import { describe, expect, it } from 'vitest';
import {
  calcularAreaMetrosQuadrados,
  calcularDistanciaMetros,
  calcularLados,
  criarRetanguloDeDoisPontos,
  duplicarDemarcacao,
  encontrarVerticeProximo,
  rotacionarPontos,
} from '../geometria';

describe('geometria (área m² e distância m)', () => {
  it('calcula distância aproximada de 111 m para 0.001 grau de latitude', () => {
    const dist = calcularDistanciaMetros([
      [-27.0, -51.15],
      [-27.001, -51.15],
    ]);
    expect(dist).toBeGreaterThan(108);
    expect(dist).toBeLessThan(114);
  });

  it('calcula área de um retângulo ~10m x 10m no telhado', () => {
    // ~0.00009 deg lat ≈ 10 m; ~0.000101 deg lng em -27° ≈ 10 m
    const area = calcularAreaMetrosQuadrados([
      [-27.0, -51.15],
      [-27.0, -51.150101],
      [-27.00009, -51.150101],
      [-27.00009, -51.15],
    ]);
    expect(area).toBeGreaterThan(95);
    expect(area).toBeLessThan(105);
  });

  it('retorna 0 para polígonos ou linhas com vértices insuficientes', () => {
    expect(calcularAreaMetrosQuadrados([[-27, -51]])).toBe(0);
    expect(calcularDistanciaMetros([[-27, -51]])).toBe(0);
  });

  it('cria retângulo, rotaciona preservando área, calcula lados e faz snap em vértice', () => {
    const ret = criarRetanguloDeDoisPontos([-27.0, -51.15], [-27.00009, -51.150101]);
    expect(ret).toHaveLength(4);
    const areaAntes = calcularAreaMetrosQuadrados(ret);
    const rotacionado = rotacionarPontos(ret, 45);
    const areaDepois = calcularAreaMetrosQuadrados(rotacionado);
    expect(Math.abs(areaDepois - areaAntes)).toBeLessThan(1.5);

    const lados = calcularLados(ret, true);
    expect(lados).toHaveLength(4);
    expect(lados[0]!.metros).toBeGreaterThan(8);

    const dup = duplicarDemarcacao(
      {
        id: '1',
        tipo: 'poligono',
        categoria: 'area_modulos',
        rotulo: 'Telhado 1',
        coordenadas: ret,
        areaM2: areaAntes,
      },
      '2',
    );
    expect(dup.id).toBe('2');
    expect(dup.rotulo).toBe('Telhado 1 (cópia)');

    const snap = encontrarVerticeProximo([-27.000005, -51.150005], [
      {
        id: '1',
        tipo: 'poligono',
        categoria: 'area_modulos',
        rotulo: 'Telhado 1',
        coordenadas: ret,
      },
    ], 2);
    expect(snap).toEqual([-27.0, -51.15]);
  });
});
