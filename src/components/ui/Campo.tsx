import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

interface CampoBaseProps {
  label: string;
  id: string;
  erro?: string;
  dica?: string;
  obrigatorio?: boolean;
}

const INPUT_CLASS =
  'w-full min-h-[42px] rounded-[12px] border border-linha bg-white px-3.5 py-2 text-sm text-texto placeholder:text-texto/40 transition-colors focus:border-azul focus:outline-none disabled:bg-nevoa disabled:text-texto/60';

export const CampoInput = forwardRef<
  HTMLInputElement,
  CampoBaseProps & InputHTMLAttributes<HTMLInputElement>
>(function CampoInput({ label, id, erro, dica, obrigatorio, className = '', ...props }, ref) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-texto">
        {label}
        {obrigatorio && <span className="ml-0.5 text-azul">*</span>}
      </label>
      <input
        ref={ref}
        id={id}
        aria-invalid={Boolean(erro)}
        className={`${INPUT_CLASS} ${erro ? 'border-red-500' : ''} ${className}`}
        {...props}
      />
      {dica && !erro && <p className="text-xs text-texto/60">{dica}</p>}
      {erro && <p className="text-xs font-medium text-red-700">{erro}</p>}
    </div>
  );
});

export const CampoSelect = forwardRef<
  HTMLSelectElement,
  CampoBaseProps & SelectHTMLAttributes<HTMLSelectElement>
>(function CampoSelect({ label, id, erro, dica, obrigatorio, className = '', children, ...props }, ref) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-texto">
        {label}
        {obrigatorio && <span className="ml-0.5 text-azul">*</span>}
      </label>
      <select
        ref={ref}
        id={id}
        aria-invalid={Boolean(erro)}
        className={`${INPUT_CLASS} ${erro ? 'border-red-500' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
      {dica && !erro && <p className="text-xs text-texto/60">{dica}</p>}
      {erro && <p className="text-xs font-medium text-red-700">{erro}</p>}
    </div>
  );
});

export const CampoTextarea = forwardRef<
  HTMLTextAreaElement,
  CampoBaseProps & TextareaHTMLAttributes<HTMLTextAreaElement>
>(function CampoTextarea({ label, id, erro, dica, obrigatorio, className = '', ...props }, ref) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-texto">
        {label}
        {obrigatorio && <span className="ml-0.5 text-azul">*</span>}
      </label>
      <textarea
        ref={ref}
        id={id}
        aria-invalid={Boolean(erro)}
        className={`${INPUT_CLASS} min-h-[96px] resize-y py-2.5 ${erro ? 'border-red-500' : ''} ${className}`}
        {...props}
      />
      {dica && !erro && <p className="text-xs text-texto/60">{dica}</p>}
      {erro && <p className="text-xs font-medium text-red-700">{erro}</p>}
    </div>
  );
});
