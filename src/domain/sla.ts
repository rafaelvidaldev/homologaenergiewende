import type { Projeto } from './types';

export type NivelSla = 'normal' | 'atencao' | 'critico';

export interface ResumoSla {
  dias: number;
  texto: string;
  nivel: NivelSla;
}

const MS_POR_DIA = 1000 * 60 * 60 * 24;

function calcularDiasDesde(isoOuData: string | null | undefined, agora: Date): number | null {
  if (!isoOuData) return null;
  const matchDataPura = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoOuData.trim());
  const dataRef = matchDataPura
    ? new Date(Number(matchDataPura[1]), Number(matchDataPura[2]) - 1, Number(matchDataPura[3]))
    : new Date(isoOuData);
  if (Number.isNaN(dataRef.getTime())) return null;

  const diffMs = agora.getTime() - dataRef.getTime();
  return Math.max(0, Math.floor(diffMs / MS_POR_DIA));
}

function formatarDias(dias: number): string {
  if (dias === 0) return 'hoje';
  if (dias === 1) return 'há 1 dia';
  return `há ${dias} dias`;
}

export function calcularSlaProjeto(
  projeto: Pick<
    Projeto,
    'status' | 'enviado_em' | 'data_protocolo' | 'updated_at' | 'atualizado_engenheiro_em'
  >,
  agora: Date = new Date(),
): ResumoSla | null {
  if (projeto.status === 'rascunho' || projeto.status === 'ligado' || projeto.status === 'cancelado') {
    return null;
  }

  if (projeto.status === 'enviado') {
    const dias = calcularDiasDesde(projeto.enviado_em ?? projeto.updated_at, agora);
    if (dias == null) return null;
    return {
      dias,
      texto: `Enviado ${formatarDias(dias)}`,
      nivel: dias >= 5 ? 'critico' : dias >= 3 ? 'atencao' : 'normal',
    };
  }

  if (projeto.status === 'em_analise') {
    const dias = calcularDiasDesde(
      projeto.atualizado_engenheiro_em ?? projeto.enviado_em ?? projeto.updated_at,
      agora,
    );
    if (dias == null) return null;
    return {
      dias,
      texto: `Em análise ${formatarDias(dias)}`,
      nivel: dias >= 7 ? 'critico' : dias >= 4 ? 'atencao' : 'normal',
    };
  }

  if (projeto.status === 'pendencia') {
    const dias = calcularDiasDesde(
      projeto.atualizado_engenheiro_em ?? projeto.updated_at,
      agora,
    );
    if (dias == null) return null;
    return {
      dias,
      texto: `Pendência ${formatarDias(dias)}`,
      nivel: dias >= 4 ? 'critico' : dias >= 2 ? 'atencao' : 'normal',
    };
  }

  if (projeto.status === 'protocolado') {
    const dias = calcularDiasDesde(
      projeto.data_protocolo ?? projeto.atualizado_engenheiro_em ?? projeto.updated_at,
      agora,
    );
    if (dias == null) return null;
    // Prazo regulamentar Celesc para parecer de acesso microgeração: 15 dias
    return {
      dias,
      texto:
        dias >= 12
          ? `Protocolado ${formatarDias(dias)} (prazo Celesc 15d)`
          : `Protocolado ${formatarDias(dias)}`,
      nivel: dias >= 15 ? 'critico' : dias >= 12 ? 'atencao' : 'normal',
    };
  }

  const dias = calcularDiasDesde(projeto.updated_at, agora);
  if (dias == null) return null;
  return {
    dias,
    texto: `Atualizado ${formatarDias(dias)}`,
    nivel: dias >= 10 ? 'atencao' : 'normal',
  };
}
