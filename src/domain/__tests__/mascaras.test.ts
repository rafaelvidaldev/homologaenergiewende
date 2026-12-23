import { describe, expect, it } from 'vitest';
import { formatarCpf } from '../documento';
import {
  aplicarMascaraComCursor,
  formatarCoordenadaDigitada,
  formatarDataDigitada,
  formatarDecimalVirgulaDigitado,
  formatarUcDigitada,
} from '../mascaras';

describe('mascaras com preservação de cursor', () => {
  it('preserva posição lógica do cursor ao editar no meio do CPF', () => {
    // Usuário tinha "123.456.789-09" e inseriu "9" após o "2" -> "1293.456.789-09" com cursor após o "9" (pos 3)
    const res = aplicarMascaraComCursor('1293.456.789-09', 3, formatarCpf);
    expect(res.valor).toBe('129.345.678-90');
    expect(res.cursor).toBe(3);
  });

  it('formata data, UC, decimal com vírgula e coordenada', () => {
    expect(formatarDataDigitada('15051985')).toBe('15/05/1985');
    expect(formatarUcDigitada('0.000.000.000-00abc')).toBe('0.000.000.000-00');
    expect(formatarDecimalVirgulaDigitado('12.345')).toBe('12,34');
    expect(formatarCoordenadaDigitada('-27,00812345')).toBe('-27.0081234');
  });
});
