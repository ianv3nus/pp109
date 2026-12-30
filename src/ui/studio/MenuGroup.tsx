import React, { useEffect, useRef, useState } from 'react';

/** Agrupa botones de la barra. Quedan montados (ocultos) para no perder su estado. */
export const MenuGroup: React.FC<{ label: string; testId: string; children: React.ReactNode }> = ({ label, testId, children }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" data-testid={testId} aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="case-drawn-btn px-2 py-[1px] text-[10.5px] font-semibold cursor-pointer whitespace-nowrap leading-tight">
        {label} ▾
      </button>
      <div
        className={`${open ? 'flex' : 'hidden'} case-drawn-box absolute left-0 top-full mt-1 z-[80] flex-col items-stretch gap-1 p-1.5 min-w-[180px] text-[11px] [&>button]:text-left [&>button]:py-1 [&>button]:px-2 [&>button]:text-[11px]`}
        style={{ background: 'var(--case-btn-bg)', color: 'var(--case-ink)' }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button')) setOpen(false);
        }}
      >
        {children}
      </div>
    </div>
  );
};
