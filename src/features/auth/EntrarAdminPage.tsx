import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoInput } from '@/components/ui/Campo';
import { Rodape } from '@/components/ui/EstadoVazio';
import { solicitarEsqueciSenha } from '@/services/avisos';
import { entrarAdmin } from '@/services/auth';
import { useAuth } from './AuthContext';

export function EntrarAdminPage() {
  const { sessao, definirSessao } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [esqueciAberto, setEsqueciAberto] = useState(false);
  const [esqueciMsg, setEsqueciMsg] = useState<string | null>(null);
  const [enviandoEsqueci, setEnviandoEsqueci] = useState(false);

  if (sessao?.perfil.papel === 'admin') {
    return <Navigate to="/admin" replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);

    if (!email.trim() || !senha.trim()) {
      setErro('Informe e-mail e senha.');
      return;
    }

    setEnviando(true);
    try {
      const novaSessao = await entrarAdmin(email, senha);
      definirSessao(novaSessao);
      navigate('/admin', { replace: true });
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'E-mail ou senha incorretos.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white text-texto">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="rounded-[16px] border border-linha bg-nevoa p-6 sm:p-8">
          <div className="mb-6 flex flex-col items-start">
            <img
              src="/logo-energiewende.png"
              alt="EnergieWende"
              className="h-9 w-auto mix-blend-multiply"
            />
            <h1 className="mt-5 text-2xl font-bold text-azul">Acesso administrativo</h1>
            <p className="mt-1 text-sm text-texto/75">
              Entre com sua conta da EnergieWende para gerenciar projetos e equipamentos.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <CampoInput
              id="admin-email"
              label="E-mail"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@energiewende.com.br"
              autoFocus
            />

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-senha" className="text-xs font-semibold text-texto">
                Senha
              </label>
              <div className="relative">
                <input
                  id="admin-senha"
                  type={mostrarSenha ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Digite sua senha"
                  className="min-h-[44px] w-full rounded-[12px] border border-linha bg-white py-2 pr-12 pl-3.5 text-sm text-texto placeholder:text-texto/40 focus:border-azul focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenha((prev) => !prev)}
                  aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute top-1/2 right-1.5 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[10px] text-texto/70 hover:bg-nevoa hover:text-azul"
                >
                  {mostrarSenha ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {erro && (
              <div
                role="alert"
                className="rounded-[12px] border border-sol bg-sol-claro px-3.5 py-2.5 text-sm font-medium text-texto"
              >
                {erro}
              </div>
            )}

            <Botao type="submit" tamanho="lg" carregando={enviando} className="w-full">
              Entrar
            </Botao>

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => {
                  setEsqueciAberto((p) => !p);
                  setEsqueciMsg(null);
                }}
                className="cursor-pointer text-xs font-semibold text-azul hover:underline"
              >
                Esqueci minha senha
              </button>
            </div>
          </form>

          {esqueciAberto && (
            <div className="mt-4 space-y-3 rounded-[12px] border border-linha bg-white p-4 text-xs">
              <p className="font-semibold text-azul">Redefinir senha por e-mail</p>
              <p className="text-texto/75">
                Informe seu e-mail acima e clique abaixo para receber o link de redefinição.
              </p>
              {esqueciMsg && (
                <p className="rounded-[8px] bg-nevoa px-3 py-2 text-azul">{esqueciMsg}</p>
              )}
              <Botao
                variante="secundario"
                tamanho="sm"
                carregando={enviandoEsqueci}
                onClick={async () => {
                  setEnviandoEsqueci(true);
                  try {
                    const res = await solicitarEsqueciSenha(email);
                    setEsqueciMsg(res.mensagem);
                  } catch {
                    setEsqueciMsg('Se o e-mail estiver ativo, enviaremos as instruções.');
                  } finally {
                    setEnviandoEsqueci(false);
                  }
                }}
              >
                Enviar link de redefinição
              </Botao>
            </div>
          )}
        </div>
      </main>
      <Rodape />
    </div>
  );
}
