/**
 * Escapa caracteres especiais HTML sem bloquear ou corromper caracteres legítimos
 * como apóstrofos, acentos ou "&" em textos exibidos ou exportados.
 */
export function escaparHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Permite somente URLs http:// ou https:// (bloqueando javascript:, data:, vbscript:, etc.).
 */
export function sanitizarUrlSegura(url: string | null | undefined): string {
  const limpa = (url ?? '').trim();
  if (!limpa) return '';
  try {
    const parsed = new URL(limpa);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Protege células exportadas para CSV/Excel contra formula injection
 * (valores iniciados por =, +, -, @, tab ou CR), preservando textos legítimos.
 */
export function protegerCelulaPlanilha(valor: string | number | null | undefined): string {
  if (valor == null) return '';
  const texto = String(valor);
  if (/^[=+\-@\t\r]/.test(texto)) {
    return `'${texto}`;
  }
  return texto;
}
