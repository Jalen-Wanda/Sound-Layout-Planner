import type { AmpDsp, PlanWarning } from './types';

export type FilterType = 'Butterworth' | 'Linkwitz-Riley' | 'Bessel';
export type BandRole = 'sub' | 'lowmid' | 'mid' | 'high' | 'full';
export type ProcessorType = 'analog' | 'digital' | 'amp';
export type BandMode = '2way' | '3way' | '4way' | 'bridgedsub';

export interface FilterSetting {
  hz: number;
  slope: number;
  type: FilterType;
}
export interface BandSetting {
  role: BandRole;
  hpf: FilterSetting;
  lpf: FilterSetting;
  gainDb: number;
  delayMs: number;
  invert: boolean;
  limiter: { thresholdDbu: number; attackMs: number; releaseMs: number; auto: boolean };
}
export interface ProcessingConfig {
  type: ProcessorType;
  io: string;
  mode: BandMode;
  bands: BandSetting[];
}

export const PROCESSOR_TYPES: ReadonlyArray<readonly [ProcessorType, string]> = [
  ['analog', 'Analog hardware crossover'],
  ['digital', 'Digital loudspeaker management (DSP)'],
  ['amp', 'Built into amplifier'],
];
export const IO_OPTIONS: ReadonlyArray<readonly [string, string, number]> = [
  ['2x4', '2-in / 4-out', 4],
  ['2x6', '2-in / 6-out', 6],
  ['3x6', '3-in / 6-out', 6],
  ['4x8', '4-in / 8-out', 8],
];
export const BAND_MODES: ReadonlyArray<readonly [BandMode, string, number]> = [
  ['2way', 'Stereo 2-way (subs + tops)', 2],
  ['3way', 'Stereo 3-way (subs + mids/tops + tweeters)', 3],
  ['4way', 'Stereo 4-way (infra-subs + kick bins + mids + highs)', 4],
  ['bridgedsub', 'Mono bridged sub + stereo tops', 2],
];
export const BAND_ROLES: ReadonlyArray<readonly [BandRole, string]> = [
  ['sub', 'Sub / LF'],
  ['lowmid', 'Low-mid / kick'],
  ['mid', 'Mid'],
  ['high', 'High / HF'],
  ['full', 'Full-range'],
];
export const SLOPES = [12, 18, 24, 48] as const;
export const FILTER_TYPES: readonly FilterType[] = ['Butterworth', 'Linkwitz-Riley', 'Bessel'];

const roleName = (role: BandRole) => BAND_ROLES.find(([key]) => key === role)?.[1] ?? role;
const filter = (hz: number): FilterSetting => ({ hz, slope: 24, type: 'Linkwitz-Riley' });
const band = (role: BandRole, hpf: number, lpf: number): BandSetting => ({
  role,
  hpf: filter(hpf),
  lpf: filter(lpf),
  gainDb: 0,
  delayMs: 0,
  invert: false,
  limiter: { thresholdDbu: 4, attackMs: 5, releaseMs: 100, auto: true },
});

/** Starting tuning for a band layout. `crossoverHz` is where subs hand off to tops. */
export function defaultBands(mode: BandMode, crossoverHz = 95): BandSetting[] {
  if (mode === '3way') return [band('sub', 35, crossoverHz), band('mid', crossoverHz, 3000), band('high', 3000, 20000)];
  if (mode === '4way') return [band('sub', 30, 80), band('lowmid', 80, 250), band('mid', 250, 2500), band('high', 2500, 20000)];
  return [band('sub', 35, crossoverHz), band('high', crossoverHz, 20000)];
}

export function defaultProcessing(crossoverHz = 95): ProcessingConfig {
  return { type: 'digital', io: '2x4', mode: '2way', bands: defaultBands('2way', crossoverHz) };
}

/** Processor outputs needed: stereo bands need two each, a bridged sub is one output. */
export function outputsNeeded(config: ProcessingConfig): number {
  if (config.mode === 'bridgedsub') return 3;
  return config.bands.length * 2;
}

export interface ProcessingContext {
  hasSubs: boolean;
  needsDelay: boolean;
  mixerHasOutDelay: boolean;
  ampDsp?: AmpDsp;
  /** Recommended filters from the selected cabinets. */
  subHpfHz?: number;
  subLpfHz?: number;
  topHpfHz?: number;
}

const octaves = (a: number, b: number) => Math.log2(a / b);

