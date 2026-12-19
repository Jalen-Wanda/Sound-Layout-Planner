import type { Amplifier } from './types';

export type AmpMode = 'stereo' | 'bridge' | 'parallel';

export const AMP_CHANNEL_OPTIONS = [1, 2, 4, 8] as const;
export const AMP_MODES: ReadonlyArray<readonly [AmpMode, string]> = [
  ['stereo', 'Stereo / dual mono'],
  ['bridge', 'Bridge-mono (two channels combined)'],
  ['parallel', 'Parallel mono (one input feeds several outputs)'],
];
export const DSP_FILTERS = ['HPF', 'LPF', 'Bandpass'] as const;
export const DSP_LIMITERS = ['Peak', 'RMS / Thermal', 'Excursion'] as const;
export const ANALOG_INPUTS = ['XLR', '1/4" TRS', 'Euroblock / Phoenix'] as const;
export const DIGITAL_INPUTS = ['AES3 / AES-EBU', 'Dante', 'AVB / Milan', 'OCA / AES70'] as const;
export const OUTPUT_CONNECTORS = ['speakON NL4', 'speakON NL8', 'Binding posts', 'EP5', 'Ca-Com'] as const;

const STORAGE_KEY = 'soundplan-amps';

/** Mode of each channel pair. A one-channel amp has a single "pair". */
export function pairModesOf(amp: Amplifier): AmpMode[] {
  const channels = amp.channels ?? 2;
  const pairs = Math.max(1, Math.floor(channels / 2));
  const fallback = amp.mode ?? 'stereo';
  return Array.from({ length: pairs }, (_, index) => amp.pairModes?.[index] ?? fallback);
}

/** Independent speaker outputs one unit provides. A bridged pair is one output. */
export function channelsPerUnit(amp: Amplifier): number {
  const channels = amp.channels ?? 2;
  if (channels <= 1) return 1;
  return pairModesOf(amp).reduce((total, mode) => total + (mode === 'bridge' ? 1 : 2), 0);
}

/** Watts per channel in stereo into the given load. */
function stereoPower(amp: Amplifier, ohms: number): number {
  if (ohms <= 2) return amp.w2 ?? amp.w4;
  return ohms <= 4 ? amp.w4 : amp.w8;
}

/** Watts one output delivers into the given load, allowing for bridged pairs. */
export function ampPowerAt(amp: Amplifier, ohms: number): number {
  const modes = pairModesOf(amp);
  const bridged = (amp.channels ?? 2) >= 2 && modes.filter((mode) => mode === 'bridge').length > modes.length / 2;
  // A bridged output drives the load from two channels, each seeing half of it.
  return bridged ? 2 * stereoPower(amp, ohms / 2) : stereoPower(amp, ohms);
}

/** Units needed for a number of speaker outputs, honouring a manual override. */
export function ampUnitsNeeded(outputs: number, amp: Amplifier, override = 0): number {
  if (override > 0) return Math.floor(override);
  return Math.ceil(outputs / channelsPerUnit(amp));
}

const clampNumber = (value: unknown, min: number, max: number, fallback = 0): number => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.min(max, Math.max(min, numeric)) : fallback;
};
const pickMany = (value: unknown, allowed: readonly string[]): string[] =>
  Array.isArray(value) ? allowed.filter((option) => value.includes(option)) : [];

