import { ampPowerAt } from './amps';
import type { Amplifier, CabinetBand, CabinetSpec, PlanWarning, SpeakerEquipment, SubEquipment } from './types';

export type CabinetCategory = NonNullable<CabinetSpec['category']>;
export type DriveMode = NonNullable<CabinetSpec['driveMode']>;

export const CABINET_CATEGORIES: ReadonlyArray<readonly [CabinetCategory, string]> = [
  ['sub', 'Subwoofer / bass bin'],
  ['top', 'Full-range top / point source'],
  ['array', 'Line array element'],
  ['monitor', 'Stage monitor / wedge'],
  ['tweeter', 'Dedicated high-frequency / tweeter box'],
];
export const DRIVE_MODES: ReadonlyArray<readonly [DriveMode, string, number]> = [
  ['passive', 'Passive (single-amped): one amp channel drives the box', 1],
  ['bi', 'Bi-amped: separate channels for LF and HF', 2],
  ['tri', 'Tri-amped: separate channels for LF, Mid and HF', 3],
];
export const CABINET_CONNECTORS = ['speakON NL4', 'speakON NL8', 'XLR (powered)', 'Barrier strip'] as const;
export const CABINET_PINOUTS = ['1+/1-', '2+/2-', '4-pair NL8'] as const;
export const IMPEDANCES = [2, 4, 8, 16] as const;
const STORAGE_KEY = 'soundplan-speakers';

/** Amp channels one cabinet needs: one per band when bi- or tri-amped. */
export const channelsPerCabinet = (box: CabinetSpec): number =>
  box.active ? 0 : DRIVE_MODES.find(([mode]) => mode === box.driveMode)?.[2] ?? 1;

/** Load presented to one amp channel when several cabinets are linked in parallel. */
export const linkedLoad = (ohms: number, cabinets: number): number => ohms / Math.max(1, Math.floor(cabinets));

/** Amp outputs needed for a group of passive cabinets sharing channels. */
export const outputsForCabinets = (count: number, box: CabinetSpec, perChannel: number): number =>
  count <= 0 || box.active ? 0 : Math.ceil(count / Math.max(1, Math.floor(perChannel))) * channelsPerCabinet(box);

interface LoadCheck {
  label: string;
  box: SpeakerEquipment | SubEquipment;
  perChannel: number;
}

/**
 * Impedance, headroom and protection checks for passive cabinets on the selected amp.
 * Aim for an amp rated at 1.2 to 1.5 times the cabinet's RMS rating.
 */
export function checkLoads(amp: Amplifier, checks: LoadCheck[]): PlanWarning[] {
  const warnings: PlanWarning[] = [];
  const round = (value: number) => Math.round(value * 10) / 10;
  for (const { label, box, perChannel } of checks) {
    if (box.active) continue;
    const per = Math.max(1, Math.floor(perChannel));
    const load = linkedLoad(box.ohms, per);
    if (per > 1) {
      warnings.push({ level: load < 4 ? 'warn' : 'info', text: `${label}: ${per} × ${box.ohms} Ω linked on one channel is ${round(load)} Ω.` });
      if (box.thruPort === false) warnings.push({ level: 'warn', text: `${label}: this cabinet has no parallel thru port, so linking needs a splitter or a second cable from the amp.` });
    }
    if (load < 2 || (load < 4 && !amp.w2)) {
      warnings.push({ level: 'bad', text: `${label}: a ${round(load)} Ω load is below what ${amp.name} is rated for. Link fewer cabinets per channel.` });
      continue;
    }
    const perCabinet = ampPowerAt(amp, load) / per;
    const ratio = perCabinet / (box.bands?.[0]?.rms ?? box.watts);
    if (ratio < 1) warnings.push({ level: 'bad', text: `${label}: the amp gives about ${Math.round(perCabinet)} W per cabinet, under its ${box.bands?.[0]?.rms ?? box.watts} W RMS rating. It will clip before the speaker is loud. Use a bigger amp.` });
    else if (ratio < 1.2) warnings.push({ level: 'warn', text: `${label}: amp headroom is ${round(ratio)}× the RMS rating. Aim for 1.2 to 1.5× for clean peaks.` });
    else if (ratio > 2) warnings.push({ level: 'warn', text: `${label}: the amp is ${round(ratio)}× the RMS rating, so a careless gain setting can damage the speaker. Set the limiter and keep clip lights off.` });
    if (box.category === 'tweeter' && !box.hpfEnabled) {
      warnings.push({ level: 'bad', text: `${label}: a tweeter or compression driver needs a high-pass filter before the amp. Enable one at ${box.hfCrossoverHz || box.hpfHz || 1600} Hz or higher to avoid blowing the driver.` });
    }
  }
  return warnings;
}

