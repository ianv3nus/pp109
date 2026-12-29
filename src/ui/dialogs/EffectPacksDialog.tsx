import React from 'react';
import { listPackFileReports } from '../../cartridges/effects/packRegistry';

export interface EffectPackFolderBridge {
  getFolder: () => Promise<string | null>;
  chooseFolder: () => Promise<string | null>;
  openFolder: () => Promise<string>;
}

interface Props {
  folderBridge: EffectPackFolderBridge;
  onClose: () => void;
}

export const EffectPacksDialog: React.FC<Props> = ({ folderBridge, onClose }) => {
  const reports = listPackFileReports();
  const [folder, setFolder] = React.useState<string | null>(null);
  const [changed, setChanged] = React.useState(false);
  React.useEffect(() => {
    void folderBridge.getFolder().then(setFolder);
  }, [folderBridge]);
  const choose = () =>
    void folderBridge.chooseFolder().then((dir) => {
      if (!dir) return;
      setFolder(dir);
      setChanged(true);
    });
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Efectos extra"
      data-testid="effect-packs-dialog"
      style={{ backgroundColor: 'var(--case-modal-backdrop)' }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div style={{ color: 'var(--case-ink)' }} className="case-chassis w-full max-w-md p-5 max-h-full overflow-auto">
        <h2 className="text-base font-display font-bold">Efectos extra</h2>
        <p className="mt-2 text-sm leading-relaxed">
          {folder
            ? 'Copiá los paquetes (.js) en la carpeta de efectos y volvé a abrir el programa.'
            : 'Elegí dónde crear la carpeta de efectos. Después copiá ahí los paquetes (.js).'}
        </p>
        {folder && (
          <p data-testid="effect-packs-folder" className="mt-2 text-[11px] font-mono break-all" style={{ color: 'var(--case-ink-muted)' }}>
            {folder}
          </p>
        )}
        {changed && (
          <p role="alert" className="mt-2 text-xs font-bold">
            Carpeta lista. Cerrá y volvé a abrir el programa para cargar lo que haya en ella.
          </p>
        )}
        <ul className="mt-3 flex flex-col gap-2 text-xs">
          {reports.length === 0 && <li>Todavía no hay paquetes en la carpeta.</li>}
          {reports.map((r) => (
            <li key={r.file} style={{ borderColor: r.error ? 'var(--case-danger)' : 'var(--case-border-muted)' }} className="border rounded-[3px] px-2.5 py-1.5">
              <strong>{r.name}</strong> <span className="font-mono">({r.file})</span>
              <span className="block" style={{ color: r.error ? 'var(--case-danger)' : 'var(--case-ink-muted)' }}>
                {r.error ?? r.effects.join(' · ')}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" data-testid="effect-packs-choose" onClick={choose} className="case-drawn-btn px-4 py-2 text-xs font-semibold cursor-pointer">
            {folder ? 'Cambiar ubicación' : 'Elegir ubicación'}
          </button>
          {folder && (
            <button type="button" onClick={() => void folderBridge.openFolder()} className="case-drawn-btn px-4 py-2 text-xs font-semibold cursor-pointer">
              Abrir carpeta
            </button>
          )}
          <button type="button" data-testid="effect-packs-close" onClick={onClose} className="case-drawn-btn-accent px-4 py-2 text-xs font-bold cursor-pointer">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
