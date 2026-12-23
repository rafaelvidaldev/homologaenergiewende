import { describe, expect, it } from 'vitest';
import {
  calcularAnguloMaiorAresta,
  calcularAreaMetrosQuadrados,
  calcularDistanciaMetros,
  calcularLados,
  criarRetanguloDeDoisPontos,
  duplicarDemarcacao,
  encontrarVerticeProximo,
  gerarArranjoPlacas,
  inserirVerticeEmAresta,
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

  it('gera arranjo de placas em escala métrica real e calcula ângulo do telhado', () => {
    const arranjo = gerarArranjoPlacas([-27.008, -51.152], {
      linhas: 2,
      colunas: 6,
      larguraM: 1.13,
      alturaM: 2.28,
      espacamentoM: 0.02,
      anguloGraus: 15,
      orientacao: 'retrato',
    });
    expect(arranjo.totalPlacas).toBe(12);
    expect(arranjo.placas).toHaveLength(12);
    expect(arranjo.contorno).toHaveLength(4);
    expect(arranjo.areaTotalM2).toBeCloseTo(12 * 1.13 * 2.28, 1);

    const inserido = inserirVerticeEmAresta(
      [
        [0, 0],
        [0, 2],
        [2, 2],
      ],
      0,
      [0, 1],
    );
    expect(inserido).toHaveLength(4);
    expect(inserido[1]).toEqual([0, 1]);

    const ang = calcularAnguloMaiorAresta([
      [-27.0, -51.15],
      [-27.0, -51.151],
      [-27.0001, -51.151],
      [-27.0001, -51.15],
    ]);
    expect(Math.abs(ang === -180 ? 180 : ang)).toBe(180);
  });
});
