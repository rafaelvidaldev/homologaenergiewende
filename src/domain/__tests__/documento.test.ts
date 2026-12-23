import { describe, expect, it } from 'vitest';
import {
  formatarCnpj,
  formatarCpf,
  formatarDocumento,
  limparDocumento,
  mascararDocumento,
  validarCnpj,
  validarCpf,
  validarDocumento,
} from '../documento';

describe('documento (CPF e CNPJ)', () => {
  it('limpa caracteres não numéricos', () => {
    expect(limparDocumento('123.456.789-09')).toBe('12345678909');
    expect(limparDocumento('11.222.333/0001-81')).toBe('11222333000181');
  });

  it('valida CPFs válidos', () => {
    expect(validarCpf('123.456.789-09')).toBe(true);
    expect(validarCpf('12345678909')).toBe(true);
    expect(validarCpf('52998224725')).toBe(true);
    expect(validarDocumento('123.456.789-09', 'fisica')).toBe(true);
  });

  it('rejeita CPFs inválidos', () => {
    expect(validarCpf('123.456.789-00')).toBe(false);
    expect(validarCpf('111.111.111-11')).toBe(false);
    expect(validarCpf('00000000000')).toBe(false);
    expect(validarCpf('123456789')).toBe(false);
    expect(validarDocumento('11.222.333/0001-81', 'fisica')).toBe(false);
  });

  it('valida CNPJs válidos', () => {
    expect(validarCnpj('11.222.333/0001-81')).toBe(true);
    expect(validarCnpj('11222333000181')).toBe(true);
    expect(validarCnpj('04.252.011/0001-10')).toBe(true);
    expect(validarDocumento('11.222.333/0001-81', 'juridica')).toBe(true);
  });

  it('rejeita CNPJs inválidos', () => {
    expect(validarCnpj('11.222.333/0001-82')).toBe(false);
    expect(validarCnpj('00.000.000/0000-00')).toBe(false);
    expect(validarCnpj('11111111111111')).toBe(false);
    expect(validarCnpj('112223330001')).toBe(false);
    expect(validarDocumento('123.456.789-09', 'juridica')).toBe(false);
  });

  it('formata CPF e CNPJ corretamente', () => {
    expect(formatarCpf('12345678909')).toBe('123.456.789-09');
    expect(formatarCnpj('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatarDocumento('12345678909', 'fisica')).toBe('123.456.789-09');
    expect(formatarDocumento('11222333000181', 'juridica')).toBe('11.222.333/0001-81');
  });

  it('mascara CPF e CNPJ para listagens', () => {
    expect(mascararDocumento('12345678909', 'fisica')).toBe('***.456.789-**');
    expect(mascararDocumento('11222333000181', 'juridica')).toBe('**.222.333/****-**');
    expect(mascararDocumento('12ABC34501DE35', 'juridica')).toBe('**.ABC.345/****-**');
  });

  it('valida e formata CNPJ alfanumérico conforme regra da Receita Federal', () => {
    expect(validarCnpj('12.ABC.345/01DE-35')).toBe(true);
    expect(validarCnpj('12abc34501de35')).toBe(true);
    expect(validarCnpj('12.ABC.345/01DE-36')).toBe(false);
    expect(validarCnpj('AAAAAAAAAAAA00')).toBe(false);
    expect(formatarCnpj('12abc34501de35')).toBe('12.ABC.345/01DE-35');
    expect(validarDocumento('12.ABC.345/01DE-35', 'juridica')).toBe(true);
  });
});
