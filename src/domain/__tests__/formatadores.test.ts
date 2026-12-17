import { describe, expect, it } from 'vitest';
import {
  formatarCep,
  formatarCoordenada,
  formatarData,
  formatarNumero,
  formatarNumeroFlexivel,
  formatarTelefone,
  normalizarDataIso,
} from '../formatadores';

describe('formatadores', () => {
  it('formata telefone celular e fixo', () => {
    expect(formatarTelefone('49999990000')).toBe('(49) 99999-0000');
    expect(formatarTelefone('4935662831')).toBe('(49) 3566-2831');
  });

  it('formata CEP', () => {
    expect(formatarCep('89560000')).toBe('89560-000');
  });

  it('formata datas YYYY-MM-DD e meia-noite UTC sem deslocamento de fuso', () => {
    expect(formatarData('1980-02-01')).toBe('01/02/1980');
    expect(formatarData('1980-02-01T00:00:00.000Z')).toBe('01/02/1980');
    expect(formatarData('2026-12-17')).toBe('17/12/2026');
    expect(normalizarDataIso('1980-02-01T00:00:00.000Z')).toBe('1980-02-01');
    expect(normalizarDataIso('1980-02-01')).toBe('1980-02-01');
    expect(formatarData(null)).toBe('');
  });

  it('formata números em pt-BR', () => {
    expect(formatarNumero(7.44, 2)).toBe('7,44');
    expect(formatarNumero(6, 2)).toBe('6,00');
    expect(formatarNumeroFlexivel(6)).toBe('6');
    expect(formatarNumeroFlexivel(5.12)).toBe('5,12');
    expect(formatarNumeroFlexivel(2.5)).toBe('2,5');
  });

  it('formata coordenadas com 6 casas decimais', () => {
    expect(formatarCoordenada(-27.008)).toBe('-27.008000');
    expect(formatarCoordenada(-51.152)).toBe('-51.152000');
  });
});
