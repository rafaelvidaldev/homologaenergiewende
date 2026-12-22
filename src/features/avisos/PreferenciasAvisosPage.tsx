import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Mail, RefreshCw, Save } from 'lucide-react';
import { toast } from 'sonner';
import { formatarDataHora } from '@/domain/formatadores';
import { queryKeys } from '@/lib/queryKeys';
import {
  LABEL_TIPO_AVISO,
  obterAvisos,
  processarFilaAvisosAdmin,
  salvarPreferenciasAviso,
  type PreferenciaAviso,
} from '@/services/avisos';
import { Bloco } from '@/components/ui/Bloco';
import { Botao } from '@/components/ui/Botao';
import { SkeletonBloco } from '@/components/ui/EstadoVazio';
import { LayoutAdmin, LayoutEngenheiro } from '@/components/ui/Layout';
import { useAuth } from '@/features/auth/AuthContext';

export function PreferenciasAvisosPage() {
  const { sessao } = useAuth();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.avisos.lista(),
    queryFn: obterAvisos,
  });

  const [prefs, setPrefs] = useState<PreferenciaAviso[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [processandoFila, setProcessandoFila] = useState(false);

  useEffect(() => {
    if (data?.preferencias) {
      setPrefs(data.preferencias);
    }
  }, [data?.preferencias]);

  async function handleSalvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      await salvarPreferenciasAviso(prefs);
      await queryClient.invalidateQueries({ queryKey: queryKeys.avisos.all });
      toast.success('Preferências de e-mail salvas.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar preferências.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleProcessarFila() {
    setProcessandoFila(true);
    try {
      const res = await processarFilaAvisosAdmin();
      await queryClient.invalidateQueries({ queryKey: queryKeys.avisos.all });
      toast.success(
        `Fila processada: ${res.enviados} enviado(s), ${res.falhas} falha(s).`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao processar fila.');
    } finally {
      setProcessandoFila(false);
    }
  }

  const Layout = sessao?.perfil.papel === 'admin' ? LayoutAdmin : LayoutEngenheiro;
  const falhas = data?.falhasDefinitivas ?? [];

  return (
    <Layout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-azul">Preferências de avisos por e-mail</h1>
          <p className="mt-1 text-sm text-texto/75">
            Escolha quais eventos devem enviar e-mail para você. O sino dentro do sistema continua
            recebendo todos os avisos, e e-mails de redefinição de senha nunca podem ser desligados.
          </p>
        </div>

        {isLoading ? (
          <SkeletonBloco linhas={4} />
        ) : (
          <>
            <Bloco titulo="Recebimento por e-mail">
              <form onSubmit={handleSalvar} className="space-y-4">
                <div className="space-y-2.5">
                  {prefs.map((p, idx) => (
                    <label
                      key={p.tipo}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-linha bg-nevoa/50 px-4 py-3 text-sm"
                    >
                      <span className="flex items-center gap-2.5 font-medium text-texto">
                        <Mail className="h-4 w-4 text-azul" />
                        {LABEL_TIPO_AVISO[p.tipo] ?? p.tipo}
                      </span>
                      <input
                        type="checkbox"
                        checked={p.enviar_email}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setPrefs((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, enviar_email: checked } : item,
                            ),
                          );
                        }}
                        className="h-5 w-5 accent-azul"
                      />
                    </label>
                  ))}
                </div>
                <div className="flex justify-end">
                  <Botao type="submit" carregando={salvando}>
                    <Save className="h-4 w-4" />
                    Salvar preferências
                  </Botao>
                </div>
              </form>
            </Bloco>

            {sessao?.perfil.papel === 'admin' && (
              <Bloco
                titulo={`Falhas definitivas de envio (${falhas.length})`}
                subtitulo="E-mails que falharam após 5 tentativas com intervalo crescente."
                acao={
                  <Botao
                    variante="secundario"
                    tamanho="sm"
                    carregando={processandoFila}
                    onClick={() => void handleProcessarFila()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Processar fila agora
                  </Botao>
                }
                fundo="nevoa"
              >
                {falhas.length === 0 ? (
                  <p className="text-sm text-texto/65">Nenhuma falha definitiva registrada.</p>
                ) : (
                  <ul className="space-y-2">
                    {falhas.map((f) => (
                      <li
                        key={f.id}
                        className="rounded-[12px] border border-sol bg-sol-claro/50 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-bold text-texto">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {f.assunto}
                          </span>
                          <span className="text-texto/70">{formatarDataHora(f.created_at)}</span>
                        </div>
                        <p className="mt-1 text-texto/80">
                          Para: <strong>{f.destinatario_email}</strong> · Tentativas: {f.tentativas}
                        </p>
                        {f.ultimo_erro && (
                          <p className="mt-1 font-mono text-[11px] text-red-800">{f.ultimo_erro}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Bloco>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
