import { describe, expect, it } from 'vitest';
import { gerarMemorialDescritivo, gerarMemorialDescritivoHtml } from '../memorialDescritivo';
import type { Projeto, ProjetoItem } from '../types';

function criarProjetoBase(): Projeto {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    codigo: 'HOM-2027-0010',
    status: 'enviado',
    tipo_pessoa: 'fisica',
    nome: 'Maria Clara Souza',
    documento: '12345678909',
    data_nascimento: '1985-05-15',
    email: 'maria@exemplo.com',
    telefone: '49999991111',
    numero_uc: '12345678',
    distribuidora: 'Celesc',
    tipo_ligacao: 'trifasico',
    classificacao_uc: 'residencial',
    disjuntor_geral_a: 63,
    cep: '89560000',
    logradouro: 'Rua das Palmeiras',
    numero: '100',
    complemento: null,
    bairro: 'Centro',
    cidade: 'Videira',
    uf: 'SC',
    latitude: -27.0035934,
    longitude: -51.135585,
    tipo_instalacao: 'telhado',
    tipo_telhado: 'ceramico',
    observacoes: 'Medidor no muro frontal.',
    pendencia: null,
    protocolo_celesc: null,
    data_protocolo: null,
    checklist_engenharia: null,
    enviado_em: '2027-01-10T12:00:00Z',
    visto_engenheiro_em: null,
    atualizado_engenheiro_em: null,
    visto_admin_em: null,
    created_by: null,
    created_at: '2027-01-10T10:00:00Z',
    updated_at: '2027-01-10T12:00:00Z',
  };
}

function criarItensBase(): ProjetoItem[] {
  return [
    {
      equipamento_id: 'mod-1',
      quantidade: 12,
      snapshot: {
        tipo: 'modulo',
        marca: 'Canadian',
        modelo: 'HiKu6 550W',
        codigo: 'CS6W-550MS',
        registro_inmetro: '001234/2025',
        potencia_wp: 550,
      },
    },
    {
      equipamento_id: 'inv-1',
      quantidade: 1,
      snapshot: {
        tipo: 'inversor',
        marca: 'Growatt',
        modelo: 'MID 6KTL3-X',
        codigo: 'MID-6K',
        registro_inmetro: '009876/2025',
        potencia_nominal_kw: 6,
        tipo_inversor: 'string',
        fases: 'trifasico',
      },
    },
  ];
}

describe('memorialDescritivo', () => {
  it('gera memorial completo para microgeração on-grid com coordenadas SIRGAS 2000', () => {
    const memorial = gerarMemorialDescritivo(criarProjetoBase(), criarItensBase(), {
      dataEmissao: new Date('2027-01-15T12:00:00Z'),
    });

    expect(memorial).toContain('MEMORIAL DESCRITIVO TÉCNICO — MICROGERAÇÃO DISTRIBUÍDA FOTOVOLTAICA');
    expect(memorial).toContain('HOM-2027-0010');
    expect(memorial).toContain('Maria Clara Souza');
    expect(memorial).toContain('Classificação da UC: Residencial');
    expect(memorial).toContain('Datum de referência: SIRGAS 2000');
    expect(memorial).toContain('486548.32887799 m');
    expect(memorial).toContain('12 x Canadian HiKu6 550W');
    expect(memorial).toContain('1 x Growatt MID 6KTL3-X');
    expect(memorial).toContain('Potência total de módulos (CC): 6,60 kWp');
    expect(memorial).toContain('Potência nominal de inversores (CA): 6,00 kW');
    expect(memorial).toContain('Medidor no muro frontal.');
  });

  it('classifica minigeração e sistema híbrido quando aplicável, incluindo rateio', () => {
    const projeto = criarProjetoBase();
    projeto.beneficiarias = [
      {
        id: 'b1',
        numero_uc: '87654321',
        titular: 'Filial Centro',
        documento: '11222333000181',
        endereco: 'Av. Brasil, 200',
        distribuidora: 'Celesc',
        percentual: 40,
        observacoes: '',
      },
    ];
    const itens: ProjetoItem[] = [
      {
        equipamento_id: 'mod-2',
        quantidade: 200,
        snapshot: {
          tipo: 'modulo',
          marca: 'Jinko',
          modelo: 'Tiger 550W',
          potencia_wp: 550,
        },
      },
      {
        equipamento_id: 'inv-2',
        quantidade: 1,
        snapshot: {
          tipo: 'inversor',
          marca: 'Deye',
          modelo: 'SUN-80K',
          potencia_nominal_kw: 80,
          tipo_inversor: 'hibrido',
          fases: 'trifasico',
        },
      },
      {
        equipamento_id: 'bat-1',
        quantidade: 2,
        snapshot: {
          tipo: 'bateria',
          marca: 'Deye',
          modelo: 'BOS-G 5.12',
          capacidade_kwh: 5.12,
          potencia_nominal_kw: 5,
          tecnologia: 'LFP',
        },
      },
    ];

    const memorial = gerarMemorialDescritivo(projeto, itens);
    expect(memorial).toContain('MINIGERAÇÃO DISTRIBUÍDA FOTOVOLTAICA');
    expect(memorial).toContain('híbrida com banco de armazenamento em baterias');
    expect(memorial).toContain('4.3 Sistema de Armazenamento (Baterias):');
    expect(memorial).toContain('6. DISTRIBUIÇÃO / RATEIO DE CRÉDITOS DE ENERGIA (Total alocado: 40,00%)');
    expect(memorial).toContain('UC 87654321');
  });

  it('gera HTML A4 escapando caracteres especiais com segurança', () => {
    const projeto = criarProjetoBase();
    projeto.nome = 'Empresa <Teste> & "Cia"';
    const html = gerarMemorialDescritivoHtml(projeto, criarItensBase());
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('Empresa &lt;Teste&gt; &amp; &quot;Cia&quot;');
    expect(html).not.toContain('<Teste>');
  });
});