const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.min(max, Math.max(min, numeric)) : fallback;
};
const pick = <T extends string>(value: unknown, allowed: ReadonlyArray<T>): T | undefined =>
  allowed.find((option) => option === value);

/** Validate a custom cabinet. Returns the model and whether it belongs in the sub list. */
export function cleanCabinet(raw: unknown): { box: SpeakerEquipment & CabinetSpec; isSub: boolean } | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const name = String(source.name ?? '').trim().slice(0, 60);
  if (!name) return null;
  const category = pick(source.category, CABINET_CATEGORIES.map(([key]) => key)) ?? 'top';
  const active = source.active === true;
  const driveMode = active ? 'passive' : pick(source.driveMode, DRIVE_MODES.map(([key]) => key)) ?? 'passive';
  const bandCount = DRIVE_MODES.find(([mode]) => mode === driveMode)?.[2] ?? 1;
  const rawBands: unknown[] = Array.isArray(source.bands) ? source.bands : [];
  const bands: CabinetBand[] = Array.from({ length: bandCount }, (_, index) => {
    const band = (rawBands[index] && typeof rawBands[index] === 'object' ? rawBands[index] : {}) as Record<string, unknown>;
    const rms = clamp(band.rms, 1, 20000, 0);
    return {
      name: ['LF', 'Mid', 'HF'][bandCount === 2 && index === 1 ? 2 : index] ?? 'LF',
      ohms: IMPEDANCES.find((value) => value === Number(band.ohms)) ?? 8,
      rms,
      program: clamp(band.program, 0, 40000, rms * 2),
      peak: clamp(band.peak, 0, 80000, rms * 4),
    };
  });
  const lead = bands[0]!;
  if (!(lead.rms > 0)) return null;
  const box: SpeakerEquipment & CabinetSpec = {
    name,
    sens: clamp(source.sens, 70, 130, 97),
    watts: lead.rms,
    ohms: lead.ohms,
    h: clamp(source.h, 20, 360, 90),
    active,
    category,
    driverConfig: String(source.driverConfig ?? '').trim().slice(0, 80),
    driveMode,
    bands,
    freqLowHz: clamp(source.freqLowHz, 10, 20000, 50),
    freqHighHz: clamp(source.freqHighHz, 20, 40000, 18000),
    maxSpl: clamp(source.maxSpl, 80, 160, 125),
    verticalDeg: clamp(source.verticalDeg, 5, 360, 50),
    hpfHz: clamp(source.hpfHz, 0, 5000, 0),
    lpfHz: clamp(source.lpfHz, 0, 40000, 0),
    hfCrossoverHz: clamp(source.hfCrossoverHz, 0, 40000, 0),
    hpfEnabled: source.hpfEnabled === true,
    connectors: CABINET_CONNECTORS.filter((c) => Array.isArray(source.connectors) && source.connectors.includes(c)),
    pinout: pick(source.pinout, CABINET_PINOUTS),
    thruPort: source.thruPort === true,
  };
  return { box, isSub: category === 'sub' };
}

export function loadCabinets(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
export function storeCabinets(all: Record<string, unknown>): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}
