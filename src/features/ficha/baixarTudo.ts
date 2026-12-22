import JSZip from 'jszip';
import { gerarFichaCompleta } from '@/domain/fichaTexto';
import { gerarMemorialDescritivo } from '@/domain/memorialDescritivo';
import type { Projeto, ProjetoAnexo, ProjetoItem } from '@/domain/types';
import {
  baixarBlobAssinado,
  registrarDownloadZip,
  sanitizarNomeArquivo,
} from '@/services/anexos';

export interface ProgressoZip {
  atual: number;
  total: number;
  mensagem: string;
}

function formatarNomePastaCliente(nome: string): string {
  const semAcento = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const limpo = semAcento
    .replace(/[^a-zA-Z0-9\s-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 50);
  return limpo || 'Cliente';
}

export async function baixarTudoZip(
  projeto: Projeto,
  itens: ProjetoItem[],
  anexos: ProjetoAnexo[],
  onProgresso?: (progresso: ProgressoZip) => void,
): Promise<void> {
  const zip = new JSZip();

  // 1. ficha.txt e memorial-descritivo.txt
  const fichaTexto = gerarFichaCompleta(projeto, itens);
  zip.file('ficha.txt', fichaTexto);
  const memorialTexto = gerarMemorialDescritivo(projeto, itens);
  zip.file('memorial-descritivo.txt', memorialTexto);

  // Coletar documentos únicos dos equipamentos (datasheets e certificados)
  const docsEquipamentos: { path: string; destino: string }[] = [];
  const pathsVistos = new Set<string>();

  for (const item of itens) {
    const baseNome = sanitizarNomeArquivo(`${item.snapshot.marca}-${item.snapshot.modelo}`);
    if (item.snapshot.datasheet_path && !pathsVistos.has(item.snapshot.datasheet_path)) {
      pathsVistos.add(item.snapshot.datasheet_path);
      docsEquipamentos.push({
        path: item.snapshot.datasheet_path,
        destino: `equipamentos/${baseNome}-datasheet.pdf`,
      });
    }
    if (
      item.snapshot.certificado_inmetro_path &&
      !pathsVistos.has(item.snapshot.certificado_inmetro_path)
    ) {
      pathsVistos.add(item.snapshot.certificado_inmetro_path);
      docsEquipamentos.push({
        path: item.snapshot.certificado_inmetro_path,
        destino: `equipamentos/${baseNome}-certificado-inmetro.pdf`,
      });
    }
  }

  const totalArquivos = anexos.length + docsEquipamentos.length + 1;
  let concluidos = 1;
  onProgresso?.({ atual: concluidos, total: totalArquivos, mensagem: 'Adicionando ficha.txt...' });

  // 2. Anexos organizados em pastas por categoria
  const nomesUsadosPorPasta = new Map<string, number>();
  for (const anexo of anexos) {
    onProgresso?.({
      atual: concluidos,
      total: totalArquivos,
      mensagem: `Baixando ${anexo.nome_original}...`,
    });

    const blob = await baixarBlobAssinado(anexo.path, 'zip');
    const nomeBase = sanitizarNomeArquivo(anexo.nome_original);
    const chave = `${anexo.categoria}/${nomeBase}`;
    const repeticao = nomesUsadosPorPasta.get(chave) ?? 0;
    nomesUsadosPorPasta.set(chave, repeticao + 1);

    const nomeFinal = repeticao > 0 ? `${repeticao}-${nomeBase}` : nomeBase;
    zip.file(`anexos/${anexo.categoria}/${nomeFinal}`, blob);
    concluidos += 1;
  }

  // 3. Datasheets e certificados dos equipamentos
  for (const doc of docsEquipamentos) {
    onProgresso?.({
      atual: concluidos,
      total: totalArquivos,
      mensagem: `Baixando ${doc.destino}...`,
    });

    const blob = await baixarBlobAssinado(doc.path, 'zip');
    zip.file(doc.destino, blob);
    concluidos += 1;
  }

  onProgresso?.({
    atual: totalArquivos,
    total: totalArquivos,
    mensagem: 'Compactando arquivo .zip...',
  });

  await registrarDownloadZip(projeto.id).catch(() => undefined);

  const conteudo = await zip.generateAsync({ type: 'blob' });
  const nomeZip = `${projeto.codigo}_${formatarNomePastaCliente(projeto.nome)}.zip`;

  const url = URL.createObjectURL(conteudo);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeZip;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}
