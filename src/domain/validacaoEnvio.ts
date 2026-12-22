import { validarDocumento } from './documento';
import { limparDigitos, normalizarDataIso } from './formatadores';
import { calcularPotencias } from './potencias';
import type { CategoriaAnexo, Projeto, ProjetoAnexo, ProjetoItem } from './types';

export const FAIXA_CC_CA_MIN = 0.8;
export const FAIXA_CC_CA_MAX = 1.5;

export interface ErroValidacaoEnvio {
  campo: string;
  secao: string;
  mensagem: string;
}

export type TipoAvisoEnvio =
  | CategoriaAnexo
  | 'cc_ca'
  | 'inversor_monofasico_trifasico'
  | 'sem_inmetro'
  | 'pino_fora_cidade';

export interface AvisoValidacaoEnvio {
  categoria: TipoAvisoEnvio;
  mensagem: string;
  campo?: string;
}

export interface ResultadoValidacaoEnvio {
  podeEnviar: boolean;
  erros: ErroValidacaoEnvio[];
  avisos: AvisoValidacaoEnvio[];
}

export type DadosProjetoEnvio = Pick<
  Projeto,
  | 'tipo_pessoa'
  | 'nome'
  | 'documento'
  | 'data_nascimento'
  | 'email'
  | 'telefone'
  | 'numero_uc'
  | 'tipo_ligacao'
  | 'cep'
  | 'logradouro'
  | 'numero'
  | 'bairro'
  | 'cidade'
  | 'uf'
  | 'latitude'
  | 'longitude'
  | 'tipo_instalacao'
  | 'tipo_telhado'
  | 'beneficiarias'
>;

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const UC_REGEX = /^[\d.\-\s]+$/;

export function validarQuantidadeEquipamento(raw: string | number): {
  valida: boolean;
  valor?: number;
  erro?: string;
} {
  const texto = String(raw ?? '').trim();
  if (!texto) {
    return { valida: false, erro: 'Informe uma quantidade inteira a partir de 1.' };
  }
  if (!/^-?\d+$/.test(texto)) {
    return { valida: false, erro: 'A quantidade deve ser um número inteiro a partir de 1.' };
  }
  const numero = Number.parseInt(texto, 10);
  if (!Number.isSafeInteger(numero) || numero < 1) {
    return { valida: false, erro: 'A quantidade deve ser um número inteiro a partir de 1.' };
  }
  return { valida: true, valor: numero };
}

