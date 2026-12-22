import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { Check, Search, X } from 'lucide-react';

// ============================================================================
// 1. Botão elástico: a bolinha estica no caminho e encaixa redonda
// ============================================================================
interface BotaoElasticoProps {
  ativo: boolean;
  onChange: (novoValor: boolean) => void;
  label: string;
  id?: string;
}

export function BotaoElastico({ ativo, onChange, label, id }: BotaoElasticoProps) {
  const autoId = useId();
  const switchId = id ?? autoId;
  const [esticando, setEsticando] = useState(false);

  function alternar() {
    setEsticando(true);
    onChange(!ativo);
    window.setTimeout(() => setEsticando(false), 180);
  }

  return (
    <label
      htmlFor={switchId}
      className="inline-flex cursor-pointer items-center gap-2.5 select-none"
    >
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={ativo}
        onClick={alternar}
        onPointerDown={() => setEsticando(true)}
        onPointerUp={() => window.setTimeout(() => setEsticando(false), 160)}
        onPointerLeave={() => setEsticando(false)}
        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors duration-200 ${
          ativo
            ? 'border-azul bg-azul'
            : 'border-[var(--color-borda-sutil)] bg-nevoa'
        }`}
      >
        <span
          className={`block h-5 rounded-full bg-white transition-[width,transform] duration-200 [transition-timing-function:var(--ease-spring)] ${
            esticando ? 'w-[27px]' : 'w-5'
          } ${
            ativo
              ? esticando
                ? 'translate-x-[15px]'
                : 'translate-x-[22px]'
              : 'translate-x-0'
          }`}
        />
      </button>
      <span className="text-xs font-semibold text-texto">{label}</span>
    </label>
  );
}

// ============================================================================
// 2. Segurar pra confirmar: soltou antes, volta tudo (GPU scaleX + pointer capture)
// ============================================================================
interface BotaoSegurarConfirmarProps {
  label: string;
  labelSegurando?: string;
  duracaoMs?: number;
  variante?: 'perigo' | 'secundario';
  onConfirmar: () => void;
  icone?: ReactNode;
  disabled?: boolean;
}

export function BotaoSegurarConfirmar({
  label,
  labelSegurando = 'Segure para confirmar...',
  duracaoMs = 850,
  variante = 'perigo',
  onConfirmar,
  icone,
  disabled = false,
}: BotaoSegurarConfirmarProps) {
  const [progresso, setProgresso] = useState(0);
  const [segurando, setSegurando] = useState(false);
  const [confirmado, setConfirmado] = useState(false);
  const inicioRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const confirmadoRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const pararAnimacao = () => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    inicioRef.current = null;
  };

  const cancelar = () => {
    pararAnimacao();
    if (
      pointerIdRef.current != null &&
      btnRef.current?.hasPointerCapture?.(pointerIdRef.current)
    ) {
      try {
        btnRef.current.releasePointerCapture(pointerIdRef.current);
      } catch {
        // ignora se já liberado
      }
    }
    pointerIdRef.current = null;
    setSegurando(false);
    setProgresso(0);
  };

  useEffect(() => () => pararAnimacao(), []);

  function iniciar(pointerId?: number) {
    if (disabled || segurando) return;
    confirmadoRef.current = false;
    setConfirmado(false);
    setSegurando(true);
    inicioRef.current = performance.now();

    if (pointerId != null && btnRef.current?.setPointerCapture) {
      try {
        btnRef.current.setPointerCapture(pointerId);
        pointerIdRef.current = pointerId;
      } catch {
        // ignora em browsers sem suporte
      }
    }

    const tick = (agora: number) => {
      if (inicioRef.current == null) return;
      const pct = Math.min(1, (agora - inicioRef.current) / duracaoMs);
      setProgresso(pct);
      if (pct >= 1) {
        confirmadoRef.current = true;
        cancelar();
        setConfirmado(true);
        window.setTimeout(() => setConfirmado(false), 450);
        onConfirmar();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }

  const baseEstilo =
    variante === 'perigo'
      ? 'border-red-300 bg-white text-red-700 hover:bg-red-50'
      : 'border-[var(--color-borda-sutil)] bg-nevoa text-azul hover:bg-linha/40';

  const fillEstilo = variante === 'perigo' ? 'bg-red-600/20' : 'bg-azul/18';

  return (
    <button
      ref={btnRef}
      type="button"
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        iniciar(e.pointerId);
      }}
      onPointerUp={() => {
        if (!confirmadoRef.current) cancelar();
      }}
      onPointerCancel={() => {
        if (!confirmadoRef.current) cancelar();
      }}
      onLostPointerCapture={() => {
        if (segurando && !confirmadoRef.current) cancelar();
      }}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          iniciar();
        }
      }}
      onKeyUp={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !confirmadoRef.current) {
          cancelar();
        }
      }}
      title="Mantenha pressionado para confirmar"
      className={`relative inline-flex min-h-[40px] touch-none cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-[12px] border px-3.5 py-2 text-xs font-semibold select-none transition-transform duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${baseEstilo} ${
        confirmado ? 'scale-[1.02]' : ''
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${fillEstilo} ${
          segurando ? 'transition-none' : 'transition-transform duration-250 [transition-timing-function:var(--ease-out-quart)]'
        }`}
        style={{
          transform: `scaleX(${progresso})`,
          transformOrigin: 'left center',
        }}
      />
      <span className="relative z-10 inline-flex items-center gap-1.5">
        {icone}
        {confirmado ? 'Confirmado!' : segurando ? labelSegurando : label}
      </span>
    </button>
  );
}

// ============================================================================
// 3. Botão ímã: atrai suavemente até o cursor (desativado em touch)
// ============================================================================
export function BotaoIma({
  children,
  intensidade = 5,
  className = '',
}: {
  children: ReactNode;
  intensidade?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [ativo, setAtivo] = useState(false);

  function handleMouseMove(e: ReactMouseEvent<HTMLDivElement>) {
    if (!ref.current) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    setAtivo(true);
    const rect = ref.current.getBoundingClientRect();
    const relX = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const relY = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    setOffset({
      x: Math.max(-intensidade, Math.min(intensidade, relX * intensidade)),
      y: Math.max(-intensidade, Math.min(intensidade, relY * intensidade)),
    });
  }

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => {
        setAtivo(false);
        setOffset({ x: 0, y: 0 });
      }}
      className={`inline-block transition-transform ${
        ativo
          ? 'duration-75 ease-out'
          : 'duration-300 [transition-timing-function:var(--ease-spring)]'
      } ${className}`}
      style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
    >
      {children}
    </div>
  );
}

// ============================================================================
// 4. Aba deslizante: a frente sai primeiro, o resto corre atrás
// ============================================================================
export interface OpcaoAba<T extends string> {
  valor: T;
  label: string;
}

interface AbasDeslizantesProps<T extends string> {
  opcoes: readonly OpcaoAba<T>[];
  valor: T;
  onChange: (novo: T) => void;
  ariaLabel: string;
}

export function AbasDeslizantes<T extends string>({
  opcoes,
  valor,
  onChange,
  ariaLabel,
}: AbasDeslizantesProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const btnsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const anteriorIdxRef = useRef(opcoes.findIndex((o) => o.valor === valor));
  const [direcao, setDirecao] = useState<'dir' | 'esq'>('dir');
  const [pill, setPill] = useState<{ left: number; right: number } | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const atualizarPill = () => {
      const btn = btnsRef.current[valor];
      if (!btn) return;
      const cRect = container.getBoundingClientRect();
      const bRect = btn.getBoundingClientRect();
      setPill({
        left: bRect.left - cRect.left + container.scrollLeft,
        right: cRect.right - bRect.right - container.scrollLeft,
      });
    };

    const novoIdx = opcoes.findIndex((o) => o.valor === valor);
    if (novoIdx !== anteriorIdxRef.current) {
      setDirecao(novoIdx > anteriorIdxRef.current ? 'dir' : 'esq');
      anteriorIdxRef.current = novoIdx;
    }

    atualizarPill();
    const obs = new ResizeObserver(atualizarPill);
    obs.observe(container);
    return () => obs.disconnect();
  }, [valor, opcoes]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className="relative inline-flex max-w-full overflow-x-auto rounded-[12px] border border-[var(--color-borda-sutil)] bg-nevoa p-1"
    >
      {pill && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1 bottom-1 rounded-[8px] border border-[var(--color-borda-sutil)] bg-white"
          style={{
            left: `${pill.left}px`,
            right: `${pill.right}px`,
            // Frente sai mais rápido (140ms), traseira corre atrás (280ms)
            transition:
              direcao === 'dir'
                ? 'right 140ms var(--ease-out-quart), left 280ms var(--ease-out-quart)'
                : 'left 140ms var(--ease-out-quart), right 280ms var(--ease-out-quart)',
          }}
        />
      )}
      {opcoes.map((op) => {
        const ativa = op.valor === valor;
        return (
          <button
            key={op.valor}
            ref={(el) => {
              btnsRef.current[op.valor] = el;
            }}
            type="button"
            role="tab"
            aria-selected={ativa}
            onClick={() => onChange(op.valor)}
            className={`relative z-10 min-h-[36px] cursor-pointer rounded-[8px] px-4 text-sm font-semibold transition-colors duration-150 ${
              ativa ? 'text-azul' : 'text-texto/70 hover:text-azul'
            }`}
          >
            {op.label}
          </button>
        );
      })}
    </div>
  );
}

// ============================================================================
// 6. Botão vira progresso: e depois volta a ser botão
// ============================================================================
interface BotaoProgressoProps {
  label: string;
  labelProgresso?: string;
  labelConcluido?: string;
  emProgresso: boolean;
  progresso?: number; // 0..100
  concluido?: boolean;
  onClick: () => void;
  icone?: ReactNode;
  variante?: 'primario' | 'contorno';
  disabled?: boolean;
}

export function BotaoProgresso({
  label,
  labelProgresso = 'Processando...',
  labelConcluido = 'Concluído',
  emProgresso,
  progresso,
  concluido = false,
  onClick,
  icone,
  variante = 'contorno',
  disabled = false,
}: BotaoProgressoProps) {
  const pct =
    progresso != null ? Math.max(8, Math.min(100, Math.round(progresso))) : emProgresso ? 65 : 0;

  const base =
    variante === 'primario'
      ? 'border-azul bg-azul text-white hover:bg-azul/90'
      : 'border-azul bg-white text-azul hover:bg-nevoa';

  return (
    <button
      type="button"
      disabled={disabled || emProgresso}
      onClick={onClick}
      className={`relative inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-[12px] border px-4 py-2 text-sm font-semibold transition-[width,background-color,transform] duration-200 ease-out active:scale-[0.97] disabled:cursor-wait ${
        emProgresso
          ? 'min-w-[190px] border-azul bg-nevoa text-azul'
          : concluido
            ? 'border-azul bg-azul text-white'
            : base
      }`}
    >
      {emProgresso && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-200 ease-out"
          style={{
            width: `${pct}%`,
            background:
              'linear-gradient(90deg in oklch, oklch(0.285 0.142 264.5 / 0.14), oklch(0.285 0.142 264.5 / 0.28))',
          }}
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-2">
        {concluido ? (
          <>
            <Check className="h-4 w-4" />
            {labelConcluido}
          </>
        ) : emProgresso ? (
          <>
            <span>{labelProgresso}</span>
            {progresso != null && <span className="font-mono text-xs">{pct}%</span>}
          </>
        ) : (
          <>
            {icone}
            {label}
          </>
        )}
      </span>
    </button>
  );
}

// ============================================================================
// 7. Menu que nasce do botão: cresce de onde você clicou
// ============================================================================
interface MenuOrigemProps {
  gatilho: (aberto: boolean) => ReactNode;
  children: (fechar: () => void) => ReactNode;
  alinhamento?: 'direita' | 'esquerda';
}

export function MenuOrigem({
  gatilho,
  children,
  alinhamento = 'direita',
}: MenuOrigemProps) {
  const [aberto, setAberto] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!aberto) return;
    const onClickFora = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setAberto(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(false);
    };
    document.addEventListener('mousedown', onClickFora);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onClickFora);
      window.removeEventListener('keydown', onEsc);
    };
  }, [aberto]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <div onClick={() => setAberto((v) => !v)}>{gatilho(aberto)}</div>
      {aberto && (
        <div
          role="menu"
          className={`ew-popover-in absolute top-[calc(100%+6px)] z-40 min-w-[210px] rounded-[14px] border border-[var(--color-borda-sutil)] bg-white p-1.5 shadow-[0_12px_32px_rgb(11_30_109_/_0.10)] ${
            alinhamento === 'direita'
              ? 'right-0 origin-top-right'
              : 'left-0 origin-top-left'
          }`}
        >
          {children(() => setAberto(false))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 8. Busca que abre: a lupa vira o campo
// ============================================================================
interface BuscaExpansivelProps {
  valor: string;
  onChange: (v: string) => void;
  placeholder: string;
  ariaLabel: string;
}

export function BuscaExpansivel({
  valor,
  onChange,
  placeholder,
  ariaLabel,
}: BuscaExpansivelProps) {
  const [aberta, setAberta] = useState(Boolean(valor));
  const inputRef = useRef<HTMLInputElement | null>(null);
  const expandida = aberta || valor.length > 0;

  function abrir() {
    setAberta(true);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  return (
    <div
      className={`relative flex min-h-[42px] items-center overflow-hidden rounded-[12px] border border-[var(--color-borda-sutil)] bg-white transition-[width,border-color] duration-250 [transition-timing-function:var(--ease-out-quart)] focus-within:border-azul ${
        expandida ? 'w-full sm:w-80' : 'w-[42px] hover:bg-nevoa'
      }`}
    >
      <button
        type="button"
        onClick={abrir}
        aria-label={ariaLabel}
        className="flex h-[40px] w-[40px] shrink-0 cursor-pointer items-center justify-center text-azul"
      >
        <Search className="h-4 w-4" />
      </button>

      <input
        ref={inputRef}
        type="search"
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setAberta(true)}
        onBlur={() => {
          if (!valor.trim()) setAberta(false);
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        tabIndex={expandida ? 0 : -1}
        className={`min-w-0 flex-1 bg-transparent pr-8 text-sm text-texto placeholder:text-texto/40 focus:outline-none transition-opacity duration-150 ${
          expandida ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {valor && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          aria-label="Limpar busca"
          className="absolute right-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] text-texto/60 hover:bg-nevoa hover:text-azul"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

// ============================================================================
// 9. Balão com peso: inclina conforme a velocidade do cursor
// ============================================================================
interface BalaoComPesoProps {
  texto: string;
  children: ReactNode;
}

export function BalaoComPeso({ texto, children }: BalaoComPesoProps) {
  const [visivel, setVisivel] = useState(false);
  const [inclinacao, setInclinacao] = useState(0);
  const ultimoXRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  function handleMouseMove(e: ReactMouseEvent<HTMLDivElement>) {
    if (ultimoXRef.current != null) {
      const dx = e.clientX - ultimoXRef.current;
      const deg = Math.max(-9, Math.min(9, dx * 0.55));
      setInclinacao(deg);
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => setInclinacao(0), 110);
    }
    ultimoXRef.current = e.clientX;
  }

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={() => setVisivel(true)}
      onMouseLeave={() => {
        setVisivel(false);
        setInclinacao(0);
        ultimoXRef.current = null;
      }}
      onMouseMove={handleMouseMove}
    >
      {children}
      {visivel && (
        <div
          role="tooltip"
          className="ew-popover-in pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-40 whitespace-nowrap rounded-[8px] border border-white/10 bg-[var(--color-escuro-base)] px-2.5 py-1 text-[11px] font-semibold text-white shadow-[0_8px_20px_rgb(0_0_0_/_0.25)] transition-transform duration-150 [transition-timing-function:var(--ease-out-quart)]"
          style={{
            transform: `translateX(-50%) rotate(${inclinacao}deg)`,
            transformOrigin: 'bottom center',
          }}
        >
          {texto}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 10. Coração líquido: enche, balança e para (priorizar/favoritar projeto)
// ============================================================================
interface CoracaoLiquidoProps {
  ativo: boolean;
  onToggle: () => void;
  ariaLabel?: string;
}

export function CoracaoLiquido({
  ativo,
  onToggle,
  ariaLabel = 'Marcar como prioridade',
}: CoracaoLiquidoProps) {
  const clipId = useId();
  const [balancando, setBalancando] = useState(false);

  function handleClick(e: ReactMouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!ativo) {
      setBalancando(true);
      window.setTimeout(() => setBalancando(false), 900);
    }
    onToggle();
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={ativo}
      aria-label={ariaLabel}
      title={ativo ? 'Remover prioridade' : 'Marcar como prioridade'}
      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--color-borda-sutil)] bg-white transition-transform duration-150 hover:bg-nevoa active:scale-[0.92]"
    >
      <svg
        viewBox="0 0 24 24"
        className={`h-4 w-4 overflow-visible transition-transform duration-300 ${
          balancando ? 'scale-110' : 'scale-100'
        }`}
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </clipPath>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          <g
            style={{
              transform: ativo ? 'translateY(0px)' : 'translateY(24px)',
              transition: 'transform 520ms var(--ease-out-quart)',
            }}
          >
            <path
              className={balancando ? 'ew-liquid-wave' : ''}
              d="M0 4 Q 6 1, 12 4 T 24 4 T 36 4 T 48 4 V 26 H 0 Z"
              fill="var(--color-azul)"
            />
          </g>
        </g>

        <path
          d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
          fill="none"
          stroke={ativo ? 'var(--color-azul)' : 'oklch(0.55 0.02 262)'}
          strokeWidth="2"
        />
      </svg>
    </button>
  );
}
