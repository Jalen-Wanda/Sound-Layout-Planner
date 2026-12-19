import type { Mixer } from './types';
import type { PlanResult } from './engine';

const STORAGE_KEY = 'soundplan-mixers';

export const escapeHtml = (value: unknown): string =>
  String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

export type MixerWizardField =
  | { key: string; label: string; type: 'check' }
  | { key: string; label: string; type: 'text' }
  | { key: string; label: string; type: 'number'; value: number; max: number; step?: number }
  | { key: string; label: string; type: 'select'; options: [string, string][] };

export interface MixerWizardStep {
  title: string;
  help: string;
  fields: MixerWizardField[];
}

const yes = (key: string, label: string): MixerWizardField => ({ key, label, type: 'check' });
const num = (key: string, label: string, value: number, max: number): MixerWizardField => ({
  key,
  label,
  type: 'number',
  value,
  max,
});

export const MIXER_WIZARD_STEPS: MixerWizardStep[] = [
  {
    title: 'Name and inputs',
    help: 'Count the sockets on the back or in the manual.',
    fields: [
      { key: 'name', label: 'Mixer name', type: 'text' },
      num('mics', 'Mic (XLR) preamps', 12, 128),
      num('lines', 'Extra line-only channels', 4, 64),
      {
        key: 'phantom',
        label: '48 V phantom power',
        type: 'select',
        options: [['each', 'Switch per channel'], ['global', 'One switch for all'], ['none', 'None']],
      },
      {
        key: 'consoleType',
        label: 'Console type',
        type: 'select',
        options: [['digital', 'Digital'], ['analog', 'Analog'], ['rackmount', 'Rackmount / stagebox mixer']],
      },
    ],
  },
  {
    title: 'Outputs and groups',
    help: 'Aux sends feed monitors. Matrix outputs can feed delay zones.',
    fields: [
      num('aux', 'Aux sends', 4, 64),
      num('matrix', 'Matrix outputs', 0, 32),
      num('dca', 'DCA / VCA groups', 0, 32),
      yes('outDelay', 'Delay on outputs'),
      yes('outEq', 'Graphic or parametric EQ on outputs'),
      {
        key: 'mainOutputs',
        label: 'Main outputs',
        type: 'select',
        options: [['stereo', 'Stereo (L/R)'], ['lcr', 'LCR (left / centre / right)'], ['mono', 'Mono']],
      },
      yes('outXlr', 'XLR outputs'),
      yes('outTrs', '1/4" TRS outputs'),
      yes('outAes3', 'AES3 digital outputs'),
      yes('outDante', 'Dante / network outputs'),
    ],
  },
  {
    title: 'Channel processing',
    help: 'What each input channel can do.',
    fields: [
      {
        key: 'eqBands',
        label: 'Channel EQ',
        type: 'select',
        options: [['3', 'Simple tone controls (up to 3 band)'], ['4', 'Parametric (4 band or more)']],
      },
      yes('gate', 'Noise gate per channel'),
      yes('comp', 'Compressor per channel'),
      { ...num('fx', 'Built-in effects engines', 1, 16) },
    ],
  },
  {
    title: 'Extras',
    help: 'Latency is in the manual. Use 0 for analogue.',
    fields: [
      yes('scenes', 'Save and recall scenes'),
      yes('remote', 'Tablet remote control'),
      yes('usb', 'USB recording / playback'),
      yes('stagebox', 'Digital stagebox'),
      num('stageboxChannels', 'Stagebox channels (if any)', 0, 128),
      { key: 'stageboxRunM', label: 'Stagebox cable run (m, Cat5e or fibre)', type: 'number', value: 0, max: 300, step: 1 },
      { key: 'latency', label: 'Latency (ms)', type: 'number', value: 1, max: 20, step: 0.1 },
    ],
  },
];

