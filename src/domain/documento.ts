import type { TipoPessoa } from './types';

export function limparDocumento(valor: string): string {
  return valor.replace(/\D/g, '');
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

export function validarCnpj(valor: string): boolean {
  const digits = limparDocumento(valor);
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;

  const pesos1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const pesos2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  let soma = 0;
  for (let i = 0; i < 12; i++) {
    soma += Number(digits[i]) * (pesos1[i] ?? 0);
  }
  let resto = soma % 11;
  const digito1 = resto < 2 ? 0 : 11 - resto;
  if (digito1 !== Number(digits[12])) return false;

  soma = 0;
  for (let i = 0; i < 13; i++) {
    soma += Number(digits[i]) * (pesos2[i] ?? 0);
  }
  resto = soma % 11;
  const digito2 = resto < 2 ? 0 : 11 - resto;
  return digito2 === Number(digits[13]);
}

export function validarDocumento(valor: string, tipoPessoa?: TipoPessoa): boolean {
  const digits = limparDocumento(valor);
  if (tipoPessoa === 'fisica') return validarCpf(digits);
  if (tipoPessoa === 'juridica') return validarCnpj(digits);
  if (digits.length === 11) return validarCpf(digits);
  if (digits.length === 14) return validarCnpj(digits);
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
  const digits = limparDocumento(valor).slice(0, 14);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  if (digits.length <= 12) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

export function formatarDocumento(valor: string, tipoPessoa?: TipoPessoa): string {
  const digits = limparDocumento(valor);
  if (tipoPessoa === 'fisica') return formatarCpf(digits);
  if (tipoPessoa === 'juridica') return formatarCnpj(digits);
  return digits.length > 11 ? formatarCnpj(digits) : formatarCpf(digits);
}

export function mascararDocumento(valor: string, tipoPessoa?: TipoPessoa): string {
  const digits = limparDocumento(valor);
  if (!digits) return '';

  const isCnpj = tipoPessoa === 'juridica' || (!tipoPessoa && digits.length > 11);
  if (isCnpj) {
    if (digits.length < 14) return '**.***.***/****-**';
    return `**.${digits.slice(2, 5)}.${digits.slice(5, 8)}/****-**`;
  }

  if (digits.length < 11) return '***.***.***-**';
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}
