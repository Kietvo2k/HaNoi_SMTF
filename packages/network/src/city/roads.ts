import type { Tags } from '../osm.ts';

const WIDTH_BY_CLASS: Readonly<Record<string, number>> = {
  motorway: 14, trunk: 12, primary: 11, secondary: 9, tertiary: 8, unclassified: 6, residential: 6,
  living_street: 5, service: 4, pedestrian: 5, footway: 2, path: 1.5, cycleway: 2.5, steps: 2, track: 3.5,
};

const pos = (v: string | undefined): number | null => {
  const n = Number.parseFloat((v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Độ rộng lòng đường (m): width, rồi lanes × 3,25, rồi bảng theo lớp highway (link × 0,7). */
export function roadWidth(tags: Tags): number {
  const hw = tags.highway ?? '';
  const link = hw.endsWith('_link');
  const cls = hw.replace(/_link$/, '');
  const w = pos(tags.width);
  if (w) return w;
  const lanes = pos(tags.lanes);
  const base = lanes ? Math.round(lanes * 3.25 * 100) / 100 : (WIDTH_BY_CLASS[cls] ?? 5);
  return link ? base * 0.7 : base;
}
