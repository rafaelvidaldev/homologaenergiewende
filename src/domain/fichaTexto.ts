import { formatarDocumento } from './documento';
import {
  formatarCep,
  formatarCoordenada,
  formatarData,
  formatarNumero,
  formatarNumeroFlexivel,
  formatarTelefone,
  LABEL_CLASSIFICACAO_UC,
  LABEL_SITUACAO_AMBIENTAL,
  LABEL_TIPO_INSTALACAO,
  LABEL_TIPO_INVERSOR,
  LABEL_TIPO_LIGACAO,
  LABEL_TIPO_TELHADO,
} from './formatadores';
import { calcularPotencias } from './potencias';
import type { Projeto, ProjetoItem } from './types';
import { converterLatLngParaUtm, formatarMetrosUtm } from './utm';

function textoLimpo(valor: string | null | undefined): string {
  return valor?.trim() ?? '';
}

export function gerarBlocoCliente(projeto: Projeto): string {
  const linhas: string[] = [];

  const nome = textoLimpo(projeto.nome);
  if (nome) {
    linhas.push(`Nome: ${nome}`);
  }

  const doc = textoLimpo(projeto.documento);
  if (doc) {
    const rotuloDoc = projeto.tipo_pessoa === 'juridica' ? 'CNPJ' : 'CPF';
    linhas.push(`${rotuloDoc}: ${formatarDocumento(doc, projeto.tipo_pessoa)}`);
  }

  if (projeto.tipo_pessoa === 'fisica' && projeto.data_nascimento) {
    const dataNasc = formatarData(projeto.data_nascimento);
    if (dataNasc) {
      linhas.push(`Data de nascimento: ${dataNasc}`);
    }
  }

  const email = textoLimpo(projeto.email);
  if (email) {
    linhas.push(`E-mail: ${email}`);
  }

  const telefone = textoLimpo(projeto.telefone);
  if (telefone) {
    linhas.push(`Telefone: ${formatarTelefone(telefone)}`);
  }

  if (linhas.length === 0) return '';
  return ['CLIENTE', ...linhas].join('\n');
}

export function gerarBlocoUc(projeto: Projeto): string {
  const linhas: string[] = [];

  const uc = textoLimpo(projeto.numero_uc);
  if (uc) {
    linhas.push(`UC: ${uc}`);
  }

  const distribuidora = textoLimpo(projeto.distribuidora);
  if (distribuidora) {
    linhas.push(`Distribuidora: ${distribuidora}`);
  }

  if (projeto.tipo_ligacao) {
    linhas.push(`Ligação: ${LABEL_TIPO_LIGACAO[projeto.tipo_ligacao]}`);
  }

  if (projeto.classificacao_uc) {
    linhas.push(`Classificação: ${LABEL_CLASSIFICACAO_UC[projeto.classificacao_uc]}`);
  }

  if (projeto.disjuntor_geral_a != null && projeto.disjuntor_geral_a > 0) {
    linhas.push(`Disjuntor geral: ${projeto.disjuntor_geral_a} A`);
  }

  if (linhas.length === 0) return '';
  return ['UNIDADE CONSUMIDORA E PADRÃO', ...linhas].join('\n');
}

export function gerarBlocoEndereco(projeto: Projeto): string {
  const linhas: string[] = [];

  const logradouro = textoLimpo(projeto.logradouro);
  const numero = textoLimpo(projeto.numero);
  const complemento = textoLimpo(projeto.complemento);

  if (logradouro || numero) {
    let linha1 = [logradouro, numero].filter(Boolean).join(', ');
    if (complemento) {
      linha1 = linha1 ? `${linha1} - ${complemento}` : complemento;
    }
    linhas.push(linha1);
  }

  const bairro = textoLimpo(projeto.bairro);
  const cidade = textoLimpo(projeto.cidade);
  const uf = textoLimpo(projeto.uf);
  const cidadeUf = [cidade, uf].filter(Boolean).join('/');
  const linha2 = [bairro, cidadeUf].filter(Boolean).join(' - ');
  if (linha2) {
    linhas.push(linha2);
  }

  const cep = textoLimpo(projeto.cep);
  if (cep) {
    linhas.push(`CEP ${formatarCep(cep)}`);
  }

  if (linhas.length === 0) return '';
  return ['ENDEREÇO', ...linhas].join('\n');
}

