import { describe, expect, it } from 'vitest';
import {
  avaliarSituacaoPrazo,
  calcularDataVencimentoIso,
  calcularDiasRestantes,
  dataCivilSaoPaulo,
} from '../prazos';

describe('prazos (America/Sao_Paulo)', () => {
  it('início na sexta com 3 dias úteis vence na quarta-feira', () => {
    // Sexta 2026-12-18 14:00 BRT -> Sáb/Dom pulam -> Seg(1), Ter(2), Qua(3) = 2026-12-23
    const venc = calcularDataVencimentoIso('2026-12-18T14:00:00-03:00', 3, 'uteis', []);
    expect(venc).toBe('2026-12-23T23:59:59-03:00');
  });

  it('pula feriado cadastrado inclusive na virada de mês e de ano', () => {
    // Quinta 2026-12-31 com 2 dias úteis, feriado em 2027-01-01 (Sexta):
    // 01/01 (feriado), 02/01 (sab), 03/01 (dom) pulam -> Seg 04/01 (1), Ter 05/01 (2)
    const venc = calcularDataVencimentoIso(
      '2026-12-31T10:00:00-03:00',
      2,
      'uteis',
      ['2027-01-01'],
    );
    expect(venc).toBe('2027-01-05T23:59:59-03:00');
  });

  it('perto da meia-noite segue o horário de São Paulo (UTC-3)', () => {
    // 2026-12-23T01:30:00Z ainda é 2026-12-22 22:30 em São Paulo
    expect(dataCivilSaoPaulo('2026-12-23T01:30:00Z')).toBe('2026-12-22');
  });

  it('calcula dias restantes para pausa e identifica atraso / vence em breve', () => {
    const restantes = calcularDiasRestantes(
      '2026-12-21T12:00:00-03:00',
      '2026-12-23T23:59:59-03:00',
      'uteis',
      [],
    );
    expect(restantes).toBe(2);

    const emBreve = avaliarSituacaoPrazo({
      status: 'em_analise',
      inicioEm: '2026-12-18T10:00:00-03:00',
      prazoEm: '2026-12-23T23:59:59-03:00',
      tipoContagem: 'uteis',
      antecedenciaAlertaDias: 2,
      agora: new Date('2026-12-21T12:00:00-03:00'),
    });
    expect(emBreve.situacao).toBe('vence_em_breve');

    const semHistorico = avaliarSituacaoPrazo({
      status: 'enviado',
      inicioEm: null,
      prazoEm: null,
    });
    expect(semHistorico.textoTempo).toBe('sem data');
    expect(semHistorico.situacao).toBe('sem_prazo');
  });
});
