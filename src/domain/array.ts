import type { ArrayEquipment } from './types';

const DEG = 180 / Math.PI;
export const ARRAY_SPLAY_STEPS = [0, 1, 2, 3, 4, 5, 6, 8, 10] as const;
const DESIGN_FREQUENCY_HZ = 2_000;

export interface ArrayAimInput {
  n: number;
  box: ArrayEquipment;
  top: number;
  ear: number;
  near: number;
  far: number;
}

export interface ArrayBoxAim {
  no: number;
  splay: number | null;
  angle: number;
  z: number;
  hits: number;
}

export interface ArrayAnglesResult {
  boxes: ArrayBoxAim[];
  shortfall: number;
}

/** Approximate near-field transition distance for an array (metres). */
export const transition = (length: number, speedOfSound: number): number =>
  (length * length * DESIGN_FREQUENCY_HZ) / (2 * speedOfSound);

/** Estimate SPL from an array. This is an early planning estimate, not prediction software. */
export function level(
  box: ArrayEquipment,
  count: number,
  powerPerBox: number,
  distance: number,
  speedOfSound: number,
): number {
  const farField = (d: number) =>
    box.sens +
    10 * Math.log10(powerPerBox) +
    10 * Math.log10(count) +
    3 -
    20 * Math.log10(d);
  const transitionDistance = Math.max(1, transition(count * box.boxH, speedOfSound));
  return distance >= transitionDistance
    ? farField(distance)
    : farField(transitionDistance) +
        10 * Math.log10(transitionDistance / Math.max(1, distance));
}

/** Binary-search the farthest distance at which the requested level is reached. */
export function throwFor(
  box: ArrayEquipment,
  count: number,
  powerPerBox: number,
  neededLevel: number,
  speedOfSound: number,
): number {
  let low = 1;
  let high = 500;
  for (let i = 0; i < 60; i += 1) {
    const mid = (low + high) / 2;
    if (level(box, count, powerPerBox, mid, speedOfSound) >= neededLevel) low = mid;
    else high = mid;
  }
  return low;
}

/** Approximate splay angles, quantised to common pin positions. */
export function angles({ n, box, top, ear, near, far }: ArrayAimInput): ArrayAnglesResult {
  const boxCentreHeight = (index: number) => top - (index + 0.5) * box.boxH;
  const downAngle = (index: number, distance: number) =>
    Math.atan2(boxCentreHeight(index) - ear, distance) * DEG;
  const first = downAngle(0, far);
  const last = downAngle(n - 1, near);

  const walk = (factor: number): number[] => {
    const sequence = [first];
    for (let index = 0; index < n - 1; index += 1) {
      const slant =
        Math.abs(boxCentreHeight(index) - ear) /
        Math.max(0.02, Math.sin(Math.abs(sequence[index]) / DEG));
      sequence.push(
        sequence[index] + Math.min(box.maxSplay, factor / Math.min(far, Math.max(1, slant))),
      );
    }
    return sequence;
  };

  let low = 0;
  let high = 2_000;
  for (let i = 0; i < 60; i += 1) {
    const mid = (low + high) / 2;
    if (walk(mid)[n - 1] < last) low = mid;
    else high = mid;
  }

  const ideal = walk(high);
  const allowed = ARRAY_SPLAY_STEPS.filter((step) => step <= box.maxSplay);
  const aims = [Math.round(first * 10) / 10];
  const splays: number[] = [];
  for (let index = 1; index < n; index += 1) {
    const wanted = ideal[index] - aims[index - 1];
    const minimum = splays.length ? splays[splays.length - 1] : 0;
    const candidates = allowed.filter((step) => step >= minimum);
    const selected = candidates.reduce(
      (best, candidate) =>
        Math.abs(candidate - wanted) < Math.abs(best - wanted) ? candidate : best,
      candidates[candidates.length - 1],
    );
    splays.push(selected);
    aims.push(Math.round((aims[index - 1] + selected) * 10) / 10);
  }

  return {
    boxes: aims.map((angle, index) => ({
      no: index + 1,
      splay: index < n - 1 ? splays[index] : null,
      angle,
      z: boxCentreHeight(index),
      hits:
        angle > 0.1
          ? (boxCentreHeight(index) - ear) / Math.tan(angle / DEG)
          : Number.POSITIVE_INFINITY,
    })),
    shortfall: last - aims[n - 1],
  };
}
