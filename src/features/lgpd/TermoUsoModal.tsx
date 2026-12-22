import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { aceitarTermoUsoDados, verificarTermoUsoDados } from '@/services/lgpd';
import { Botao } from '@/components/ui/Botao';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/features/auth/AuthContext';

export function TermoUsoModal() {
  const { sessao } = useAuth();
  const [termo, setTermo] = useState<{ versao: number; conteudo: string } | null>(null);
  const [aceitando, setAceitando] = useState(false);

  useEffect(() => {
    if (!sessao) return;
    let ativo = true;
    void verificarTermoUsoDados()
      .then((res) => {
        if (ativo && res.publicado && res.precisaAceitar && res.versao && res.conteudo) {
          setTermo({ versao: res.versao, conteudo: res.conteudo });
        }
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [sessao]);

  if (!termo) return null;

  async function handleAceitar() {
    if (!termo) return;
    setAceitando(true);
    try {
      await aceitarTermoUsoDados(termo.versao);
      setTermo(null);
      toast.success('Aceite registrado.');
    } catch {
      toast.error('Não foi possível registrar o aceite.');
    } finally {
      setAceitando(false);
    }
  }

  return (
    <Modal
      aberto
      titulo={`Termo de uso e confidencialidade dos dados (v${termo.versao})`}
      largura="lg"
      fecharAoClicarFora={false}
      onFechar={() => undefined}
    >
      <div className="space-y-4 text-sm text-texto">
        <p className="text-xs text-texto/75">
          Leia e confirme o aceite desta versão do termo para continuar utilizando o sistema.
        </p>
        <div className="max-h-72 overflow-y-auto whitespace-pre-line rounded-[12px] border border-linha bg-nevoa p-4 text-xs leading-relaxed">
          {termo.conteudo}
        </div>
        <div className="flex justify-end">
          <Botao carregando={aceitando} onClick={() => void handleAceitar()}>
            Li e aceito o termo de uso dos dados
          </Botao>
        </div>
      </div>
    </Modal>
  );
}
