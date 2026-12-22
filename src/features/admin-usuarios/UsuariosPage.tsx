import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, Plus, UserCheck, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { formatarDataHora } from '@/domain/formatadores';
import type { Papel, UsuarioSistema } from '@/domain/types';
import { queryKeys } from '@/lib/queryKeys';
import {
  alternarAtivoUsuario,
  criarUsuario,
  gerarLinkAcessoUsuario,
  listarUsuarios,
} from '@/services/usuarios';
import { Bloco } from '@/components/ui/Bloco';
import { Botao } from '@/components/ui/Botao';
import { CampoInput, CampoSelect } from '@/components/ui/Campo';
import { EstadoVazio, SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutAdmin } from '@/components/ui/Layout';
import { Modal } from '@/components/ui/Modal';
import { SeloDestaque } from '@/components/ui/Selo';
import { useAuth } from '@/features/auth/AuthContext';

export function UsuariosPage() {
  const { sessao } = useAuth();
  const queryClient = useQueryClient();

  const { data: usuarios = [], isLoading } = useQuery({
    queryKey: queryKeys.usuarios.lista(),
    queryFn: listarUsuarios,
  });

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState<Papel>('engenheiro');
  const [criando, setCriando] = useState(false);

  const [linkGerado, setLinkGerado] = useState<{
    url: string;
    nomeUsuario: string;
    validadeHoras: number;
  } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [processandoId, setProcessandoId] = useState<string | null>(null);

  function montarUrlLink(token: string): string {
    return `${window.location.origin}/definir-senha?token=${encodeURIComponent(token)}`;
  }

  async function handleCriar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim() || !email.trim()) {
      toast.error('Informe nome e e-mail do usuário.');
      return;
    }

    setCriando(true);
    try {
      const res = await criarUsuario({
        nome: nome.trim(),
        email: email.trim(),
        papel,
      });
      setNome('');
      setEmail('');
      setPapel('engenheiro');
      await queryClient.invalidateQueries({ queryKey: queryKeys.usuarios.all });
      setCopiado(false);
      setLinkGerado({
        url: montarUrlLink(res.tokenAcesso),
        nomeUsuario: res.usuario.nome,
        validadeHoras: res.validadeHoras,
      });
      toast.success('Usuário cadastrado. Copie o link de primeiro acesso.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao criar usuário.');
    } finally {
      setCriando(false);
    }
  }

  async function handleGerarNovoLink(usuario: UsuarioSistema) {
    setProcessandoId(usuario.id);
    try {
      const res = await gerarLinkAcessoUsuario(usuario.id);
      setCopiado(false);
      setLinkGerado({
        url: montarUrlLink(res.tokenAcesso),
        nomeUsuario: usuario.nome,
        validadeHoras: res.validadeHoras,
      });
      toast.success('Novo link de uso único gerado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao gerar link.');
    } finally {
      setProcessandoId(null);
    }
  }

  async function handleAlternarAtivo(usuario: UsuarioSistema) {
    const proximo = !usuario.ativo;
    const msg = proximo
      ? `Reativar o acesso de "${usuario.nome}"?`
      : `Desativar "${usuario.nome}"? O acesso será cortado imediatamente na próxima requisição.`;
    if (!window.confirm(msg)) return;

    setProcessandoId(usuario.id);
    try {
      await alternarAtivoUsuario(usuario.id, proximo);
      await queryClient.invalidateQueries({ queryKey: queryKeys.usuarios.all });
      toast.success(proximo ? 'Usuário reativado.' : 'Usuário desativado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível alterar o status.');
    } finally {
      setProcessandoId(null);
    }
  }

  async function handleCopiarLink() {
    if (!linkGerado) return;
    try {
      await navigator.clipboard.writeText(linkGerado.url);
      setCopiado(true);
      toast.success('Link copiado');
      window.setTimeout(() => setCopiado(false), 1800);
    } catch {
      toast.error('Não foi possível copiar automaticamente.');
    }
  }

  return (
    <LayoutAdmin>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-azul">Usuários e acessos</h1>
          <p className="mt-1 text-sm text-texto/75">
            Cadastre administradores e engenheiros com login individual. Usuários desativados perdem o
            acesso imediatamente.
          </p>
        </div>

        <Bloco
          titulo="Novo usuário"
          subtitulo="Após cadastrar, copie o link de uso único e envie ao usuário para ele definir a própria senha."
        >
          <form onSubmit={handleCriar} className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <CampoInput
                id="novo-usuario-nome"
                label="Nome completo"
                obrigatorio
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Eng. Carlos Silva"
              />
            </div>
            <div className="sm:col-span-4">
              <CampoInput
                id="novo-usuario-email"
                label="E-mail"
                obrigatorio
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="engenheiro@empresa.com"
              />
            </div>
            <div className="sm:col-span-2">
              <CampoSelect
                id="novo-usuario-papel"
                label="Perfil"
                value={papel}
                onChange={(e) => setPapel(e.target.value as Papel)}
              >
                <option value="engenheiro">Engenheiro</option>
                <option value="admin">Administrador</option>
              </CampoSelect>
            </div>
            <div className="flex items-end sm:col-span-2">
              <Botao type="submit" carregando={criando} className="w-full">
                <Plus className="h-4 w-4" />
                Cadastrar
              </Botao>
            </div>
          </form>
        </Bloco>

        <Bloco titulo={`Usuários cadastrados (${usuarios.length})`} fundo="nevoa">
          {isLoading ? (
            <SkeletonBloco linhas={3} />
          ) : usuarios.length === 0 ? (
            <EstadoVazio
              titulo="Nenhum usuário cadastrado"
              descricao="Cadastre o primeiro administrador ou engenheiro acima."
            />
          ) : (
            <div className="space-y-3">
              {usuarios.map((u) => {
                const ehProprio = sessao?.perfil.id === u.id;
                return (
                  <div
                    key={u.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-[12px] border p-4 ${
                      u.ativo ? 'border-linha bg-white' : 'border-linha/70 bg-white/60 opacity-75'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-texto">{u.nome}</span>
                        <SeloDestaque
                          texto={u.papel === 'admin' ? 'Administrador' : 'Engenheiro'}
                          variante={u.papel === 'admin' ? 'atualizado' : 'neutro'}
                        />
                        {!u.ativo && <SeloDestaque texto="Desativado" variante="novo" />}
                        {u.ativo && !u.tem_senha && (
                          <SeloDestaque texto="Aguardando definir senha" variante="novo" />
                        )}
                      </div>
                      <p className="text-xs text-texto/75">
                        {u.email} · cadastrado em {formatarDataHora(u.created_at)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {u.ativo && (
                        <Botao
                          variante="secundario"
                          tamanho="sm"
                          disabled={processandoId === u.id}
                          onClick={() => void handleGerarNovoLink(u)}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          {u.tem_senha ? 'Redefinir senha' : 'Gerar link de acesso'}
                        </Botao>
                      )}
                      {!ehProprio && (
                        <Botao
                          variante="contorno"
                          tamanho="sm"
                          disabled={processandoId === u.id}
                          onClick={() => void handleAlternarAtivo(u)}
                        >
                          {u.ativo ? (
                            <>
                              <UserX className="h-3.5 w-3.5" />
                              Desativar
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" />
                              Reativar
                            </>
                          )}
                        </Botao>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Bloco>
      </div>

      <Modal
        aberto={Boolean(linkGerado)}
        titulo="Link de acesso de uso único"
        largura="md"
        fecharAoClicarFora={false}
        onFechar={() => setLinkGerado(null)}
      >
        {linkGerado && (
          <div className="space-y-4 text-sm text-texto">
            <p>
              Envie este link para <strong>{linkGerado.nomeUsuario}</strong>. Ele vale por{' '}
              <strong>{linkGerado.validadeHoras} horas</strong> e funciona apenas uma vez.
            </p>
            <div className="rounded-[12px] border border-linha bg-nevoa p-3 font-mono text-xs break-all text-azul">
              {linkGerado.url}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Botao variante="secundario" onClick={() => setLinkGerado(null)}>
                Fechar
              </Botao>
              <Botao onClick={() => void handleCopiarLink()}>
                {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copiado ? 'Link copiado' : 'Copiar link'}
              </Botao>
            </div>
          </div>
        )}
      </Modal>
    </LayoutAdmin>
  );
}
