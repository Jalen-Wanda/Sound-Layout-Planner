import { describe, expect, it } from 'vitest';
import { checkProcessing, cleanProcessing, defaultBands, defaultProcessing, outputsNeeded } from '../src/domain/processing';
import { MIXER_WIZARD_STEPS, cleanMixer } from '../src/domain/mixers';

const ctx = { hasSubs: true, needsDelay: false, mixerHasOutDelay: true };

describe('crossover and speaker management checks', () => {
  it('passes the suggested tuning for every band layout', () => {
    for (const mode of ['2way', '3way', '4way', 'bridgedsub'] as const) {
      const config = { ...defaultProcessing(), mode, io: '4x8', bands: defaultBands(mode, 95) };
      expect(checkProcessing(config, ctx).filter((w) => w.level !== 'info')).toEqual([]);
    }
  });

  it('flags a frequency hole between sub low-pass and top high-pass', () => {
    const config = defaultProcessing();
    config.bands[0]!.lpf.hz = 80;
    config.bands[1]!.hpf.hz = 110;
    const found = checkProcessing(config, ctx);
    expect(found.some((w) => w.level === 'bad' && w.text.includes('30 Hz gap'))).toBe(true);
  });

  it('flags mismatched slopes and types across a crossover point', () => {
    const config = defaultProcessing();
    config.bands[1]!.hpf.slope = 12;
    config.bands[1]!.hpf.type = 'Butterworth';
    expect(checkProcessing(config, ctx).some((w) => w.text.includes('Filter mismatch'))).toBe(true);
  });

  it('checks outputs, analog delay limits and amp DSP', () => {
    const four = { ...defaultProcessing(), mode: '4way' as const, bands: defaultBands('4way') };
    expect(outputsNeeded(four)).toBe(8);
    expect(checkProcessing(four, ctx).some((w) => w.text.includes('needs 8 processor outputs'))).toBe(true);
    const analog = { ...defaultProcessing(), type: 'analog' as const };
    expect(checkProcessing(analog, { ...ctx, needsDelay: true, mixerHasOutDelay: false }).some((w) => w.text.includes('cannot add delay'))).toBe(true);
    const builtIn = { ...defaultProcessing(), type: 'amp' as const };
    expect(checkProcessing(builtIn, ctx).some((w) => w.text.includes('no DSP'))).toBe(true);
  });

  it('warns when sub high-pass is below the cabinet recommendation', () => {
    const config = defaultProcessing();
    config.bands[0]!.hpf.hz = 20;
    expect(checkProcessing(config, { ...ctx, subHpfHz: 30 }).some((w) => w.text.includes('subsonic'))).toBe(true);
  });

  it('sanitises stored settings', () => {
    const cleaned = cleanProcessing({ mode: '3way', io: 'bogus', bands: [{ gainDb: 99, hpf: { hz: -4, slope: 7 } }] });
    expect(cleaned.bands).toHaveLength(3);
    expect(cleaned.io).toBe('2x4');
    expect(cleaned.bands[0]!.gainDb).toBe(15);
    expect(cleaned.bands[0]!.hpf.slope).toBe(24);
  });
});

describe('mixer wizard extra fields', () => {
  it('keeps console type, outputs and stagebox details', () => {
    const fields = MIXER_WIZARD_STEPS.flatMap((step) => step.fields).map((field) => field.key);
    expect(fields).toEqual(expect.arrayContaining(['consoleType', 'mainOutputs', 'outDante', 'stageboxChannels', 'stageboxRunM']));
    const mixer = cleanMixer({ name: 'X32-ish', consoleType: 'digital', mainOutputs: 'lcr', outAes3: true, stageboxChannels: 32, stageboxRunM: 50 })!;
    expect(mixer.mainOutputs).toBe('lcr');
    expect(mixer.outAes3).toBe(true);
    expect(mixer.stageboxChannels).toBe(32);
  });
});