/** Keep only known fields and clamp values before storing or importing an amplifier. */
export function cleanAmp(raw: unknown): Amplifier | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const name = String(source.name ?? '').trim().slice(0, 60);
  if (!name) return null;
  const channels = AMP_CHANNEL_OPTIONS.find((option) => option === Number(source.channels)) ?? 2;
  const validMode = (value: unknown): AmpMode =>
    AMP_MODES.some(([mode]) => mode === value) ? (value as AmpMode) : 'stereo';
  const mode = channels === 1 ? 'stereo' : validMode(source.mode);
  const pairCount = Math.max(1, Math.floor(channels / 2));
  const rawPairs: unknown[] = Array.isArray(source.pairModes) ? source.pairModes : [];
  const pairModes = Array.isArray(source.pairModes)
    ? Array.from({ length: pairCount }, (_, index) => (channels === 1 ? 'stereo' : validMode(rawPairs[index] ?? mode)))
    : undefined;
  const dspSource = source.dsp && typeof source.dsp === 'object' ? (source.dsp as Record<string, unknown>) : null;
  const w4 = clampNumber(source.w4, 0, 20000);
  const amp: Amplifier = {
    name,
    w8: clampNumber(source.w8, 0, 20000),
    w4,
    gain: clampNumber(source.gain, 20, 50, 32),
    channels,
    mode,
    ...(pairModes ? { pairModes } : {}),
    ...(Number(source.w2) > 0 ? { w2: clampNumber(source.w2, 0, 30000) } : {}),
    analogInputs: pickMany(source.analogInputs, ANALOG_INPUTS),
    analogInputChannels: Math.floor(clampNumber(source.analogInputChannels, 0, 16, channels)),
    digitalInputs: pickMany(source.digitalInputs, DIGITAL_INPUTS),
    outputConnectors: pickMany(source.outputConnectors, OUTPUT_CONNECTORS),
    telemetry: source.telemetry === true,
  };
  if (!(amp.w8 > 0) || !(amp.w4 > 0)) return null;
  if (dspSource && dspSource.enabled === true) {
    amp.dsp = {
      enabled: true,
      filters: pickMany(dspSource.filters, DSP_FILTERS),
      eqBands: Math.floor(clampNumber(dspSource.eqBands, 0, 31)),
      fir: dspSource.fir === true,
      limiters: pickMany(dspSource.limiters, DSP_LIMITERS),
      maxDelayMs: clampNumber(dspSource.maxDelayMs, 0, 5000),
    };
  }
  return amp;
}

export function loadAmps(): Record<string, Amplifier> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!value || typeof value !== 'object') return {};
    const result: Record<string, Amplifier> = {};
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
      const amp = cleanAmp(raw);
      if (amp && key.startsWith('ua')) result[key] = amp;
    }
    return result;
  } catch {
    return {};
  }
}

export function storeAmps(custom: Record<string, Amplifier>): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(custom));
    return true;
  } catch {
    return false;
  }
}

/** Plain-language lines describing an amplifier's channels, DSP and connections. */
export function describeAmp(amp: Amplifier): string[] {
  const lines: string[] = [];
  const modes = pairModesOf(amp);
  const modeName = (mode: AmpMode) => AMP_MODES.find(([key]) => key === mode)?.[1] ?? mode;
  lines.push(`${amp.channels ?? 2} channel${(amp.channels ?? 2) === 1 ? '' : 's'}: ${(amp.channels ?? 2) === 1 ? 'single channel' : modes.map((mode, index) => `pair ${index + 1} ${modeName(mode).split(' (')[0]!.toLowerCase()}`).join(', ')}; ${channelsPerUnit(amp)} speaker output${channelsPerUnit(amp) === 1 ? '' : 's'} per unit.`);
  lines.push(`Power per channel: ${amp.w8} W at 8 Ω, ${amp.w4} W at 4 Ω${amp.w2 ? `, ${amp.w2} W at 2 Ω` : ''}.`);
  if (amp.dsp?.enabled) {
    lines.push(`Built-in DSP: ${amp.dsp.filters.join(', ') || 'no filters listed'}; ${amp.dsp.eqBands}-band EQ${amp.dsp.fir ? '; FIR support' : ''}; limiters ${amp.dsp.limiters.join(', ') || 'none listed'}; up to ${amp.dsp.maxDelayMs} ms output delay.`);
  }
  const inputs = [...(amp.analogInputs ?? []), ...(amp.digitalInputs ?? [])];
  if (inputs.length) lines.push(`Inputs: ${inputs.join(', ')}.`);
  if (amp.outputConnectors?.length) lines.push(`Speaker outputs: ${amp.outputConnectors.join(', ')}.`);
  if (amp.telemetry) lines.push('Remote monitoring over Ethernet is available.');
  return lines;
}
