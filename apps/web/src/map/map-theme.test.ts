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
      ['--map-park', MAP_THEME.parkFill],
      ['--map-park-outline', MAP_THEME.parkOutline],
      ['--map-road-primary', MAP_THEME.roadPrimary],
      ['--map-road-secondary', MAP_THEME.roadSecondary],
      ['--map-road-tertiary', MAP_THEME.roadTertiary],
      ['--map-road-default', MAP_THEME.roadDefault],
      ['--map-bridge-casing', MAP_THEME.bridgeCasing],
      ['--map-bridge-foot', MAP_THEME.bridgeFoot],
      ['--map-bridge-other', MAP_THEME.bridgeOther],
      ['--map-pedestrian', MAP_THEME.pedestrian],
      ['--map-signal-dot', MAP_THEME.signalDot],
      ['--map-signal-dot-stroke', MAP_THEME.signalDotStroke],
    ];
    for (const [name, value] of pairs) expect(cssVar(name), name).toBe(value);
  });

  it('styles.css không viết thẳng màu rgba(...)', () => {
    expect(stylesCss).not.toMatch(/rgba?\(/);
  });
});
