import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Phone } from 'lucide-react';
import { formatarData, formatarNumero } from '@/domain/formatadores';
import { ETAPAS_LINHA_CLIENTE, type RespostaPublicaCliente } from '@/domain/linkCliente';
import { consultarAcompanhamentoPublico } from '@/services/linkCliente';
import { SkeletonBloco } from '@/components/ui/EstadoVazio';

export function AcompanharProjetoPage() {
  const { token } = useParams<{ token: string }>();
  const [dados, setDados] = useState<RespostaPublicaCliente | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      if (!token) {
        setErro('Link indisponível ou expirado.');
        setCarregando(false);
        return;
      }
      try {
        const res = await consultarAcompanhamentoPublico(token);
        if (ativo) setDados(res);
      } catch (err) {
        if (ativo) {
          setErro(err instanceof Error ? err.message : 'Link indisponível ou expirado.');
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    }
    void carregar();
    return () => {
      ativo = false;
    };
  }, [token]);

  const indiceAtual = dados
    ? ETAPAS_LINHA_CLIENTE.indexOf(
        dados.etapaAtual as (typeof ETAPAS_LINHA_CLIENTE)[number],
      )
    : -1;

  return (
    <div className="flex min-h-dvh flex-col bg-white text-texto">
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
        <div className="rounded-[16px] border border-linha bg-nevoa p-6 sm:p-8">
          <img
            src="/logo-energiewende.png"
            alt="EnergieWende"
            className="h-9 w-auto mix-blend-multiply"
          />

          {carregando ? (
            <div className="mt-6">
              <SkeletonBloco linhas={4} />
            </div>
          ) : erro || !dados ? (
            <div className="mt-6 space-y-3">
              <h1 className="text-xl font-bold text-azul">Acompanhamento de homologação</h1>
              <p className="rounded-[12px] border border-sol bg-sol-claro px-4 py-3 text-sm text-texto">
                {erro || 'Link indisponível ou expirado.'}
              </p>
              <p className="text-xs text-texto/75">
                Em caso de dúvida, entre em contato com a EnergieWende pelo telefone (49) 3566-2831.
              </p>
            </div>
          ) : dados.cancelado ? (
            <div className="mt-6 space-y-4">
              <h1 className="text-xl font-bold text-azul">Entre em contato com a EnergieWende</h1>
              <p className="text-sm text-texto/80">
                Para informações sobre este processo de homologação, fale diretamente com nossa
                equipe pelo telefone {dados.contatoEnergieWende}.
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-azul">
                  {dados.primeiroNome
                    ? `Olá, ${dados.primeiroNome}`
                    : 'Acompanhamento da homologação'}
                </h1>
                <p className="mt-1 text-sm text-texto/75">
                  {dados.cidade ? `${dados.cidade} · ` : ''}
                  {dados.potenciaModulosKwp != null && dados.potenciaModulosKwp > 0
                    ? `Sistema de ${formatarNumero(dados.potenciaModulosKwp, 2)} kWp`
                    : 'Sistema fotovoltaico'}
                </p>
              </div>

              {dados.mensagemCliente && (
                <div className="rounded-[12px] border border-sol bg-sol-claro/60 p-4 text-sm text-texto">
                  <p className="text-xs font-bold text-azul uppercase">Orientação para você</p>
                  <p className="mt-1 whitespace-pre-line">{dados.mensagemCliente}</p>
                </div>
              )}

              <div className="space-y-3 rounded-[14px] border border-linha bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold tracking-wide text-azul uppercase">
                    Andamento do processo
                  </span>
                  {dados.dataUltimaMudanca && (
                    <span className="text-xs text-texto/65">
                      Atualizado em {formatarData(dados.dataUltimaMudanca)}
                    </span>
                  )}
                </div>

                <ol className="space-y-3 pt-2">
                  {ETAPAS_LINHA_CLIENTE.map((etapa, idx) => {
                    const concluida = indiceAtual >= idx;
                    const atual = indiceAtual === idx;
                    return (
                      <li key={etapa} className="flex items-center gap-3">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                            concluida
                              ? 'border-azul bg-azul text-white'
                              : 'border-linha bg-nevoa text-texto/50'
                          }`}
                        >
                          {concluida ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                        </span>
                        <span
                          className={`text-sm ${
                            atual
                              ? 'font-bold text-azul'
                              : concluida
                                ? 'font-semibold text-texto'
                                : 'text-texto/55'
                          }`}
                        >
                          {etapa}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-linha pt-4 text-xs text-texto/75">
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-azul" />
                  Dúvidas? EnergieWende — {dados.contatoEnergieWende}
                </span>
                <Link to="/privacidade" className="font-semibold text-azul hover:underline">
                  Aviso de privacidade
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