export function obterDataHojeIso(): string {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function validarCampoProjeto(
  campo: string,
  projeto: DadosProjetoEnvio,
  hojeIso: string = obterDataHojeIso(),
): string | null {
  switch (campo) {
    case 'nome':
      if (!projeto.nome.trim()) {
        return projeto.tipo_pessoa === 'juridica'
          ? 'Informe a razão social do cliente.'
          : 'Informe o nome completo do cliente.';
      }
      return null;

    case 'documento':
      if (!validarDocumento(projeto.documento, projeto.tipo_pessoa)) {
        return projeto.tipo_pessoa === 'juridica'
          ? 'Informe um CNPJ válido (não aceita sequências repetidas).'
          : 'Informe um CPF válido (não aceita sequências repetidas).';
      }
      return null;

    case 'data_nascimento': {
      if (projeto.tipo_pessoa !== 'fisica') return null;
      const iso = normalizarDataIso(projeto.data_nascimento);
      if (!iso) return 'Informe a data de nascimento do cliente.';
      if (iso > hojeIso) return 'A data de nascimento não pode ser futura.';
      return null;
    }

    case 'email': {
      const email = projeto.email.trim();
      if (email.length > 0 && !EMAIL_REGEX.test(email)) {
        return 'Informe um e-mail válido ou deixe em branco.';
      }
      return null;
    }

    case 'telefone': {
      const tel = limparDigitos(projeto.telefone);
      if (tel.length > 0 && (tel.length < 10 || tel.length > 11)) {
        return 'Informe um telefone válido com DDD ou deixe em branco.';
      }
      return null;
    }

    case 'numero_uc': {
      const uc = projeto.numero_uc.trim();
      if (!uc) return 'Informe o número da unidade consumidora (UC).';
      if (!UC_REGEX.test(uc) || !/\d/.test(uc)) {
        return 'A UC não pode conter letras (aceita números, pontos e hífen).';
      }
      return null;
    }

    case 'tipo_ligacao':
      if (!projeto.tipo_ligacao) {
        return 'Selecione o tipo de ligação (monofásico, bifásico ou trifásico).';
      }
      return null;

    case 'cep':
      if (limparDigitos(projeto.cep).length !== 8) {
        return 'Informe um CEP válido com 8 dígitos.';
      }
      return null;

    case 'logradouro':
      return projeto.logradouro.trim() ? null : 'Informe o logradouro.';

    case 'numero':
      return projeto.numero.trim() ? null : 'Informe o número do endereço.';

    case 'bairro':
      return projeto.bairro.trim() ? null : 'Informe o bairro.';

    case 'cidade':
      return projeto.cidade.trim() ? null : 'Informe a cidade.';

    case 'uf':
      return projeto.uf.trim().length === 2 ? null : 'Informe a UF com 2 letras.';

    case 'coordenadas': {
      const latValida =
        projeto.latitude != null &&
        Number.isFinite(Number(projeto.latitude)) &&
        Number(projeto.latitude) >= -90 &&
        Number(projeto.latitude) <= 90;
      const lngValida =
        projeto.longitude != null &&
        Number.isFinite(Number(projeto.longitude)) &&
        Number(projeto.longitude) >= -180 &&
        Number(projeto.longitude) <= 180;
      return latValida && lngValida
        ? null
        : 'Marque a localização no mapa ou informe latitude e longitude válidas.';
    }

    case 'tipo_instalacao':
      return projeto.tipo_instalacao ? null : 'Selecione o tipo de instalação.';

    case 'tipo_telhado':
      if (projeto.tipo_instalacao === 'telhado' && !projeto.tipo_telhado) {
        return 'Selecione o tipo de telhado.';
      }
      return null;

    default:
      return null;
  }
}

export interface OpcoesValidacaoEnvio {
  faixaCcCaMin?: number;
  faixaCcCaMax?: number;
  cidadeDoPino?: string | null;
  hojeIso?: string;
}

function normalizarTextoComparacao(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function validarParaEnvio(
  projeto: DadosProjetoEnvio,
  itens: readonly Pick<ProjetoItem, 'quantidade' | 'snapshot'>[],
  anexos: readonly Pick<ProjetoAnexo, 'categoria'>[],
  opcoes: OpcoesValidacaoEnvio = {},
): ResultadoValidacaoEnvio {
  const erros: ErroValidacaoEnvio[] = [];
  const avisos: AvisoValidacaoEnvio[] = [];
  const hojeIso = opcoes.hojeIso ?? obterDataHojeIso();
  const minCcCa = opcoes.faixaCcCaMin ?? FAIXA_CC_CA_MIN;
  const maxCcCa = opcoes.faixaCcCaMax ?? FAIXA_CC_CA_MAX;

  const camposObrigatorios: { campo: string; secao: string }[] = [
    { campo: 'nome', secao: 'Cliente' },
    { campo: 'documento', secao: 'Cliente' },
    { campo: 'data_nascimento', secao: 'Cliente' },
    { campo: 'telefone', secao: 'Cliente' },
    { campo: 'email', secao: 'Cliente' },
    { campo: 'numero_uc', secao: 'Unidade consumidora e padrão' },
    { campo: 'tipo_ligacao', secao: 'Unidade consumidora e padrão' },
    { campo: 'cep', secao: 'Endereço e localização' },
    { campo: 'logradouro', secao: 'Endereço e localização' },
    { campo: 'numero', secao: 'Endereço e localização' },
    { campo: 'bairro', secao: 'Endereço e localização' },
    { campo: 'cidade', secao: 'Endereço e localização' },
    { campo: 'uf', secao: 'Endereço e localização' },
    { campo: 'coordenadas', secao: 'Endereço e localização' },
    { campo: 'tipo_instalacao', secao: 'Instalação' },
    { campo: 'tipo_telhado', secao: 'Instalação' },
  ];

  for (const { campo, secao } of camposObrigatorios) {
    const mensagem = validarCampoProjeto(campo, projeto, hojeIso);
    if (mensagem) {
      erros.push({ campo, secao, mensagem });
    }
  }

  // 5. Equipamentos
  const temModulo = itens.some(
    (item) =>
      item.snapshot.tipo === 'modulo' &&
      Number.isInteger(Number(item.quantidade)) &&
      Number(item.quantidade) >= 1,
  );
  if (!temModulo) {
    erros.push({
      campo: 'equipamentos_modulos',
      secao: 'Equipamentos',
      mensagem: 'Adicione pelo menos 1 módulo fotovoltaico.',
    });
  }

  const temInversor = itens.some(
    (item) =>
      item.snapshot.tipo === 'inversor' &&
      Number.isInteger(Number(item.quantidade)) &&
      Number(item.quantidade) >= 1,
  );
  if (!temInversor) {
    erros.push({
      campo: 'equipamentos_inversores',
      secao: 'Equipamentos',
      mensagem: 'Adicione pelo menos 1 inversor.',
    });
  }

  // 6. Distribuição de créditos (opcional — bloqueia apenas se soma > 100%)
  const beneficiarias = projeto.beneficiarias ?? [];
  if (beneficiarias.length > 0) {
    const somaPercentual = beneficiarias.reduce(
      (acc, b) => acc + (Number(b.percentual) || 0),
      0,
    );
    if (Math.round(somaPercentual * 100) / 100 > 100) {
      erros.push({
        campo: 'secao-creditos',
        secao: 'Distribuição de créditos de energia',
        mensagem: `A soma dos percentuais das unidades beneficiárias (${somaPercentual.toFixed(2)}%) não pode ultrapassar 100%.`,
      });
    }
  }

  // --------------------------------------------------------------------------
  // Alertas amarelos que NÃO bloqueiam o envio
  // --------------------------------------------------------------------------

  // Pino fora da cidade informada
  if (opcoes.cidadeDoPino && projeto.cidade.trim()) {
    const cidadePinoNorm = normalizarTextoComparacao(opcoes.cidadeDoPino);
    const cidadeInfoNorm = normalizarTextoComparacao(projeto.cidade);
    if (cidadePinoNorm && cidadeInfoNorm && cidadePinoNorm !== cidadeInfoNorm) {
      avisos.push({
        categoria: 'pino_fora_cidade',
        campo: 'coordenadas',
        mensagem: `O pino no mapa está em "${opcoes.cidadeDoPino}", diferente da cidade informada ("${projeto.cidade.trim()}").`,
      });
    }
  }

  // Relação CC/CA fora da faixa configurável (0,80 a 1,50)
  const potencias = calcularPotencias(itens);
  if (potencias.relacaoCcCa != null) {
    const r = potencias.relacaoCcCa;
    if (r < minCcCa || r > maxCcCa) {
      const rFmt = r.toFixed(2).replace('.', ',');
      const minFmt = minCcCa.toFixed(2).replace('.', ',');
      const maxFmt = maxCcCa.toFixed(2).replace('.', ',');
      avisos.push({
        categoria: 'cc_ca',
        campo: 'equipamentos_modulos',
        mensagem: `Relação CC/CA (${rFmt}) fora da faixa recomendada (${minFmt} a ${maxFmt}). Confira módulos e inversores.`,
      });
    }
  }

  // Inversor monofásico em ligação trifásica
  if (projeto.tipo_ligacao === 'trifasico') {
    const invMono = itens.find(
      (i) => i.snapshot.tipo === 'inversor' && i.snapshot.fases === 'monofasico',
    );
    if (invMono) {
      avisos.push({
        categoria: 'inversor_monofasico_trifasico',
        campo: 'equipamentos_inversores',
        mensagem: 'Inversor monofásico em ligação trifásica — confira se está correto.',
      });
    }
  }

  // Equipamento sem registro Inmetro
  const semInmetro = itens.filter((i) => !i.snapshot.registro_inmetro?.trim());
  if (semInmetro.length > 0) {
    const nomes = semInmetro
      .map((i) => `${i.snapshot.marca} ${i.snapshot.modelo}`.trim())
      .join(', ');
    avisos.push({
      categoria: 'sem_inmetro',
      campo: 'equipamentos_modulos',
      mensagem: `Equipamento sem registro Inmetro: ${nomes}.`,
    });
  }

  // Anexos recomendados
  const categoriasPresentes = new Set(anexos.map((a) => a.categoria));

  if (!categoriasPresentes.has('fatura')) {
    avisos.push({
      categoria: 'fatura',
      campo: 'secao-anexos',
      mensagem: 'Nenhuma fatura de energia anexada.',
    });
  }

  if (!categoriasPresentes.has('foto_padrao')) {
    avisos.push({
      categoria: 'foto_padrao',
      campo: 'secao-anexos',
      mensagem: 'Nenhuma foto do padrão anexada.',
    });
  }

  if (!categoriasPresentes.has('documento_cliente')) {
    avisos.push({
      categoria: 'documento_cliente',
      campo: 'secao-anexos',
      mensagem: 'Nenhum documento do cliente anexado.',
    });
  }

  if (!categoriasPresentes.has('procuracao')) {
    avisos.push({
      categoria: 'procuracao',
      campo: 'secao-anexos',
      mensagem: 'Nenhuma procuração anexada.',
    });
  }

  return {
    podeEnviar: erros.length === 0,
    erros,
    avisos,
  };
}
