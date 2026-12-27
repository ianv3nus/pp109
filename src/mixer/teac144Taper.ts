/**
 * Curvas de fader, master y paneo calculadas a partir del esquema del TEAC 144 (MIX AMP PCB).
 * Los valores de resistencias salen del esquema; la curva de los potenciómetros A/C no figura
 * y se toma una audio habitual: resistencia a mitad de recorrido del 20 % en los faders (así la zona
 * nominal 7–8 del manual queda cerca de la ganancia unidad) y del 15 % en el paneo.
 */

const clamp01 = (x: number) => (x > 1 ? 1 : x > 0 ? x : 0);
const audioTaper = (midTravel: number) => {
  const base = (1 / midTravel - 1) ** 2;
  return (x: number) => (Math.pow(base, x) - 1) / (base - 1);
};
const faderTaper = audioTaper(0.2);
const panTaper = audioTaper(0.15);
const parallel = (a: number, b: number) => (a > 0 ? (a * b) / (a + b) : 0);

/** R136 10k(A) -> R115 51k -> U101 (R118 100k). Excitado por R112 100 Ω. */
export function teac144ChannelGain(position: number): number {
  const x = clamp01(position);
  if (x <= 0.005) return 0;
  const lower = faderTaper(x) * 10000;
  const loaded = parallel(lower, 51000);
  return ((100 / 51) * loaded) / (10000 - lower + loaded + 100);
}

/** R515 10k en serie -> R534 10k(A) -> R517 10k -> U502 (R518 62k). */
export function teac144MasterGain(position: number): number {
  const x = clamp01(position);
  if (x <= 0.005) return 0;
  const lower = faderTaper(x) * 10000;
  const wiper = parallel(parallel(lower, 10000), 470000);
  const pot = 10000 - lower + wiper;
  return (6.2 * (pot / (10000 + pot)) * wiper) / pot;
}

/** Media sección de R135 (5k) con su resistencia de suma de 22k; fracción medida desde masa. */
function panSide(fraction: number): number {
  if (fraction <= 0) return 0;
  const lower = fraction * 5000;
  const loaded = parallel(lower, 22000);
  return loaded / (5000 - lower + loaded);
}

/** Secciones A y C complementarias. pan: -1 (izquierda) a 1 (derecha). */
export function teac144PanLeft(pan: number): number {
  return panSide(1 - panTaper(clamp01((pan + 1) / 2)));
}

export function teac144PanRight(pan: number): number {
  return panSide(1 - panTaper(clamp01((1 - pan) / 2)));
}

/** Posición del control que da la ganancia pedida (las curvas son crecientes). */
export function teac144PositionForGain(curve: (position: number) => number, gain: number): number {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (curve(mid) < gain) low = mid;
    else high = mid;
  }
  return high;
}

/** Posiciones de 0 dB (≈ 8 en canal y 7,3 en master). */
export const TEAC144_CHANNEL_UNITY = Math.round(teac144PositionForGain(teac144ChannelGain, 1) * 1000) / 1000;
export const TEAC144_MASTER_UNITY = Math.round(teac144PositionForGain(teac144MasterGain, 1) * 1000) / 1000;
