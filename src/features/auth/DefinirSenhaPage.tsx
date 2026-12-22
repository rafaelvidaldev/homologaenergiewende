import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { Rodape, SkeletonBloco } from '@/components/ui/EstadoVazio';
import { definirSenhaComToken, validarTokenAcesso } from '@/services/usuarios';
import { useAuth } from './AuthContext';

export function DefinirSenhaPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const navigate = useNavigate();
  const { definirSessao } = useAuth();

  const [carregando, setCarregando] = useState(true);
  const [tokenValido, setTokenValido] = useState(false);
  const [nomeUsuario, setNomeUsuario] = useState('');
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);

  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroSubmit, setErroSubmit] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    async function checar() {
      if (!token) {
        setErroValidacao('Link de acesso ausente ou inválido.');
        setCarregando(false);
        return;
      }
      try {
        const res = await validarTokenAcesso(token);
        if (!ativo) return;
        setTokenValido(res.valido);
        setNomeUsuario(res.nome);
      } catch (err) {
        if (!ativo) return;
        setErroValidacao(
          err instanceof Error ? err.message : 'Link inválido, já utilizado ou expirado.',
        );
      } finally {
        if (ativo) setCarregando(false);
      }
    }
    void checar();
    return () => {
      ativo = false;
    };
  }, [token]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErroSubmit(null);

    if (senha.length < 8) {
      setErroSubmit('A senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (senha !== confirmacao) {
      setErroSubmit('As duas senhas não coincidem.');
      return;
    }

    setSalvando(true);
    try {
      const novaSessao = await definirSenhaComToken(token, senha);
      definirSessao(novaSessao);
      navigate(novaSessao.perfil.papel === 'admin' ? '/admin' : '/painel', { replace: true });
    } catch (err) {
      setErroSubmit(
        err instanceof Error ? err.message : 'Não foi possível definir a senha.',
      );
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white text-texto">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="rounded-[16px] border border-linha bg-nevoa p-6 sm:p-8">
          <img
            src="/logo-energiewende.png"
            alt="EnergieWende"
            className="h-9 w-auto mix-blend-multiply"
          />

          {carregando ? (
            <div className="mt-6">
              <SkeletonBloco linhas={3} />
            </div>
          ) : !tokenValido ? (
            <div className="mt-6 space-y-4">
              <h1 className="text-xl font-bold text-azul">Link indisponível</h1>
              <p className="rounded-[12px] border border-sol bg-sol-claro px-4 py-3 text-sm text-texto">
                {erroValidacao}
              </p>
              <p className="text-xs text-texto/75">
                Solicite um novo link de acesso ao administrador da EnergieWende.
              </p>
              <Link to="/entrar" className="block">
                <Botao variante="secundario" className="w-full">
                  Voltar para o login
                </Botao>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <div className="flex items-center gap-2 text-azul">
                <KeyRound className="h-5 w-5" />
                <h1 className="text-xl font-bold">Definir senha de acesso</h1>
              </div>
              <p className="text-sm text-texto/80">
                Olá, <strong>{nomeUsuario}</strong>. Crie sua senha individual (mínimo 8 caracteres).
                Este link é de uso único.
              </p>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="nova-senha" className="text-xs font-semibold text-texto">
                  Nova senha
                </label>
                <div className="relative">
                  <input
                    id="nova-senha"
                    type={mostrarSenha ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    className="min-h-[44px] w-full rounded-[12px] border border-linha bg-white py-2 pr-12 pl-3.5 text-sm text-texto focus:border-azul focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSenha((p) => !p)}
                    aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute top-1/2 right-1.5 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[10px] text-texto/70 hover:bg-nevoa"
                  >
                    {mostrarSenha ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="confirmar-senha" className="text-xs font-semibold text-texto">
                  Confirmar nova senha
                </label>
                <input
                  id="confirmar-senha"
                  type={mostrarSenha ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmacao}
                  onChange={(e) => setConfirmacao(e.target.value)}
                  placeholder="Repita a senha"
                  className="min-h-[44px] w-full rounded-[12px] border border-linha bg-white px-3.5 text-sm text-texto focus:border-azul focus:outline-none"
                />
              </div>

              {erroSubmit && (
                <div
                  role="alert"
                  className="rounded-[12px] border border-sol bg-sol-claro px-3.5 py-2.5 text-sm font-medium text-texto"
                >
                  {erroSubmit}
                </div>
              )}

              <Botao type="submit" tamanho="lg" carregando={salvando} className="w-full">
                Salvar senha e entrar
              </Botao>
            </form>
          )}
        </div>
      </main>
      <Rodape />
    </div>
  );
}