export function gerarBlocoLocalizacao(projeto: Projeto): string {
  if (projeto.latitude == null || projeto.longitude == null) return '';

  const latNum = Number(projeto.latitude);
  const lngNum = Number(projeto.longitude);
  const lat = formatarCoordenada(latNum);
  const lng = formatarCoordenada(lngNum);
  const utm = converterLatLngParaUtm(latNum, lngNum);

  return [
    'LOCALIZAÇÃO',
    `Latitude: ${lat}`,
    `Longitude: ${lng}`,
    `UTM X (Easting): ${formatarMetrosUtm(utm.easting)} m`,
    `UTM Y (Northing): ${formatarMetrosUtm(utm.northing)} m`,
    `Fuso UTM: ${utm.fuso} (${utm.hemisferio}) - ${utm.datum}`,
    `Google Maps: https://maps.google.com/?q=${lat},${lng}`,
  ].join('\n');
}

export function gerarBlocoInstalacao(projeto: Projeto): string {
  if (!projeto.tipo_instalacao) return '';

  const tipoLabel = LABEL_TIPO_INSTALACAO[projeto.tipo_instalacao];
  const telhadoLabel =
    projeto.tipo_instalacao === 'telhado' && projeto.tipo_telhado
      ? ` - ${LABEL_TIPO_TELHADO[projeto.tipo_telhado]}`
      : '';

  return ['INSTALAÇÃO', `Tipo: ${tipoLabel}${telhadoLabel}`].join('\n');
}

function formatarSufixoCatalogo(
  codigo?: string | null,
  registroInmetro?: string | null,
): string {
  const partes: string[] = [];
  const cod = textoLimpo(codigo);
  if (cod) partes.push(`(código ${cod})`);
  const inmetro = textoLimpo(registroInmetro);
  if (inmetro) partes.push(`- Inmetro: ${inmetro}`);
  return partes.length > 0 ? ` ${partes.join(' ')}` : '';
}

export function gerarBlocoModulos(itens: readonly ProjetoItem[]): string {
  const modulos = itens.filter((i) => i.snapshot.tipo === 'modulo' && i.quantidade > 0);
  if (modulos.length === 0) return '';

  const linhas = modulos.map((item) => {
    const s = item.snapshot;
    const potencia =
      s.potencia_wp != null ? ` ${formatarNumeroFlexivel(Number(s.potencia_wp))} Wp` : '';
    const sufixo = formatarSufixoCatalogo(s.codigo, s.registro_inmetro);
    return `${item.quantidade} x ${s.marca} ${s.modelo}${potencia}${sufixo}`;
  });

  return ['MÓDULOS', ...linhas].join('\n');
}

export function gerarBlocoInversores(itens: readonly ProjetoItem[]): string {
  const inversores = itens.filter((i) => i.snapshot.tipo === 'inversor' && i.quantidade > 0);
  if (inversores.length === 0) return '';

  const linhas = inversores.map((item) => {
    const s = item.snapshot;
    const partes: string[] = [`${item.quantidade} x ${s.marca} ${s.modelo}`];
    if (s.potencia_nominal_kw != null) {
      partes.push(`${formatarNumeroFlexivel(Number(s.potencia_nominal_kw))} kW`);
    }
    if (s.fases) {
      partes.push(LABEL_TIPO_LIGACAO[s.fases].toLowerCase());
    }
    if (s.tipo_inversor) {
      partes.push(LABEL_TIPO_INVERSOR[s.tipo_inversor].toLowerCase());
    }
    const sufixo = formatarSufixoCatalogo(s.codigo, s.registro_inmetro);
    return `${partes.join(' ')}${sufixo}`;
  });

  return ['INVERSORES', ...linhas].join('\n');
}

export function gerarBlocoBaterias(itens: readonly ProjetoItem[]): string {
  const baterias = itens.filter((i) => i.snapshot.tipo === 'bateria' && i.quantidade > 0);
  if (baterias.length === 0) return '';

  const linhas = baterias.map((item) => {
    const s = item.snapshot;
    const partes: string[] = [`${item.quantidade} x ${s.marca} ${s.modelo}`];

    const specs: string[] = [];
    if (s.capacidade_kwh != null) {
      specs.push(`${formatarNumeroFlexivel(Number(s.capacidade_kwh))} kWh`);
    }
    if (s.potencia_nominal_kw != null) {
      specs.push(`${formatarNumeroFlexivel(Number(s.potencia_nominal_kw))} kW`);
    }
    if (specs.length > 0) {
      partes.push(specs.join(' / '));
    }

    const tec = textoLimpo(s.tecnologia);
    if (tec) {
      partes.push(tec);
    }

    const sufixo = formatarSufixoCatalogo(s.codigo, s.registro_inmetro);
    return `${partes.join(' ')}${sufixo}`;
  });

  return ['BATERIAS', ...linhas].join('\n');
}

