import { describe, expect, it } from 'vitest';
import {
  CAMPOS_PERMITIDOS_API_PUBLICA,
  montarRespostaPublicaCliente,
} from '../linkCliente';

describe('linkCliente (whitelist e LGPD)', () => {
  it('retorna apenas os campos permitidos na API pública', () => {
    const res = montarRespostaPublicaCliente({
      status: 'protocolado',
      tipoPessoa: 'fisica',
      nome: 'João da Silva',
      cidade: 'Videira',
      potenciaModulosKwp: 7.44,
      dataUltimaMudanca: '2026-12-20T12:00:00Z',
      mensagemCliente: 'Aguardando vistoria',
      mensagemLiberada: true,
    });

    expect(Object.keys(res).sort()).toEqual([...CAMPOS_PERMITIDOS_API_PUBLICA].sort());
    expect(res.primeiroNome).toBe('João');
    expect(res.etapaAtual).toBe('Em análise na Celesc');
  });

  it('oculta nome para pessoa jurídica e esconde pendência usando etapa anterior', () => {
    const res = montarRespostaPublicaCliente({
      status: 'pendencia',
      statusAntesPendencia: 'em_analise',
      tipoPessoa: 'juridica',
      nome: 'Empresa Exemplo Ltda',
      cidade: 'Caçador',
      potenciaModulosKwp: 12.4,
      dataUltimaMudanca: '2026-12-21T12:00:00Z',
    });

    expect(res.primeiroNome).toBeNull();
    expect(res.etapaAtual).toBe('Projeto enviado');
  });

  it('para projeto cancelado não retorna nenhum dado do projeto', () => {
    const res = montarRespostaPublicaCliente({
      status: 'cancelado',
      tipoPessoa: 'fisica',
      nome: 'Maria Oliveira',
      cidade: 'Videira',
      potenciaModulosKwp: 5.5,
      dataUltimaMudanca: '2026-12-21T12:00:00Z',
      mensagemCliente: 'Texto interno',
      mensagemLiberada: true,
    });

    expect(res.cancelado).toBe(true);
    expect(res.etapaAtual).toBe('Entre em contato com a EnergieWende');
    expect(res.primeiroNome).toBeNull();
    expect(res.cidade).toBeNull();
    expect(res.potenciaModulosKwp).toBeNull();
    expect(res.dataUltimaMudanca).toBeNull();
    expect(res.mensagemCliente).toBeNull();
  });
});
