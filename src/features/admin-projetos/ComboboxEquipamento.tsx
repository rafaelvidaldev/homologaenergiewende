import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { formatarNumeroFlexivel } from '@/domain/formatadores';
import type { Equipamento } from '@/domain/types';

interface ComboboxEquipamentoProps {
  opcoes: Equipamento[];
  valor: string;
  onChange: (equipamentoId: string) => void;
  ariaLabel: string;
  placeholder?: string;
}

function formatarRotuloEquipamento(eq: Equipamento): string {
  const partes = [`${eq.marca} ${eq.modelo}`.trim()];
  if (eq.potencia_wp) {
    partes.push(`(${formatarNumeroFlexivel(Number(eq.potencia_wp))} Wp)`);
  } else if (eq.tipo === 'inversor' && eq.potencia_nominal_kw) {
    partes.push(`(${formatarNumeroFlexivel(Number(eq.potencia_nominal_kw))} kW)`);
  } else if (eq.capacidade_kwh) {
    partes.push(`(${formatarNumeroFlexivel(Number(eq.capacidade_kwh))} kWh)`);
  }
  return partes.join(' ');
}

export function ComboboxEquipamento({
  opcoes,
  valor,
  onChange,
  ariaLabel,
  placeholder = 'Buscar e selecionar equipamento...',
}: ComboboxEquipamentoProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selecionado = useMemo(
    () => opcoes.find((eq) => eq.id === valor) ?? null,
    [opcoes, valor],
  );

  const [aberto, setAberto] = useState(false);
  const [termo, setTermo] = useState('');
  const [indiceAtivo, setIndiceAtivo] = useState(0);

  const filtrados = useMemo(() => {
    const q = termo.trim().toLowerCase();
    if (!q) return opcoes;
    return opcoes.filter((eq) =>
      `${eq.marca} ${eq.modelo} ${eq.codigo ?? ''} ${eq.registro_inmetro ?? ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [opcoes, termo]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setAberto(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  useEffect(() => {
    setIndiceAtivo(0);
  }, [termo, aberto]);

  function selecionarOpcao(eq: Equipamento) {
    onChange(eq.id);
    setTermo('');
    setAberto(false);
    inputRef.current?.blur();
  }

  const valorExibido = aberto ? termo : selecionado ? formatarRotuloEquipamento(selecionado) : '';

  return (
    <div ref={containerRef} className="relative sm:col-span-9">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-texto/45" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={aberto}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={valorExibido}
          placeholder={selecionado ? formatarRotuloEquipamento(selecionado) : placeholder}
          onFocus={() => setAberto(true)}
          onChange={(e) => {
            setTermo(e.target.value);
            if (!aberto) setAberto(true);
            if (valor) onChange('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setAberto(true);
              setIndiceAtivo((prev) => Math.min(prev + 1, Math.max(0, filtrados.length - 1)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndiceAtivo((prev) => Math.max(prev - 1, 0));
            } else if (e.key === 'Enter' && aberto && filtrados[indiceAtivo]) {
              e.preventDefault();
              selecionarOpcao(filtrados[indiceAtivo]);
            } else if (e.key === 'Escape') {
              setAberto(false);
              setTermo('');
            }
          }}
          className="min-h-[42px] w-full rounded-[12px] border border-linha bg-white pr-14 pl-9 text-sm text-texto placeholder:text-texto/45 focus:border-azul focus:outline-none"
        />

        <div className="absolute right-2 flex items-center gap-0.5">
          {(valor || termo) && (
            <button
              type="button"
              aria-label="Limpar seleção"
              onClick={() => {
                onChange('');
                setTermo('');
                inputRef.current?.focus();
              }}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] text-texto/50 hover:bg-nevoa hover:text-texto"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label="Abrir lista de equipamentos"
            tabIndex={-1}
            onClick={() => {
              setAberto((prev) => !prev);
              inputRef.current?.focus();
            }}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] text-texto/55 hover:bg-nevoa"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </div>

      {aberto && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-[12px] border border-linha bg-white p-1 shadow-lg"
        >
          {filtrados.length === 0 ? (
            <li className="px-3 py-2.5 text-xs text-texto/65">Nenhum equipamento encontrado.</li>
          ) : (
            filtrados.map((eq, idx) => {
              const ativo = idx === indiceAtivo;
              const ehSel = eq.id === valor;
              return (
                <li
                  key={eq.id}
                  role="option"
                  aria-selected={ehSel}
                  onMouseEnter={() => setIndiceAtivo(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selecionarOpcao(eq);
                  }}
                  className={`cursor-pointer rounded-[8px] px-3 py-2 text-sm transition-colors ${
                    ativo ? 'bg-nevoa text-azul' : 'text-texto hover:bg-nevoa/60'
                  } ${ehSel ? 'font-semibold' : ''}`}
                >
                  <p className="truncate font-medium">{formatarRotuloEquipamento(eq)}</p>
                  <p className="truncate text-[11px] text-texto/60">
                    {eq.codigo ? `Código: ${eq.codigo}` : 'Sem código'}
                    {eq.registro_inmetro ? ` · Inmetro: ${eq.registro_inmetro}` : ' · Sem Inmetro'}
                  </p>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
