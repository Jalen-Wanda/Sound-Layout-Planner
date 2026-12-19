import { describe, expect, it } from 'vitest';
import { DATA } from '../src/domain/data';
import { Engine } from '../src/domain/engine';
import { build as buildCables } from '../src/domain/cables';
import { applyInventory, emptyInventory, normalizeInventory, pooledStock } from '../src/domain/inventory';
import type { PlanInput } from '../src/domain/types';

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

const selected = { speaker: 'p12', array: 'la8', sub: 's18', amp: 'medium', mixer: 'm16' };

describe('SoundPlan equipment inventory', () => {
  it('normalises quantities to non-negative whole numbers and drops unknown models', () => {
    const result = normalizeInventory({
      enabled: true,
      speakers: { p12: '3.8', unknown: 9 },
      monitors: -4,
    }, DATA, DATA.mixers);
    expect(result.enabled).toBe(true);
    expect(result.speakers.p12).toBe(3);
    expect(result.speakers.unknown).toBeUndefined();
    expect(result.monitors).toBe(0);
  });

  it('allocates a single main speaker at the centre and reports inventory shortage', () => {
    const input = base({ event: 'speech' });
    const recommended = Engine.plan(input, DATA);
    const inventory = emptyInventory(DATA, DATA.mixers);
    inventory.enabled = true;
    inventory.speakers.p12 = 1;
    inventory.mixers.m16 = 1;
    const applied = applyInventory(input, recommended, inventory, selected, DATA);
    expect(applied.result.speakers.filter((speaker) => speaker.type === 'main')).toHaveLength(1);
    expect(applied.result.speakers.find((speaker) => speaker.type === 'main')?.id).toBe('M');
    expect(applied.result.speakers.find((speaker) => speaker.type === 'main')?.x).toBe(7.5);
    expect(applied.result.inventory.warnings.some((warning) => warning.text.includes('top speaker position'))).toBe(true);
  });

  it('keeps balanced line-array hangs and limits the cabinet count to stock', () => {
    const input = base({ array: { box: DATA.arrays.la8, n: 8, top: 6, perChannel: 2 }, height: 8 });
    const recommended = Engine.plan(input, DATA);
    const inventory = emptyInventory(DATA, DATA.mixers);
    inventory.enabled = true;
    inventory.arrays.la8 = 10;
    inventory.speakers.p12 = 2;
    inventory.subs.s18 = 2;
    inventory.amps.medium = 4;
    inventory.mixers.m16 = 1;
    inventory.monitors = 4;
    const applied = applyInventory(input, recommended, inventory, selected, DATA);
    expect(applied.result.allocatedArrayBoxesPerSide).toBe(5);
    expect(applied.input.array?.n).toBe(5);
    expect(applied.result.speakers.filter((speaker) => speaker.array)).toHaveLength(2);
    expect(applied.result.array?.n).toBe(5);
  });

  it('falls back to a forward sub cluster when inventory cannot make a complete cardioid group', () => {
    const input = base({ cardioid: true, event: 'worship' });
    const recommended = Engine.plan(input, DATA);
    const inventory = emptyInventory(DATA, DATA.mixers);
    inventory.enabled = true;
    inventory.speakers.p12 = 2;
    inventory.subs.s18 = 2;
    inventory.amps.medium = 2;
    inventory.mixers.m16 = 1;
    inventory.monitors = 4;
    const applied = applyInventory(input, recommended, inventory, selected, DATA);
    expect(applied.result.subCount).toBe(2);
    expect(applied.result.cardioid).toBe(false);
    expect(applied.result.speakers.filter((speaker) => speaker.type === 'sub').every((speaker) => !speaker.invert)).toBe(true);
    expect(applied.result.warnings.some((warning) => warning.text.includes('not enough available subs'))).toBe(true);
  });


  it('limits physical monitor cabinets without changing monitor-mix aux requirements', () => {
    const input = base({ monitors: 4, monitorCabinets: 6 });
    const recommended = Engine.plan(input, DATA);
    const inventory = emptyInventory(DATA, DATA.mixers);
    inventory.enabled = true;
    inventory.speakers.p12 = 2;
    inventory.subs.s18 = recommended.subCount;
    inventory.amps.medium = recommended.amps;
    inventory.mixers.m16 = 1;
    inventory.monitors = 3;
    const applied = applyInventory(input, recommended, inventory, selected, DATA);

    expect(applied.result.monitors).toBe(4);
    expect(applied.result.monitorCabinets).toBe(3);
    expect(applied.result.inventory.metrics.find((metric) => metric.key === 'monitors')?.shortage).toBe(3);
    expect(applied.result.inventory.warnings.some((warning) => warning.text.includes('stage monitor cabinet'))).toBe(true);
    const cablePlan = buildCables(applied.input, applied.result);
    expect(cablePlan.list.filter((entry) => entry.type === 'XLR (mic / line)' && entry.to.startsWith('Monitor '))).toHaveLength(3);
  });

  it('does not apply stock limits when inventory mode is disabled', () => {
    const input = base({ event: 'speech' });
    const recommended = Engine.plan(input, DATA);
    const inventory = emptyInventory(DATA, DATA.mixers);
    const applied = applyInventory(input, recommended, inventory, selected, DATA);
    expect(applied.result.speakers).toHaveLength(recommended.speakers.length);
    expect(applied.result.inventory.enabled).toBe(false);
  });

  it('pools passive stock across sizes and never mixes it with powered stock', () => {
    expect(pooledStock({ p12: 2, p15: 2, a12: 5 }, DATA.speakers, 'p12')).toBe(4);
    expect(pooledStock({ p12: 2, p15: 2, a12: 5 }, DATA.speakers, 'a12')).toBe(5);
    const input = base({ speaker: DATA.speakers.p15 });
    const recommended = Engine.plan(input, DATA);
    const inventory = emptyInventory(DATA, DATA.mixers);
    inventory.enabled = true;
    inventory.speakers.p12 = 2;
    inventory.speakers.p15 = 2;
    const applied = applyInventory(input, recommended, inventory, { ...selected, speaker: 'p15' }, DATA);
    const metric = applied.result.inventory.metrics.find((item) => item.key === 'speakers')!;
    expect(metric.available).toBe(4);
    expect(metric.allocated).toBe(Math.min(4, metric.recommended));
  });
});
