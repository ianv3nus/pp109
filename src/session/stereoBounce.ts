import type { AudioEngine } from '../engine/AudioEngine';
import { getNominalChannelFaderForMachine } from './Session';

/**
 * Deja neutros los canales donde quedó la mezcla estéreo (paneo L/R, sin EQ, envíos ni inserts),
 * para escucharla sin aplicarle dos veces lo que ya tiene impreso.
 */
export function prepareChannelsForBounce(engine: AudioEngine, tracks: [number, number], samePlace = false): void {
  const snapshot = engine.getSnapshot();
  const routing = JSON.parse(JSON.stringify(snapshot.universalRouting)) as typeof snapshot.universalRouting;
  const prefixes = tracks.map((t) => `ch-${t + 1}:`);
  routing.connections = routing.connections.map((c) =>
    prefixes.some((p) => c.sourceNodeId.startsWith(p)) && c.type === 'insert' ? { ...c, chainBypassed: true } : c
  );
  engine.updateUniversalRouting(routing);
  const fader = getNominalChannelFaderForMachine(snapshot.session.machineId);
  tracks.forEach((t, side) => {
    engine.updateChannel(t, {
      ...engine.getSnapshot().session.mixer.channels[t],
      inputSelect: 'tape',
      preampBypassed: true,
      eqBypassed: true,
      auxGain: 0,
      aux2Gain: 0,
      fader,
      pan: side === 0 ? -1 : 1,
      mute: false,
      solo: false,
    });
  });
  if (!samePlace) {
    engine.setPitch(0);
    return;
  }
  // En el mismo tramo las pistas de origen siguen ahí: se silencian para oír solo la mezcla.
  engine.getSnapshot().session.mixer.channels.forEach((channel, i) => {
    if (i < 4 && !tracks.includes(i as 0 | 1)) engine.updateChannel(i, { ...channel, mute: true, solo: false });
  });
}
