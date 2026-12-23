export interface ResultadoMascara {
  valor: string;
  cursor: number;
}

/**
 * Aplica uma função de formatação mantendo a posição lógica do cursor
 * (funciona ao digitar no meio, colar ou apagar caracteres).
 */
export function aplicarMascaraComCursor(
  valorAtual: string,
  cursorAtual: number | null,
  formatador: (valor: string) => string,
  ehCharSignificativo: (char: string) => boolean = (c) => /[a-zA-Z0-9]/.test(c),
): ResultadoMascara {
  const pos = cursorAtual ?? valorAtual.length;
  let significativosAntes = 0;
  for (let i = 0; i < Math.min(pos, valorAtual.length); i++) {
    if (ehCharSignificativo(valorAtual[i] ?? '')) {
      significativosAntes += 1;
    }
  }

  const formatado = formatador(valorAtual);
  if (significativosAntes === 0) {
    return { valor: formatado, cursor: 0 };
  }

  let contados = 0;
  for (let i = 0; i < formatado.length; i++) {
    if (ehCharSignificativo(formatado[i] ?? '')) {
      contados += 1;
      if (contados === significativosAntes) {
        return { valor: formatado, cursor: i + 1 };
      }
    }
  }

  return { valor: formatado, cursor: formatado.length };
}

export function formatarDataDigitada(valor: string): string {
  const digits = valor.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function formatarUcDigitada(valor: string): string {
  return valor.replace(/[^\d.-]/g, '').slice(0, 30);
}

export function formatarDecimalVirgulaDigitado(valor: string, maxCasas = 2): string {
  const limpo = valor.replace(/\./g, ',').replace(/[^\d,]/g, '');
  const idx = limpo.indexOf(',');
  if (idx === -1) return limpo;
  const inteiro = limpo.slice(0, idx);
  const decimal = limpo.slice(idx + 1).replace(/,/g, '').slice(0, maxCasas);
  return `${inteiro},${decimal}`;
}

export function formatarCoordenadaDigitada(valor: string): string {
  const trimmed = valor.trimStart();
  const negativo = trimmed.startsWith('-');
  const semSinal = trimmed.replace(/-/g, '').replace(/,/g, '.').replace(/[^\d.]/g, '');
  const idx = semSinal.indexOf('.');
  const normalizado =
    idx === -1
      ? semSinal
      : `${semSinal.slice(0, idx)}.${semSinal.slice(idx + 1).replace(/\./g, '').slice(0, 7)}`;
  return `${negativo ? '-' : ''}${normalizado}`;
}