export function loadMixers(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function storeMixers(all: Record<string, Mixer>): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** Keep only known fields and clamp numeric values before accepting imported mixer data. */
export function cleanMixer(raw: unknown): Mixer | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const mixer: Record<string, unknown> = {};

  MIXER_WIZARD_STEPS.flatMap((step) => step.fields).forEach((field) => {
    const value = source[field.key];
    if (field.type === 'check') {
      mixer[field.key] = value === true;
    } else if (field.type === 'number' || field.key === 'eqBands') {
      mixer[field.key] = Math.min(field.type === 'number' ? field.max : 4, Math.max(0, Number(value) || 0));
    } else if (field.type === 'select') {
      mixer[field.key] = field.options.some(([option]) => option === value)
        ? value
        : field.options[0][0];
    } else {
      mixer[field.key] = String(value || '').trim().slice(0, 60);
    }
  });

  return mixer.name ? (mixer as unknown as Mixer) : null;
}

export interface MixerCapability {
  need: string;
  ok: boolean;
  note: string;
}

export function mixerCapabilities(mixer: Mixer, result: PlanResult): MixerCapability[] {
  const row = (need: string, ok: boolean, note: string): MixerCapability => ({ need, ok, note });
  const wantsGate = result.inputs.some((channel) => channel.gate);
  const wantsComp = result.inputs.some((channel) => channel.comp);
  const mics = result.inputs.filter((channel) => channel.src !== 'stereo').length;
  const output: MixerCapability[] = [
    row(
      `${result.channelsUsed} input channels (${mics} mic or DI)`,
      result.channelsUsed <= mixer.mics + mixer.lines && mics <= mixer.mics,
      'Cut inputs, or add a small sub-mixer (for example for drums).',
    ),
    row(`${result.monitors} monitor mixes`, result.monitors <= mixer.aux, 'Share mixes between musicians.'),
    row(
      '48 V phantom where needed',
      !result.inputs.some((channel) => channel.phantom) || mixer.phantom !== 'none',
      'Use DI boxes and condensers with their own power.',
    ),
    row('Parametric EQ on channels', mixer.eqBands >= 4, 'Use the simple tone notes in the channel sheet and keep changes small.'),
    row('EQ on outputs for ring-out and room tuning', mixer.outEq, 'Insert a graphic EQ on mains and monitors.'),
    row('Delay on outputs', !result.needsDelay || mixer.outDelay, `Add a speaker processor with ${result.outputs}+ outputs.`),
  ];

  if (mixer.outDelay && result.needsDelay) {
    output.push(
      row(
        `${result.outputs} separate speaker outputs`,
        2 + mixer.matrix + Math.max(0, mixer.aux - result.monitors) >= result.outputs,
        'Add a speaker processor for the extra zones.',
      ),
    );
  }
  if (wantsGate) output.push(row('Gates on drums', mixer.gate, 'Mic closer and mute unused drum mics, or insert an outboard gate.'));
  if (wantsComp) output.push(row('Compression on vocals, bass, drums', mixer.comp, 'Insert outboard compressors on the lead vocal and bass first.'));
  if (mixer.stagebox && mixer.stageboxChannels) {
    output.push(row(`${result.channelsUsed} inputs through the ${mixer.stageboxChannels}-channel stagebox`, result.channelsUsed <= mixer.stageboxChannels, 'Add a second stagebox or reduce the input list.'));
  }
  if (result.zones.length > 1 || result.needsDelay) {
    const feeds = [mixer.outXlr && 'XLR', mixer.outTrs && '1/4" TRS', mixer.outAes3 && 'AES3', mixer.outDante && 'Dante'].filter(Boolean);
    output.push(row('Speaker-system output connectors listed', mixer.outXlr === undefined || feeds.length > 0, 'Check the mixer manual for its output connector types.'));
  }
  output.push(row('Reverb and delay effects', mixer.fx > 0, 'Use an outboard effects unit on an aux send.'));
  output.push(row('Scenes for changeovers', mixer.scenes, 'Photograph the desk after sound check and mark faders with tape.'));
  output.push(row('Mixing from a tablet', mixer.remote, 'Keep the desk in the audience area and walk the room between songs.'));
  return output;
}
