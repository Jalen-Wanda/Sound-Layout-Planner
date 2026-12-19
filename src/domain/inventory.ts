import { Engine } from './engine';
import { ampPowerAt, ampUnitsNeeded, channelsPerUnit } from './amps';
import { outputsForCabinets } from './speakers';
import type { PlanResult } from './engine';
import type { PlanInput, PlanWarning, SoundData, SpeakerPlacement } from './types';

export interface EquipmentInventory {
  enabled: boolean;
  speakers: Record<string, number>;
  arrays: Record<string, number>;
  subs: Record<string, number>;
  amps: Record<string, number>;
  mixers: Record<string, number>;
  monitors: number;
}

export interface InventorySelection {
  speaker: string;
  array: string;
  sub: string;
  amp: string;
  mixer: string;
}

export interface InventoryMetric {
  key: 'speakers' | 'arrays' | 'subs' | 'monitors' | 'amps' | 'mixers';
  label: string;
  model: string;
  recommended: number;
  available: number;
  allocated: number;
  shortage: number;
  surplus: number;
}

export interface InventoryAssessment {
  enabled: boolean;
  metrics: InventoryMetric[];
  warnings: PlanWarning[];
}

export interface InventoryAwarePlan extends PlanResult {
  inventory: InventoryAssessment;
  recommendations: {
    pointSpeakers: number;
    arrayBoxesPerSide: number;
    arrayBoxesTotal: number;
    subwoofers: number;
    monitorCabinets: number;
    amplifiers: number;
  };
  allocatedArrayBoxesPerSide: number;
}

const clampCount = (value: unknown): number => {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? Math.max(0, Math.min(500, Math.floor(numeric))) : 0;
};

function cleanGroup(raw: unknown, keys: string[]): Record<string, number> {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return Object.fromEntries(keys.map((key) => [key, clampCount(source[key])]));
}

export function emptyInventory(data: SoundData, mixers: Record<string, { name: string }>): EquipmentInventory {
  return {
    enabled: false,
    speakers: cleanGroup({}, Object.keys(data.speakers)),
    arrays: cleanGroup({}, Object.keys(data.arrays)),
    subs: cleanGroup({}, Object.keys(data.subs)),
    amps: cleanGroup({}, Object.keys(data.amps)),
    mixers: cleanGroup({}, Object.keys(mixers)),
    monitors: 0,
  };
}

export function normalizeInventory(
  raw: unknown,
  data: SoundData,
  mixers: Record<string, { name: string }>,
): EquipmentInventory {
  const source = raw && typeof raw === 'object' ? raw as Partial<EquipmentInventory> : {};
  return {
    enabled: source.enabled === true,
    speakers: cleanGroup(source.speakers, Object.keys(data.speakers)),
    arrays: cleanGroup(source.arrays, Object.keys(data.arrays)),
    subs: cleanGroup(source.subs, Object.keys(data.subs)),
    amps: cleanGroup(source.amps, Object.keys(data.amps)),
    mixers: cleanGroup(source.mixers, Object.keys(mixers)),
    monitors: clampCount(source.monitors),
  };
}

/**
 * Stock that can stand in for the selected model. Cabinets of the same drive
 * type (passive or powered) are interchangeable for planning, so two 12" and
 * two 15" passive tops count as four passive tops. The plan is still
 * calculated from the selected model's specifications.
 */
export function pooledStock(
  counts: Record<string, number>,
  models: Record<string, { active: boolean }>,
  selectedKey: string,
): number {
  const selected = models[selectedKey];
  if (!selected) return clampCount(counts[selectedKey]);
  return Object.entries(models).reduce(
    (total, [key, model]) => (model.active === selected.active ? total + clampCount(counts[key]) : total),
    0,
  );
}

