export type SpeakerKind = 'main' | 'delay' | 'fill' | 'sub';
export type WarningLevel = 'bad' | 'warn' | 'info';
export type InputSource = 'mic' | 'di' | 'stereo' | 'wireless';

export interface SpeakerEquipment {
  name: string;
  sens: number;
  watts: number;
  ohms: number;
  h: number;
  active: boolean;
}

export interface SubEquipment {
  name: string;
  sens: number;
  watts: number;
  ohms: number;
  active: boolean;
}

export interface ArrayEquipment extends SpeakerEquipment {
  boxH: number;
  maxSplay: number;
  weight: number;
}

export interface Amplifier {
  name: string;
  w8: number;
  w4: number;
  gain: number;
}

export interface Mixer {
  name: string;
  mics: number;
  lines: number;
  aux: number;
  matrix: number;
  dca: number;
  phantom: 'each' | 'global' | 'none';
  eqBands: number;
  gate: boolean;
  comp: boolean;
  fx: number;
  outDelay: boolean;
  outEq: boolean;
  scenes: boolean;
  remote: boolean;
  usb: boolean;
  stagebox: boolean;
  latency: number;
}

export interface ChannelPreset {
  name: string;
  src: InputSource;
  hpf: number;
  phantom: boolean;
  comp: [number, number, number] | null;
  gate: [number, number] | null;
  eq: string;
  tone: string;
}

export interface EventPreset {
  name: string;
  target: number;
  headroom: number;
  subs: boolean;
  inputs: string[];
}

export interface SurfacePreset {
  name: string;
  alpha: number;
}

export interface SoundData {
  speakers: Record<string, SpeakerEquipment>;
  arrays: Record<string, ArrayEquipment>;
  subs: Record<string, SubEquipment>;
  amps: Record<string, Amplifier>;
  mixers: Record<string, Mixer>;
  events: Record<string, EventPreset>;
  channels: Record<string, ChannelPreset>;
  surfaces: Record<string, SurfacePreset>;
}

export interface ArraySetup {
  box: ArrayEquipment;
  n: number;
  top: number;
  perChannel: number;
}

export interface PlanInput {
  width: number;
  depth: number;
  height: number;
  temp: number;
  audience: number;
  outdoor: boolean;
  seated: boolean;
  cardioid: boolean;
  backline: number;
  monitors: number;
  counts?: Record<string, number>;
  event: string;
  surface: string;
  speaker: SpeakerEquipment;
  sub: SubEquipment;
  amp: Amplifier;
  mixer: Mixer;
  array: ArraySetup | null;
  speakerOverrides?: Record<string, { x: number; y: number }>;
  /** Physical monitor cabinets requested; defaults to one per monitor mix. */
  monitorCabinets?: number;
  /** Optional physical stock limit supplied by the inventory-aware planner. */
  availableSubs?: number;
}

export interface SpeakerPlacement {
  id: string;
  type: SpeakerKind;
  zone: string;
  x: number;
  y: number;
  z?: number;
  aimX?: number;
  aimY?: number;
  delayMs: number;
  invert?: boolean;
  array?: boolean;
}

export interface PlanWarning {
  level: WarningLevel;
  text: string;
}

export interface CableEntry {
  type: string;
  length: number;
  from: string;
  to: string;
}

export interface CableSummary {
  type: string;
  length: number;
  used: number;
  spare: number;
}

export interface CableGauge {
  id: string;
  mm2: number;
  loss: number;
  length: number;
}
