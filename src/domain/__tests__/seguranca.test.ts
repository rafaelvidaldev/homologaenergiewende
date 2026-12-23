import { describe, expect, it } from 'vitest';
import { escaparHtml, protegerCelulaPlanilha, sanitizarUrlSegura } from '../seguranca';

describe('seguranca', () => {
  it('escapa payloads de XSS sem bloquear apóstrofos e & legítimos', () => {
    const entrada = `<script>alert("xss")</script> & D'Ávila`;
    const escapado = escaparHtml(entrada);

    expect(escapado).not.toContain('<script>');
    expect(escapado).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; D&#39;Ávila');
  });

  it('aceita apenas URLs http/https e bloqueia esquemas perigosos', () => {
    expect(sanitizarUrlSegura('https://homologa.energiewende.com.br/painel')).toBe(
      'https://homologa.energiewende.com.br/painel',
    );
    expect(sanitizarUrlSegura('http://localhost:5173')).toBe('http://localhost:5173/');
    expect(sanitizarUrlSegura('javascript:alert(1)')).toBe('');
    expect(sanitizarUrlSegura('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(sanitizarUrlSegura('vbscript:msgbox(1)')).toBe('');
    expect(sanitizarUrlSegura('')).toBe('');
  });

  it('neutraliza fórmulas em CSV/Excel sem alterar textos comuns', () => {
    expect(protegerCelulaPlanilha('=CMD|"/C calc"!A0')).toBe(`'=CMD|"/C calc"!A0`);
    expect(protegerCelulaPlanilha('+1+1')).toBe(`'+1+1`);
    expect(protegerCelulaPlanilha('-2+3')).toBe(`'-2+3`);
    expect(protegerCelulaPlanilha('@SUM(A1:A2)')).toBe(`'@SUM(A1:A2)`);
    expect(protegerCelulaPlanilha("D'Ávila & Filhos Ltda.")).toBe("D'Ávila & Filhos Ltda.");
  });
});
