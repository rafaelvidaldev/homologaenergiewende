import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { BalaoComPeso } from '@/components/ui/MicroInteracoes';

async function copiarTexto(texto: string): Promise<boolean> {
  if (!texto) return false;
  try {
    await navigator.clipboard.writeText(texto);
    toast.success('Copiado');
    return true;
  } catch {
    toast.error('Não foi possível copiar para a área de transferência.');
    return false;
  }
}

interface CampoCopiavelProps {
  rotulo: string;
  valor: string;
  valorSomenteNumeros?: string;
}

export function CampoCopiavel({ rotulo, valor, valorSomenteNumeros }: CampoCopiavelProps) {
  const [copiado, setCopiado] = useState<'normal' | 'numeros' | null>(null);

  if (!valor) return null;

  async function handleCopiar(modo: 'normal' | 'numeros') {
    const alvo = modo === 'numeros' ? (valorSomenteNumeros ?? valor) : valor;
    const ok = await copiarTexto(alvo);
    if (ok) {
      setCopiado(modo);
      window.setTimeout(() => setCopiado(null), 1500);
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 border-b border-linha/60 py-2.5 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-texto/65">{rotulo}</p>
        <p className="mt-0.5 break-words text-base font-semibold text-texto">{valor}</p>
      </div>

      <div className="no-print flex shrink-0 items-center gap-2">
        {valorSomenteNumeros && valorSomenteNumeros !== valor && (
          <BalaoComPeso texto="Copiar só números">
            <button
              type="button"
              onClick={() => void handleCopiar('numeros')}
              aria-label={`Copiar somente números de ${rotulo}`}
              className="flex h-11 min-w-[44px] cursor-pointer items-center justify-center rounded-[10px] border border-[var(--color-borda-sutil)] bg-white px-2 font-mono text-xs font-bold text-azul transition-transform duration-150 hover:bg-nevoa active:scale-[0.95] sm:h-10 sm:min-w-[40px]"
            >
              {copiado === 'numeros' ? <Check className="h-4 w-4 text-azul" /> : '123'}
            </button>
          </BalaoComPeso>
        )}

        <BalaoComPeso texto={copiado === 'normal' ? 'Copiado!' : `Copiar ${rotulo}`}>
          <button
            type="button"
            onClick={() => void handleCopiar('normal')}
            aria-label={`Copiar ${rotulo}`}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--color-borda-sutil)] bg-nevoa text-azul transition-[background-color,color,border-color,transform] duration-150 hover:border-azul hover:bg-azul hover:text-white active:scale-[0.95] sm:h-10 sm:w-10"
          >
            {copiado === 'normal' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </button>
        </BalaoComPeso>
      </div>
    </div>
  );
}

interface CelulaCopiavelProps {
  valor: string;
  mono?: boolean;
}

export function CelulaCopiavel({ valor, mono = false }: CelulaCopiavelProps) {
  const [copiado, setCopiado] = useState(false);

  if (!valor) {
    return <span className="text-texto/40">—</span>;
  }

  async function handleCopiar() {
    const ok = await copiarTexto(valor);
    if (ok) {
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1500);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopiar()}
      title="Clique para copiar"
      className={`group inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[8px] px-1.5 py-1 text-left transition-colors hover:bg-nevoa ${
        mono ? 'font-mono text-xs' : 'text-sm'
      }`}
    >
      <span className="font-medium text-texto">{valor}</span>
      <span className="no-print text-azul/50 group-hover:text-azul">
        {copiado ? <Check className="h-3.5 w-3.5 text-azul" /> : <Copy className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
}
