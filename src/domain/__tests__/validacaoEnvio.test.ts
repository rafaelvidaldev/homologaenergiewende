import { describe, expect, it } from 'vitest';
import { validarParaEnvio, type DadosProjetoEnvio } from '../validacaoEnvio';
import type { ProjetoAnexo, ProjetoItem } from '../types';

function dadosValidos(overrides: Partial<DadosProjetoEnvio> = {}): DadosProjetoEnvio {
  return {
    tipo_pessoa: 'fisica',
    nome: 'João da Silva',
    documento: '12345678909',
    data_nascimento: '1980-02-01',
    email: 'joao@email.com',
    telefone: '49999990000',
    numero_uc: '12345678',
    tipo_ligacao: 'trifasico',
    cep: '89560000',
    logradouro: 'Rua Exemplo',
    numero: '123',
    bairro: 'Centro',
    cidade: 'Videira',
    uf: 'SC',
    latitude: -27.008,
    longitude: -51.152,
    tipo_instalacao: 'telhado',
    tipo_telhado: 'fibrocimento',
    ...overrides,
  };
}

const itensValidos: Pick<ProjetoItem, 'quantidade' | 'snapshot'>[] = [
  {
    quantidade: 12,
    snapshot: { tipo: 'modulo', marca: 'Canadian', modelo: 'HiKu7', potencia_wp: 620 },
  },
  {
    quantidade: 1,
    snapshot: {
      tipo: 'inversor',
      marca: 'Deye',
      modelo: 'SUN-6K',
      potencia_nominal_kw: 6,
      fases: 'trifasico',
    },
  },
];

const anexosCompletos: Pick<ProjetoAnexo, 'categoria'>[] = [
  { categoria: 'fatura' },
  { categoria: 'foto_padrao' },
  { categoria: 'documento_cliente' },
];

describe('validacaoEnvio', () => {
  it('aprova projeto completo com todos os anexos recomendados', () => {
    const res = validarParaEnvio(dadosValidos(), itensValidos, anexosCompletos);
    expect(res.podeEnviar).toBe(true);
    expect(res.erros).toHaveLength(0);
    expect(res.avisos).toHaveLength(0);
  });

  it('permite envio sem anexos, mas emite os três avisos não bloqueantes', () => {
    const res = validarParaEnvio(dadosValidos(), itensValidos, []);
    expect(res.podeEnviar).toBe(true);
    expect(res.erros).toHaveLength(0);
    expect(res.avisos.map((a) => a.categoria)).toEqual([
      'fatura',
      'foto_padrao',
      'documento_cliente',
    ]);
  });

  it('bloqueia envio quando faltam campos obrigatórios ou equipamentos', () => {
    const res = validarParaEnvio(
      dadosValidos({
        nome: '',
        documento: '11111111111',
        data_nascimento: null,
        latitude: null,
        longitude: null,
      }),
      [],
      [],
    );

    expect(res.podeEnviar).toBe(false);
    const campos = res.erros.map((e) => e.campo);
    expect(campos).toContain('nome');
    expect(campos).toContain('documento');
    expect(campos).toContain('data_nascimento');
    expect(campos).toContain('coordenadas');
    expect(campos).toContain('equipamentos_modulos');
    expect(campos).toContain('equipamentos_inversores');
  });

  it('permite envio sem e-mail e sem telefone (campos opcionais)', () => {
    const res = validarParaEnvio(
      dadosValidos({ email: '', telefone: '' }),
      itensValidos,
      anexosCompletos,
    );
    expect(res.podeEnviar).toBe(true);
    expect(res.erros).toHaveLength(0);
  });

  it('bloqueia envio quando soma de créditos de beneficiárias ultrapassa 100%', () => {
    const res = validarParaEnvio(
      dadosValidos({
        beneficiarias: [
          {
            id: '1',
            numero_uc: '111',
            titular: 'A',
            documento: '',
            endereco: '',
            distribuidora: 'Celesc',
            percentual: 60,
            observacoes: '',
          },
          {
            id: '2',
            numero_uc: '222',
            titular: 'B',
            documento: '',
            endereco: '',
            distribuidora: 'Celesc',
            percentual: 50,
            observacoes: '',
          },
        ],
      }),
      itensValidos,
      anexosCompletos,
    );
    expect(res.podeEnviar).toBe(false);
    expect(res.erros.map((e) => e.campo)).toContain('secao-creditos');
  });

  it('não exige data de nascimento para pessoa jurídica', () => {
    const res = validarParaEnvio(
      dadosValidos({
        tipo_pessoa: 'juridica',
        documento: '11222333000181',
        data_nascimento: null,
      }),
      itensValidos,
      anexosCompletos,
    );
    expect(res.podeEnviar).toBe(true);
    expect(res.erros).toHaveLength(0);
  });
});
