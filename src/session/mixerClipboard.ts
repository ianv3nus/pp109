import type { AudioEngine } from '../engine/AudioEngine';
import type { ChannelMixerState } from './Session';
import type { UniversalRoutingGraphConfig } from '../routing/UniversalRoutingTypes';

/** Ajustes de sonido de un canal; la entrada, el armado y la asignación de pistas no se copian. */
const CHANNEL_KEYS = [
  'preampModelId', 'eqModelId', 'preampBypassed', 'eqBypassed', 'eqConnectionMode', 'trimDb',
  'eqLowMidFreqHz', 'eqLowMidGainDb', 'eqMidHighFreqHz', 'eqMidHighGainDb', 'eqHighGainDb', 'eqHighFreqHz',
  'auxMode', 'auxGain', 'auxPan', 'aux2Mode', 'aux2Gain', 'aux2Pan', 'fader', 'pan', 'tapeCueGain', 'tapeCuePan',
  'mute', 'solo',
] as const;

type ChannelSettings = Partial<Pick<ChannelMixerState, (typeof CHANNEL_KEYS)[number]>>;

export type MixerScope = { kind: 'channel'; index: number } | { kind: 'master' } | { kind: 'mixer' };

export interface MixerSettings {
  kind: MixerScope['kind'];
  sourceChannel?: number;
  channels?: ChannelSettings[];
  masterFader?: number;
  slots: UniversalRoutingGraphConfig['processorSlots'];
  connections: UniversalRoutingGraphConfig['connections'];
  returns?: UniversalRoutingGraphConfig['returns'];
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const channelSettings = (state: ChannelMixerState): ChannelSettings =>
  Object.fromEntries(CHANNEL_KEYS.filter((k) => state[k] !== undefined).map((k) => [k, state[k]])) as ChannelSettings;

const masterConnection = (c: UniversalRoutingGraphConfig['connections'][number]) =>
  c.type === 'insert' && c.sourceNodeId === 'master:master-bus';

export function captureMixer(engine: AudioEngine, scope: MixerScope): MixerSettings {
  const session = engine.getSnapshot().session;
  const routing = engine.getSnapshot().universalRouting;
  if (scope.kind === 'channel') {
    const n = scope.index + 1;
    return clone({
      kind: 'channel' as const,
      sourceChannel: n,
      channels: [channelSettings(session.mixer.channels[scope.index])],
      slots: routing.processorSlots.filter((s) => s.id.startsWith(`slot-ch${n}-`)),
      connections: routing.connections.filter((c) => c.sourceNodeId.startsWith(`ch-${n}:`)),
    });
  }
  if (scope.kind === 'master') {
    const connections = routing.connections.filter(masterConnection);
    const ids = new Set(connections.flatMap((c) => c.processorSlotIds ?? []));
    return clone({
      kind: 'master' as const,
      masterFader: session.mixer.masterFader,
      slots: routing.processorSlots.filter((s) => ids.has(s.id)),
      connections,
    });
  }
  return clone({
    kind: 'mixer' as const,
    channels: session.mixer.channels.map(channelSettings),
    masterFader: session.mixer.masterFader,
    slots: routing.processorSlots,
    connections: routing.connections,
    returns: routing.returns,
  });
}

export function applyMixer(engine: AudioEngine, settings: MixerSettings, scope: MixerScope): boolean {
  if (settings.kind !== scope.kind) return false;
  const routing = clone(engine.getSnapshot().universalRouting);
  let slots = clone(settings.slots);
  let connections = clone(settings.connections);
  if (scope.kind === 'channel') {
    const from = settings.sourceChannel ?? 1;
    const to = scope.index + 1;
    const rename = <T,>(value: T): T =>
      JSON.parse(JSON.stringify(value).replace(new RegExp(`(ch-?|CH )${from}(?!\\d)`, 'g'), `$1${to}`)) as T;
    slots = rename(slots);
    connections = rename(connections);
    routing.processorSlots = [...routing.processorSlots.filter((s) => !s.id.startsWith(`slot-ch${to}-`)), ...slots];
    routing.connections = [...routing.connections.filter((c) => !c.sourceNodeId.startsWith(`ch-${to}:`)), ...connections];
  } else if (scope.kind === 'master') {
    const ids = new Set(slots.map((s) => s.id));
    routing.processorSlots = [...routing.processorSlots.filter((s) => !ids.has(s.id)), ...slots];
    routing.connections = [...routing.connections.filter((c) => !masterConnection(c)), ...connections];
  } else {
    routing.processorSlots = slots;
    routing.connections = connections;
    if (settings.returns) routing.returns = clone(settings.returns);
  }
  engine.updateUniversalRouting(routing);

  const apply = (index: number, values: ChannelSettings | undefined) => {
    const current = engine.getSnapshot().session.mixer.channels[index];
    if (current && values) engine.updateChannel(index, { ...current, ...values });
  };
  if (scope.kind === 'channel') apply(scope.index, settings.channels?.[0]);
  if (scope.kind === 'mixer') settings.channels?.forEach((values, i) => apply(i, values));
  if (settings.masterFader !== undefined) engine.setMasterFader(settings.masterFader);
  return true;
}

const FILE_APP = 'teac144-ajustes';

export function serializeMixerFile(settings: MixerSettings): string {
  return JSON.stringify({ app: FILE_APP, version: 1, settings }, null, 2);
}

/** Devuelve null si el archivo no es de ajustes del mezclador. */
export function parseMixerFile(text: string): MixerSettings | null {
  try {
    const file = JSON.parse(text) as { app?: string; settings?: MixerSettings };
    const s = file?.settings;
    if (file?.app !== FILE_APP || !s) return null;
    if (!['channel', 'master', 'mixer'].includes(s.kind)) return null;
    if (!Array.isArray(s.slots) || !Array.isArray(s.connections)) return null;
    return s;
  } catch {
    return null;
  }
}