function chooseTopPlacements(
  candidates: SpeakerPlacement[],
  available: number,
  venueWidth: number,
  speakerOverrides: PlanInput['speakerOverrides'],
): SpeakerPlacement[] {
  let remaining = clampCount(available);
  const selected: SpeakerPlacement[] = [];
  const mains = candidates.filter((speaker) => speaker.type === 'main');
  const delays = candidates.filter((speaker) => speaker.type === 'delay');
  const fills = candidates.filter((speaker) => speaker.type === 'fill');

  // Keep a stereo pair together. If only one cabinet is available, place it
  // on the centre line rather than pretending a left/right pair exists.
  if (mains.length >= 2 && remaining >= 2) {
    selected.push(...mains.slice(0, 2));
    remaining -= 2;
  } else if (mains.length >= 1 && remaining === 1) {
    const centre = mains[0]!;
    const baseX = venueWidth / 2;
    const baseY = centre.y;
    const override = speakerOverrides?.M;
    const x = override ? Math.max(0, Math.min(venueWidth, override.x)) : baseX;
    const y = override ? Math.max(0, Math.min(120, override.y)) : baseY;
    const dx = x - baseX;
    const dy = y - baseY;
    selected.push({
      ...centre,
      id: 'M',
      zone: 'Mono main',
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      aimX: Math.round(((centre.aimX ?? baseX) + dx) * 10) / 10,
      aimY: Math.round(((centre.aimY ?? baseY) + dy) * 10) / 10,
    });
    remaining -= 1;
  }

  // Delay rows are kept as balanced left/right pairs. Partial rows can create
  // an uneven image and are therefore left out of the physical allocation.
  const delayZones = [...new Set(delays.map((speaker) => speaker.zone))];
  for (const zone of delayZones) {
    const pair = delays.filter((speaker) => speaker.zone === zone);
    if (pair.length >= 2 && remaining >= 2) {
      selected.push(...pair.slice(0, 2));
      remaining -= 2;
    }
  }

  // A single front-fill cabinet is useful after the main and delay positions.
  if (remaining > 0 && fills.length > 0) selected.push(fills[0]!);
  return selected;
}

function rebuildZones(speakers: SpeakerPlacement[], speed: number) {
  const zones: PlanResult['zones'] = [];
  speakers.forEach((speaker) => {
    const delay = speaker.delayMs ?? 0;
    let zone = zones.find((item) => item.name === speaker.zone && Math.abs(item.delayMs - delay) < 0.3);
    if (!zone) {
      zone = {
        name: speaker.zone,
        delayMs: delay,
        metres: Math.round((delay / 1_000 * speed) * 100) / 100,
        invert: Boolean(speaker.invert),
        ids: [],
      };
      zones.push(zone);
    }
    zone.ids.push(speaker.id);
  });
  const outputs = zones.reduce(
    (total, zone) => total + (zone.name === 'Mains' || zone.name.startsWith('Delay') ? 2 : 1),
    0,
  );
  return { zones, outputs, needsDelay: zones.some((zone) => zone.delayMs > 0.3) };
}

function addMetric(
  key: InventoryMetric['key'],
  label: string,
  model: string,
  recommended: number,
  available: number,
  allocated: number,
  enabled: boolean,
): InventoryMetric {
  const shortage = enabled ? Math.max(0, recommended - allocated) : 0;
  const surplus = enabled ? Math.max(0, available - recommended) : 0;
  return { key, label, model, recommended, available, allocated, shortage, surplus };
}

/**
 * Re-runs the planning engine against the selected inventory where possible,
 * then limits the physical layout to equipment actually available. The original
 * plan is kept separately so the user can see the complete recommended system.
 */
