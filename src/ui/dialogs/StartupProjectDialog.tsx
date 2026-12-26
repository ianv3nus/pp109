import React, { useState } from 'react';

export interface StartupProjectDialogProps {
  onCreate: (name: string) => Promise<void>;
  onOpen: () => Promise<void>;
  onSkip: () => void;
}

/** Al abrir la versión de escritorio: dónde se va a guardar el proyecto. */
export const StartupProjectDialog: React.FC<StartupProjectDialogProps> = ({
  onCreate,
  onOpen,
  onSkip,
}) => {
  const [name, setName] = useState(`Proyecto TEAC 144 ${new Date().toLocaleDateString('sv-SE')}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dónde guardar el proyecto"
      data-testid="startup-project-dialog"
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => onCreate(name.trim() || 'Proyecto TEAC 144'));
        }}
        style={{
          backgroundColor: 'var(--case-panel)',
          borderColor: 'var(--case-border)',
          color: 'var(--case-ink)',
        }}
        className="w-full max-w-md rounded-[6px] border-2 p-4 flex flex-col gap-3"
      >
        <h2 className="text-[14px] font-display font-bold uppercase tracking-wider">
          ¿Dónde querés guardar el proyecto?
        </h2>
        <label className="flex flex-col gap-1 text-[11px] font-sans">
          Nombre del proyecto
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ borderColor: 'var(--case-border)', backgroundColor: 'var(--case-well)', color: 'var(--case-well-ink)' }}
            className="rounded-[3px] border px-2 py-1 text-[13px]"
          />
        </label>
        <p style={{ color: 'var(--case-ink-muted)' }} className="text-[11px] font-sans leading-snug">
          Elegí una carpeta: la sesión y el audio de las pistas se guardan ahí.
        </p>
        {error && (
          <p role="alert" style={{ color: 'var(--case-danger)' }} className="text-[11px] font-sans">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="case-drawn-btn px-3 py-1.5 text-[12px] font-bold cursor-pointer">
          Elegir carpeta y empezar
        </button>
        <button type="button" disabled={busy} onClick={() => void run(onOpen)} className="case-drawn-btn px-3 py-1.5 text-[12px] cursor-pointer">
          Abrir un proyecto existente
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onSkip}
          style={{ color: 'var(--case-ink-muted)' }}
          className="text-[11px] underline cursor-pointer"
        >
          Continuar sin guardar por ahora
        </button>
      </form>
    </div>
  );
};
