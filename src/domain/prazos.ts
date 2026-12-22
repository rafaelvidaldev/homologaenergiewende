import type { StatusHomologacao } from './types';

export type TipoContagemPrazo = 'uteis' | 'corridos';

export type SituacaoPrazo =
  | 'sem_prazo'
  | 'no_prazo'
  | 'vence_em_breve'
  | 'atrasado';

export const STATUS_SEM_PRAZO = new Set<StatusHomologacao>([
  'rascunho',
  'ligado',
  'cancelado',
]);

export const RESPONSAVEL_SUGERIDO_PADRAO: Partial<Record<StatusHomologacao, string>> = {
  enviado: 'Engenheiro',
  em_analise: 'Engenheiro',
  pendencia: 'Responsável pela pendência',
  protocolado: 'Celesc',
  aprovado: 'EnergieWende',
  vistoria: 'Celesc',
};

/**
 * Converte um Date ou string ISO para data civil YYYY-MM-DD no fuso America/Sao_Paulo.
 */
export function dataCivilSaoPaulo(valor: Date | string): string {
  const dt = typeof valor === 'string' ? new Date(valor) : valor;
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

function parseDataCivilUtc(dataIso: string): Date {
  const [ano, mes, dia] = dataIso.split('-').map((n) => Number.parseInt(n, 10));
  return new Date(Date.UTC(ano || 1970, (mes || 1) - 1, dia || 1));
}

function formatarDataCivilUtc(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function adicionarUmDiaCivil(dataIso: string): string {
  const dt = parseDataCivilUtc(dataIso);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return formatarDataCivilUtc(dt);
}

export function ehDiaUtil(dataIso: string, feriadosSet: ReadonlySet<string>): boolean {
  const dt = parseDataCivilUtc(dataIso);
  const diaSemana = dt.getUTCDay(); // 0 = dom, 6 = sáb
  if (diaSemana === 0 || diaSemana === 6) return false;
  return !feriadosSet.has(dataIso);
}

/**
 * Regra oficial de contagem de prazos (America/Sao_Paulo):
 * - O dia de início NÃO conta.
 * - O prazo vence ao fim do último dia (23:59:59 BRT, equivalente a T23:59:59-03:00).
 * - Em dias úteis, pula sábado, domingo e feriados cadastrados.
 */
export function calcularDataVencimentoIso(
  inicioEm: Date | string,
  dias: number,
  tipoContagem: TipoContagemPrazo,
  feriados: readonly string[] = [],
): string | null {
  if (!Number.isInteger(dias) || dias <= 0) return null;
  const inicioCivil = dataCivilSaoPaulo(inicioEm);
  if (!inicioCivil) return null;

  const feriadosSet = new Set(feriados.map((f) => f.slice(0, 10)));
  let cursor = inicioCivil;
  let contados = 0;

  while (contados < dias) {
    cursor = adicionarUmDiaCivil(cursor);
    if (tipoContagem === 'corridos' || ehDiaUtil(cursor, feriadosSet)) {
      contados += 1;
    }
  }

  return `${cursor}T23:59:59-03:00`;
}

export function calcularDiasRestantes(
  agora: Date | string,
  prazoEm: Date | string,
  tipoContagem: TipoContagemPrazo,
  feriados: readonly string[] = [],
): number {
  const hojeCivil = dataCivilSaoPaulo(agora);
  const prazoCivil = dataCivilSaoPaulo(prazoEm);
  if (!hojeCivil || !prazoCivil) return 0;

  if (hojeCivil === prazoCivil) return 0;

  const feriadosSet = new Set(feriados.map((f) => f.slice(0, 10)));
  const direcao = hojeCivil < prazoCivil ? 1 : -1;
  let cursor = direcao === 1 ? hojeCivil : prazoCivil;
  const alvo = direcao === 1 ? prazoCivil : hojeCivil;
  let total = 0;

  while (cursor < alvo) {
    cursor = adicionarUmDiaCivil(cursor);
    if (tipoContagem === 'corridos' || ehDiaUtil(cursor, feriadosSet)) {
      total += 1;
    }
  }

  return direcao * total;
}

export function calcularDiasDecorridos(inicioEm: Date | string | null | undefined, agora: Date = new Date()): number | null {
  if (!inicioEm) return null;
  const inicioCivil = dataCivilSaoPaulo(inicioEm);
  const hojeCivil = dataCivilSaoPaulo(agora);
  if (!inicioCivil || !hojeCivil) return null;
  const diffMs = parseDataCivilUtc(hojeCivil).getTime() - parseDataCivilUtc(inicioCivil).getTime();
  return Math.max(0, Math.round(diffMs / 86_400_000));
}

export interface ResumoPrazoProjeto {
  status: StatusHomologacao;
  responsavel: string | null;
  diasNaEtapa: number | null;
  prazoEm: string | null;
  diasRestantes: number | null;
  situacao: SituacaoPrazo;
  textoTempo: string;
  textoSituacao: string | null;
  ordemUrgencia: number;
}

export function avaliarSituacaoPrazo(params: {
  status: StatusHomologacao;
  responsavel?: string | null;
  inicioEm?: string | null;
  prazoEm?: string | null;
  tipoContagem?: TipoContagemPrazo | null;
  antecedenciaAlertaDias?: number;
  feriados?: readonly string[];
  agora?: Date;
}): ResumoPrazoProjeto {
  const agora = params.agora ?? new Date();
  const responsavel =
    params.responsavel?.trim() || RESPONSAVEL_SUGERIDO_PADRAO[params.status] || null;

  if (STATUS_SEM_PRAZO.has(params.status)) {
    return {
      status: params.status,
      responsavel: null,
      diasNaEtapa: null,
      prazoEm: null,
      diasRestantes: null,
      situacao: 'sem_prazo',
      textoTempo: '',
      textoSituacao: null,
      ordemUrgencia: 4000,
    };
  }

  const diasNaEtapa = calcularDiasDecorridos(params.inicioEm, agora);
  const textoTempo =
    diasNaEtapa == null
      ? 'sem data'
      : diasNaEtapa === 0
        ? 'hoje nesta etapa'
        : diasNaEtapa === 1
          ? 'há 1 dia'
          : `há ${diasNaEtapa} dias`;

  if (!params.prazoEm) {
    return {
      status: params.status,
      responsavel,
      diasNaEtapa,
      prazoEm: null,
      diasRestantes: null,
      situacao: 'sem_prazo',
      textoTempo,
      textoSituacao: null,
      ordemUrgencia: 3000 - (diasNaEtapa ?? 0),
    };
  }

  const diasRestantes = calcularDiasRestantes(
    agora,
    params.prazoEm,
    params.tipoContagem ?? 'uteis',
    params.feriados ?? [],
  );
  const antecedencia = params.antecedenciaAlertaDias ?? 2;

  if (diasRestantes < 0) {
    const atraso = Math.abs(diasRestantes);
    return {
      status: params.status,
      responsavel,
      diasNaEtapa,
      prazoEm: params.prazoEm,
      diasRestantes,
      situacao: 'atrasado',
      textoTempo,
      textoSituacao: atraso === 1 ? 'Atrasado há 1 dia' : `Atrasado há ${atraso} dias`,
      ordemUrgencia: diasRestantes, // quanto mais negativo, mais urgente (menor valor)
    };
  }

  if (diasRestantes <= antecedencia) {
    return {
      status: params.status,
      responsavel,
      diasNaEtapa,
      prazoEm: params.prazoEm,
      diasRestantes,
      situacao: 'vence_em_breve',
      textoTempo,
      textoSituacao:
        diasRestantes === 0
          ? 'Vence hoje'
          : diasRestantes === 1
            ? 'Vence em 1 dia'
            : `Vence em ${diasRestantes} dias`,
      ordemUrgencia: 1000 + diasRestantes,
    };
  }

  return {
    status: params.status,
    responsavel,
    diasNaEtapa,
    prazoEm: params.prazoEm,
    diasRestantes,
    situacao: 'no_prazo',
    textoTempo,
    textoSituacao: `No prazo (${diasRestantes}d restantes)`,
    ordemUrgencia: 2000 + diasRestantes,
  };
}
