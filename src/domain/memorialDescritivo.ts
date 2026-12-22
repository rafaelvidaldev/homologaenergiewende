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
  ocultarBarraAcoes?: boolean;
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
    '1. OBJETIVO E ENQUADRAMENTO REGULATÓRIO',
    `Este memorial descritivo apresenta as especificações técnicas, o dimensionamento do arranjo gerador e os requisitos de proteção, seccionamento e operação para conexão de sistema de ${enquadramento.toLowerCase()} solar fotovoltaica ${ehHibrido ? 'híbrida com banco de armazenamento em baterias' : 'conectada à rede (on-grid)'} à rede de distribuição de energia elétrica da ${distribuidora}.`,
    `O empreendimento enquadra-se na modalidade de Sistema de Compensação de Energia Elétrica (SCEE), nos termos da Lei nº 14.300/2022 e da Resolução Normativa ANEEL nº 1.000/2021, operando em paralelo com a rede da distribuidora${projeto.beneficiarias && projeto.beneficiarias.length > 0 ? ' com rateio de excedentes para unidades consumidoras beneficiárias' : ' para autoconsumo local e compensação de excedentes na própria unidade consumidora'}.`,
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
    '4.4 Resumo Técnico de Potências e Filosofia de Operação:',
    `- Potência total de módulos (CC): ${formatarNumero(potencias.potenciaModulosKwp, 2)} kWp`,
    `- Potência nominal de inversores (CA): ${formatarNumero(potencias.potenciaInversoresKw, 2)} kW`,
    `- Relação CC/CA (FDI): ${potencias.relacaoCcCa != null ? formatarNumero(potencias.relacaoCcCa, 2) : 'Não calculada'}`,
    `- Potência de referência (menor entre CC e CA): ${formatarNumero(potenciaRef, 2)} kW`,
    `- Enquadramento regulatório: ${enquadramento === 'MINIGERAÇÃO DISTRIBUÍDA' ? 'Minigeração distribuída (> 75 kW)' : 'Microgeração distribuída (<= 75 kW)'}`,
    `A potência instalada considerada para fins de acesso junto à distribuidora corresponde ao menor valor entre a potência nominal do(s) inversor(es) em corrente alternada e a soma das potências nominais dos módulos fotovoltaicos (${formatarNumero(potenciaRef, 2)} kW).`,
  );
  if (potencias.capacidadeBateriasKwh > 0) {
    linhas.push(
      `- Capacidade total de armazenamento: ${formatarNumero(potencias.capacidadeBateriasKwh, 2)} kWh (${formatarNumero(potencias.potenciaBateriasKw, 2)} kW)`,
    );
  }

  linhas.push(
    '',
    '5. PROTEÇÕES, ATERRAMENTO, SINALIZAÇÃO E OPERAÇÃO',
    '- Proteção CC (Lado Corrente Contínua): seccionamento sob carga e Dispositivos de Proteção contra Surtos (DPS Classe II) dimensionados para a máxima tensão em circuito aberto (Voc) das strings em condições extremas de temperatura, conforme ABNT NBR 16690.',
    '- Proteção CA (Lado Corrente Alternada): disjuntor termomagnético exclusivo de interconexão no quadro de proteção geral, coordenado com a corrente nominal de saída dos inversores e com o disjuntor do padrão de entrada, além de DPS CA Classe II conforme ABNT NBR 5410.',
    '- Anti-ilhamento e qualidade de energia: proteção ativa e passiva integrada nos inversores certificados pelo INMETRO (ABNT NBR IEC 62116), garantindo desconexão automática em até 2 segundos em caso de perda da rede da distribuidora ou desvios de tensão e frequência fora das faixas do PRODIST Módulo 3.',
    '- Aterramento e equipotencialização: interligação das estruturas metálicas de fixação, molduras dos módulos e carcaças dos inversores ao barramento de equipotencialização principal (BEP) e malha de aterramento da unidade consumidora, conforme ABNT NBR 5410 e NBR 16690.',
    '- Sinalização e medição bidirecional: instalação de placa de advertência permanente ("CUIDADO: RISCO DE CHOQUE ELÉTRICO — GERAÇÃO PRÓPRIA") junto ao padrão de entrada e adequação/substituição do medidor para medição bidirecional pela distribuidora.',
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
 * Gera uma versão HTML A4 no padrão visual Clareza do Memorial Descritivo para visualização e impressão / PDF.
 */
export function gerarMemorialDescritivoHtml(
  projeto: Projeto,
  itens: ProjetoItem[],
  opcoes: OpcoesMemorial = {},
): string {
  const potencias = calcularPotencias(itens);
  const ehHibrido = detectarSistemaHibrido(itens);
  const potenciaRef = potencias.potenciaReferenciaKw ?? 0;
  const enquadramento =
    potenciaRef > 75 ? 'MINIGERAÇÃO DISTRIBUÍDA' : 'MICROGERAÇÃO DISTRIBUÍDA';
  const codigo = escaparHtml(textoLimpo(projeto.codigo) || 'Rascunho');
  const cliente = escaparHtml(textoLimpo(projeto.nome) || 'Projeto Fotovoltaico');
  const dataEmissao = formatarData((opcoes.dataEmissao ?? new Date()).toISOString());
  const distribuidora = escaparHtml(textoLimpo(projeto.distribuidora) || 'Celesc');

  const modulos = itens.filter((i) => i.snapshot.tipo === 'modulo' && i.quantidade > 0);
  const inversores = itens.filter((i) => i.snapshot.tipo === 'inversor' && i.quantidade > 0);
  const baterias = itens.filter((i) => i.snapshot.tipo === 'bateria' && i.quantidade > 0);

  const utm =
    projeto.latitude != null && projeto.longitude != null
      ? converterLatLngParaUtm(projeto.latitude, projeto.longitude)
      : null;

  const rotuloDoc = projeto.tipo_pessoa === 'juridica' ? 'CNPJ' : 'CPF';
  const docFormatado = textoLimpo(projeto.documento)
    ? formatarDocumento(projeto.documento, projeto.tipo_pessoa)
    : 'Não informado';
  const respTec = escaparHtml(
    textoLimpo(opcoes.responsavelTecnico) || '________________________________________',
  );
  const cidadeUf = escaparHtml(
    `${textoLimpo(projeto.cidade) || 'Videira'}/${textoLimpo(projeto.uf) || 'SC'}`,
  );

  const campo = (rotulo: string, valor: string) => `
    <div class="campo">
      <div class="campo-rotulo">${escaparHtml(rotulo)}</div>
      <div class="campo-valor">${escaparHtml(valor || 'Não informado')}</div>
    </div>`;

  const linhasModulos = modulos
    .map((m) => {
      const wp = m.snapshot.potencia_wp ?? 0;
      const totalKwp = (m.quantidade * wp) / 1000;
      return `<tr>
        <td class="num">${m.quantidade}</td>
        <td><strong>${escaparHtml(m.snapshot.marca)}</strong> ${escaparHtml(m.snapshot.modelo)}${textoLimpo(m.snapshot.codigo) ? `<br><span class="sub">Cód. ${escaparHtml(textoLimpo(m.snapshot.codigo))}</span>` : ''}</td>
        <td class="num">${escaparHtml(formatarNumeroFlexivel(wp))} Wp</td>
        <td class="num"><strong>${escaparHtml(formatarNumero(totalKwp, 2))} kWp</strong></td>
        <td>${escaparHtml(textoLimpo(m.snapshot.registro_inmetro) || 'Não informado')}</td>
      </tr>`;
    })
    .join('');

  const linhasInversores = inversores
    .map((inv) => {
      const kw = inv.snapshot.potencia_nominal_kw ?? 0;
      const totalKw = inv.quantidade * kw;
      const tipoInv = inv.snapshot.tipo_inversor
        ? LABEL_TIPO_INVERSOR[inv.snapshot.tipo_inversor]
        : 'String';
      const fases = inv.snapshot.fases ? LABEL_TIPO_LIGACAO[inv.snapshot.fases] : 'Não informado';
      return `<tr>
        <td class="num">${inv.quantidade}</td>
        <td><strong>${escaparHtml(inv.snapshot.marca)}</strong> ${escaparHtml(inv.snapshot.modelo)}${textoLimpo(inv.snapshot.codigo) ? `<br><span class="sub">Cód. ${escaparHtml(textoLimpo(inv.snapshot.codigo))}</span>` : ''}</td>
        <td>${escaparHtml(tipoInv)} · ${escaparHtml(fases)}</td>
        <td class="num">${escaparHtml(formatarNumeroFlexivel(kw))} kW</td>
        <td class="num"><strong>${escaparHtml(formatarNumero(totalKw, 2))} kW</strong></td>
        <td>${escaparHtml(textoLimpo(inv.snapshot.registro_inmetro) || 'Não informado')}</td>
      </tr>`;
    })
    .join('');

  const linhasBaterias = baterias
    .map((bat) => {
      const kwh = bat.snapshot.capacidade_kwh ?? 0;
      const kw = bat.snapshot.potencia_nominal_kw ?? 0;
      const tec = textoLimpo(bat.snapshot.tecnologia) || 'LFP';
      return `<tr>
        <td class="num">${bat.quantidade}</td>
        <td><strong>${escaparHtml(bat.snapshot.marca)}</strong> ${escaparHtml(bat.snapshot.modelo)}</td>
        <td>${escaparHtml(tec)}${bat.snapshot.tensao_nominal_v ? ` · ${escaparHtml(formatarNumeroFlexivel(bat.snapshot.tensao_nominal_v))} V` : ''}</td>
        <td class="num">${escaparHtml(formatarNumeroFlexivel(kwh))} kWh / ${escaparHtml(formatarNumeroFlexivel(kw))} kW</td>
        <td class="num"><strong>${escaparHtml(formatarNumero(bat.quantidade * kwh, 2))} kWh</strong></td>
        <td>${escaparHtml(textoLimpo(bat.snapshot.registro_inmetro) || 'Não informado')}</td>
      </tr>`;
    })
    .join('');

  const blocoBeneficiarias =
    projeto.beneficiarias && projeto.beneficiarias.length > 0
      ? (() => {
          const soma = projeto.beneficiarias.reduce(
            (acc, b) => acc + (Number(b.percentual) || 0),
            0,
          );
          const rows = projeto.beneficiarias
            .map(
              (b) => `<tr>
                <td><strong>${escaparHtml(b.numero_uc)}</strong></td>
                <td>${escaparHtml(b.titular)}<br><span class="sub">${escaparHtml(b.documento)}</span></td>
                <td>${escaparHtml(b.distribuidora)}${b.endereco ? `<br><span class="sub">${escaparHtml(b.endereco)}</span>` : ''}</td>
                <td class="num"><strong>${escaparHtml(formatarNumero(b.percentual, 2))}%</strong></td>
              </tr>`,
            )
            .join('');
          return `
            <section class="bloco">
              <div class="bloco-topo">
                <h2>6. Distribuição de Créditos de Energia</h2>
                <span class="selo">Total alocado: ${escaparHtml(formatarNumero(soma, 2))}%</span>
              </div>
              <table>
                <thead>
                  <tr><th>UC Beneficiária</th><th>Titular / Documento</th><th>Distribuidora / Endereço</th><th class="num">Rateio</th></tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </section>`;
        })()
      : '';

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Memorial Descritivo - ${codigo} - ${cliente}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4; margin: 16mm 16mm 16mm 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
      color: #15171C;
      background: #ffffff;
      max-width: 820px;
      margin: 0 auto;
      padding: 20px 24px;
      font-size: 9pt;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .barra-acoes {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-bottom: 14px;
      padding-bottom: 10px;
      border-bottom: 1px solid #C9D0DE;
    }
    .btn {
      background: #0B1E6D;
      color: #ffffff;
      border: none;
      border-radius: 12px;
      padding: 9px 16px;
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .cabecalho {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding: 14px 16px;
      border: 1px solid #C9D0DE;
      border-radius: 16px;
      background: #F1F4FA;
      margin-bottom: 12px;
    }
    .marca {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 8.5pt;
      font-weight: 700;
      color: #0B1E6D;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin-bottom: 4px;
    }
    .ponto-sol {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: #FFC400;
    }
    h1 {
      margin: 0;
      font-size: 13pt;
      font-weight: 700;
      color: #0B1E6D;
      line-height: 1.25;
    }
    .subtitulo {
      margin-top: 3px;
      font-size: 8.5pt;
      color: #4A5162;
    }
    .meta-topo {
      text-align: right;
      flex-shrink: 0;
    }
    .selo {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      background: #ffffff;
      border: 1px solid #C9D0DE;
      color: #0B1E6D;
      font-size: 8pt;
      font-weight: 700;
    }
    .selo-sol {
      background: #FFF3C4;
      border-color: #FFC400;
      color: #15171C;
    }
    .data-emissao {
      margin-top: 4px;
      font-size: 8pt;
      color: #4A5162;
    }
    .bloco {
      border: 1px solid #C9D0DE;
      border-radius: 16px;
      padding: 10px 13px;
      margin-bottom: 8px;
      background: #ffffff;
      min-width: 0;
      break-inside: avoid;
    }
    .bloco-nevoa {
      background: #F1F4FA;
    }
    .bloco-topo {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 6px 8px;
      margin-bottom: 6px;
      padding-bottom: 5px;
      border-bottom: 1px solid #C9D0DE;
    }
    h2 {
      margin: 0;
      font-size: 10pt;
      font-weight: 700;
      color: #0B1E6D;
    }
    h3 {
      margin: 10px 0 5px;
      font-size: 9pt;
      font-weight: 700;
      color: #0B1E6D;
    }
    .grade-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 10px;
    }
    .grade-2 > .bloco {
      margin-bottom: 0;
    }
    .grade-campos {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 12px;
    }
    .campo {
      min-width: 0;
    }
    .campo-largo {
      grid-column: span 2;
    }
    .campo-rotulo {
      font-size: 7.5pt;
      font-weight: 600;
      color: #5B6376;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .campo-valor {
      font-size: 9pt;
      font-weight: 600;
      color: #15171C;
      word-break: break-word;
    }
    .metricas {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 10px;
    }
    .metrica {
      border: 1px solid #C9D0DE;
      border-radius: 12px;
      padding: 8px 10px;
      background: #F1F4FA;
    }
    .metrica-valor {
      font-size: 12pt;
      font-weight: 700;
      color: #0B1E6D;
      line-height: 1.2;
    }
    .metrica-legenda {
      margin-top: 2px;
      font-size: 7.5pt;
      color: #4A5162;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
      font-size: 8.5pt;
    }
    th, td {
      border: 1px solid #C9D0DE;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #F1F4FA;
      color: #0B1E6D;
      font-weight: 700;
      font-size: 7.8pt;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    td.num, th.num {
      text-align: right;
      white-space: nowrap;
    }
    .sub {
      font-size: 7.5pt;
      color: #5B6376;
    }
    ul {
      margin: 4px 0 0;
      padding-left: 16px;
    }
    li {
      margin: 3px 0;
    }
    .assinatura-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-top: 10px;
    }
    .assinatura-linha {
      border-top: 1px solid #15171C;
      padding-top: 4px;
      margin-top: 22px;
      font-size: 8.5pt;
    }
    .rodape {
      margin-top: 12px;
      padding-top: 8px;
      border-top: 1px solid #C9D0DE;
      text-align: center;
      font-size: 7.5pt;
      color: #5B6376;
    }
    .table-wrap {
      width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }
    @media screen and (max-width: 640px) {
      html, body { max-width: 100%; overflow-x: hidden; }
      body { padding: 12px; font-size: 9.5pt; }
      .cabecalho { flex-direction: column; gap: 10px; padding: 12px; }
      .meta-topo { text-align: left; }
      .grade-2 { grid-template-columns: minmax(0, 1fr); }
      .grade-campos { grid-template-columns: minmax(0, 1fr); }
      .campo-largo { grid-column: span 1; }
      .metricas { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .assinatura-grid { grid-template-columns: minmax(0, 1fr); gap: 10px; }
    }
    @media print {
      body { max-width: none; padding: 0; }
      .barra-acoes { display: none; }
      .bloco, .cabecalho { break-inside: avoid; }
    }
  </style>
</head>
<body>
  ${
    opcoes.ocultarBarraAcoes
      ? ''
      : `<div class="barra-acoes">
    <button class="btn" onclick="window.print()">Imprimir / Salvar PDF</button>
  </div>`
  }

  <header class="cabecalho">
    <div>
      <div class="marca"><span class="ponto-sol"></span> EnergieWende Energia Solar</div>
      <h1>Memorial Descritivo Técnico — ${escaparHtml(enquadramento)}</h1>
      <div class="subtitulo">Eletrovan Ltda. · Videira/SC · Distribuidora: ${distribuidora}</div>
    </div>
    <div class="meta-topo">
      <span class="selo">${codigo}</span>
      <div class="data-emissao">Emissão: ${escaparHtml(dataEmissao)}</div>
    </div>
  </header>

  <section class="bloco">
    <div class="bloco-topo">
      <h2>1. Objetivo e Enquadramento Regulatório</h2>
      <span class="selo selo-sol">${ehHibrido ? 'Sistema Híbrido' : 'Sistema On-Grid'}</span>
    </div>
    <p style="margin: 0 0 6px;">
      Este memorial descritivo apresenta as especificações técnicas, o dimensionamento do arranjo gerador e os requisitos de proteção, seccionamento e operação para conexão de sistema de <strong>${escaparHtml(enquadramento.toLowerCase())}</strong> solar fotovoltaica ${ehHibrido ? 'híbrida com armazenamento em baterias' : 'conectada à rede (on-grid)'} à rede de distribuição da <strong>${distribuidora}</strong>.
    </p>
    <p style="margin: 0; color: #3A4152;">
      O empreendimento enquadra-se no Sistema de Compensação de Energia Elétrica (SCEE), nos termos da Lei nº 14.300/2022 e da Resolução Normativa ANEEL nº 1.000/2021, operando em paralelo com a rede da distribuidora${projeto.beneficiarias && projeto.beneficiarias.length > 0 ? ' com rateio de excedentes para unidades consumidoras beneficiárias' : ' para autoconsumo local e compensação de excedentes na própria unidade consumidora'}.
    </p>
  </section>

  <div class="grade-2">
    <section class="bloco">
      <div class="bloco-topo"><h2>2. Titular e Unidade Consumidora</h2></div>
      <div class="grade-campos">
        ${campo('Titular / Razão Social', textoLimpo(projeto.nome))}
        ${campo(rotuloDoc, docFormatado)}
        ${projeto.tipo_pessoa === 'fisica' && projeto.data_nascimento ? campo('Data de nascimento', formatarData(projeto.data_nascimento)) : ''}
        ${textoLimpo(projeto.telefone) ? campo('Telefone', formatarTelefone(projeto.telefone)) : ''}
        ${textoLimpo(projeto.email) ? campo('E-mail', textoLimpo(projeto.email)) : ''}
        ${campo('Unidade Consumidora (UC)', textoLimpo(projeto.numero_uc))}
        ${campo('Tipo de ligação', projeto.tipo_ligacao ? LABEL_TIPO_LIGACAO[projeto.tipo_ligacao] : 'Não informado')}
        ${projeto.classificacao_uc ? campo('Classificação', LABEL_CLASSIFICACAO_UC[projeto.classificacao_uc]) : ''}
        ${projeto.disjuntor_geral_a != null && projeto.disjuntor_geral_a > 0 ? campo('Disjuntor geral', `${projeto.disjuntor_geral_a} A`) : ''}
      </div>
    </section>

    <section class="bloco">
      <div class="bloco-topo"><h2>3. Localização e SIRGAS 2000</h2></div>
      <div class="grade-campos">
        <div class="campo campo-largo">
          <div class="campo-rotulo">Endereço da instalação</div>
          <div class="campo-valor">${escaparHtml(formatarEnderecoCompleto(projeto) || 'Não informado')}</div>
        </div>
        ${campo('Tipo de instalação', descreverInstalacao(projeto))}
        ${utm ? campo('Datum / Fuso UTM', `${utm.datum} · Fuso ${utm.fuso} (${utm.hemisferio})`) : ''}
        ${projeto.latitude != null ? campo('Latitude (GD / GMS)', `${projeto.latitude} · ${converterGdParaGms(projeto.latitude, 'lat')}`) : ''}
        ${projeto.longitude != null ? campo('Longitude (GD / GMS)', `${projeto.longitude} · ${converterGdParaGms(projeto.longitude, 'lng')}`) : ''}
        ${utm ? campo('Coord X UTM (metros)', `${formatarMetrosUtm(utm.easting)} m`) : ''}
        ${utm ? campo('Coord Y UTM (metros)', `${formatarMetrosUtm(utm.northing)} m`) : ''}
      </div>
      ${
        projeto.tipo_instalacao === 'solo' &&
        (projeto.situacao_ambiental || textoLimpo(projeto.observacoes_ambiental))
          ? `<div style="margin-top:8px; padding-top:8px; border-top:1px solid #C9D0DE; font-size:8.5pt;">
              <strong>Documentação ambiental (Solo):</strong> ${escaparHtml(projeto.situacao_ambiental ? LABEL_SITUACAO_AMBIENTAL[projeto.situacao_ambiental] : 'Não informada')}
              ${textoLimpo(projeto.observacoes_ambiental) ? ` — ${escaparHtml(textoLimpo(projeto.observacoes_ambiental))}` : ''}
            </div>`
          : ''
      }
    </section>
  </div>

  <section class="bloco">
    <div class="bloco-topo">
      <h2>4. Dimensionamento e Equipamentos</h2>
      <span class="selo">${enquadramento === 'MINIGERAÇÃO DISTRIBUÍDA' ? 'Minigeração (> 75 kW)' : 'Microgeração (≤ 75 kW)'}</span>
    </div>

    <div class="metricas">
      <div class="metrica">
        <div class="metrica-valor">${escaparHtml(formatarNumero(potencias.potenciaModulosKwp, 2))} kWp</div>
        <div class="metrica-legenda">Potência total dos módulos (CC)</div>
      </div>
      <div class="metrica">
        <div class="metrica-valor">${escaparHtml(formatarNumero(potencias.potenciaInversoresKw, 2))} kW</div>
        <div class="metrica-legenda">Potência nominal inversores (CA)</div>
      </div>
      <div class="metrica">
        <div class="metrica-valor">${potencias.relacaoCcCa != null ? escaparHtml(formatarNumero(potencias.relacaoCcCa, 2)) : '—'}</div>
        <div class="metrica-legenda">Relação CC / CA (FDI)</div>
      </div>
      <div class="metrica">
        <div class="metrica-valor">${escaparHtml(formatarNumero(potenciaRef, 2))} kW</div>
        <div class="metrica-legenda">Referência (menor CC/CA)</div>
      </div>
    </div>

    ${
      modulos.length > 0
        ? `<h3>4.1 Módulos Fotovoltaicos</h3>
           <div class="table-wrap"><table>
             <thead><tr><th class="num">Qtd</th><th>Marca / Modelo</th><th class="num">Unit.</th><th class="num">Subtotal</th><th>INMETRO</th></tr></thead>
             <tbody>${linhasModulos}</tbody>
           </table></div>`
        : ''
    }

    ${
      inversores.length > 0
        ? `<h3>4.2 Inversores</h3>
           <div class="table-wrap"><table>
             <thead><tr><th class="num">Qtd</th><th>Marca / Modelo</th><th>Tipo / Fases</th><th class="num">Unit.</th><th class="num">Subtotal</th><th>INMETRO</th></tr></thead>
             <tbody>${linhasInversores}</tbody>
           </table></div>`
        : ''
    }

    ${
      baterias.length > 0
        ? `<h3>4.3 Sistema de Armazenamento (Baterias — ${escaparHtml(formatarNumero(potencias.capacidadeBateriasKwh, 2))} kWh)</h3>
           <div class="table-wrap"><table>
             <thead><tr><th class="num">Qtd</th><th>Marca / Modelo</th><th>Tecnologia</th><th class="num">Unit.</th><th class="num">Subtotal</th><th>INMETRO</th></tr></thead>
             <tbody>${linhasBaterias}</tbody>
           </table></div>`
        : ''
    }
    <p style="margin: 8px 0 0; font-size: 8.5pt; color: #3A4152;">
      A potência instalada considerada para fins de acesso junto à distribuidora corresponde ao menor valor entre a potência nominal dos inversores (CA) e a soma das potências dos módulos fotovoltaicos (CC), totalizando <strong>${escaparHtml(formatarNumero(potenciaRef, 2))} kW</strong>.
    </p>
  </section>

  <section class="bloco">
    <div class="bloco-topo"><h2>5. Proteções, Aterramento, Sinalização e Normas Aplicáveis</h2></div>
    <ul>
      <li><strong>Proteção CC (Lado Corrente Contínua):</strong> seccionamento sob carga e Dispositivos de Proteção contra Surtos (DPS Classe II) dimensionados para a máxima tensão em circuito aberto (Voc) das strings em condições extremas de temperatura, conforme ABNT NBR 16690.</li>
      <li><strong>Proteção CA (Lado Corrente Alternada):</strong> disjuntor termomagnético exclusivo de interconexão no quadro de proteção geral, coordenado com a corrente nominal dos inversores e com o disjuntor do padrão de entrada, além de DPS CA Classe II conforme ABNT NBR 5410.</li>
      <li><strong>Anti-ilhamento e qualidade de energia:</strong> proteção ativa e passiva integrada aos inversores certificados pelo INMETRO (ABNT NBR IEC 62116), com desconexão automática em até 2 segundos em caso de ausência de rede ou desvios de tensão/frequência fora das faixas do PRODIST Módulo 3.</li>
      <li><strong>Aterramento e equipotencialização:</strong> interligação das estruturas de suporte, molduras dos módulos e carcaças dos inversores ao barramento de equipotencialização principal (BEP) e malha de aterramento da unidade consumidora, conforme ABNT NBR 5410 e NBR 16690.</li>
      <li><strong>Sinalização e medição bidirecional:</strong> instalação de placa de advertência permanente (<em>"CUIDADO: RISCO DE CHOQUE ELÉTRICO — GERAÇÃO PRÓPRIA"</em>) junto ao padrão de entrada e adequação pela distribuidora para medição bidirecional.</li>
      <li><strong>Normas e regulamentação:</strong> Lei nº 14.300/2022, REN ANEEL nº 1.000/2021, PRODIST Módulo 3, NT Celesc (I-313.0014), ABNT NBR 16690, NBR 5410, NBR 16274 e Portarias INMETRO vigentes.</li>
    </ul>
  </section>

  ${blocoBeneficiarias}

  ${
    textoLimpo(projeto.observacoes)
      ? `<section class="bloco bloco-nevoa">
           <div class="bloco-topo"><h2>${projeto.beneficiarias && projeto.beneficiarias.length > 0 ? '7' : '6'}. Observações do Projeto</h2></div>
           <p style="margin:0;">${escaparHtml(textoLimpo(projeto.observacoes))}</p>
         </section>`
      : ''
  }

  <section class="bloco">
    <div class="bloco-topo"><h2>Responsabilidade Técnica</h2></div>
    <div style="font-size:8.5pt; color:#4A5162;">${cidadeUf}, ${escaparHtml(dataEmissao)}.</div>
    <div class="assinatura-grid">
      <div class="assinatura-linha">
        <strong>${respTec}</strong><br />
        Responsável Técnico · CREA / CFT: _________________
      </div>
      <div class="assinatura-linha">
        <strong>ART / TRT nº:</strong> ${projeto.protocolo_celesc ? escaparHtml(`Ref. Protocolo Celesc ${projeto.protocolo_celesc}`) : '_______________________'}<br />
        Assinatura do Responsável Técnico
      </div>
    </div>
  </section>

  <footer class="rodape">
    Dados pessoais de uso exclusivo para homologação. EnergieWende — Eletrovan Ltda. · Videira/SC · (49) 3566-2831<br />
    Homologa EnergieWende · Desenvolvido por ApexCode (www.apexcode.dev.br)
  </footer>
</body>
</html>`;
}