export function gerarBlocoResumo(itens: readonly ProjetoItem[]): string {
  const resumo = calcularPotencias(itens);
  const linhas: string[] = [];

  if (resumo.potenciaModulosKwp > 0) {
    linhas.push(`Módulos: ${formatarNumero(resumo.potenciaModulosKwp, 2)} kWp`);
  }
  if (resumo.potenciaInversoresKw > 0) {
    linhas.push(`Inversores: ${formatarNumero(resumo.potenciaInversoresKw, 2)} kW`);
  }
  if (resumo.relacaoCcCa != null) {
    linhas.push(`Relação CC/CA: ${formatarNumero(resumo.relacaoCcCa, 2)}`);
  }
  if (resumo.capacidadeBateriasKwh > 0) {
    linhas.push(`Baterias: ${formatarNumero(resumo.capacidadeBateriasKwh, 2)} kWh`);
  }
  if (resumo.potenciaReferenciaKw != null) {
    linhas.push(
      `${resumo.rotuloReferencia}: ${formatarNumero(resumo.potenciaReferenciaKw, 2)} kW`,
    );
  }

  if (linhas.length === 0) return '';
  return ['RESUMO', ...linhas].join('\n');
}

export function gerarBlocoEquipamentos(itens: readonly ProjetoItem[]): string {
  return [
    gerarBlocoModulos(itens),
    gerarBlocoInversores(itens),
    gerarBlocoBaterias(itens),
    gerarBlocoResumo(itens),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function gerarBlocoCreditos(projeto: Projeto): string {
  const lista = projeto.beneficiarias ?? [];
  if (lista.length === 0) return '';

  const linhas = lista.map((b, idx) => {
    const partes = [
      `${idx + 1}. UC ${b.numero_uc || '—'}`,
      b.titular ? `- ${b.titular}` : '',
      b.documento ? `(${formatarDocumento(b.documento)})` : '',
      `- ${formatarNumeroFlexivel(Number(b.percentual) || 0)}%`,
      b.distribuidora ? `(${b.distribuidora})` : '',
    ].filter(Boolean);
    const extra = [b.endereco, b.observacoes].filter((v) => v?.trim()).join(' | ');
    return extra ? `${partes.join(' ')} — ${extra}` : partes.join(' ');
  });

  return ['DISTRIBUIÇÃO DE CRÉDITOS DE ENERGIA', ...linhas].join('\n');
}

export function gerarBlocoAmbiental(projeto: Projeto): string {
  if (projeto.tipo_instalacao !== 'solo') return '';
  const linhas: string[] = [];
  if (projeto.situacao_ambiental) {
    linhas.push(`Situação: ${LABEL_SITUACAO_AMBIENTAL[projeto.situacao_ambiental]}`);
  }
  const obs = textoLimpo(projeto.observacoes_ambiental);
  if (obs) {
    linhas.push(`Observações: ${obs}`);
  }
  if (linhas.length === 0) return '';
  return ['DOCUMENTAÇÃO AMBIENTAL (SOLO)', ...linhas].join('\n');
}

export function gerarBlocoRecado(projeto: Projeto): string {
  const obs = textoLimpo(projeto.observacoes);
  if (!obs) return '';
  return ['RECADO DA ENERGIEWENDE', obs].join('\n');
}

export function gerarFichaCompleta(
  projeto: Projeto,
  itens: readonly ProjetoItem[],
): string {
  const cabecalhoLinhas = [`PROJETO ${projeto.codigo}`];
  if (projeto.enviado_em) {
    const dataEnvio = formatarData(projeto.enviado_em);
    if (dataEnvio) {
      cabecalhoLinhas.push(`Enviado em ${dataEnvio}`);
    }
  }

  const blocos = [
    cabecalhoLinhas.join('\n'),
    gerarBlocoCliente(projeto),
    gerarBlocoUc(projeto),
    gerarBlocoEndereco(projeto),
    gerarBlocoLocalizacao(projeto),
    gerarBlocoInstalacao(projeto),
    gerarBlocoAmbiental(projeto),
    gerarBlocoCreditos(projeto),
    gerarBlocoModulos(itens),
    gerarBlocoInversores(itens),
    gerarBlocoBaterias(itens),
    gerarBlocoResumo(itens),
    gerarBlocoRecado(projeto),
  ].filter(Boolean);

  return blocos.join('\n\n');
}
