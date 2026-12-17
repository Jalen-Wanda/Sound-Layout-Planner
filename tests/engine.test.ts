import { describe, expect, it } from 'vitest';
import { DATA } from '../src/domain/data';
import { Engine } from '../src/domain/engine';
import { build as buildCables } from '../src/domain/cables';
import { cleanMixer } from '../src/domain/mixers';
import type { PlanInput, ArraySetup } from '../src/domain/types';
import * as LineArray from '../src/domain/array';

const base = (overrides: Partial<PlanInput> = {}): PlanInput => ({
  width: 15,
  depth: 25,
  height: 4.5,
  temp: 22,
  audience: 200,
  outdoor: false,
  seated: false,
  cardioid: false,
  backline: 3,
  monitors: 4,
  event: 'band',
  surface: 'mixed',
  speaker: DATA.speakers.p12,
  sub: DATA.subs.s18,
  amp: DATA.amps.medium,
  mixer: DATA.mixers.m16,
  array: null,
  ...overrides,
});

const arraySetup = (overrides: Partial<ArraySetup> = {}): ArraySetup => ({
  box: DATA.arrays.la8,
  n: 8,
  top: 6,
  perChannel: 2,
  ...overrides,
});

describe('SoundPlan acoustic engine', () => {
  it('drops approximately 6 dB when distance doubles', () => {
    expect(Math.abs(Engine.splAt(97, 100, 5) - Engine.splAt(97, 100, 10) - 6.02)).toBeLessThan(0.01);
  });

  it('adds delay speakers for a deep field', () => {
    const result = Engine.plan(base({ depth: 60, outdoor: true }), DATA);
    expect(result.rows).toBeGreaterThanOrEqual(1);
    const delay = result.speakers.find((speaker) => speaker.type === 'delay');
    expect(delay).toBeDefined();
    expect(delay!.delayMs).toBeGreaterThan((delay!.y / Engine.speedOfSound(22)) * 1_000);
  });

  it('does not include subs for speech presets', () => {
    expect(Engine.plan(base({ event: 'speech' }), DATA).subCount).toBe(0);
  });

  it('warns when the selected mixer is too small', () => {
    const undersizedMixer = { ...DATA.mixers.m8, mics: 2, lines: 0 };
    const result = Engine.plan(base({ mixer: undersizedMixer }), DATA);
    expect(result.warnings.some((warning) => warning.level === 'bad')).toBe(true);
  });

  it('does not require amplifiers for powered tops and subs', () => {
    const result = Engine.plan(base({ speaker: DATA.speakers.a12, sub: DATA.subs.a18 }), DATA);
    expect(result.amps).toBe(0);
  });

  it('aligns delay zones to arrive just after the mains', () => {
    const result = Engine.plan(base({ depth: 60, outdoor: true }), DATA);
    const main = result.speakers[0]!;
    const fill = result.speakers.find((speaker) => speaker.type === 'delay')!;
    const listeningPoint = { x: fill.aimX!, y: fill.aimY! };
    const arrival = (speaker: typeof fill) =>
      (Math.hypot(speaker.x - listeningPoint.x, speaker.y - listeningPoint.y) /
        Engine.speedOfSound(22)) *
        1_000 +
      speaker.delayMs;
    expect(Math.abs(arrival(fill) - arrival(main) - 10)).toBeLessThan(0.2);
  });

  it('never produces negative output delays', () => {
    const result = Engine.plan(base({ backline: 0, cardioid: true }), DATA);
    expect(result.speakers.every((speaker) => speaker.delayMs >= 0)).toBe(true);
    expect(result.speakers.some((speaker) => speaker.invert)).toBe(true);
  });

  it('creates cable runs for speakers and inputs with consistent totals', () => {
    const input = base({ monitors: 3 });
    const result = Engine.plan(input, DATA);
    const cables = buildCables(input, result);
    result.speakers.forEach((speaker) => {
      expect(
        cables.list.some(
          (cable) => cable.to === speaker.id || cable.to === `Amp input for ${speaker.id}`,
        ),
      ).toBe(true);
    });
    expect(cables.summary.reduce((total, row) => total + row.used, 0)).toBe(cables.list.length);
    expect(cables.kit['Powered stage monitor']).toBe(3);
  });

  it('sanitises imported mixer data', () => {
    expect(cleanMixer({})).toBeNull();
    const mixer = cleanMixer({ name: 'X', mics: '9999', gate: 'yes', phantom: 'bogus', eqBands: '4' });
    expect(mixer).not.toBeNull();
    expect([mixer!.mics, mixer!.gate, mixer!.phantom, mixer!.eqBands]).toEqual([128, false, 'each', 4]);
  });

  it('models line-array level with a shallower near-field falloff', () => {
    const near =
      LineArray.level(DATA.arrays.la8, 12, 400, 5, 344) -
      LineArray.level(DATA.arrays.la8, 12, 400, 10, 344);
    expect(near).toBeGreaterThan(2.9);
    expect(near).toBeLessThan(3.1);
  });

  it('keeps array splay angles within the cabinet maximum and monotonic', () => {
    const result = Engine.plan(base({ array: arraySetup(), height: 8 }), DATA);
    const splays = result.array!.boxes.slice(0, -1).map((box) => box.splay!);
    splays.forEach((value, index) => {
      expect(value).toBeLessThanOrEqual(10);
      if (index > 0) expect(value).toBeGreaterThanOrEqual(splays[index - 1]!);
    });
    expect(Math.abs(result.array!.boxes.at(-1)!.hits - result.array!.near)).toBeLessThan(2.5);
  });

  it('uses the configured boxes-per-channel when calculating array amps and cable kit', () => {
    const input = base({ array: arraySetup(), height: 8 });
    const result = Engine.plan(input, DATA);
    const cables = buildCables(input, result);
    expect(result.array!.groups).toBe(4);
    expect(cables.kit['Array cabinet']).toBe(16);
    expect(result.warnings.some((warning) => warning.text.includes('in parallel'))).toBe(false);
  });

  it('warns when array hang height or parallel load is not suitable', () => {
    const setup = arraySetup({
      perChannel: 4,
      box: { ...DATA.arrays.la8, ohms: 8 },
    });
    const result = Engine.plan(base({ array: setup }), DATA);
    expect(result.warnings.some((warning) => warning.text.includes('ceiling'))).toBe(true);
    expect(result.warnings.some((warning) => warning.text.includes('in parallel'))).toBe(true);
  });

  it('applies manual speaker moves, clamps them to the venue and recalculates delay', () => {
    const original = Engine.plan(base(), DATA).speakers.find((speaker) => speaker.id === 'L')!;
    const moved = Engine.plan(base({ speakerOverrides: { L: { x: 2.1, y: 3.4 } } }), DATA)
      .speakers.find((speaker) => speaker.id === 'L')!;
    expect([moved.x, moved.y]).toEqual([2.1, 3.4]);
    expect(moved.delayMs).not.toBe(original.delayMs);
    const clamped = Engine.plan(base({ speakerOverrides: { L: { x: 99, y: -5 } } }), DATA)
      .speakers.find((speaker) => speaker.id === 'L')!;
    expect([clamped.x, clamped.y]).toEqual([15, 0]);
  });

  it('returns repeatable effect timing and room mode estimates', () => {
    expect(Engine.tempo(120)).toEqual({ quarter: 500, eighth: 250, dotted: 375, preDelay: 31 });
    expect(Engine.roomModes(10, 20, 4, 20)).toHaveLength(3);
  });
});
