import { formatarDocumento } from './documento';
import {
  formatarCep,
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
import { converterGdParaGms, converterLatLngParaUtm, formatarMetrosUtm } from './utm';

export interface OpcoesMemorial {
  dataEmissao?: Date;
  responsavelTecnico?: string;
}

function textoLimpo(valor: string | null | undefined): string {
  return valor?.trim() ?? '';
}

function escaparHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function descreverInstalacao(projeto: Projeto): string {
  if (!projeto.tipo_instalacao) return 'Não informado';
  const base = LABEL_TIPO_INSTALACAO[projeto.tipo_instalacao];
  if (projeto.tipo_instalacao === 'telhado' && projeto.tipo_telhado) {
    return `${base} (${LABEL_TIPO_TELHADO[projeto.tipo_telhado]})`;
  }
  return base;
}

function formatarEnderecoCompleto(projeto: Projeto): string {
  const parte1 = [textoLimpo(projeto.logradouro), textoLimpo(projeto.numero)]
    .filter(Boolean)
    .join(', ');
  const compl = textoLimpo(projeto.complemento);
  const linhaRua = compl ? (parte1 ? `${parte1} - ${compl}` : compl) : parte1;
  const cidadeUf = [textoLimpo(projeto.cidade), textoLimpo(projeto.uf)].filter(Boolean).join('/');
  const parte2 = [textoLimpo(projeto.bairro), cidadeUf].filter(Boolean).join(' - ');
  const cep = textoLimpo(projeto.cep) ? `CEP ${formatarCep(projeto.cep)}` : '';
  return [linhaRua, parte2, cep].filter(Boolean).join(', ');
}

function detectarSistemaHibrido(itens: ProjetoItem[]): boolean {
  return itens.some(
    (item) =>
      item.quantidade > 0 &&
      (item.snapshot.tipo === 'bateria' || item.snapshot.tipo_inversor === 'hibrido'),
  );
}

/**
 * Gera o Memorial Descritivo Técnico do sistema fotovoltaico em texto puro,
 * preenchido automaticamente com os dados do projeto e dos equipamentos.
 */
export function gerarMemorialDescritivo(
  projeto: Projeto,
  itens: ProjetoItem[],
  opcoes: OpcoesMemorial = {},
): string {
  const potencias = calcularPotencias(itens);
  const ehHibrido = detectarSistemaHibrido(itens);
  const potenciaRef = potencias.potenciaReferenciaKw ?? 0;
  const enquadramento =
    potenciaRef > 75 ? 'MINIGERAÇÃO DISTRIBUÍDA' : 'MICROGERAÇÃO DISTRIBUÍDA';
  const codigoExibicao = textoLimpo(projeto.codigo) || 'Rascunho';
  const dataEmissao = formatarData((opcoes.dataEmissao ?? new Date()).toISOString());
  const distribuidora = textoLimpo(projeto.distribuidora) || 'Celesc';

  const modulos = itens.filter((i) => i.snapshot.tipo === 'modulo' && i.quantidade > 0);
  const inversores = itens.filter((i) => i.snapshot.tipo === 'inversor' && i.quantidade > 0);
  const baterias = itens.filter((i) => i.snapshot.tipo === 'bateria' && i.quantidade > 0);

  const linhas: string[] = [
    `MEMORIAL DESCRITIVO TÉCNICO — ${enquadramento} FOTOVOLTAICA`,
    `Projeto: ${codigoExibicao} | Emissão: ${dataEmissao}`,
    `Integradora: EnergieWende Energia Solar (Eletrovan Ltda.) — Videira/SC`,
    '',
    '1. OBJETIVO',
    `Este memorial descritivo apresenta as características técnicas, o dimensionamento e os requisitos de proteção para conexão de sistema de ${enquadramento.toLowerCase()} solar fotovoltaica ${ehHibrido ? 'híbrida com armazenamento em baterias' : 'conectada à rede (on-grid)'} à rede de distribuição da ${distribuidora}.`,
    '',
    '2. IDENTIFICAÇÃO DO TITULAR E DA UNIDADE CONSUMIDORA',
    `Titular / Razão Social: ${textoLimpo(projeto.nome) || 'Não informado'}`,
    `${projeto.tipo_pessoa === 'juridica' ? 'CNPJ' : 'CPF'}: ${
      textoLimpo(projeto.documento)
        ? formatarDocumento(projeto.documento, projeto.tipo_pessoa)
        : 'Não informado'
    }`,
  ];

  if (projeto.tipo_pessoa === 'fisica' && projeto.data_nascimento) {
    linhas.push(`Data de nascimento: ${formatarData(projeto.data_nascimento)}`);
  }
  if (textoLimpo(projeto.email)) {
    linhas.push(`E-mail: ${textoLimpo(projeto.email)}`);
  }
  if (textoLimpo(projeto.telefone)) {
    linhas.push(`Telefone: ${formatarTelefone(projeto.telefone)}`);
  }

  linhas.push(
    `Unidade Consumidora (UC): ${textoLimpo(projeto.numero_uc) || 'Não informado'}`,
    `Distribuidora: ${distribuidora}`,
    `Tipo de ligação: ${projeto.tipo_ligacao ? LABEL_TIPO_LIGACAO[projeto.tipo_ligacao] : 'Não informado'}`,
  );
  if (projeto.classificacao_uc) {
    linhas.push(`Classificação da UC: ${LABEL_CLASSIFICACAO_UC[projeto.classificacao_uc]}`);
  }
  if (projeto.disjuntor_geral_a != null && projeto.disjuntor_geral_a > 0) {
    linhas.push(`Disjuntor geral de entrada: ${projeto.disjuntor_geral_a} A`);
  }

  linhas.push(
    '',
    '3. LOCALIZAÇÃO E CARACTERÍSTICAS DA INSTALAÇÃO',
    `Endereço: ${formatarEnderecoCompleto(projeto) || 'Não informado'}`,
    `Tipo de instalação: ${descreverInstalacao(projeto)}`,
  );

  if (projeto.latitude != null && projeto.longitude != null) {
    const utm = converterLatLngParaUtm(projeto.latitude, projeto.longitude);
    linhas.push(
      `Datum de referência: ${utm.datum} (Fuso ${utm.fuso} ${utm.hemisferio})`,
      `Latitude (GD / GMS): ${projeto.latitude} / ${converterGdParaGms(projeto.latitude, 'lat')}`,
      `Longitude (GD / GMS): ${projeto.longitude} / ${converterGdParaGms(projeto.longitude, 'lng')}`,
      `Coord X UTM (Easting): ${formatarMetrosUtm(utm.easting)} m`,
      `Coord Y UTM (Northing): ${formatarMetrosUtm(utm.northing)} m`,
    );
  }

  if (projeto.tipo_instalacao === 'solo' && (projeto.situacao_ambiental || textoLimpo(projeto.observacoes_ambiental))) {
    linhas.push(
      `Situação ambiental (Solo): ${
        projeto.situacao_ambiental ? LABEL_SITUACAO_AMBIENTAL[projeto.situacao_ambiental] : 'Não informada'
      }`,
    );
    if (textoLimpo(projeto.observacoes_ambiental)) {
      linhas.push(`Observações ambientais: ${textoLimpo(projeto.observacoes_ambiental)}`);
    }
  }

  if (projeto.demarcacoes && projeto.demarcacoes.length > 0) {
    linhas.push('Demarcações cadastradas no mapa:');
    for (const d of projeto.demarcacoes) {
      const medida =
        d.areaM2 != null
          ? ` — área aprox. ${formatarNumero(d.areaM2, 1)} m²`
          : d.distanciaM != null
            ? ` — extensão aprox. ${formatarNumero(d.distanciaM, 1)} m`
            : '';
      linhas.push(`- ${d.rotulo || d.categoria}${medida}`);
    }
  }

  linhas.push('', '4. DIMENSIONAMENTO E EQUIPAMENTOS DO SISTEMA');

  if (modulos.length > 0) {
    linhas.push('4.1 Módulos Fotovoltaicos:');
    for (const m of modulos) {
      const wp = m.snapshot.potencia_wp ?? 0;
      const totalKwp = (m.quantidade * wp) / 1000;
      const inmetro = textoLimpo(m.snapshot.registro_inmetro) || 'Não informado';
      const cod = textoLimpo(m.snapshot.codigo) ? ` (Cód. ${textoLimpo(m.snapshot.codigo)})` : '';
      linhas.push(
        `- ${m.quantidade} x ${m.snapshot.marca} ${m.snapshot.modelo}${cod} — ${formatarNumeroFlexivel(wp)} Wp un. | Subtotal: ${formatarNumero(totalKwp, 2)} kWp | INMETRO: ${inmetro}`,
      );
    }
  }

  if (inversores.length > 0) {
    linhas.push('4.2 Inversores:');
    for (const inv of inversores) {
      const kw = inv.snapshot.potencia_nominal_kw ?? 0;
      const totalKw = inv.quantidade * kw;
      const tipoInv = inv.snapshot.tipo_inversor ? LABEL_TIPO_INVERSOR[inv.snapshot.tipo_inversor] : 'String';
      const fases = inv.snapshot.fases ? LABEL_TIPO_LIGACAO[inv.snapshot.fases] : 'Não informado';
      const inmetro = textoLimpo(inv.snapshot.registro_inmetro) || 'Não informado';
      const cod = textoLimpo(inv.snapshot.codigo) ? ` (Cód. ${textoLimpo(inv.snapshot.codigo)})` : '';
      linhas.push(
        `- ${inv.quantidade} x ${inv.snapshot.marca} ${inv.snapshot.modelo}${cod} — ${formatarNumeroFlexivel(kw)} kW CA (${tipoInv}, ${fases}) | Subtotal: ${formatarNumero(totalKw, 2)} kW | INMETRO: ${inmetro}`,
      );
    }
  }

  if (baterias.length > 0) {
    linhas.push('4.3 Sistema de Armazenamento (Baterias):');
    for (const bat of baterias) {
      const kwh = bat.snapshot.capacidade_kwh ?? 0;
      const kw = bat.snapshot.potencia_nominal_kw ?? 0;
      const tec = textoLimpo(bat.snapshot.tecnologia) || 'LFP';
      const tensao = bat.snapshot.tensao_nominal_v ? ` / ${formatarNumeroFlexivel(bat.snapshot.tensao_nominal_v)} V` : '';
      const inmetro = textoLimpo(bat.snapshot.registro_inmetro) || 'Não informado';
      linhas.push(
        `- ${bat.quantidade} x ${bat.snapshot.marca} ${bat.snapshot.modelo} — ${formatarNumeroFlexivel(kwh)} kWh / ${formatarNumeroFlexivel(kw)} kW (${tec}${tensao}) | Subtotal: ${formatarNumero(bat.quantidade * kwh, 2)} kWh | INMETRO: ${inmetro}`,
      );
    }
  }

  linhas.push(
    '4.4 Resumo Técnico de Potências:',
    `- Potência total de módulos (CC): ${formatarNumero(potencias.potenciaModulosKwp, 2)} kWp`,
    `- Potência nominal de inversores (CA): ${formatarNumero(potencias.potenciaInversoresKw, 2)} kW`,
    `- Relação CC/CA (FDI): ${potencias.relacaoCcCa != null ? formatarNumero(potencias.relacaoCcCa, 2) : 'Não calculada'}`,
    `- Potência de referência (menor entre CC e CA): ${formatarNumero(potenciaRef, 2)} kW`,
    `- Enquadramento regulatório: ${enquadramento === 'MINIGERAÇÃO DISTRIBUÍDA' ? 'Minigeração distribuída (> 75 kW)' : 'Microgeração distribuída (<= 75 kW)'}`,
  );
  if (potencias.capacidadeBateriasKwh > 0) {
    linhas.push(
      `- Capacidade total de armazenamento: ${formatarNumero(potencias.capacidadeBateriasKwh, 2)} kWh (${formatarNumero(potencias.potenciaBateriasKw, 2)} kW)`,
    );
  }

  linhas.push(
    '',
    '5. PROTEÇÕES, ATERRAMENTO E OPERAÇÃO',
    '- Proteção CC: seccionamento e Dispositivo de Proteção contra Surtos (DPS CC) adequados à tensão de string dos arranjos fotovoltaicos, conforme ABNT NBR 16690.',
    '- Proteção CA: disjuntor termomagnético de interconexão dimensionado à corrente nominal dos inversores e DPS CA, conforme ABNT NBR 5410.',
    '- Anti-ilhamento e qualidade de energia: proteção integrada nos inversores certificados pelo INMETRO (ABNT NBR IEC 62116), com desconexão automática em caso de ausência de rede ou desvios de tensão/frequência.',
    '- Aterramento: equipotencialização das estruturas metálicas, carcaças dos inversores e módulos conectada ao sistema de aterramento da unidade consumidora.',
    '- Sinalização: instalação de placa de advertência junto ao padrão de entrada e medidor bidirecional indicando a existência de geração própria.',
  );

  if (projeto.beneficiarias && projeto.beneficiarias.length > 0) {
    const soma = projeto.beneficiarias.reduce((acc, b) => acc + (Number(b.percentual) || 0), 0);
    linhas.push('', `6. DISTRIBUIÇÃO / RATEIO DE CRÉDITOS DE ENERGIA (Total alocado: ${formatarNumero(soma, 2)}%)`);
    for (const [idx, b] of projeto.beneficiarias.entries()) {
      linhas.push(
        `- Beneficiária ${idx + 1}: UC ${b.numero_uc} | Titular: ${b.titular} (${b.documento}) | Rateio: ${formatarNumero(b.percentual, 2)}% | Distribuidora: ${b.distribuidora}${b.endereco ? ` | Endereço: ${b.endereco}` : ''}`,
      );
    }
  }

  linhas.push(
    '',
    '7. NORMAS TÉCNICAS APLICÁVEIS',
    '- Lei nº 14.300/2022 e Resolução Normativa ANEEL nº 1.000/2021.',
    '- PRODIST Módulo 3 — Acesso ao Sistema de Distribuição.',
    '- Normas Técnicas da Distribuidora (Celesc — I-313.0014 e padrões de entrada vigentes).',
    '- ABNT NBR 16690 (Instalações elétricas de arranjos fotovoltaicos), ABNT NBR 5410 e ABNT NBR 16274.',
  );

  if (textoLimpo(projeto.observacoes)) {
    linhas.push('', '8. OBSERVAÇÕES ADICIONAIS DO PROJETO', textoLimpo(projeto.observacoes));
  }

  const respTec = textoLimpo(opcoes.responsavelTecnico) || '________________________________________';
  linhas.push(
    '',
    '9. RESPONSABILIDADE TÉCNICA',
    `Responsável Técnico: ${respTec}`,
    'Registro Profissional (CREA / CFT): _______________________',
    `ART / TRT nº: ${projeto.protocolo_celesc ? `(Protocolo Celesc ref.: ${projeto.protocolo_celesc})` : '_______________________'}`,
    '',
    `${textoLimpo(projeto.cidade) || 'Videira'}/${textoLimpo(projeto.uf) || 'SC'}, ${dataEmissao}.`,
  );

  return linhas.join('\n');
}

/**
 * Gera uma versão HTML A4 limpa do Memorial Descritivo para visualização e impressão / PDF.
 */
export function gerarMemorialDescritivoHtml(
  projeto: Projeto,
  itens: ProjetoItem[],
  opcoes: OpcoesMemorial = {},
): string {
  const texto = gerarMemorialDescritivo(projeto, itens, opcoes);
  const codigo = escaparHtml(textoLimpo(projeto.codigo) || 'Rascunho');
  const cliente = escaparHtml(textoLimpo(projeto.nome) || 'Projeto Fotovoltaico');

  const blocosHtml = texto
    .split('\n')
    .map((linha) => {
      if (!linha.trim()) return '<div class="espaco"></div>';
      if (/^(MEMORIAL DESCRITIVO|[1-9]\.\s|[1-9]\.[1-9]\s)/.test(linha)) {
        const ehTituloPrincipal = linha.startsWith('MEMORIAL DESCRITIVO');
        const ehSecao = /^[1-9]\.\s/.test(linha);
        const cls = ehTituloPrincipal ? 'titulo' : ehSecao ? 'secao' : 'subsecao';
        return `<div class="${cls}">${escaparHtml(linha)}</div>`;
      }
      return `<div class="linha">${escaparHtml(linha)}</div>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Memorial Descritivo - ${codigo} - ${cliente}</title>
  <style>
    @page { size: A4; margin: 18mm 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Plus Jakarta Sans", Arial, Helvetica, sans-serif;
      color: #15171C;
      background: #ffffff;
      margin: 0;
      padding: 24px;
      font-size: 11pt;
      line-height: 1.45;
    }
    .barra-acoes {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 1px solid #C9D0DE;
    }
    .btn {
      background: #0B1E6D;
      color: #ffffff;
      border: none;
      border-radius: 10px;
      padding: 10px 16px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .titulo {
      font-size: 14pt;
      font-weight: 700;
      color: #0B1E6D;
      margin-bottom: 4px;
    }
    .secao {
      font-size: 11.5pt;
      font-weight: 700;
      color: #0B1E6D;
      margin-top: 10px;
      margin-bottom: 4px;
      border-bottom: 1px solid #C9D0DE;
      padding-bottom: 2px;
      page-break-after: avoid;
    }
    .subsecao {
      font-size: 10.5pt;
      font-weight: 700;
      color: #15171C;
      margin-top: 6px;
      margin-bottom: 2px;
      page-break-after: avoid;
    }
    .linha {
      margin: 1px 0;
      word-break: break-word;
    }
    .espaco {
      height: 6px;
    }
    @media print {
      body { padding: 0; }
      .barra-acoes { display: none; }
    }
  </style>
</head>
<body>
  <div class="barra-acoes">
    <button class="btn" onclick="window.print()">Imprimir / Salvar PDF</button>
  </div>
  ${blocosHtml}
</body>
</html>`;
}
