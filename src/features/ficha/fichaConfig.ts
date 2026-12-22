import { formatarDocumento, limparDocumento } from '@/domain/documento';
import {
  formatarCep,
  formatarCoordenada,
  formatarData,
  formatarTelefone,
  LABEL_CLASSIFICACAO_UC,
  LABEL_TIPO_INSTALACAO,
  LABEL_TIPO_LIGACAO,
  LABEL_TIPO_TELHADO,
  limparDigitos,
} from '@/domain/formatadores';
import type { Projeto } from '@/domain/types';
import {
  converterGdParaGms,
  converterLatLngParaUtm,
  formatarMetrosUtm,
} from '@/domain/utm';

export interface CampoFichaConfig {
  chave: string;
  rotulo: (projeto: Projeto) => string;
  valor: (projeto: Projeto) => string;
  valorSomenteNumeros?: (projeto: Projeto) => string;
  visivel?: (projeto: Projeto) => boolean;
}

/**
 * Ordem e rótulos dos campos da ficha de homologação.
 * Ajuste a ordem neste único arquivo para espelhar o formulário da Celesc.
 */
export const CAMPOS_CLIENTE: CampoFichaConfig[] = [
  {
    chave: 'nome',
    rotulo: (p) => (p.tipo_pessoa === 'juridica' ? 'Razão social' : 'Nome completo'),
    valor: (p) => p.nome,
  },
  {
    chave: 'documento',
    rotulo: (p) => (p.tipo_pessoa === 'juridica' ? 'CNPJ' : 'CPF'),
    valor: (p) => formatarDocumento(p.documento, p.tipo_pessoa),
    valorSomenteNumeros: (p) => limparDocumento(p.documento),
  },
  {
    chave: 'data_nascimento',
    rotulo: () => 'Data de nascimento',
    valor: (p) => formatarData(p.data_nascimento),
    visivel: (p) => p.tipo_pessoa === 'fisica' && Boolean(p.data_nascimento),
  },
  {
    chave: 'email',
    rotulo: () => 'E-mail',
    valor: (p) => p.email,
    visivel: (p) => Boolean(p.email?.trim()),
  },
  {
    chave: 'telefone',
    rotulo: () => 'Telefone',
    valor: (p) => formatarTelefone(p.telefone),
    valorSomenteNumeros: (p) => limparDigitos(p.telefone),
    visivel: (p) => Boolean(p.telefone?.trim()),
  },
];

export const CAMPOS_UC: CampoFichaConfig[] = [
  {
    chave: 'numero_uc',
    rotulo: () => 'Unidade consumidora (UC)',
    valor: (p) => p.numero_uc,
    valorSomenteNumeros: (p) => limparDigitos(p.numero_uc),
  },
  {
    chave: 'distribuidora',
    rotulo: () => 'Distribuidora',
    valor: (p) => p.distribuidora || 'Celesc',
  },
  {
    chave: 'tipo_ligacao',
    rotulo: () => 'Tipo de ligação',
    valor: (p) => (p.tipo_ligacao ? LABEL_TIPO_LIGACAO[p.tipo_ligacao] : ''),
  },
  {
    chave: 'classificacao_uc',
    rotulo: () => 'Classificação da UC',
    valor: (p) => (p.classificacao_uc ? LABEL_CLASSIFICACAO_UC[p.classificacao_uc] : ''),
    visivel: (p) => Boolean(p.classificacao_uc),
  },
  {
    chave: 'disjuntor_geral_a',
    rotulo: () => 'Disjuntor geral',
    valor: (p) => (p.disjuntor_geral_a ? `${p.disjuntor_geral_a} A` : ''),
    visivel: (p) => p.disjuntor_geral_a != null && p.disjuntor_geral_a > 0,
  },
];