/** Signal-flow and safety checks for a crossover / speaker-management setup. */
export function checkProcessing(config: ProcessingConfig, ctx: ProcessingContext): PlanWarning[] {
  const warnings: PlanWarning[] = [];
  const add = (level: PlanWarning['level'], text: string) => warnings.push({ level, text });
  const bands = config.bands;
  const outputs = IO_OPTIONS.find(([key]) => key === config.io)?.[2] ?? 4;
  const needed = outputsNeeded(config);
  if (needed > outputs) add('bad', `This band layout needs ${needed} processor outputs but ${config.io.replace('x', '-in / ')}-out gives ${outputs}. Choose a larger processor or fewer bands.`);
  bands.forEach((item) => {
    if (item.lpf.hz <= item.hpf.hz) add('bad', `${roleName(item.role)}: the low-pass (${item.lpf.hz} Hz) is at or below the high-pass (${item.hpf.hz} Hz), so nothing passes.`);
  });
  for (let index = 0; index < bands.length - 1; index += 1) {
    const lower = bands[index]!;
    const upper = bands[index + 1]!;
    const pair = `${roleName(lower.role)} and ${roleName(upper.role)}`;
    const gap = upper.hpf.hz - lower.lpf.hz;
    if (gap > 1) add('bad', `Frequency hole between ${pair}: ${roleName(lower.role)} low-pass is ${lower.lpf.hz} Hz and ${roleName(upper.role)} high-pass is ${upper.hpf.hz} Hz, leaving a ${Math.round(gap)} Hz gap.`);
    else if (octaves(lower.lpf.hz, Math.max(1, upper.hpf.hz)) > 1 / 3) add('warn', `${pair} overlap by more than a third of an octave (${upper.hpf.hz} to ${lower.lpf.hz} Hz). Expect a bump at the crossover.`);
    if (lower.lpf.slope !== upper.hpf.slope || lower.lpf.type !== upper.hpf.type) {
      add('warn', `Filter mismatch at ${pair}: ${lower.lpf.type} ${lower.lpf.slope} dB/oct against ${upper.hpf.type} ${upper.hpf.slope} dB/oct. Use the same type and slope on both sides to avoid phase cancellation.`);
    }
  }
  if (ctx.hasSubs && !bands.some((item) => item.role === 'sub')) add('warn', 'Subwoofers are in the plan but no band is assigned to Sub / LF.');
  const sub = bands.find((item) => item.role === 'sub');
  if (sub && ctx.subHpfHz && sub.hpf.hz < ctx.subHpfHz) add('warn', `Sub high-pass is ${sub.hpf.hz} Hz, below the cabinet's recommended ${ctx.subHpfHz} Hz subsonic filter. Risk of over-excursion.`);
  if (sub && ctx.subLpfHz && sub.lpf.hz > ctx.subLpfHz) add('info', `Sub low-pass is ${sub.lpf.hz} Hz, above the cabinet's recommended ${ctx.subLpfHz} Hz.`);
  const top = bands.find((item) => item.role === 'high' || item.role === 'full' || item.role === 'mid');
  if (top && ctx.topHpfHz && top.hpf.hz < ctx.topHpfHz) add('warn', `Top high-pass is ${top.hpf.hz} Hz, below the cabinet's recommended ${ctx.topHpfHz} Hz.`);
  const anyDelay = bands.some((item) => item.delayMs > 0);
  if (config.type === 'analog' && (anyDelay || (ctx.needsDelay && !ctx.mixerHasOutDelay))) {
    add('bad', 'An analog crossover cannot add delay. Use a digital processor or put the delay on the mixer outputs.');
  }
  if (config.type === 'amp') {
    if (!ctx.ampDsp) add('bad', 'Processing is set to "built into amplifier" but the selected amplifier has no DSP.');
    else {
      const missing = (['HPF', 'LPF'] as const).filter((name) => !ctx.ampDsp!.filters.includes(name));
      if (missing.length) add('warn', `The amplifier's DSP does not list ${missing.join(' and ')} filters.`);
      const longest = Math.max(0, ...bands.map((item) => item.delayMs));
      if (longest > ctx.ampDsp.maxDelayMs) add('warn', `A ${longest} ms delay is more than the amplifier DSP's ${ctx.ampDsp.maxDelayMs} ms maximum.`);
    }
  }
  return warnings;
}

const num = (value: unknown, min: number, max: number, fallback: number): number => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.min(max, Math.max(min, numeric)) : fallback;
};
const cleanFilter = (raw: unknown, fallback: FilterSetting): FilterSetting => {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    hz: num(source.hz, 5, 40000, fallback.hz),
    slope: SLOPES.find((value) => value === Number(source.slope)) ?? fallback.slope,
    type: FILTER_TYPES.find((value) => value === source.type) ?? fallback.type,
  };
};

/** Validate stored or imported processing settings; falls back to defaults. */
export function cleanProcessing(raw: unknown, crossoverHz = 95): ProcessingConfig {
  const base = defaultProcessing(crossoverHz);
  if (!raw || typeof raw !== 'object') return base;
  const source = raw as Record<string, unknown>;
  const mode = BAND_MODES.find(([key]) => key === source.mode)?.[0] ?? base.mode;
  const defaults = defaultBands(mode, crossoverHz);
  const rawBands: unknown[] = Array.isArray(source.bands) ? source.bands : [];
  return {
    type: PROCESSOR_TYPES.find(([key]) => key === source.type)?.[0] ?? base.type,
    io: IO_OPTIONS.find(([key]) => key === source.io)?.[0] ?? base.io,
    mode,
    bands: defaults.map((fallback, index) => {
      const item = (rawBands[index] && typeof rawBands[index] === 'object' ? rawBands[index] : {}) as Record<string, unknown>;
      const limiter = (item.limiter && typeof item.limiter === 'object' ? item.limiter : {}) as Record<string, unknown>;
      return {
        role: BAND_ROLES.find(([key]) => key === item.role)?.[0] ?? fallback.role,
        hpf: cleanFilter(item.hpf, fallback.hpf),
        lpf: cleanFilter(item.lpf, fallback.lpf),
        gainDb: num(item.gainDb, -15, 15, 0),
        delayMs: num(item.delayMs, 0, 5000, 0),
        invert: item.invert === true,
        limiter: {
          thresholdDbu: num(limiter.thresholdDbu, -40, 30, fallback.limiter.thresholdDbu),
          attackMs: num(limiter.attackMs, 0, 1000, fallback.limiter.attackMs),
          releaseMs: num(limiter.releaseMs, 0, 5000, fallback.limiter.releaseMs),
          auto: limiter.auto !== false,
        },
      };
    }),
  };
}
