import { validarEnv } from '@/lib/env';

export function App() {
  const envStatus = validarEnv();

  if (!envStatus.ok) {
    return (
      <main className="min-h-screen bg-white px-4 py-12 text-texto">
        <div className="mx-auto max-w-xl rounded-[16px] border border-linha bg-nevoa p-6">
          <img
            src="/logo-energiewende.svg"
            alt="EnergieWende"
            className="mb-6 h-8 w-auto"
          />
          <h1 className="text-xl font-bold text-azul">
            Configuração de ambiente pendente
          </h1>
          <p className="mt-2 text-sm text-texto">
            Configure as variáveis no arquivo <code>.env.local</code> (ou na Vercel) para
            iniciar o Homologa EnergieWende:
          </p>
          <ul className="mt-4 space-y-2 rounded-[12px] border border-linha bg-white p-4 text-sm">
            {envStatus.erros.map((erro) => (
              <li key={erro} className="font-mono text-xs text-texto">
                {erro}
              </li>
            ))}
          </ul>
        </div>
      </main>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-texto">
      <header className="border-b border-linha bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <img
              src="/logo-energiewende.svg"
              alt="EnergieWende"
              className="h-8 w-auto"
            />
            <span className="border-l border-linha pl-3 text-sm font-semibold text-azul">
              Homologação
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-12">
        <section className="w-full max-w-lg rounded-[16px] border border-linha bg-nevoa p-6">
          <h1 className="text-2xl font-bold text-azul">Homologa EnergieWende</h1>
          <p className="mt-2 text-sm text-texto">
            Base do aplicativo pronta. As telas de acesso, catálogo, projetos e ficha de
            homologação serão adicionadas nas próximas etapas.
          </p>
        </section>
      </main>

      <footer className="border-t border-linha bg-white py-4 text-center text-xs text-texto/70">
        <p>Dados pessoais de uso exclusivo para homologação. EnergieWende — (49) 3566-2831</p>
        <p className="mt-1">
          Desenvolvido por{' '}
          <a
            href="https://www.apexcode.dev.br/"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-azul underline-offset-2 hover:underline"
          >
            ApexCode
          </a>
        </p>
      </footer>
    </div>
  );
}

export default App;
