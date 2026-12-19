import * as LineArray from './array';
import { ampPowerAt, ampUnitsNeeded, channelsPerUnit } from './amps';
import { checkLoads, linkedLoad, outputsForCabinets } from './speakers';
import type { PlanInput, SoundData, SpeakerPlacement, PlanWarning } from './types';

const round = (value: number, places = 1): number => Math.round(value * 10 ** places) / 10 ** places;
const LA = LineArray;
const log = Math.log10;

const speedOfSound = (tempC: number): number => 331.3 + 0.606 * tempC;
// Direct-field level from one speaker (inverse square law).
const splAt = (sens: number, watts: number, dist: number): number => sens + 10 * log(watts) - 20 * log(dist);
const throwFor = (sens: number, watts: number, level: number): number => 10 ** ((sens + 10 * log(watts) - level) / 20);
const wattsFor = (sens: number, level: number, dist: number): number => 10 ** ((level - sens + 20 * log(dist)) / 10);
// Sabine reverberation time.
function rt60(w: number, d: number, h: number, alpha: number): number {
    const volume = w * d * h;
    const surface = 2 * (w * d + w * h + d * h);
    return 0.161 * volume / (surface * alpha);
  }
// Loss in a two-core copper speaker cable.
function cableLoss(length: number, mm2: number, ohms: number): number {
    const r = 2 * length * 0.0175 / mm2;
    return -20 * log(ohms / (ohms + r));
  }
function pickCable(length: number, ohms: number) {
    const sizes = [1.5, 2.5, 4, 6];
    const mm2 = sizes.find(s => cableLoss(length, s, ohms) <= 0.5) || 6;
    return { mm2, loss: round(cableLoss(length, mm2, ohms), 2), length: Math.ceil(length) };
  }
// Limiter threshold, referred to the amp input, that protects a speaker.
function limiter(speaker: { watts: number; ohms: number }, ampGain: number) {
    const volts = Math.sqrt(speaker.watts * speaker.ohms);
    const dBu = 20 * log(volts / 0.775) - ampGain;
    return { volts: round(volts), dBu: round(dBu) };
  }

