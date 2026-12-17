import { validarDocumento } from './documento';
import { limparDigitos } from './formatadores';
import type { CategoriaAnexo, Projeto, ProjetoAnexo, ProjetoItem } from './types';

export interface ErroValidacaoEnvio {
  campo: string;
  secao: string;
  mensagem: string;
}

export interface AvisoValidacaoEnvio {
  categoria: CategoriaAnexo;
  mensagem: string;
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

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validarParaEnvio(
  projeto: DadosProjetoEnvio,
  itens: readonly Pick<ProjetoItem, 'quantidade' | 'snapshot'>[],
  anexos: readonly Pick<ProjetoAnexo, 'categoria'>[],
): ResultadoValidacaoEnvio {
  const erros: ErroValidacaoEnvio[] = [];
  const avisos: AvisoValidacaoEnvio[] = [];

  // 1. Cliente (e-mail e telefone são opcionais; validados apenas se preenchidos)
  if (!projeto.nome.trim()) {
    erros.push({
      campo: 'nome',
      secao: 'Cliente',
      mensagem:
        projeto.tipo_pessoa === 'juridica'
          ? 'Informe a razão social do cliente.'
          : 'Informe o nome completo do cliente.',
    });
  }

  if (!validarDocumento(projeto.documento, projeto.tipo_pessoa)) {
    erros.push({
      campo: 'documento',
      secao: 'Cliente',
      mensagem:
        projeto.tipo_pessoa === 'juridica'
          ? 'Informe um CNPJ válido.'
          : 'Informe um CPF válido.',
    });
  }

  if (projeto.tipo_pessoa === 'fisica' && !projeto.data_nascimento?.trim()) {
    erros.push({
      campo: 'data_nascimento',
      secao: 'Cliente',
      mensagem: 'Informe a data de nascimento do cliente.',
    });
  }

  const telefoneDigitos = limparDigitos(projeto.telefone);
  if (telefoneDigitos.length > 0 && (telefoneDigitos.length < 10 || telefoneDigitos.length > 11)) {
    erros.push({
      campo: 'telefone',
      secao: 'Cliente',
      mensagem: 'Se preenchido, informe um telefone válido com DDD.',
    });
  }

  if (projeto.email.trim().length > 0 && !EMAIL_REGEX.test(projeto.email.trim())) {
    erros.push({
      campo: 'email',
      secao: 'Cliente',
      mensagem: 'Se preenchido, informe um e-mail válido.',
    });
  }

  // 2. Unidade consumidora e padrão
  if (!projeto.numero_uc.trim()) {
    erros.push({
      campo: 'numero_uc',
      secao: 'Unidade consumidora e padrão',
      mensagem: 'Informe o número da unidade consumidora (UC).',
    });
  }

  if (!projeto.tipo_ligacao) {
    erros.push({
      campo: 'tipo_ligacao',
      secao: 'Unidade consumidora e padrão',
      mensagem: 'Selecione o tipo de ligação (monofásico, bifásico ou trifásico).',
    });
  }

  // 3. Endereço e localização
  if (limparDigitos(projeto.cep).length !== 8) {
    erros.push({
      campo: 'cep',
      secao: 'Endereço e localização',
      mensagem: 'Informe um CEP válido com 8 dígitos.',
    });
  }

  if (!projeto.logradouro.trim()) {
    erros.push({
      campo: 'logradouro',
      secao: 'Endereço e localização',
      mensagem: 'Informe o logradouro.',
    });
  }

  if (!projeto.numero.trim()) {
    erros.push({
      campo: 'numero',
      secao: 'Endereço e localização',
      mensagem: 'Informe o número do endereço.',
    });
  }

  if (!projeto.bairro.trim()) {
    erros.push({
      campo: 'bairro',
      secao: 'Endereço e localização',
      mensagem: 'Informe o bairro.',
    });
  }

  if (!projeto.cidade.trim()) {
    erros.push({
      campo: 'cidade',
      secao: 'Endereço e localização',
      mensagem: 'Informe a cidade.',
    });
  }

  if (projeto.uf.trim().length !== 2) {
    erros.push({
      campo: 'uf',
      secao: 'Endereço e localização',
      mensagem: 'Informe a UF com 2 letras.',
    });
  }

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

  if (!latValida || !lngValida) {
    erros.push({
      campo: 'coordenadas',
      secao: 'Endereço e localização',
      mensagem: 'Marque a localização no mapa ou informe latitude e longitude válidas.',
    });
  }

  // 4. Instalação
  if (!projeto.tipo_instalacao) {
    erros.push({
      campo: 'tipo_instalacao',
      secao: 'Instalação',
      mensagem: 'Selecione o tipo de instalação.',
    });
  } else if (projeto.tipo_instalacao === 'telhado' && !projeto.tipo_telhado) {
    erros.push({
      campo: 'tipo_telhado',
      secao: 'Instalação',
      mensagem: 'Selecione o tipo de telhado.',
    });
  }

  // 5. Equipamentos
  const temModulo = itens.some(
    (item) => item.snapshot.tipo === 'modulo' && Number(item.quantidade) > 0,
  );
  if (!temModulo) {
    erros.push({
      campo: 'equipamentos_modulos',
      secao: 'Equipamentos',
      mensagem: 'Adicione pelo menos 1 módulo fotovoltaico.',
    });
  }

  const temInversor = itens.some(
    (item) => item.snapshot.tipo === 'inversor' && Number(item.quantidade) > 0,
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

  // Avisos que não bloqueiam o envio
  const categoriasPresentes = new Set(anexos.map((a) => a.categoria));

  if (!categoriasPresentes.has('fatura')) {
    avisos.push({
      categoria: 'fatura',
      mensagem: 'Nenhuma fatura de energia anexada.',
    });
  }

  if (!categoriasPresentes.has('foto_padrao')) {
    avisos.push({
      categoria: 'foto_padrao',
      mensagem: 'Nenhuma foto do padrão anexada.',
    });
  }

  if (!categoriasPresentes.has('documento_cliente')) {
    avisos.push({
      categoria: 'documento_cliente',
      mensagem: 'Nenhum documento do cliente anexado.',
    });
  }

  return {
    podeEnviar: erros.length === 0,
    erros,
    avisos,
  };
}
