import type {
  CategoriaAnexo,
  ClassificacaoUc,
  SituacaoAmbiental,
  StatusHomologacao,
  TipoInstalacao,
  TipoInversor,
  TipoLigacao,
  TipoTelhado,
} from './types';

export function limparDigitos(valor: string): string {
  return valor.replace(/\D/g, '');
}

export function formatarTelefone(valor: string): string {
  const digits = limparDigitos(valor).slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatarCep(valor: string): string {
  const digits = limparDigitos(valor).slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function normalizarDataIso(valor: string | Date | null | undefined): string {
  if (!valor) return '';
  if (typeof valor === 'string') {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(valor.trim());
    if (match?.[1]) return match[1];
    const parsed = new Date(valor);
    if (Number.isNaN(parsed.getTime())) return '';
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }
  if (Number.isNaN(valor.getTime())) return '';
  return `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, '0')}-${String(valor.getDate()).padStart(2, '0')}`;
}

export function formatarData(valor: string | Date | null | undefined): string {
  if (!valor) return '';

  if (typeof valor === 'string') {
    // Trata 'YYYY-MM-DD' e 'YYYY-MM-DDT00:00:00(.000)Z' sem deslocamento de fuso (UTC-3)
    const isoDate = /^(\d{4})-(\d{2})-(\d{2})(?:T00:00:00(?:\.000)?Z)?$/.exec(valor.trim());
    if (isoDate) {
      const [, ano, mes, dia] = isoDate;
      return `${dia}/${mes}/${ano}`;
    }

    const parsed = new Date(valor);
    if (Number.isNaN(parsed.getTime())) return '';
    return formatarDataDeDate(parsed);
  }

  if (Number.isNaN(valor.getTime())) return '';
  return formatarDataDeDate(valor);
}

function formatarDataDeDate(date: Date): string {
  const dia = String(date.getDate()).padStart(2, '0');
  const mes = String(date.getMonth() + 1).padStart(2, '0');
  const ano = String(date.getFullYear());
  return `${dia}/${mes}/${ano}`;
}

export function formatarDataHora(valor: string | Date | null | undefined): string {
  if (!valor) return '';
  const date = typeof valor === 'string' ? new Date(valor) : valor;
  if (Number.isNaN(date.getTime())) return '';
  const data = formatarDataDeDate(date);
  const horas = String(date.getHours()).padStart(2, '0');
  const minutos = String(date.getMinutes()).padStart(2, '0');
  return `${data} ${horas}:${minutos}`;
}

export function formatarNumero(valor: number, casasDecimais = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: casasDecimais,
    maximumFractionDigits: casasDecimais,
  }).format(valor);
}

export function formatarNumeroFlexivel(valor: number, maxCasasDecimais = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxCasasDecimais,
  }).format(valor);
}

export function formatarCoordenada(valor: number): string {
  return valor.toFixed(6);
}

export const LABEL_TIPO_LIGACAO: Record<TipoLigacao, string> = {
  monofasico: 'Monofásico',
  bifasico: 'Bifásico',
  trifasico: 'Trifásico',
};

export const LABEL_TIPO_INVERSOR: Record<TipoInversor, string> = {
  string: 'String',
  hibrido: 'Híbrido',
  microinversor: 'Microinversor',
};

export const LABEL_TIPO_INSTALACAO: Record<TipoInstalacao, string> = {
  telhado: 'Telhado',
  solo: 'Solo',
  laje: 'Laje',
  carport: 'Carport',
  outro: 'Outro',
};

export const LABEL_TIPO_TELHADO: Record<TipoTelhado, string> = {
  ceramico: 'Cerâmico',
  fibrocimento: 'Fibrocimento',
  metalico: 'Metálico',
  outro: 'Outro',
};

export const LABEL_STATUS_HOMOLOGACAO: Record<StatusHomologacao, string> = {
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  em_analise: 'Em análise',
  pendencia: 'Pendência',
  protocolado: 'Protocolado',
  aprovado: 'Aprovado',
  vistoria: 'Vistoria',
  ligado: 'Ligado',
  cancelado: 'Cancelado',
};

export const LABEL_CLASSIFICACAO_UC: Record<ClassificacaoUc, string> = {
  residencial: 'Residencial',
  comercial: 'Comercial',
  industrial: 'Industrial',
  rural: 'Rural',
  outros: 'Outros',
};

export const LABEL_SITUACAO_AMBIENTAL: Record<SituacaoAmbiental, string> = {
  nao_avaliado: 'Ainda não avaliado',
  possui_licenca: 'Possui licença ambiental',
  dispensa_licenciamento: 'Possui declaração de dispensa',
  em_andamento: 'Licenciamento em andamento',
  pendente_analise: 'Pendente de análise pela engenharia',
};

export const LABEL_CATEGORIA_ANEXO: Record<CategoriaAnexo, string> = {
  fatura: 'Fatura de energia',
  documento_cliente: 'Documento do cliente',
  foto_padrao: 'Foto do padrão',
  foto_local: 'Foto do local',
  procuracao: 'Procuração',
  certidao_ambiental: 'Certidão ambiental',
  licenca_ambiental: 'Licença / Dispensa ambiental',
  outro_admin: 'Outro (EnergieWende)',
  art: 'ART',
  diagrama_unifilar: 'Diagrama unifilar',
  memorial: 'Memorial descritivo',
  parecer_acesso: 'Parecer de acesso',
  outro_engenharia: 'Outro (engenharia)',
};

export function exibirCodigoProjeto(codigo: string | null | undefined): string {
  const texto = codigo?.trim() ?? '';
  if (!texto || texto.startsWith('RASC-')) return 'Rascunho';
  return texto;
}

export function classificarItemHistorico(item: {
  status_anterior: StatusHomologacao | null;
  status_novo: StatusHomologacao;
  comentario: string | null;
}): { tipo: 'Mudança de status' | 'Comentário' | 'Edição'; titulo: string } {
  const comentario = item.comentario?.trim() ?? '';
  const mesmoStatus = item.status_anterior !== null && item.status_anterior === item.status_novo;

  if (mesmoStatus) {
    if (/^editado\s+ap[oó]s\s+o\s+envio/i.test(comentario)) {
      return { tipo: 'Edição', titulo: 'Edição no projeto' };
    }
    return {
      tipo: 'Comentário',
      titulo: `Comentário em ${LABEL_STATUS_HOMOLOGACAO[item.status_novo]}`,
    };
  }

  return {
    tipo: 'Mudança de status',
    titulo: item.status_anterior
      ? `${LABEL_STATUS_HOMOLOGACAO[item.status_anterior]} → ${LABEL_STATUS_HOMOLOGACAO[item.status_novo]}`
      : LABEL_STATUS_HOMOLOGACAO[item.status_novo],
  };
}
