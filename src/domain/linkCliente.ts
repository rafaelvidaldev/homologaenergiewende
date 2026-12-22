import type { StatusHomologacao, TipoPessoa } from './types';

export type EtapaCliente =
  | 'Projeto enviado'
  | 'Em análise na Celesc'
  | 'Aprovado'
  | 'Vistoria'
  | 'Ligado'
  | 'Entre em contato com a EnergieWende';

export const ETAPAS_LINHA_CLIENTE: readonly Exclude<
  EtapaCliente,
  'Entre em contato com a EnergieWende'
>[] = [
  'Projeto enviado',
  'Em análise na Celesc',
  'Aprovado',
  'Vistoria',
  'Ligado',
];

export const CAMPOS_PERMITIDOS_API_PUBLICA = [
  'cancelado',
  'etapaAtual',
  'primeiroNome',
  'cidade',
  'potenciaModulosKwp',
  'dataUltimaMudanca',
  'mensagemCliente',
  'contatoEnergieWende',
] as const;

export interface RespostaPublicaCliente {
  cancelado: boolean;
  etapaAtual: EtapaCliente;
  primeiroNome: string | null;
  cidade: string | null;
  potenciaModulosKwp: number | null;
  dataUltimaMudanca: string | null;
  mensagemCliente: string | null;
  contatoEnergieWende: string;
}

export function mapearStatusParaEtapaCliente(
  status: StatusHomologacao,
  statusAntesPendencia?: StatusHomologacao | null,
  ultimoStatusHistorico?: StatusHomologacao | null,
): EtapaCliente {
  if (status === 'cancelado') return 'Entre em contato com a EnergieWende';

  let efetivo: StatusHomologacao = status;
  if (status === 'pendencia') {
    efetivo =
      statusAntesPendencia && statusAntesPendencia !== 'pendencia'
        ? statusAntesPendencia
        : ultimoStatusHistorico && ultimoStatusHistorico !== 'pendencia'
          ? ultimoStatusHistorico
          : 'enviado';
  }

  switch (efetivo) {
    case 'protocolado':
      return 'Em análise na Celesc';
    case 'aprovado':
      return 'Aprovado';
    case 'vistoria':
      return 'Vistoria';
    case 'ligado':
      return 'Ligado';
    case 'enviado':
    case 'em_analise':
    default:
      return 'Projeto enviado';
  }
}

export function montarRespostaPublicaCliente(input: {
  status: StatusHomologacao;
  statusAntesPendencia?: StatusHomologacao | null;
  ultimoStatusHistorico?: StatusHomologacao | null;
  tipoPessoa: TipoPessoa;
  nome: string;
  cidade: string;
  potenciaModulosKwp: number;
  dataUltimaMudanca: string | null;
  mensagemCliente?: string | null;
  mensagemLiberada?: boolean;
}): RespostaPublicaCliente {
  if (input.status === 'cancelado') {
    return {
      cancelado: true,
      etapaAtual: 'Entre em contato com a EnergieWende',
      primeiroNome: null,
      cidade: null,
      potenciaModulosKwp: null,
      dataUltimaMudanca: null,
      mensagemCliente: null,
      contatoEnergieWende: '(49) 3566-2831',
    };
  }

  const primeiroNome =
    input.tipoPessoa === 'juridica'
      ? null
      : input.nome.trim().split(/\s+/)[0] || null;

  return {
    cancelado: false,
    etapaAtual: mapearStatusParaEtapaCliente(
      input.status,
      input.statusAntesPendencia,
      input.ultimoStatusHistorico,
    ),
    primeiroNome,
    cidade: input.cidade.trim() || null,
    potenciaModulosKwp: Number(input.potenciaModulosKwp) || 0,
    dataUltimaMudanca: input.dataUltimaMudanca,
    mensagemCliente:
      input.mensagemLiberada && input.mensagemCliente?.trim()
        ? input.mensagemCliente.trim()
        : null,
    contatoEnergieWende: '(49) 3566-2831',
  };
}