export const CAMPOS_ENDERECO: CampoFichaConfig[] = [
  {
    chave: 'cep',
    rotulo: () => 'CEP',
    valor: (p) => formatarCep(p.cep),
    valorSomenteNumeros: (p) => limparDigitos(p.cep),
  },
  {
    chave: 'logradouro',
    rotulo: () => 'Logradouro',
    valor: (p) => p.logradouro,
  },
  {
    chave: 'numero',
    rotulo: () => 'Número',
    valor: (p) => p.numero,
  },
  {
    chave: 'complemento',
    rotulo: () => 'Complemento',
    valor: (p) => p.complemento ?? '',
    visivel: (p) => Boolean(p.complemento?.trim()),
  },
  {
    chave: 'bairro',
    rotulo: () => 'Bairro',
    valor: (p) => p.bairro,
  },
  {
    chave: 'cidade',
    rotulo: () => 'Cidade',
    valor: (p) => p.cidade,
  },
  {
    chave: 'uf',
    rotulo: () => 'UF',
    valor: (p) => p.uf,
  },
];

function obterUtmSeguro(p: Projeto) {
  if (p.latitude == null || p.longitude == null) return null;
  return converterLatLngParaUtm(Number(p.latitude), Number(p.longitude));
}

export const CAMPOS_LOCALIZACAO: CampoFichaConfig[] = [
  {
    chave: 'latitude',
    rotulo: () => 'Latitude (GD)',
    valor: (p) => (p.latitude != null ? formatarCoordenada(Number(p.latitude)) : ''),
  },
  {
    chave: 'latitude_gms',
    rotulo: () => 'Latitude (GMS)',
    valor: (p) => (p.latitude != null ? converterGdParaGms(Number(p.latitude), 'lat') : ''),
    visivel: (p) => p.latitude != null,
  },
  {
    chave: 'longitude',
    rotulo: () => 'Longitude (GD)',
    valor: (p) => (p.longitude != null ? formatarCoordenada(Number(p.longitude)) : ''),
  },
  {
    chave: 'longitude_gms',
    rotulo: () => 'Longitude (GMS)',
    valor: (p) => (p.longitude != null ? converterGdParaGms(Number(p.longitude), 'lng') : ''),
    visivel: (p) => p.longitude != null,
  },
  {
    chave: 'utm_x',
    rotulo: () => 'Coord X UTM (metros)',
    valor: (p) => {
      const utm = obterUtmSeguro(p);
      return utm ? formatarMetrosUtm(utm.easting) : '';
    },
    valorSomenteNumeros: (p) => {
      const utm = obterUtmSeguro(p);
      return utm ? formatarMetrosUtm(utm.easting) : '';
    },
    visivel: (p) => p.latitude != null && p.longitude != null,
  },
  {
    chave: 'utm_y',
    rotulo: () => 'Coord Y UTM (metros)',
    valor: (p) => {
      const utm = obterUtmSeguro(p);
      return utm ? formatarMetrosUtm(utm.northing) : '';
    },
    valorSomenteNumeros: (p) => {
      const utm = obterUtmSeguro(p);
      return utm ? formatarMetrosUtm(utm.northing) : '';
    },
    visivel: (p) => p.latitude != null && p.longitude != null,
  },
  {
    chave: 'utm_fuso',
    rotulo: () => 'Fuso UTM',
    valor: (p) => {
      const utm = obterUtmSeguro(p);
      return utm ? `Fuso ${utm.fuso} (${utm.zonaCompleta})` : '';
    },
    visivel: (p) => p.latitude != null && p.longitude != null,
  },
  {
    chave: 'utm_hemisferio',
    rotulo: () => 'Hemisfério',
    valor: (p) => obterUtmSeguro(p)?.hemisferio ?? '',
    visivel: (p) => p.latitude != null && p.longitude != null,
  },
  {
    chave: 'utm_datum',
    rotulo: () => 'Sistema de referência geodésico',
    valor: (p) => obterUtmSeguro(p)?.datum ?? '',
    visivel: (p) => p.latitude != null && p.longitude != null,
  },
];

export const CAMPOS_INSTALACAO: CampoFichaConfig[] = [
  {
    chave: 'tipo_instalacao',
    rotulo: () => 'Tipo de instalação',
    valor: (p) => (p.tipo_instalacao ? LABEL_TIPO_INSTALACAO[p.tipo_instalacao] : ''),
  },
  {
    chave: 'tipo_telhado',
    rotulo: () => 'Tipo de telhado',
    valor: (p) => (p.tipo_telhado ? LABEL_TIPO_TELHADO[p.tipo_telhado] : ''),
    visivel: (p) => p.tipo_instalacao === 'telhado' && Boolean(p.tipo_telhado),
  },
];
