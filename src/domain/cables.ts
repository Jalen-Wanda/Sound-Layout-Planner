import { Engine } from './engine';
import type { CableEntry, CableGauge, CableSummary, PlanInput } from './types';
import type { PlanResult } from './engine';

export const STOCK_LENGTHS: Record<string, number[]> = {
  'XLR (mic / line)': [1, 3, 5, 10, 15, 20, 30, 50],
  'Speakon speaker cable': [2, 5, 10, 15, 20, 30, 50],
  'Instrument jack lead': [3, 6],
  'Stereo lead to DI': [2, 3],
  'Power extension': [5, 10, 20, 30, 50],
  'Power lead to device': [2],
  'Shielded Cat5e (stagebox)': [30, 50, 75, 100],
  'Multicore snake': [15, 30, 50, 75],
};

const fitStockLength = (type: string, metres: number): number =>
  STOCK_LENGTHS[type]?.find((size) => size >= metres) ?? STOCK_LENGTHS[type]?.at(-1) ?? Math.ceil(metres);

export interface CablePlan {
  list: CableEntry[];
  summary: CableSummary[];
  kit: Record<string, number>;
  gauges: CableGauge[];
}

export function build(input: PlanInput, result: PlanResult): CablePlan {
  const { width } = input;
  const rack = { x: width * 0.2, y: 0 };
  const stageMid = { x: width / 2, y: -2 };
  const run = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) * 1.1 + 2;
  const list: CableEntry[] = [];
  const kit: Record<string, number> = {};
  const need = (item: string, count = 1): void => {
    if (count) kit[item] = (kit[item] || 0) + count;
  };
  const add = (type: string, metres: number, from: string, to: string): void => {
    const length = fitStockLength(type, metres);
    list.push({
      type,
      length,
      from,
      to: metres > length ? `${to} (join cables: run is longer than stock)` : to,
    });
  };

  const digital = input.mixer.stagebox;
  const patch = digital ? 'Stagebox' : 'Snake box';
  const desk = run(rack, result.mix);

  result.inputs.forEach((channel) => {
    const to = `${patch} ch ${channel.ch}`;
    const stageRun = run(stageMid, rack);
    if (channel.src === 'mic') {
      add('XLR (mic / line)', stageRun, channel.name, to);
      need(
        channel.key === 'kick' || channel.key === 'guitar'
          ? 'Short mic stand'
          : channel.key === 'snare' || channel.key === 'tom'
            ? 'Drum mic clip'
            : 'Boom mic stand',
      );
      need('Microphone');
    }
    if (channel.src === 'wireless') {
      add('XLR (mic / line)', 3, `${channel.name} receiver`, to);
      need('Wireless mic set');
      need('Spare battery pair', 2);
    }
    if (channel.src === 'di') {
      add('Instrument jack lead', 3, channel.name, 'DI box');
      add('XLR (mic / line)', stageRun, `DI box (${channel.name})`, to);
      need('DI box (mono)');
    }
    if (channel.src === 'stereo') {
      add('Stereo lead to DI', 2, channel.name, 'Stereo DI');
      const length = channel.key === 'laptop' ? desk : stageRun;
      (['L', 'R'] as const).forEach((side) =>
        add('XLR (mic / line)', length, `Stereo DI ${side} (${channel.name})`, to),
      );
      need('DI box (stereo)');
    }
  });

  if (digital) {
    add('Shielded Cat5e (stagebox)', desk, 'Mixer', 'Stagebox');
    add('Shielded Cat5e (stagebox)', desk, 'Mixer (spare)', 'Stagebox');
  } else {
    add('Multicore snake', desk, 'Mixer', 'Snake box');
  }

  const usesProcessor = !input.mixer.outDelay && result.needsDelay;
  if (usesProcessor) {
    need(`Speaker processor (${result.outputs}+ outputs)`);
    (['L', 'R'] as const).forEach((side) =>
      add('XLR (mic / line)', 1, `${patch} main ${side}`, `Processor in ${side}`),
    );
  }
  const output = usesProcessor ? 'Processor' : `${patch} output`;

  result.speakers.forEach((speaker) => {
    if (speaker.array) {
      const array = result.array;
      if (!array || !input.array) return;
      const up = run(rack, speaker) + array.top;
      for (let group = 0; group < array.groups; group += 1) {
        const first = group * array.perCh + 1;
        const last = Math.min(array.n, first + array.perCh - 1);
        if (array.box.active) {
          add('XLR (mic / line)', up, output, `${speaker.id} box ${first}`);
          add('Power extension', up, 'Power distro', `${speaker.id} box ${first}`);
        } else {
          add('Speakon speaker cable', up, 'Amp', `${speaker.id} box ${first}`);
          add('XLR (mic / line)', 1, output, `Amp input for ${speaker.id} box ${first}`);
        }
        for (let box = first + 1; box <= last; box += 1) {
          add('Speakon speaker cable', 2, `${speaker.id} box ${box - 1}`, `${speaker.id} box ${box}`);
        }
      }
      if (array.box.active) {
        for (let box = 2; box <= array.n; box += 1) {
          add('XLR (mic / line)', 1, `${speaker.id} box ${box - 1}`, `${speaker.id} box ${box}`);
          add('Power lead to device', 2, `${speaker.id} box ${box - 1}`, `${speaker.id} box ${box}`);
        }
        add('Power lead to device', 2, 'Extension', `${speaker.id} box 1`);
      }
      need('Array cabinet', array.n);
      need('Array flying frame');
      need('Rated hoist, truss or lift tower');
      need('Secondary safety (rated)');
      need('Inclinometer', speaker.id === 'L' ? 1 : 0);
      return;
    }

    const box = speaker.type === 'sub' ? input.sub : input.speaker;
    if (box.active) {
      add('XLR (mic / line)', run(rack, speaker), output, speaker.id);
      add('Power extension', run(rack, speaker), 'Power distro', speaker.id);
      add('Power lead to device', 2, 'Extension', speaker.id);
    } else {
      add('Speakon speaker cable', run(rack, speaker), 'Amp', speaker.id);
      add('XLR (mic / line)', 1, output, `Amp input for ${speaker.id}`);
    }
    if (speaker.type === 'main' || speaker.type === 'delay') {
      need('Speaker stand or pole');
      need('Sandbag', 2);
      need('Safety pin for stand');
    }
  });

  for (let monitor = 1; monitor <= result.monitorCabinets; monitor += 1) {
    const mixNumber = result.monitors > 0 ? ((monitor - 1) % result.monitors) + 1 : 0;
    if (mixNumber > 0) add('XLR (mic / line)', run(rack, stageMid) + monitor, `${patch} aux ${mixNumber}`, `Monitor ${monitor}`);
    add('Power extension', run(rack, stageMid), 'Power distro', `Monitor ${monitor}`);
    add('Power lead to device', 2, 'Extension', `Monitor ${monitor}`);
    need('Powered stage monitor');
  }
  for (let amp = 1; amp <= result.amps; amp += 1) {
    add('Power lead to device', 2, 'Power distro', `Amp ${amp}`);
  }
  add('Power lead to device', 2, 'Power distro', 'Mixer');
  add('Power extension', desk, 'Power distro', 'Mix position');
  need('Power distribution board with RCD');
  need('Cable ramp (1 m)', Math.ceil(width / 4));
  need('Gaffer tape roll', 2);
  need('Cable labels (both ends)', list.length * 2);

  const totals = new Map<string, CableSummary>();
  list.forEach((cable) => {
    const key = `${cable.type}|${cable.length}`;
    const current = totals.get(key) ?? {
      type: cable.type,
      length: cable.length,
      used: 0,
      spare: 0,
    };
    current.used += 1;
    totals.set(key, current);
  });
  const summary = [...totals.values()]
    .map((row) => ({
      ...row,
      spare: row.type === 'Multicore snake' ? 0 : Math.max(1, Math.ceil(row.used * 0.1)),
    }))
    .sort((a, b) => a.type.localeCompare(b.type) || a.length - b.length);

  const gauges: CableGauge[] = result.speakers
    .filter((speaker) => !speaker.array && !(speaker.type === 'sub' ? input.sub : input.speaker).active)
    .map((speaker) => {
      const box = speaker.type === 'sub' ? input.sub : input.speaker;
      return { id: speaker.id, ...Engine.pickCable(run(rack, speaker), box.ohms) };
    });

  if (result.array && input.array && !input.array.box.active) {
    result.speakers
      .filter((speaker) => speaker.array)
      .forEach((speaker) => {
        for (let group = 0; group < result.array!.groups; group += 1) {
          const boxes = Math.min(
            result.array!.perCh,
            result.array!.n - group * result.array!.perCh,
          );
          gauges.push({
            id: `${speaker.id} boxes ${group * result.array!.perCh + 1}–${group * result.array!.perCh + boxes}`,
            ...Engine.pickCable(
              run(rack, speaker) + result.array!.top,
              input.array!.box.ohms / boxes,
            ),
          });
        }
      });
  }

  return { list, summary, kit, gauges };
}
