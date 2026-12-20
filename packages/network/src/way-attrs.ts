import type { Tags } from './osm.ts';

const ONEWAY_YES = new Set(['yes', '1', 'true']);
const DEFAULT_LANES: Readonly<Record<string, number>> = { motorway: 2, trunk: 2, primary: 2, secondary: 2 };
const DEFAULT_SPEED: Readonly<Record<string, number>> = { motorway: 60, trunk: 50, primary: 40, secondary: 40, tertiary: 30 };

const baseClass = (tags: Tags): string => (tags.highway ?? '').replace(/_link$/, '');
const positiveInt = (value: string | undefined): number | null => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export function directions(tags: Tags): { forward: boolean; backward: boolean } {
  if (tags.oneway === '-1') return { forward: false, backward: true };
  if (ONEWAY_YES.has(tags.oneway ?? '') || tags.junction === 'roundabout') return { forward: true, backward: false };
  return { forward: true, backward: true };
}

export function lanesFor(tags: Tags, dir: 'forward' | 'backward'): number {
  const specific = positiveInt(tags[`lanes:${dir}`]);
  if (specific !== null) return specific;
  const total = positiveInt(tags.lanes);
  if (total !== null) {
    const d = directions(tags);
    return d.forward && d.backward ? Math.max(1, Math.ceil(total / 2)) : total;
  }
  return DEFAULT_LANES[baseClass(tags)] ?? 1;
}

export function speedKmh(tags: Tags): number {
  return positiveInt(tags.maxspeed) ?? DEFAULT_SPEED[baseClass(tags)] ?? 25;
}
