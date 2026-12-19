import { describe, expect, it } from 'vitest';
import { DATA } from '../src/domain/data';
import { Engine } from '../src/domain/engine';
import { ampPowerAt, ampUnitsNeeded, channelsPerUnit, cleanAmp } from '../src/domain/amps';
import type { PlanInput } from '../src/domain/types';

const base = (overrides: Partial<PlanInput> = {}): PlanInput => ({
  width: 15, depth: 25, height: 4.5, temp: 22, audience: 200, outdoor: false, seated: false, cardioid: false,
  backline: 3, monitors: 4, event: 'band', surface: 'mixed',
  speaker: DATA.speakers.p12, sub: DATA.subs.s18, amp: DATA.amps.medium, mixer: DATA.mixers.m16, array: null,
  ...overrides,
});

describe('amplifier channels and routing', () => {
  it('treats existing amps as two-channel stereo units', () => {
    expect(channelsPerUnit(DATA.amps.medium!)).toBe(2);
    expect(ampPowerAt(DATA.amps.medium!, 8)).toBe(600);
    expect(ampPowerAt(DATA.amps.medium!, 4)).toBe(950);
  });

  it('halves outputs and doubles power into the load when a pair is bridged', () => {
    const bridged = { ...DATA.amps.medium!, mode: 'bridge' as const };
    expect(channelsPerUnit(bridged)).toBe(1);
    expect(ampPowerAt(bridged, 8)).toBe(1900);
  });

  it('supports four- and eight-channel amps with a mix of pair modes', () => {
    const quad = { ...DATA.amps.medium!, channels: 4, pairModes: ['stereo', 'bridge'] as Array<'stereo' | 'bridge'> };
    expect(channelsPerUnit(quad)).toBe(3);
    expect(ampUnitsNeeded(9, { ...DATA.amps.medium!, channels: 8 })).toBe(2);
  });

  it('uses a custom amplifier count and warns when it cannot cover the outputs', () => {
    const auto = Engine.plan(base(), DATA);
    const short = Engine.plan(base({ ampCount: 1 }), DATA);
    expect(short.amps).toBe(1);
    expect(auto.ampChannels).toBeGreaterThan(2);
    expect(short.warnings.some((w) => w.text.includes('speaker output'))).toBe(true);
    expect(Engine.plan(base({ ampCount: 10 }), DATA).amps).toBe(10);
  });

  it('sanitises custom amplifier data', () => {
    expect(cleanAmp({ name: '', w8: 100, w4: 200 })).toBeNull();
    const amp = cleanAmp({
      name: ' Rig amp ', channels: 4, w8: 1000, w4: 1600, w2: 2500, gain: 99,
      analogInputs: ['XLR', 'bogus'], dsp: { enabled: true, filters: ['HPF'], eqBands: 99, maxDelayMs: 50 },
    })!;
    expect(amp.name).toBe('Rig amp');
    expect(amp.gain).toBe(50);
    expect(amp.analogInputs).toEqual(['XLR']);
    expect(amp.dsp?.eqBands).toBe(31);
  });
});

describe('speaker loads and protection', () => {
  it('computes linked impedance and flags loads the amp cannot drive', async () => {
    const { linkedLoad, checkLoads, outputsForCabinets, cleanCabinet } = await import('../src/domain/speakers');
    expect(linkedLoad(8, 2)).toBe(4);
    const loud = checkLoads(DATA.amps.small!, [{ label: 'Subs', box: DATA.subs.s18!, perChannel: 4 }]);
    expect(loud.some((w) => w.level === 'bad' && w.text.includes('2 Ω'))).toBe(true);
    expect(outputsForCabinets(4, DATA.subs.s18!, 2)).toBe(2);
    const biamped = cleanCabinet({ name: 'Bi top', driveMode: 'bi', bands: [{ ohms: 8, rms: 400 }, { ohms: 8, rms: 80 }] })!.box;
    expect(outputsForCabinets(2, biamped, 1)).toBe(4);
    expect(biamped.bands?.map((b) => b.name)).toEqual(['LF', 'HF']);
  });

  it('warns about headroom and an unprotected tweeter box', async () => {
    const { checkLoads, cleanCabinet } = await import('../src/domain/speakers');
    const small = checkLoads(DATA.amps.medium!, [{ label: 'Tops', box: { ...DATA.speakers.p15!, watts: 520 }, perChannel: 1 }]);
    expect(small.some((w) => w.text.includes('headroom'))).toBe(true);
    const tweeter = cleanCabinet({ name: 'Bullet', category: 'tweeter', bands: [{ ohms: 8, rms: 100 }], hpfEnabled: false })!.box;
    const warnings = checkLoads(DATA.amps.medium!, [{ label: 'HF', box: tweeter, perChannel: 1 }]);
    expect(warnings.some((w) => w.level === 'bad' && w.text.includes('high-pass'))).toBe(true);
    expect(cleanCabinet({ name: '', bands: [] })).toBeNull();
  });

  it('plans fewer amp outputs when passive cabinets share channels', () => {
    const one = Engine.plan(base(), DATA);
    const linked = Engine.plan(base({ topsPerChannel: 2, subsPerChannel: 2 }), DATA);
    expect(linked.ampChannels).toBeLessThan(one.ampChannels);
  });
});
