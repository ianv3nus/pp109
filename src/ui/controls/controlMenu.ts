import type React from 'react';

export interface ControlMenuDetail {
  x: number;
  y: number;
  label: string;
  value: number;
  defaultValue: number;
  apply: (value: number) => void;
}

export const CONTROL_MENU_EVENT = 'teac144:control-menu';

/** Clic derecho sobre un knob o fader: avisa al menú de ajustes. */
export function openControlMenu(e: React.MouseEvent, detail: Omit<ControlMenuDetail, 'x' | 'y'>): void {
  e.preventDefault();
  e.stopPropagation();
  window.dispatchEvent(new CustomEvent(CONTROL_MENU_EVENT, { detail: { ...detail, x: e.clientX, y: e.clientY } }));
}
