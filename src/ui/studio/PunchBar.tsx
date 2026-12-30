import React, { useState } from 'react';
import { armedChannels } from './usePreRollPunch';
import type { ChannelMixerState } from '../../session/Session';

interface Props {
  channels: readonly ChannelMixerState[];
  transportState: string;
  status: string | null;
  onPunch: () => void;
  onPreRoll: (seconds: number) => void;
  onHelp: () => void;
}

const btn = 'case-drawn-btn px-2 py-0.5 text-[10px] font-mono font-bold cursor-pointer whitespace-nowrap';

/** Todo lo del punch en un solo lugar, debajo del transporte. */
export const PunchBar: React.FC<Props> = ({ channels, transportState, status, onPunch, onPreRoll, onHelp }) => {
  const [seconds, setSeconds] = useState(3);
  const armed = armedChannels(channels);
  const onTape = armed.filter((i) => channels[i].inputSelect === 'tape');
  const hint =
    status ??
    (armed.length === 0
      ? 'Para grabar, armá una pista (L → P1…).'
      : onTape.length > 0
        ? `Canal ${onTape.map((i) => i + 1).join(', ')} en TAPE: no graba tu entrada.`
        : `Armado: canal ${armed.map((i) => i + 1).join(', ')}.`);
  return (
    <div data-testid="punch-bar" className="case-panel case-ui-zoom flex flex-wrap items-center gap-1.5 px-2 py-0.5 text-[10px] font-mono">
      <span className="font-bold">PUNCH</span>
      <button type="button" data-testid="punch-toggle" className={btn} onClick={onPunch} title="Entrar o salir de grabación con la cinta andando (P)">
        {transportState === 'RECORD' ? 'Salir (P)' : 'Entrar / salir (P)'}
      </button>
      <button type="button" data-testid="punch-preroll" className={btn} onClick={() => onPreRoll(seconds)} title="Retrocede y entra a grabar en la posición actual">
        Con pre-roll
      </button>
      <label className="whitespace-nowrap">
        <input type="number" min={1} max={20} value={seconds} aria-label="Segundos de pre-roll"
          onChange={(e) => setSeconds(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
          className="border rounded-sm w-10 px-1 bg-transparent" /> s
      </label>
      <button type="button" data-testid="punch-help" className={btn} onClick={onHelp}>Cómo se usa</button>
      <span data-testid="punch-status" className="font-bold min-w-0">{hint}</span>
    </div>
  );
};
