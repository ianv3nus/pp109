import React, { useEffect, useState } from 'react';
import type { AudioEngine } from '../../engine/AudioEngine';
import {
  applyMixer,
  captureMixer,
  parseMixerFile,
  serializeMixerFile,
  type MixerScope,
  type MixerSettings,
} from '../../session/mixerClipboard';
import { CONTROL_MENU_EVENT, type ControlMenuDetail } from '../controls/controlMenu';

const PRESETS_KEY = 'teac144-ajustes-guardados';
type Preset = { name: string; settings: MixerSettings };

const loadPresets = (): Preset[] => {
  try {
    return JSON.parse(window.localStorage.getItem(PRESETS_KEY) ?? '[]') as Preset[];
  } catch {
    return [];
  }
};
const storePresets = (presets: Preset[]) => {
  try {
    window.localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Sin almacenamiento los presets duran hasta cerrar.
  }
};

type MenuState =
  | { type: 'area'; x: number; y: number; scope: MixerScope }
  | ({ type: 'control' } & ControlMenuDetail);

const titleOf = (scope: MixerScope) =>
  scope.kind === 'channel' ? `Canal ${scope.index + 1}` : scope.kind === 'master' ? 'Master' : 'Mixer completo';

const item = 'text-left px-2 py-1 rounded-sm cursor-pointer hover:bg-black/30 disabled:opacity-40';

export const MixerContextMenu: React.FC<{ engine: AudioEngine; onChanged: () => void }> = ({ engine, onChanged }) => {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [clipboard, setClipboard] = useState<MixerSettings | null>(null);
  const [valueClipboard, setValueClipboard] = useState<number | null>(null);
  const [previous, setPrevious] = useState<{ settings: MixerSettings; scope: MixerScope } | null>(null);
  const [presets, setPresets] = useState<Preset[]>(loadPresets);
  const [name, setName] = useState('');

  useEffect(() => {
    const onArea = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || e.defaultPrevented || target.closest('input, textarea, select, [role="dialog"], [data-mix-menu]')) return;
      const channel = target.closest('[data-mix-channel]')?.getAttribute('data-mix-channel');
      const scope: MixerScope =
        channel !== null && channel !== undefined
          ? { kind: 'channel', index: Number(channel) }
          : target.closest('[data-mix-master]')
            ? { kind: 'master' }
            : { kind: 'mixer' };
      e.preventDefault();
      setName('');
      setMenu({ type: 'area', x: e.clientX, y: e.clientY, scope });
    };
    const onControl = (e: Event) => setMenu({ type: 'control', ...(e as CustomEvent<ControlMenuDetail>).detail });
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as HTMLElement).closest('[data-mix-menu]')) {
        setMenu(null);
      }
    };
    window.addEventListener('contextmenu', onArea);
    window.addEventListener(CONTROL_MENU_EVENT, onControl);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('contextmenu', onArea);
      window.removeEventListener(CONTROL_MENU_EVENT, onControl);
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
    };
  }, []);

  if (!menu) return null;

  const saveFile = (scope: MixerScope) => {
    const url = URL.createObjectURL(new Blob([serializeMixerFile(captureMixer(engine, scope))], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Ajustes ${titleOf(scope)}.teac144.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMenu(null);
  };

  /** El archivo manda: el de un canal va al canal elegido; el de master o mixer completo, a su lugar. */
  const openFile = (scope: MixerScope) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const settings = parseMixerFile(await file.text());
      if (!settings) {
        window.alert('Ese archivo no tiene ajustes del mezclador.');
        return;
      }
      if (settings.kind === 'channel' && scope.kind !== 'channel') {
        window.alert('Son ajustes de un canal: hacé clic derecho sobre el canal donde los querés abrir.');
        return;
      }
      apply(settings, settings.kind === 'channel' ? scope : { kind: settings.kind });
    };
    input.click();
    setMenu(null);
  };

  const done = () => {
    setMenu(null);
    onChanged();
  };
  const apply = (settings: MixerSettings, scope: MixerScope) => {
    setPrevious({ settings: captureMixer(engine, scope), scope });
    applyMixer(engine, settings, scope);
    done();
  };
  const style: React.CSSProperties = {
    left: Math.min(menu.x, window.innerWidth - 250),
    top: Math.min(menu.y, window.innerHeight - 330),
    background: 'var(--case-btn-bg)',
    color: 'var(--case-ink)',
  };

  return (
    <div data-mix-menu data-testid="mix-menu" className="case-drawn-box fixed z-[90] w-[240px] max-h-[320px] overflow-auto p-1 text-[11px] flex flex-col" style={style}>
      {menu.type === 'control' ? (
        <>
          <p className="px-2 font-bold">{menu.label}</p>
          <button type="button" className={item} onClick={() => { setValueClipboard(menu.value); setMenu(null); }}>Copiar valor</button>
          <button type="button" className={item} disabled={valueClipboard === null} onClick={() => { menu.apply(valueClipboard!); done(); }}>Pegar valor</button>
          <button type="button" className={item} onClick={() => { menu.apply(menu.defaultValue); done(); }}>Valor por defecto</button>
        </>
      ) : (
        <>
          <p className="px-2 font-bold">{titleOf(menu.scope)}</p>
          <button type="button" data-testid="mix-copy" className={item} onClick={() => { setClipboard(captureMixer(engine, menu.scope)); setMenu(null); }}>
            Copiar ajustes
          </button>
          <button type="button" data-testid="mix-paste" className={item} disabled={clipboard?.kind !== menu.scope.kind} onClick={() => apply(clipboard!, menu.scope)}>
            Pegar ajustes
          </button>
          <button type="button" data-testid="mix-undo" className={item} disabled={!previous} onClick={() => { applyMixer(engine, previous!.settings, previous!.scope); setPrevious(null); done(); }}>
            Deshacer el último pegado
          </button>
          <button type="button" data-testid="mix-file-save" className={item} onClick={() => saveFile(menu.scope)}>
            Guardar en archivo…
          </button>
          <button type="button" data-testid="mix-file-open" className={item} onClick={() => openFile(menu.scope)}>
            Abrir archivo…
          </button>
          <div className="flex gap-1 px-2 py-1">
            <input data-testid="mix-preset-name" value={name} placeholder="Nombre" onChange={(e) => setName(e.target.value)} className="border rounded-sm px-1 bg-transparent flex-1 min-w-0" />
            <button type="button" data-testid="mix-save" className="case-drawn-btn px-2 cursor-pointer disabled:opacity-40" disabled={!name.trim()}
              onClick={() => {
                const next = [...presets.filter((p) => p.name !== name.trim() || p.settings.kind !== menu.scope.kind), { name: name.trim(), settings: captureMixer(engine, menu.scope) }];
                setPresets(next);
                storePresets(next);
                setMenu(null);
              }}>
              Guardar
            </button>
          </div>
          {presets.filter((p) => p.settings.kind === menu.scope.kind).map((preset) => (
            <div key={preset.name} className="flex items-center">
              <button type="button" data-testid="mix-load" className={`${item} flex-1`} onClick={() => apply(preset.settings, menu.scope)}>
                Cargar «{preset.name}»
              </button>
              <button type="button" className={item} title="Borrar" onClick={() => {
                const next = presets.filter((p) => p !== preset);
                setPresets(next);
                storePresets(next);
              }}>✕</button>
            </div>
          ))}
        </>
      )}
    </div>
  );
};