function plan(input: PlanInput, data: SoundData) {
    const { width: w, depth: d, height: h, outdoor, temp, audience } = input;
    const speaker = input.speaker, sub = input.sub, amp = input.amp, mixer = input.mixer;
    const event = data.events[input.event];
    const warnings: PlanWarning[] = [];
    const warn = (level: PlanWarning['level'], text: string): void => { warnings.push({ level, text }); };
    const ear = input.seated ? 1.2 : 1.6;

    const peak = event.target + event.headroom;
    const ampWatts = (a: { ohms: number }) => ampPowerAt(amp, a.ohms);
    // Short peaks: a speaker takes about twice its continuous rating (program power),
    // limited by what the amp can deliver. Limiters below still use the continuous rating.
    const topsPer = Math.max(1, Math.floor(input.topsPerChannel ?? 1));
    const subsPer = Math.max(1, Math.floor(input.subsPerChannel ?? 1));
    const usable = (s: { active: boolean; watts: number; ohms: number }) => (s.active ? s.watts * 2 : Math.min(s.watts * 2, ampPowerAt(amp, linkedLoad(s.ohms, topsPer)) / topsPer));
    const topW = usable(speaker);

    // Mains: left and right, just in front of the stage.
    const array = input.array;
    const hcov = array ? array.box.h : speaker.h;
    const spread = Math.min(w * 0.7, 14);
    const mainXs = [(w - spread) / 2, (w + spread) / 2];
    const mainHeight = Math.min(2.4, outdoor ? 2.4 : h - 0.5);
    const farthest = Math.hypot(Math.max(mainXs[0], spread / 2), d);
    let mainThrow = throwFor(speaker.sens + 3, topW, peak);
    const singleThrow = throwFor(speaker.sens, topW, peak);
    const c = speedOfSound(temp);
    let boxW = 0, perCh = 1, groups = 0;
    if (array) {
      perCh = array.box.active ? 1 : array.perChannel;
      groups = Math.ceil(array.n / perCh);
      const load = array.box.ohms / perCh;
      boxW = array.box.active ? array.box.watts * 2 : Math.min(array.box.watts * 2, ampPowerAt(amp, load) / perCh);
      if (!array.box.active && load < 4) warn('bad', `${perCh} boxes of ${array.box.ohms} Ω in parallel is ${round(load)} Ω. Put fewer boxes on each amp channel.`);
      // Two arrays add about 3 dB.
      mainThrow = LA.throwFor(array.box, array.n, boxW, peak - 3, c);
    }
    const mix = { x: round(w / 2), y: round(Math.min(d * 0.65, 30)) };

    const speakers: SpeakerPlacement[] = mainXs.map((x, i) => ({
      id: i ? 'R' : 'L', type: 'main', zone: 'Mains', x: round(x), y: 0.5, delayMs: 0,
      aimX: round(w / 2 + (i ? 1 : -1) * w * 0.12), aimY: round(d * 0.67)
    }));

    let rows = 0;
    if (farthest > mainThrow) {
      const needed = Math.ceil((d - mainThrow) / singleThrow);
      rows = Math.max(1, Math.min(needed, 3));
      if (needed > 3) warn('bad', 'These tops are too small for this space. Choose louder speakers or a lower target; three delay rows will not be enough.');
      const start = Math.min(mainThrow, d * 0.8);
      const gap = (d - start) / rows;
      for (let r = 0; r < rows; r++) {
        const y = start + gap * r;
        mainXs.forEach((x, i) => speakers.push({
          id: `D${r + 1}${i ? 'R' : 'L'}`, type: 'delay', zone: `Delay row ${r + 1}`, x: round(x), y: round(y),
          aimX: round(x), aimY: round(Math.min(d, y + gap)), delayMs: 0
        }));
      }
    }

    const tilt = round(Math.atan((mainHeight - ear) / Math.max(1, d * 0.67)) * 180 / Math.PI);
    const coverWidth = 2 * 4 * Math.tan(hcov / 2 * Math.PI / 180);
    if (spread - coverWidth > 2) speakers.push({
      id: 'FF', type: 'fill', zone: 'Front fill', x: round(w / 2), y: 2.6, delayMs: 0, aimX: round(w / 2), aimY: round(Math.min(d, 6))
    });

    // Subwoofers: one per roughly 150 m², at the front centre.
    let subCount = 0, cardioid = false;
    const spacing = 1; // metres between front and rear cabinets in a cardioid stack
    if (event.subs && sub) {
      const requestedSubs = Math.max(1, Math.ceil(w * d / 150));
      cardioid = !!input.cardioid;
      const availableSubs = input.availableSubs === undefined
        ? requestedSubs
        : Math.max(0, Math.floor(input.availableSubs));
      if (cardioid) {
        const availableCardioidSubs = Math.min(
          Math.max(3, Math.ceil(requestedSubs / 3) * 3),
          Math.floor(availableSubs / 3) * 3,
        );
        if (availableCardioidSubs >= 3) {
          subCount = availableCardioidSubs;
        } else {
          // A cardioid stack needs complete groups of three (two forward, one rear).
          // With fewer than three cabinets, use a conventional forward-facing cluster.
          cardioid = false;
          subCount = Math.min(requestedSubs, availableSubs);
          if (subCount > 0) warn('warn', 'There are not enough available subs for a complete cardioid group. The available cabinets are shown in a conventional forward-facing layout.');
        }
      } else {
        subCount = Math.min(requestedSubs, availableSubs);
      }
      const rear = cardioid ? subCount / 3 : 0, front = subCount - rear;
      for (let i = 0; i < front; i++) speakers.push({
        id: 'S' + (i + 1), type: 'sub', zone: 'Subs', x: round(w / 2 + (i - (front - 1) / 2) * 0.8), y: 1.2, aimX: round(w / 2), aimY: 1.2, delayMs: 0
      });
      for (let i = 0; i < rear; i++) speakers.push({
        id: 'SR' + (i + 1), type: 'sub', zone: 'Rear subs', x: round(w / 2 + (i - (rear - 1) / 2) * 1.6), y: 1.2 - spacing, aimX: round(w / 2), aimY: 1.2 - spacing, delayMs: 0
      });
    }

    let arr = null;
    if (array) {
      const { n, box, top } = array;
      const length = n * box.boxH, bottom = top - length;
      const near = Math.min(4, d / 3), far = rows ? Math.min(d, (speakers.find(s => s.type === 'delay')?.y ?? d)) : d;
      const a = LA.angles({ n, box, top, ear, near, far });
      const flat = a.boxes[0].angle;
      if (n < 4) warn('warn', 'Fewer than 4 boxes will not behave much like a line array.');
      if (a.shortfall > 3) warn('warn', `The array cannot curve enough to reach ${round(near)} m from the stage. Add boxes, lower the hang, or rely on front fills.`);
      if (flat < 0) warn('warn', 'The top box points upward. Raise the hang height.');
      if (bottom < 2.5) warn('bad', `The bottom box is about ${round(bottom)} m up. Keep it at least 2.5 m above the floor so it clears heads and cannot be bumped.`);
      if (!outdoor && top > h - 0.3) warn('bad', `The hang height of ${top} m does not fit under a ${h} m ceiling. Lower it, or use point-source speakers.`);
      warn('bad', `Rigging: each side hangs about ${Math.round(n * box.weight + 25)} kg. A qualified rigger must approve the hang points, hoists and safeties before anything is lifted.`);
      if (outdoor) warn('warn', 'Check the wind limit for the towers or truss and agree who lowers the arrays if it is exceeded.');
      // Smallest box count that reaches the back without delays.
      let suggest = null;
      for (let k = 4; k <= 16 && !suggest; k++) {
        const g = Math.min(box.watts * 2, (box.active ? box.watts * 2 : ampPowerAt(amp, box.ohms / perCh) / perCh));
        if (LA.throwFor(box, k, g, peak - 3, c) >= farthest) suggest = k;
      }
      const distances = [...new Set([near, d / 4, d / 2, d * 0.75, d].map(v => Math.round(v)))].filter(v => v > 0);
      arr = {
        n, box, top, bottom: round(bottom), length: round(length, 2), perCh, groups, near: round(near), far: round(far), flat,
        boxes: a.boxes, weight: Math.round(n * box.weight + 25), transition: round(LA.transition(length, c)), suggest,
        levels: distances.map(x => ({ x, db: round(LA.level(box, n, boxW, x, c) + (x <= far ? 3 : 0)) }))
      };
      speakers.slice(0, 2).forEach(s => { s.array = true; s.z = top - length / 2 - ear; });
      speakers.forEach(s => { if (!s.array) s.z = s.type === 'sub' ? -ear : Math.min(2.4, outdoor ? 2.4 : h - 0.5) - ear; });
    }

    // Apply user-edited positions before recomputing arrival-time alignment.
    // Aim points move by the same offset so the speaker's original direction is retained.
    Object.entries(input.speakerOverrides ?? {}).forEach(([id, override]) => {
      const target = speakers.find(item => item.id === id);
      if (!target || !Number.isFinite(override.x) || !Number.isFinite(override.y)) return;
      const nextX = Math.max(0, Math.min(w, override.x));
      const nextY = Math.max(0, Math.min(d, override.y));
      const dx = nextX - target.x;
      const dy = nextY - target.y;
      target.x = round(nextX);
      target.y = round(nextY);
      if (target.aimX !== undefined) target.aimX = round(target.aimX + dx);
      if (target.aimY !== undefined) target.aimY = round(target.aimY + dy);
    });

    // Time alignment: every output should arrive together with the sound it supports.
    const backline = input.backline || 0;
    const dist = (p: { x: number; y: number; z?: number }, q: { x: number; y: number; z?: number }) => Math.hypot(p.x - q.x, p.y - q.y, (p.z || 0) - (q.z || 0));
    const source = { x: w / 2, y: -backline };
    const left = speakers[0];
    const mainDelay = backline ? Math.max(0, dist(source, mix) - dist(left, mix)) / c * 1000 : 0;
    const nearestMain = (p: { x: number; y: number; z?: number }) => Math.min(dist(speakers[0]!, p), dist(speakers[1]!, p));
    speakers.forEach(s => {
      if (s.type === 'main') s.delayMs = mainDelay;
      else if (s.type === 'sub') {
        const frontSub = { x: s.x, y: 1.2, z: s.z };
        s.delayMs = mainDelay + (dist(left, mix) - dist(frontSub, mix)) / c * 1000;
        if (s.zone === 'Rear subs') { s.delayMs += spacing / c * 1000; s.invert = true; }
      } else {
        const p = { x: s.aimX ?? s.x, y: s.aimY ?? s.y };
        const haas = s.type === 'delay' ? 10 : 5;
        s.delayMs = mainDelay + (nearestMain(p) - dist(s, p)) / c * 1000 + haas;
      }
    });
    // A delay cannot be negative, so shift everything by the earliest output.
    const shift = Math.max(0, -Math.min(...speakers.map(s => s.delayMs ?? 0)));
    speakers.forEach(s => { s.delayMs = round(s.delayMs + shift, 2); });
    const zones: { name: string; delayMs: number; metres: number; invert: boolean; ids: string[] }[] = [];
    speakers.forEach(s => {
      let z = zones.find(z => z.name === s.zone && Math.abs(z.delayMs - (s.delayMs ?? 0)) < 0.3);
      if (!z) zones.push(z = { name: s.zone, delayMs: s.delayMs, metres: round(s.delayMs / 1000 * c, 2), invert: !!s.invert, ids: [] });
      z.ids.push(s.id);
    });
    // Mains are fed as separate left and right outputs.
    const outputs = zones.reduce((n, z) => n + (z.name === 'Mains' || z.name.startsWith('Delay') ? 2 : 1), 0);
    const needsDelay = zones.some(z => z.delayMs > 0.3);

    // Room behaviour
    let room = null;
    if (!outdoor) {
      const t = rt60(w, d, h, data.surfaces[input.surface].alpha);
      const q = 360 / speaker.h * 2; // rough directivity estimate
      const critical = 0.057 * Math.sqrt(q * w * d * h / t);
      room = { rt60: round(t, 2), critical: round(critical) };
      const limit = input.event === 'speech' ? 1.2 : 1.8;
      if (t > limit) warn('warn', `Reverb time is about ${room.rt60} s. Add curtains or carpet, keep speakers aimed at people and away from walls, and turn down rather than up if words blur.`);
      if (h < 3) warn('warn', 'Low ceiling: keep speakers below it and tilt them down so the top does not reflect.');
    } else {
      warn('info', 'Outdoors: weigh down stands, keep power and desk under cover and use an earth-leakage (RCD) protected supply. Wind and heat shift high frequencies, so check the back again during the event.');
      warn('info', 'Check the local noise by-law and permit conditions for this level and finishing time.');
    }
    const density = audience / (w * d);
    if (density > 2) warn('bad', `${audience} people in ${Math.round(w * d)} m² is very crowded. Confirm the venue's legal capacity.`);
    if (event.target >= 92) warn('warn', 'Average levels above about 90 dBA can damage hearing within an hour. Offer earplugs and keep people back from the speakers and subs.');

    // Monitors
    const monitors = input.monitors || 0;
    const monitorCabinets = Math.max(0, Math.floor(input.monitorCabinets ?? monitors));
    if (monitors > mixer.aux) warn('bad', `You asked for ${monitors} monitor mix${monitors > 1 ? 'es' : ''} but the mixer has ${mixer.aux} aux send${mixer.aux === 1 ? '' : 's'}. Musicians will have to share.`);
    if (monitorCabinets > 0 && monitors === 0) warn('warn', 'Stage monitor cabinets are listed, but no monitor mixes are configured to feed them.');

    // Amplifier channels: one speaker per channel keeps loads and settings simple.
    const passiveTops = speakers.filter(s => !s.array && s.type !== 'sub').length;
    const passiveSubs = speakers.filter(s => s.type === 'sub').length;
    const ampChannels = outputsForCabinets(passiveTops, speaker, topsPer) + outputsForCabinets(passiveSubs, sub, subsPer)
      + (array && !array.box.active ? groups * 2 : 0);
    const amps = ampUnitsNeeded(ampChannels, amp, input.ampCount ?? 0);
    if ((input.ampCount ?? 0) > 0 && amps * channelsPerUnit(amp) < ampChannels) {
      warn('bad', `${amps} ${amp.name} unit(s) provide ${amps * channelsPerUnit(amp)} speaker output(s), but ${ampChannels} are needed. Add amplifiers or choose a unit with more channels.`);
    }
    if (speakers.some(s => s.type === 'fill')) warn('info', 'A front fill (FF) covers the gap in the front centre between the mains.');
    if (cardioid) warn('info', 'Cardioid subs need a processor channel for the rear cabinets. Check by ear or meter behind the stage that the bass drops when the rear ones are on.');
    checkLoads(amp, [
      { label: 'Tops', box: speaker, perChannel: topsPer },
      ...(subCount ? [{ label: 'Subs', box: sub, perChannel: subsPer }] : []),
    ]).forEach(w => warn(w.level, w.text));

    // Mains power: music averages well below peak, so assume 1/4 of rated output.
    const rated = speakers.reduce((sum, s) => {
      if (s.array && array) return sum + (array.box.active ? array.n * array.box.watts : groups * ampPowerAt(amp, array.box.ohms / perCh));
      const box = s.type === 'sub' ? sub : speaker;
      return sum + (box.active ? box.watts : ampWatts(box));
    }, 0);
    const drawW = Math.round(rated / 4 / 0.7 + 150);
    const circuits = Math.ceil(drawW / (230 * 16 * 0.8));

    // Inputs: the user's own counts, or one of each from the event preset.
    const counts: Record<string, number> = input.counts || Object.fromEntries(event.inputs.map(k => [k, 1]));
    const inputs: { key: string; ch: string; width: number; name: string; src: string; hpf: number; phantom: boolean; comp: [number, number, number] | null; gate: [number, number] | null; eq: string; tone: string }[] = [];
    let ch = 1;
    for (const [key, n] of Object.entries(counts)) {
      const t = data.channels[key];
      for (let i = 1; i <= n; i++) {
        const width = t.src === 'stereo' ? 2 : 1;
        inputs.push({ ...t, key, ch: width === 2 ? `${ch}–${ch + 1}` : String(ch), width, name: n > 1 ? `${t.name} ${i}` : t.name });
        ch += width;
      }
    }
    const used = ch - 1;
    const micInputs = inputs.filter(c => c.src !== 'stereo').length;
    if (used > mixer.mics + mixer.lines) warn('bad', `You need ${used} input channels but the mixer has ${mixer.mics + mixer.lines}.`);
    else if (micInputs > mixer.mics) warn('bad', `You need ${micInputs} mic preamps but the mixer has ${mixer.mics}.`);
    if (needsDelay && !mixer.outDelay) warn('warn', `The speakers need time alignment and this mixer has no output delay. Use a speaker processor with at least ${outputs} outputs.`);

    return {
      peak, target: event.target,
      array: arr,
      backLevel: round(array && !rows ? LA.level(array.box, array.n, boxW, farthest, c) + 3 : splAt(speaker.sens, topW, rows ? Math.max(1, d - (speakers.filter(s => s.type === 'delay').at(-1)?.y ?? 0)) : farthest) + (rows ? 0 : 3)),
      wattsNeeded: Math.round(wattsFor(speaker.sens + 3, peak, farthest)),
      speakers, zones, outputs, needsDelay, cardioid, monitors,
      monitorCabinets,
      rows, subCount, mainHeight: round(mainHeight), tilt, room,
      ampChannels, amps,
      limiters: {
        array: array && !array.box.active ? limiter(array.box, amp.gain) : null,
        top: speaker.active || (array && !speakers.some(s => !s.array && s.type !== 'sub')) ? null : limiter(speaker, amp.gain),
        sub: !subCount || sub.active ? null : limiter(sub, amp.gain)
      },
      power: { watts: drawW, circuits },
      crossover: subCount ? 95 : null,
      mix, channelsUsed: used,
      inputs, warnings
    };
  }

  // Lowest room resonances along each dimension: likely boom frequencies.
  const roomModes = (w: number, d: number, h: number, temp: number): { name: string; hz: number[] }[] =>
  ([['Length', d], ['Width', w], ['Height', h]] as const).map(([name, length]) =>
    ({ name, hz: [1, 2, 3].map(n => Math.round(n * speedOfSound(temp) / (2 * length))) }));
  // Effect timings that sit in time with a song.
  const tempo = (bpm: number) => ({ quarter: Math.round(60000 / bpm), eighth: Math.round(30000 / bpm), dotted: Math.round(45000 / bpm), preDelay: Math.round(60000 / bpm / 16) });


export const Engine = {
  roomModes,
  tempo,
  speedOfSound,
  splAt,
  throwFor,
  wattsFor,
  rt60,
  cableLoss,
  pickCable,
  limiter,
  plan,
};

export type PlanResult = ReturnType<typeof plan>;
export type { PlanInput } from './types';
export default Engine;
