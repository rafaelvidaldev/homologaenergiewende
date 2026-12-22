import { describe, expect, it } from 'vitest';
import { gerarFichaCompleta } from '../fichaTexto';
import type { Projeto, ProjetoItem } from '../types';

function criarProjetoBase(overrides: Partial<Projeto> = {}): Projeto {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    codigo: 'HOM-2027-0001',
    status: 'enviado',
    tipo_pessoa: 'fisica',
    nome: 'João da Silva',
    documento: '12345678909',
    data_nascimento: '1980-02-01',
    email: 'joao@email.com',
    telefone: '49999990000',
    numero_uc: '12345678',
    distribuidora: 'Celesc',
    tipo_ligacao: 'trifasico',
    disjuntor_geral_a: 50,
    cep: '89560000',
    logradouro: 'Rua Exemplo',
    numero: '123',
    complemento: 'Apto 2',
    bairro: 'Centro',
    cidade: 'Videira',
    uf: 'SC',
    latitude: -27.008,
    longitude: -51.152,
    tipo_instalacao: 'telhado',
    tipo_telhado: 'fibrocimento',
    observacoes: 'Cliente prefere contato no período da tarde.',
    pendencia: null,
    protocolo_celesc: null,
    data_protocolo: null,
    enviado_em: '2026-12-17',
    visto_engenheiro_em: null,
    atualizado_engenheiro_em: null,
    visto_admin_em: null,
    created_by: null,
    created_at: '2026-12-17T12:00:00Z',
    updated_at: '2026-12-17T12:00:00Z',
    ...overrides,
  };
}

describe('fichaTexto', () => {
  it('gera exatamente o formato especificado para o Copiar tudo e ficha.txt', () => {
    const projeto = criarProjetoBase();
    const itens: ProjetoItem[] = [
      {
        equipamento_id: 'm1',
        quantidade: 12,
        snapshot: {
          tipo: 'modulo',
          marca: 'Marca',
          modelo: 'Modelo',
          codigo: 'XXX',
          registro_inmetro: 'XXX',
          potencia_wp: 620,
        },
      },
      {
        equipamento_id: 'i1',
        quantidade: 1,
        snapshot: {
          tipo: 'inversor',
          marca: 'Marca',
          modelo: 'Modelo',
          codigo: 'XXX',
          registro_inmetro: 'XXX',
          potencia_nominal_kw: 6,
          fases: 'trifasico',
          tipo_inversor: 'hibrido',
        },
      },
      {
        equipamento_id: 'b1',
        quantidade: 2,
        snapshot: {
          tipo: 'bateria',
          marca: 'Marca',
          modelo: 'Modelo',
          codigo: 'XXX',
          registro_inmetro: 'XXX',
          capacidade_kwh: 5.12,
          potencia_nominal_kw: 2.5,
          tecnologia: 'LFP',
        },
      },
    ];

    const esperado = [
      'PROJETO HOM-2027-0001',
      'Enviado em 17/12/2026',
      '',
      'CLIENTE',
      'Nome: João da Silva',
      'CPF: 123.456.789-09',
      'Data de nascimento: 01/02/1980',
      'E-mail: joao@email.com',
      'Telefone: (49) 99999-0000',
      '',
      'UNIDADE CONSUMIDORA E PADRÃO',
      'UC: 12345678',
      'Distribuidora: Celesc',
      'Ligação: Trifásico',
      'Disjuntor geral: 50 A',
      '',
      'ENDEREÇO',
      'Rua Exemplo, 123 - Apto 2',
      'Centro - Videira/SC',
      'CEP 89560-000',
      '',
      'LOCALIZAÇÃO',
      'Latitude: -27.008000',
      'Longitude: -51.152000',
      'UTM X (Easting): 484920.34824246 m',
      'UTM Y (Northing): 7012669.6000164 m',
      'Fuso UTM: 22 (Sul) - SIRGAS 2000',
      'Google Maps: https://maps.google.com/?q=-27.008000,-51.152000',
      '',
      'INSTALAÇÃO',
      'Tipo: Telhado - Fibrocimento',
      '',
      'MÓDULOS',
      '12 x Marca Modelo 620 Wp (código XXX) - Inmetro: XXX',
      '',
      'INVERSORES',
      '1 x Marca Modelo 6 kW trifásico híbrido (código XXX) - Inmetro: XXX',
      '',
      'BATERIAS',
      '2 x Marca Modelo 5,12 kWh / 2,5 kW LFP (código XXX) - Inmetro: XXX',
      '',
      'RESUMO',
      'Módulos: 7,44 kWp',
      'Inversores: 6,00 kW',
      'Relação CC/CA: 1,24',
      'Baterias: 10,24 kWh',
      'Menor entre módulos e inversores (referência): 6,00 kW',
      '',
      'RECADO DA ENERGIEWENDE',
      'Cliente prefere contato no período da tarde.',
    ].join('\n');

    expect(gerarFichaCompleta(projeto, itens)).toBe(esperado);
  });

  it('omite blocos sem dados como baterias e recado', () => {
    const projeto = criarProjetoBase({
      tipo_pessoa: 'juridica',
      nome: 'Empresa Solar Ltda',
      documento: '11222333000181',
      data_nascimento: null,
      disjuntor_geral_a: null,
      complemento: null,
      tipo_instalacao: 'solo',
      tipo_telhado: null,
      observacoes: '   ',
    });

    const itens: ProjetoItem[] = [
      {
        equipamento_id: 'm1',
        quantidade: 10,
        snapshot: {
          tipo: 'modulo',
          marca: 'Canadian',
          modelo: 'CS7',
          potencia_wp: 550,
        },
      },
      {
        equipamento_id: 'i1',
        quantidade: 1,
        snapshot: {
          tipo: 'inversor',
          marca: 'Fronius',
          modelo: 'Primo 5.0',
          potencia_nominal_kw: 5,
          fases: 'monofasico',
          tipo_inversor: 'string',
        },
      },
    ];

    const texto = gerarFichaCompleta(projeto, itens);
    expect(texto).toContain('CNPJ: 11.222.333/0001-81');
    expect(texto).not.toContain('Data de nascimento:');
    expect(texto).not.toContain('Disjuntor geral:');
    expect(texto).not.toContain('BATERIAS');
    expect(texto).not.toContain('Baterias:');
    expect(texto).not.toContain('RECADO DA ENERGIEWENDE');
    expect(texto).toContain('Tipo: Solo');
  });
});
