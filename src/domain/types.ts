export type SpeakerKind = 'main' | 'delay' | 'fill' | 'sub';
export type WarningLevel = 'bad' | 'warn' | 'info';
export type InputSource = 'mic' | 'di' | 'stereo' | 'wireless';

export interface CabinetBand {
  name: string;
  ohms: number;
  rms: number;
  program: number;
  peak: number;
}

/** Optional detail for a cabinet. Built-in examples leave these out. */
export interface CabinetSpec {
  active: boolean;
  category?: 'sub' | 'top' | 'array' | 'monitor' | 'tweeter';
  driverConfig?: string;
  driveMode?: 'passive' | 'bi' | 'tri';
  bands?: CabinetBand[];
  freqLowHz?: number;
  freqHighHz?: number;
  maxSpl?: number;
  verticalDeg?: number;
  hpfHz?: number;
  lpfHz?: number;
  hfCrossoverHz?: number;
  /** A high-pass filter is enabled on the cabinet's channel. */
  hpfEnabled?: boolean;
  connectors?: string[];
  pinout?: string;
  thruPort?: boolean;
}

export interface SpeakerEquipment extends Partial<CabinetSpec> {
  name: string;
  /** Driver diameter in inches; used to pair powered and passive versions. */
  size?: number;
  sens: number;
  watts: number;
  ohms: number;
  h: number;
  active: boolean;
}

export interface SubEquipment extends Partial<CabinetSpec> {
  name: string;
  size?: number;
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

export interface AmpDsp {
  enabled: true;
  filters: string[];
  eqBands: number;
  fir: boolean;
  limiters: string[];
  maxDelayMs: number;
}

export interface Amplifier {
  name: string;
  /** Watts per channel into 8 and 4 ohms (stereo). */
  w8: number;
  w4: number;
  gain: number;
  /** Optional watts per channel into 2 ohms. */
  w2?: number;
  /** Physical channels: 1, 2, 4 or 8. Defaults to 2. */
  channels?: number;
  mode?: 'stereo' | 'bridge' | 'parallel';
  /** Mode of each channel pair. Falls back to `mode`. */
  pairModes?: Array<'stereo' | 'bridge' | 'parallel'>;
  dsp?: AmpDsp;
  analogInputs?: string[];
  analogInputChannels?: number;
  digitalInputs?: string[];
  outputConnectors?: string[];
  telemetry?: boolean;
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
  /** Optional detail added in the mixer wizard. */
  consoleType?: 'digital' | 'analog' | 'rackmount';
  mainOutputs?: 'stereo' | 'lcr' | 'mono';
  outXlr?: boolean;
  outTrs?: boolean;
  outAes3?: boolean;
  outDante?: boolean;
  stageboxChannels?: number;
  stageboxRunM?: number;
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
  /** Cabinets linked in parallel on one amp channel (1 = one per channel). */
  topsPerChannel?: number;
  subsPerChannel?: number;
  /** Amplifier units to deploy. 0 or undefined means work it out automatically. */
  ampCount?: number;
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
