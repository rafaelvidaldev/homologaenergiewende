import { describe, expect, it } from 'vitest';
import { calcularAreaMetrosQuadrados, calcularDistanciaMetros } from '../geometria';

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
});