export function applyInventory(
  input: PlanInput,
  recommendedPlan: PlanResult,
  inventory: EquipmentInventory,
  selection: InventorySelection,
  data: SoundData,
): { input: PlanInput; result: InventoryAwarePlan } {
  const selectedSpeaker = data.speakers[selection.speaker];
  const selectedArray = data.arrays[selection.array];
  const selectedSub = data.subs[selection.sub];
  const selectedAmp = data.amps[selection.amp];
  const selectedMixer = selection.mixer;

  const availableTops = pooledStock(inventory.speakers, data.speakers, selection.speaker);
  const availableArrayBoxes = pooledStock(inventory.arrays, data.arrays, selection.array);
  const availableSubs = pooledStock(inventory.subs, data.subs, selection.sub);
  const availableMonitors = clampCount(inventory.monitors);
  const availableAmps = clampCount(inventory.amps[selection.amp]);
  const availableMixers = clampCount(inventory.mixers[selectedMixer]);

  const requiredPointSpeakers = recommendedPlan.speakers.filter(
    (speaker) => speaker.type !== 'sub' && !speaker.array,
  ).length;
  const requiredArrayBoxesPerSide = input.array?.n ?? 0;
  const allocatedArrayBoxesPerSide = input.array
    ? Math.min(input.array.n, Math.floor(availableArrayBoxes / 2))
    : 0;
  const allocatedArrayBoxes = allocatedArrayBoxesPerSide * 2;
  const requiredSubs = recommendedPlan.subCount;
  const requiredMonitors = recommendedPlan.monitorCabinets;

  let workingInput: PlanInput = input;
  let workingPlan: PlanResult = recommendedPlan;
  if (inventory.enabled) {
    workingInput = {
      ...input,
      monitors: input.monitors,
      monitorCabinets: Math.min(recommendedPlan.monitorCabinets, availableMonitors),
      availableSubs,
      array: input.array && allocatedArrayBoxesPerSide > 0
        ? { ...input.array, n: allocatedArrayBoxesPerSide }
        : input.array,
    };
    workingPlan = Engine.plan(workingInput, data);
  }

  const standardTops = workingPlan.speakers.filter(
    (speaker) => speaker.type !== 'sub' && !speaker.array,
  );
  const allocatedStandardTops = inventory.enabled
    ? chooseTopPlacements(standardTops, availableTops, input.width, input.speakerOverrides)
    : standardTops;
  const allocatedArrays = workingPlan.speakers.filter(
    (speaker) => speaker.array && (!inventory.enabled || allocatedArrayBoxesPerSide > 0),
  );
  const allocatedSubs = workingPlan.speakers.filter((speaker) => speaker.type === 'sub');
  const physicalSpeakers = [...allocatedArrays, ...allocatedStandardTops, ...allocatedSubs];

  let result = {
    ...workingPlan,
    speakers: physicalSpeakers,
    subCount: allocatedSubs.length,
    monitors: input.monitors,
    monitorCabinets: inventory.enabled ? Math.min(recommendedPlan.monitorCabinets, availableMonitors) : recommendedPlan.monitorCabinets,
  } as PlanResult;

  if (inventory.enabled) {
    const speed = Engine.speedOfSound(input.temp);
    const timing = rebuildZones(physicalSpeakers, speed);
    const arrayForActual = input.array && allocatedArrayBoxesPerSide > 0
      ? { ...input.array, n: allocatedArrayBoxesPerSide }
      : null;
    const perChannel = arrayForActual
      ? (arrayForActual.box.active ? 1 : Math.max(1, arrayForActual.perChannel))
      : 1;
    const arrayGroupsPerSide = arrayForActual ? Math.ceil(arrayForActual.n / perChannel) : 0;
    const topCount = physicalSpeakers.filter((speaker) => !speaker.array && speaker.type !== 'sub').length;
    const subCount = physicalSpeakers.filter((speaker) => speaker.type === 'sub').length;
    const arrayAmpChannels = arrayForActual && !arrayForActual.box.active ? arrayGroupsPerSide * 2 : 0;
    const ampChannels = outputsForCabinets(topCount, input.speaker, input.topsPerChannel ?? 1)
      + outputsForCabinets(subCount, input.sub, input.subsPerChannel ?? 1) + arrayAmpChannels;
    const amps = ampUnitsNeeded(ampChannels, input.amp, input.ampCount ?? 0);
    const ampOutputShort = (input.ampCount ?? 0) > 0 && amps * channelsPerUnit(input.amp) < ampChannels;
    const ampWatts = (ohms: number) => ampPowerAt(input.amp, ohms);
    const arrayRated = arrayForActual
      ? (arrayForActual.box.active
        ? 2 * arrayForActual.n * arrayForActual.box.watts
        : 2 * arrayGroupsPerSide * ampWatts(arrayForActual.box.ohms / perChannel))
      : 0;
    const speakerRated = physicalSpeakers.reduce((total, speaker) => {
      if (speaker.array) return total;
      const box = speaker.type === 'sub' ? input.sub : input.speaker;
      return total + (box.active ? box.watts : ampWatts(box.ohms));
    }, 0);
    const drawW = Math.round((arrayRated + speakerRated) / 4 / 0.7 + 150);
    const circuits = Math.ceil(drawW / (230 * 16 * 0.8));
    const hasPassiveArray = Boolean(arrayForActual && !arrayForActual.box.active && physicalSpeakers.some((speaker) => speaker.array));
    const hasPassiveTop = physicalSpeakers.some((speaker) => !speaker.array && speaker.type !== 'sub' && !input.speaker.active);
    const hasPassiveSub = physicalSpeakers.some((speaker) => speaker.type === 'sub' && !input.sub.active);
    result = {
      ...result,
      zones: timing.zones,
      outputs: timing.outputs,
      needsDelay: timing.needsDelay,
      ampChannels,
      amps,
      rows: new Set(physicalSpeakers.filter((speaker) => speaker.type === 'delay').map((speaker) => speaker.zone)).size,
      power: { watts: drawW, circuits },
      limiters: {
        array: hasPassiveArray ? result.limiters.array : null,
        top: hasPassiveTop ? result.limiters.top : null,
        sub: hasPassiveSub ? result.limiters.sub : null,
      },
    };

    const warnings: PlanWarning[] = [...result.warnings];
    const addShortage = (message: string) => warnings.push({ level: 'bad', text: `Inventory shortage: ${message}` });
    if (requiredPointSpeakers > allocatedStandardTops.length) {
      addShortage(`${requiredPointSpeakers} top speaker position(s) are recommended, but only ${allocatedStandardTops.length} of the selected ${selectedSpeaker?.name ?? 'top speaker'} are allocated.`);
    }
    if (input.array && allocatedArrayBoxes < requiredArrayBoxesPerSide * 2) {
      addShortage(`${requiredArrayBoxesPerSide * 2} line-array boxes are recommended (${requiredArrayBoxesPerSide} per side), but ${allocatedArrayBoxes} are allocated. The 3D view shows the available balanced pair only.`);
    }
    if (requiredSubs > allocatedSubs.length) {
      addShortage(`${requiredSubs} ${selectedSub?.name ?? 'subwoofer'} cabinet(s) are recommended, but ${allocatedSubs.length} are allocated.`);
    }
    if (requiredMonitors > result.monitorCabinets) {
      addShortage(`${requiredMonitors} stage monitor cabinet(s) are planned (one per monitor mix by default), but inventory has ${result.monitorCabinets} allocated.`);
    }
    if (amps > availableAmps) {
      addShortage(`${amps} amplifier(s) are needed for the allocated passive system, but only ${availableAmps} ${selectedAmp?.name ?? 'amplifier'} unit(s) are listed.`);
    }
    if (ampOutputShort) {
      addShortage(`${amps} amplifier unit(s) give ${amps * channelsPerUnit(input.amp)} speaker output(s), but ${ampChannels} are needed.`);
    }
    if (availableMixers < 1) {
      addShortage(`no ${selectedMixer || 'selected'} mixing console is listed in inventory.`);
    }
    result = { ...result, warnings };
  }

  const metrics: InventoryMetric[] = [
    addMetric('speakers', 'Top speakers', selectedSpeaker?.name ?? selection.speaker, requiredPointSpeakers, availableTops, allocatedStandardTops.length, inventory.enabled),
    ...(input.array ? [addMetric('arrays', 'Line-array boxes', selectedArray?.name ?? selection.array, requiredArrayBoxesPerSide * 2, availableArrayBoxes, allocatedArrayBoxes, inventory.enabled)] : []),
    addMetric('subs', 'Subwoofers', selectedSub?.name ?? selection.sub, requiredSubs, availableSubs, allocatedSubs.length, inventory.enabled),
    addMetric('monitors', 'Stage monitor cabinets', 'Physical wedge cabinets', requiredMonitors, availableMonitors, result.monitorCabinets, inventory.enabled),
    addMetric('amps', 'Amplifiers', selectedAmp?.name ?? selection.amp, result.amps, availableAmps, Math.min(result.amps, availableAmps), inventory.enabled),
    addMetric('mixers', 'Mixing consoles', selectedMixer, 1, availableMixers, Math.min(1, availableMixers), inventory.enabled),
  ];

  const inventoryWarnings = inventory.enabled
    ? result.warnings.filter((warning) => warning.text.startsWith('Inventory shortage:'))
    : [];
  const recommendations = {
    pointSpeakers: requiredPointSpeakers,
    arrayBoxesPerSide: requiredArrayBoxesPerSide,
    arrayBoxesTotal: requiredArrayBoxesPerSide * 2,
    subwoofers: requiredSubs,
    monitorCabinets: requiredMonitors,
    amplifiers: recommendedPlan.amps,
  };
  const assessment: InventoryAssessment = {
    enabled: inventory.enabled,
    metrics,
    warnings: inventoryWarnings,
  };
  const sceneArrayBoxesPerSide = inventory.enabled
    ? allocatedArrayBoxesPerSide
    : (input.array?.n ?? 0);
  const sceneInput: PlanInput = {
    ...workingInput,
    array: sceneArrayBoxesPerSide > 0 && workingInput.array
      ? { ...workingInput.array, n: sceneArrayBoxesPerSide }
      : null,
  };

  return {
    input: sceneInput,
    result: {
      ...result,
      inventory: assessment,
      recommendations,
      allocatedArrayBoxesPerSide: inventory.enabled
        ? allocatedArrayBoxesPerSide
        : (input.array?.n ?? 0),
    },
  };
}
