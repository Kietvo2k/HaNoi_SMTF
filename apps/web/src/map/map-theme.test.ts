import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAP_THEME } from './map-theme.ts';

const themeCss = readFileSync(new URL('../theme.css', import.meta.url), 'utf8');
const stylesCss = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

function cssVar(name: string): string {
  const match = themeCss.match(new RegExp(`${name}:\\s*([^;]+);`));
  return match?.[1]?.trim() ?? '';
}

describe('token bảng đồ 2D', () => {
  it('hằng màu trong map-theme.ts đồng bộ với biến --map-* trong theme.css', () => {
    const pairs: Array<[string, string]> = [
      ['--map-bg', MAP_THEME.background],
      ['--map-water', MAP_THEME.waterFill],
      ['--map-water-outline', MAP_THEME.waterOutline],
      ['--map-water-label', MAP_THEME.waterLabel],
      ['--map-park', MAP_THEME.parkFill],
      ['--map-park-outline', MAP_THEME.parkOutline],
      ['--map-road-casing', MAP_THEME.roadCasing],
      ['--map-road-main', MAP_THEME.roadMain],
      ['--map-road-minor', MAP_THEME.roadMinor],
      ['--map-bridge-casing', MAP_THEME.bridgeCasing],
      ['--map-bridge-foot', MAP_THEME.bridgeFoot],
      ['--map-bridge-other', MAP_THEME.bridgeOther],
      ['--map-pedestrian', MAP_THEME.pedestrian],
      ['--map-signal-dot', MAP_THEME.signalDot],
      ['--map-signal-dot-stroke', MAP_THEME.signalDotStroke],
      ['--map-label', MAP_THEME.label],
      ['--map-label-halo', MAP_THEME.labelHalo],
    ];
    for (const [name, value] of pairs) expect(cssVar(name), name).toBe(value);
  });

  it('styles.css không viết thẳng màu rgba(...)', () => {
    expect(stylesCss).not.toMatch(/rgba?\(/);
  });
});
