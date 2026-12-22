import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeBridgeElevation } from './bridges.ts';
import type { CityRoad } from './city-types.ts';
import { buildDeckGrid, deckHeightAt, makeDeckSampler } from './deck-height.ts';
import { makeFrame } from '../sim/frames.ts';
import { ROAD_Y, Vehicles3D } from './vehicles3d.ts';

const road = (i: number, k: string, b: 0 | 1, p: number[], w = 8): CityRoad => ({ i, k, w, p, b, l: 0 });

describe('cao độ mặt cầu cho xe bám cầu', () => {
  const roads = [
    road(1, 'primary', 0, [-100, 0, 0, 0]),
    road(2, 'primary', 1, [0, 0, 300, 0]),
    road(3, 'primary', 0, [300, 0, 400, 0]),
    road(4, 'footway', 1, [0, 100, 300, 100], 2),
  ];
  const elev = makeBridgeElevation(roads);
  const grid = buildDeckGrid(roads, elev, { x0: -50, y0: -50, x1: 350, y1: 150 }, 4);

  it('trên mặt cầu bằng cao độ cầu, ngoài cầu bằng 0', () => {
    expect(deckHeightAt(grid, 150, 0)).toBeCloseTo(elev(roads[1]!, 150, 0), 0);
    expect(deckHeightAt(grid, 150, 0)).toBeGreaterThan(3);
    expect(deckHeightAt(grid, 150, 30)).toBe(0);
    expect(deckHeightAt(grid, -40, 0)).toBe(0);
  });
  it('liên tục dọc dốc dẫn (độ dốc không quá 0,2 giữa hai ô kề nhau, không có bước nhảy)', () => {
    let prev = deckHeightAt(grid, 0, 0);
    for (let x = 4; x <= 300; x += 4) {
      const h = deckHeightAt(grid, x, 0);
      expect(Math.abs(h - prev)).toBeLessThan(0.8);
      prev = h;
    }
  });
  it('cầu đi bộ (xe không chạy) không đóng góp', () => {
    expect(deckHeightAt(grid, 150, 100)).toBe(0);
  });
  it('ngoài vùng lưới hoặc không có lưới thì 0', () => {
    expect(deckHeightAt(grid, 9999, 9999)).toBe(0);
    expect(deckHeightAt(null, 1, 1)).toBe(0);
  });
});

describe('cao độ cầu từ dữ liệu thật (nối vào chỗ đặt xe)', () => {
  // Đọc dữ liệu thành phố như worker để kiểm đúng đường cầu Chương Dương/Long Biên.
  const readJson = <T,>(rel: string): T => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')) as T;
  const roads = readJson<CityRoad[]>('../../../../data/hoan-kiem/city/roads.json');
  const meta = readJson<{ boundsM: [number, number, number, number] }>('../../../../data/hoan-kiem/city/meta.json');
  const elev = makeBridgeElevation(roads);
  const sample = makeDeckSampler(roads, { x0: meta.boundsM[0], y0: meta.boundsM[1], x1: meta.boundsM[2], y1: meta.boundsM[3] });
  const at = (wayId: number, t: number): [number, number] => {
    const r = roads.find((x) => x.i === wayId)!;
    const p = r.p;
    let total = 0;
    for (let k = 2; k < p.length; k += 2) total += Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
    let acc = 0;
    const target = total * t;
    for (let k = 0; k + 1 < p.length; k += 2) {
      const l = Math.hypot(p[k + 2]! - p[k]!, p[k + 3]! - p[k + 1]!);
      if (acc + l >= target) {
        const f = (target - acc) / l;
        return [p[k]! + (p[k + 2]! - p[k]!) * f, p[k + 1]! + (p[k + 3]! - p[k + 1]!) * f];
      }
      acc += l;
    }
    return [p.at(-2)!, p.at(-1)!];
  };

  it('xe giữa nhịp nước cầu Chương Dương bám đúng cao độ bản mặt (9 m)', () => {
    const r = roads.find((x) => x.i === 9656730)!;
    const [x, n] = at(9656730, 0.5);
    expect(sample(x, n)).toBeGreaterThan(2.5);
    expect(Math.abs(sample(x, n) - elev(r, x, n))).toBeLessThan(0.5);
  });
  it('xe giữa nhịp nước cầu Long Biên bám đúng cao độ bản mặt, ngoài cầu bằng mặt đường 0', () => {
    const r = roads.find((x) => x.i === 163049860)!;
    const [x, n] = at(163049860, 0.6);
    expect(sample(x, n)).toBeGreaterThan(2.5);
    expect(Math.abs(sample(x, n) - elev(r, x, n))).toBeLessThan(1.0);
    expect(sample(714, 590)).toBe(0);
  });

  it('chỗ đặt xe dùng đúng cao độ bản mặt: z (cao độ) của xe trên cầu = mặt cầu + lớp mặt đường, ngoài cầu = mặt đường', () => {
    const yAt = (x: number, north: number, heightAt: (x: number, n: number) => number): number => {
      const v = new Vehicles3D(0);
      const buf = new Float32Array([7, x, north, 0, 1, 10]);
      const frame = makeFrame(0, 1, buf, 0);
      v.update({ prev: null, curr: frame }, { ambulances: new Set(), scale: 1, heightAt, show: true, now: 0 });
      let y = Number.NaN;
      v.group.traverse((o) => {
        const m = o as { count?: number; instanceMatrix?: { array: Float32Array } };
        if (m.count && m.count > 0 && m.instanceMatrix) y = m.instanceMatrix.array[13]!;
      });
      v.dispose();
      return y;
    };
    const [bx, bn] = at(9656730, 0.5);
    const onBridge = yAt(bx, bn, sample);
    expect(onBridge).toBeGreaterThan(2.5 + ROAD_Y);
    expect(Math.abs(onBridge - sample(bx, bn) - ROAD_Y)).toBeLessThan(0.01);
    expect(yAt(714, 590, sample)).toBeCloseTo(ROAD_Y, 5);
  });
});
