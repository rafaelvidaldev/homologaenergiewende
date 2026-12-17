import { describe, expect, it } from 'vitest';
import {
  criarChaveRascunhoNovo,
  criarChaveRascunhoProjeto,
  temDadosPreenchidosNoPayload,
} from '@/lib/rascunhoLocal';
import type { ProjetoSalvarPayload } from '@/services/projetos';

function payloadVazio(overrides: Partial<ProjetoSalvarPayload> = {}): ProjetoSalvarPayload {
  return {
    tipo_pessoa: 'fisica',
    nome: '',
    documento: '',
    data_nascimento: null,
    email: '',
    telefone: '',
    numero_uc: '',
    distribuidora: 'Celesc',
    tipo_ligacao: null,
    classificacao_uc: null,
    disjuntor_geral_a: null,
    cep: '',
    logradouro: '',
    numero: '',
    complemento: null,
    bairro: '',
    cidade: '',
    uf: 'SC',
    latitude: null,
    longitude: null,
    demarcacoes: [],
    tipo_instalacao: 'telhado',
    tipo_telhado: null,
    situacao_ambiental: null,
    observacoes_ambiental: null,
    beneficiarias: [],
    observacoes: null,
    ...overrides,
  };
}

describe('rascunhoLocal', () => {
  it('gera chaves estáveis para rascunho novo e projeto existente', () => {
    expect(criarChaveRascunhoNovo('abc-123')).toBe('novo:abc-123');
    expect(criarChaveRascunhoProjeto('proj-999')).toBe('projeto:proj-999');
  });

  it('retorna false quando o formulário está vazio (evita criar rascunho vazio)', () => {
    expect(temDadosPreenchidosNoPayload(payloadVazio(), [], [])).toBe(false);
  });

  it('detecta preenchimento por campo, coordenada, item ou anexo', () => {
    expect(temDadosPreenchidosNoPayload(payloadVazio({ nome: 'Maria' }), [], [])).toBe(true);
    expect(
      temDadosPreenchidosNoPayload(payloadVazio({ latitude: -27.008, longitude: -51.152 }), [], []),
    ).toBe(true);
    expect(
      temDadosPreenchidosNoPayload(payloadVazio(), [], [{ categoria: 'fatura' }]),
    ).toBe(true);
  });
});
