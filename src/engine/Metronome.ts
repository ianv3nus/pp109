export interface MetronomeSettings {
  enabled: boolean;
  bpm: number;
  beatsPerBar: number;
  level: number;
  /** Posición de la cinta (segundos) donde cae el primer tiempo. */
  anchorSeconds: number;
}

/** Clic que se suma a la salida de monitoreo; nunca entra al camino de grabación. */
export class Metronome {
  private settings: MetronomeSettings = { enabled: false, bpm: 100, beatsPerBar: 4, level: 0.5, anchorSeconds: 0 };
  private countInRemaining = 0;
  private freeSeconds = 0;
  private lastBeat: number | null = null;
  private clickAge = Number.POSITIVE_INFINITY;
  private clickHz = 1000;

  public configure(next: Partial<MetronomeSettings>): void {
    this.settings = { ...this.settings, ...next };
    this.settings.bpm = Math.min(300, Math.max(30, this.settings.bpm || 100));
  }

  public startCountIn(beats: number): void {
    this.countInRemaining = Math.max(0, Math.floor(beats));
    this.freeSeconds = 0;
    this.lastBeat = null;
  }

  public isActive(): boolean {
    return this.settings.enabled || this.countInRemaining > 0 || this.clickAge < 0.04;
  }

  /** `tapeSeconds` es null con la cinta detenida. */
  public process(
    left: Float32Array,
    right: Float32Array,
    frames: number,
    sampleRate: number,
    tapeSeconds: number | null
  ): void {
    const period = 60 / this.settings.bpm;
    const step = 1 / sampleRate;
    const counting = this.countInRemaining > 0;
    for (let i = 0; i < frames; i++) {
      let time: number | null = null;
      if (this.countInRemaining > 0) {
        time = this.freeSeconds;
        this.freeSeconds += step;
      } else if (!counting && this.settings.enabled && tapeSeconds !== null) {
        time = tapeSeconds + i * step - this.settings.anchorSeconds;
      }
      if (time !== null) {
        const beat = Math.floor(time / period + 1e-6);
        if (beat !== this.lastBeat) {
          const previous = this.lastBeat;
          this.lastBeat = beat;
          // Al arrancar en medio de un tiempo no se dispara un clic fuera de grilla.
          if (previous !== null || time - beat * period < 0.02) {
            if (this.countInRemaining > 0 && beat >= this.countInRemaining) {
              this.countInRemaining = 0;
            } else {
              const perBar = Math.max(1, this.settings.beatsPerBar);
              this.clickHz = ((beat % perBar) + perBar) % perBar === 0 ? 1600 : 1000;
              this.clickAge = 0;
            }
          }
        }
      }
      if (this.clickAge < 0.04) {
        const v = Math.sin(2 * Math.PI * this.clickHz * this.clickAge) * Math.exp(-this.clickAge * 120) * this.settings.level;
        left[i] += v;
        right[i] += v;
        this.clickAge += step;
      }
    }
    if (tapeSeconds === null && this.countInRemaining === 0) this.lastBeat = null;
  }
}
