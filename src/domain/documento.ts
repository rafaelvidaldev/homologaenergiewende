import type { TipoPessoa } from './types';

export function limparDocumento(valor: string, tipoPessoa?: TipoPessoa): string {
  const upper = valor.toUpperCase();
  if (tipoPessoa === 'fisica') {
    return upper.replace(/\D/g, '');
  }
  if (tipoPessoa === 'juridica' || /[A-Z]/.test(upper)) {
    return upper.replace(/[^A-Z0-9]/g, '');
  }
  return upper.replace(/\D/g, '');
}

export function validarCpf(valor: string): boolean {
  const digits = limparDocumento(valor);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let soma = 0;
  for (let i = 0; i < 9; i++) {
    soma += Number(digits[i]) * (10 - i);
  }
  let resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  if (resto !== Number(digits[9])) return false;

  soma = 0;
  for (let i = 0; i < 10; i++) {
    soma += Number(digits[i]) * (11 - i);
  }
  resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  return resto === Number(digits[10]);
}

/**
 * Valida CNPJ numérico tradicional e CNPJ alfanumérico (IN RFB nº 2.229/2024):
 * - 12 primeiros caracteres alfanuméricos [A-Z0-9], convertidos por (ASCII - 48);
 * - 2 últimos dígitos verificadores sempre numéricos [0-9].
 */
export function validarCnpj(valor: string): boolean {
  const limpo = limparDocumento(valor, 'juridica');
  if (limpo.length !== 14) return false;
  if (!/^[A-Z0-9]{12}\d{2}$/.test(limpo)) return false;
  if (/^(.)\1{13}$/.test(limpo)) return false;

  const pesos1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const pesos2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const valorChar = (ch: string) => ch.charCodeAt(0) - 48;

  let soma = 0;
  for (let i = 0; i < 12; i++) {
    soma += valorChar(limpo[i] ?? '0') * (pesos1[i] ?? 0);
  }
  let resto = soma % 11;
  const digito1 = resto < 2 ? 0 : 11 - resto;
  if (digito1 !== Number(limpo[12])) return false;

  soma = 0;
  for (let i = 0; i < 13; i++) {
    soma += valorChar(limpo[i] ?? '0') * (pesos2[i] ?? 0);
  }
  resto = soma % 11;
  const digito2 = resto < 2 ? 0 : 11 - resto;
  return digito2 === Number(limpo[13]);
}

export function validarDocumento(valor: string, tipoPessoa?: TipoPessoa): boolean {
  const limpo = limparDocumento(valor, tipoPessoa);
  if (tipoPessoa === 'fisica') return validarCpf(limpo);
  if (tipoPessoa === 'juridica') return validarCnpj(limpo);
  if (limpo.length === 11 && /^\d{11}$/.test(limpo)) return validarCpf(limpo);
  if (limpo.length === 14) return validarCnpj(limpo);
  return false;
}

export function formatarCpf(valor: string): string {
  const digits = limparDocumento(valor).slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  }
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function formatarCnpj(valor: string): string {
  const limpo = limparDocumento(valor, 'juridica').slice(0, 14);
  const base = limpo.slice(0, 12);
  const dv = limpo.slice(12).replace(/\D/g, '');
  const chars = `${base}${dv}`;
  if (chars.length <= 2) return chars;
  if (chars.length <= 5) return `${chars.slice(0, 2)}.${chars.slice(2)}`;
  if (chars.length <= 8) return `${chars.slice(0, 2)}.${chars.slice(2, 5)}.${chars.slice(5)}`;
  if (chars.length <= 12) {
    return `${chars.slice(0, 2)}.${chars.slice(2, 5)}.${chars.slice(5, 8)}/${chars.slice(8)}`;
  }
  return `${chars.slice(0, 2)}.${chars.slice(2, 5)}.${chars.slice(5, 8)}/${chars.slice(8, 12)}-${chars.slice(12)}`;
}

export function formatarDocumento(valor: string, tipoPessoa?: TipoPessoa): string {
  const limpo = limparDocumento(valor, tipoPessoa);
  if (tipoPessoa === 'fisica') return formatarCpf(limpo);
  if (tipoPessoa === 'juridica') return formatarCnpj(limpo);
  return limpo.length > 11 || /[A-Z]/.test(limpo) ? formatarCnpj(limpo) : formatarCpf(limpo);
}

export function mascararDocumento(valor: string, tipoPessoa?: TipoPessoa): string {
  const limpo = limparDocumento(valor, tipoPessoa);
  if (!limpo) return '';

  const isCnpj =
    tipoPessoa === 'juridica' || (!tipoPessoa && (limpo.length > 11 || /[A-Z]/.test(limpo)));
  if (isCnpj) {
    if (limpo.length < 14) return '**.***.***/****-**';
    return `**.${limpo.slice(2, 5)}.${limpo.slice(5, 8)}/****-**`;
  }

  if (limpo.length < 11) return '***.***.***-**';
  return `***.${limpo.slice(3, 6)}.${limpo.slice(6, 9)}-**`;
}
