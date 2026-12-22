import { describe, expect, it } from 'vitest';
import {
  validarCampoProjeto,
  validarParaEnvio,
  validarQuantidadeEquipamento,
  type DadosProjetoEnvio,
} from '../validacaoEnvio';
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
  { categoria: 'procuracao' },
];

const itensValidosComInmetro: Pick<ProjetoItem, 'quantidade' | 'snapshot'>[] = [
  {
    quantidade: 12,
    snapshot: {
      tipo: 'modulo',
      marca: 'Canadian',
      modelo: 'HiKu7',
      potencia_wp: 620,
      registro_inmetro: '001234/2025',
    },
  },
  {
    quantidade: 1,
    snapshot: {
      tipo: 'inversor',
      marca: 'Deye',
      modelo: 'SUN-6K',
      potencia_nominal_kw: 6,
      fases: 'trifasico',
      registro_inmetro: '005678/2025',
    },
  },
];

describe('validacaoEnvio', () => {
  it('aprova projeto completo com todos os anexos recomendados', () => {
    const res = validarParaEnvio(dadosValidos(), itensValidosComInmetro, anexosCompletos);
    expect(res.podeEnviar).toBe(true);
    expect(res.erros).toHaveLength(0);
    expect(res.avisos).toHaveLength(0);
  });

  it('permite envio sem anexos, mas emite os avisos de anexos não bloqueantes', () => {
    const res = validarParaEnvio(dadosValidos(), itensValidosComInmetro, []);
    expect(res.podeEnviar).toBe(true);
    expect(res.erros).toHaveLength(0);
    expect(res.avisos.map((a) => a.categoria)).toEqual([
      'fatura',
      'foto_padrao',
      'documento_cliente',
      'procuracao',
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
      itensValidosComInmetro,
      anexosCompletos,
    );
    expect(res.podeEnviar).toBe(true);
    expect(res.erros).toHaveLength(0);
  });

  it('rejeita CPF repetido, data futura, e-mail "teste@" e UC com letras', () => {
    expect(
      validarCampoProjeto('documento', dadosValidos({ documento: '111.111.111-11' })),
    ).toBeTruthy();
    expect(
      validarCampoProjeto(
        'data_nascimento',
        dadosValidos({ data_nascimento: '2999-01-01' }),
        '2026-12-22',
      ),
    ).toBeTruthy();
    expect(validarCampoProjeto('email', dadosValidos({ email: 'teste@' }))).toBeTruthy();
    expect(validarCampoProjeto('numero_uc', dadosValidos({ numero_uc: '123abc' }))).toBeTruthy();
    expect(
      validarCampoProjeto('numero_uc', dadosValidos({ numero_uc: '0.000.000.000-00' })),
    ).toBeNull();
  });

  it('rejeita quantidade negativa, zero ou decimal para equipamentos', () => {
    expect(validarQuantidadeEquipamento('-5').valida).toBe(false);
    expect(validarQuantidadeEquipamento('0').valida).toBe(false);
    expect(validarQuantidadeEquipamento('1.5').valida).toBe(false);
    expect(validarQuantidadeEquipamento('12')).toEqual({ valida: true, valor: 12 });
  });

  it('gera alertas amarelos para CC/CA fora da faixa, inversor monofásico em trifásico e sem Inmetro', () => {
    const itensAlerta: Pick<ProjetoItem, 'quantidade' | 'snapshot'>[] = [
      {
        quantidade: 101,
        snapshot: { tipo: 'modulo', marca: 'Marca A', modelo: 'M365', potencia_wp: 365 },
      },
      {
        quantidade: 1,
        snapshot: {
          tipo: 'inversor',
          marca: 'Marca B',
          modelo: 'I5',
          potencia_nominal_kw: 5,
          fases: 'monofasico',
          registro_inmetro: '001111/2025',
        },
      },
    ];
    const res = validarParaEnvio(
      dadosValidos({ tipo_ligacao: 'trifasico' }),
      itensAlerta,
      anexosCompletos,
      { cidadeDoPino: 'Caçador' },
    );
    expect(res.podeEnviar).toBe(true);
    const tipos = res.avisos.map((a) => a.categoria);
    expect(tipos).toContain('cc_ca');
    expect(tipos).toContain('inversor_monofasico_trifasico');
    expect(tipos).toContain('sem_inmetro');
    expect(tipos).toContain('pino_fora_cidade');
  });
});
