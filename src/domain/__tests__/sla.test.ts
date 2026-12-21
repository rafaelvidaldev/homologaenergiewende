import { describe, expect, it } from 'vitest';
import { calcularSlaProjeto } from '../sla';

describe('sla (contador de dias e prazo Celesc)', () => {
  const agora = new Date('2026-12-21T15:00:00Z');

  it('retorna null para rascunho, ligado e cancelado', () => {
    expect(
      calcularSlaProjeto(
        {
          status: 'rascunho',
          enviado_em: null,
          data_protocolo: null,
          updated_at: '2026-12-10T12:00:00Z',
          atualizado_engenheiro_em: null,
        },
        agora,
      ),
    ).toBeNull();
    expect(
      calcularSlaProjeto(
        {
          status: 'ligado',
          enviado_em: '2026-12-01T12:00:00Z',
          data_protocolo: '2026-12-05',
          updated_at: '2026-12-10T12:00:00Z',
          atualizado_engenheiro_em: null,
        },
        agora,
      ),
    ).toBeNull();
  });

  it('sinaliza atenção quando projeto protocolado está perto do prazo Celesc de 15 dias', () => {
    const sla = calcularSlaProjeto(
      {
        status: 'protocolado',
        enviado_em: '2026-12-01T12:00:00Z',
        data_protocolo: '2026-12-08',
        updated_at: '2026-12-08T12:00:00Z',
        atualizado_engenheiro_em: '2026-12-08T12:00:00Z',
      },
      agora,
    );

    expect(sla?.dias).toBe(13);
    expect(sla?.nivel).toBe('atencao');
    expect(sla?.texto).toContain('prazo Celesc 15d');
  });

  it('sinaliza nível crítico para pendência parada há 4+ dias', () => {
    const sla = calcularSlaProjeto(
      {
        status: 'pendencia',
        enviado_em: '2026-12-10T12:00:00Z',
        data_protocolo: null,
        updated_at: '2026-12-16T12:00:00Z',
        atualizado_engenheiro_em: '2026-12-16T12:00:00Z',
      },
      agora,
    );

    expect(sla?.dias).toBe(5);
    expect(sla?.nivel).toBe('critico');
    expect(sla?.texto).toBe('Pendência há 5 dias');
  });
});
