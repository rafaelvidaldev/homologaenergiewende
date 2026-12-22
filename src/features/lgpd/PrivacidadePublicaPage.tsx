import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatarData } from '@/domain/formatadores';
import { obterPrivacidadePublica } from '@/services/lgpd';
import { SkeletonBloco } from '@/components/ui/EstadoVazio';

export function PrivacidadePublicaPage() {
  const [dados, setDados] = useState<{
    publicado: boolean;
    versao: number;
    conteudo: string;
    publicado_em?: string | null;
  } | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let ativo = true;
    void obterPrivacidadePublica()
      .then((res) => {
        if (ativo) setDados(res);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-white text-texto">
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
        <div className="rounded-[16px] border border-linha bg-nevoa p-6 sm:p-8">
          <img
            src="/logo-energiewende.png"
            alt="EnergieWende"
            className="h-9 w-auto mix-blend-multiply"
          />

          <h1 className="mt-5 text-2xl font-bold text-azul">Aviso de privacidade</h1>

          {carregando ? (
            <div className="mt-6">
              <SkeletonBloco linhas={5} />
            </div>
          ) : !dados?.publicado ? (
            <div className="mt-5 space-y-3 rounded-[12px] border border-linha bg-white p-5 text-sm text-texto/80">
              <p>
                O aviso de privacidade completo está sendo revisado para publicação pelo controlador
                (EnergieWende — Eletrovan Ltda.).
              </p>
              <p className="text-xs text-texto/70">
                Canal de contato: contato@apexcode.dev.br · Telefone: (49) 3566-2831.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <p className="text-xs text-texto/65">
                Versão {dados.versao}
                {dados.publicado_em ? ` · Publicado em ${formatarData(dados.publicado_em)}` : ''}
              </p>
              <div className="whitespace-pre-line rounded-[12px] border border-linha bg-white p-5 text-sm leading-relaxed text-texto">
                {dados.conteudo}
              </div>
            </div>
          )}

          <div className="mt-6 border-t border-linha pt-4 text-xs">
            <Link to="/entrar" className="font-semibold text-azul hover:underline">
              Voltar para o sistema
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
