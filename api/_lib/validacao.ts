const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UC_REGEX = /^[\d.\-\s]+$/;

function limparDigitos(valor: unknown): string {
  return String(valor ?? '').replace(/\D/g, '');
}

function validarCpf(valor: unknown): boolean {
  const digits = limparDigitos(valor);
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

function validarCnpj(valor: unknown): boolean {
  const limpo = String(valor ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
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

function normalizarDataIso(valor: unknown): string {
  if (!valor) return '';
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return '';
    return valor.toISOString().slice(0, 10);
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(valor).trim());
  return match?.[1] ?? '';
}

function hojeIsoSp(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export interface ItemServidorValidacao {
  quantidade: number;
  snapshot: Record<string, unknown>;
}

export function validarEnvioServidor(
  projeto: Record<string, unknown>,
  itens: readonly ItemServidorValidacao[],
): string[] {
  const erros: string[] = [];
  const tipoPessoa = projeto.tipo_pessoa === 'juridica' ? 'juridica' : 'fisica';

  if (!String(projeto.nome ?? '').trim()) {
    erros.push(
      tipoPessoa === 'juridica'
        ? 'Informe a razão social do cliente.'
        : 'Informe o nome completo do cliente.',
    );
  }

  const docValido =
    tipoPessoa === 'juridica' ? validarCnpj(projeto.documento) : validarCpf(projeto.documento);
  if (!docValido) {
    erros.push(tipoPessoa === 'juridica' ? 'Informe um CNPJ válido.' : 'Informe um CPF válido.');
  }

  if (tipoPessoa === 'fisica') {
    const dataNasc = normalizarDataIso(projeto.data_nascimento);
    if (!dataNasc) {
      erros.push('Informe a data de nascimento do cliente.');
    } else if (dataNasc > hojeIsoSp()) {
      erros.push('A data de nascimento não pode ser futura.');
    }
  }

  const email = String(projeto.email ?? '').trim();
  if (email.length > 0 && !EMAIL_REGEX.test(email)) {
    erros.push('Informe um e-mail válido.');
  }

  const telefone = limparDigitos(projeto.telefone);
  if (telefone.length > 0 && (telefone.length < 10 || telefone.length > 11)) {
    erros.push('Informe um telefone válido com DDD.');
  }

  const uc = String(projeto.numero_uc ?? '').trim();
  if (!uc) {
    erros.push('Informe o número da unidade consumidora (UC).');
  } else if (!UC_REGEX.test(uc) || !/\d/.test(uc)) {
    erros.push('A UC não pode conter letras (aceita números, pontos e hífen).');
  }

  if (!projeto.tipo_ligacao) {
    erros.push('Selecione o tipo de ligação.');
  }

  if (limparDigitos(projeto.cep).length !== 8) {
    erros.push('Informe um CEP válido com 8 dígitos.');
  }
  if (!String(projeto.logradouro ?? '').trim()) erros.push('Informe o logradouro.');
  if (!String(projeto.numero ?? '').trim()) erros.push('Informe o número do endereço.');
  if (!String(projeto.bairro ?? '').trim()) erros.push('Informe o bairro.');
  if (!String(projeto.cidade ?? '').trim()) erros.push('Informe a cidade.');
  if (String(projeto.uf ?? '').trim().length !== 2) erros.push('Informe a UF com 2 letras.');

  const lat = projeto.latitude != null ? Number(projeto.latitude) : NaN;
  const lng = projeto.longitude != null ? Number(projeto.longitude) : NaN;
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    erros.push('Marque a localização no mapa ou informe latitude e longitude válidas.');
  }

  if (!projeto.tipo_instalacao) {
    erros.push('Selecione o tipo de instalação.');
  } else if (projeto.tipo_instalacao === 'telhado' && !projeto.tipo_telhado) {
    erros.push('Selecione o tipo de telhado.');
  }

  const temModulo = itens.some(
    (i) => i.snapshot?.tipo === 'modulo' && Number.isInteger(Number(i.quantidade)) && Number(i.quantidade) >= 1,
  );
  if (!temModulo) erros.push('Adicione pelo menos 1 módulo fotovoltaico.');

  const temInversor = itens.some(
    (i) => i.snapshot?.tipo === 'inversor' && Number.isInteger(Number(i.quantidade)) && Number(i.quantidade) >= 1,
  );
  if (!temInversor) erros.push('Adicione pelo menos 1 inversor.');

  return erros;
}
