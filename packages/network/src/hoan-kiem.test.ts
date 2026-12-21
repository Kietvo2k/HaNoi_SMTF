import type { Rules } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import basemapJson from '../../../data/hoan-kiem/basemap.json' with { type: 'json' };
import landmarksJson from '../../../data/hoan-kiem/landmarks.json' with { type: 'json' };
import networkJson from '../../../data/hoan-kiem/network.json' with { type: 'json' };
import rulesJson from '../../../data/hoan-kiem/rules.json' with { type: 'json' };
import { loadBasemap, loadLandmarks, loadNetwork } from './load.ts';
import { validateNetwork } from './validate.ts';

const network = loadNetwork(networkJson as unknown);
const basemap = loadBasemap(basemapJson as unknown);
const landmarks = loadLandmarks(landmarksJson as unknown);
const rules = rulesJson as Rules;

describe('mạng đường Hồ Gươm', () => {
  it('hợp lệ theo mọi kiểm tra', () => {
    expect(validateNetwork(network, rules)).toEqual([]);
  });

  it('đủ lớn và có các phố chính quanh hồ', () => {
    const names = new Set(network.edges.map((e) => e.name.normalize('NFC')));
    for (const s of ['Phố Tràng Tiền', 'Phố Đinh Tiên Hoàng', 'Phố Lê Thái Tổ', 'Phố Hàng Khay']) expect(names).toContain(s);
    expect(network.nodes.filter((n) => !n.boundary).length).toBeGreaterThanOrEqual(60);
    expect(network.nodes.filter((n) => n.signal).length).toBeGreaterThanOrEqual(8);
    expect(network.nodes.some((n) => n.boundary)).toBe(true);
  });

  it('nền có Hồ Hoàn Kiếm với 2 lỗ đảo và dữ liệu cầu/đảo đầy đủ', () => {
    const lake = basemap.features.find((f) => f.properties.name.includes('Hoàn Kiếm'));
    expect(lake).toBeDefined();
    expect(lake!.geometry.coordinates).toHaveLength(3);
    expect(landmarks.islands.map((i) => i.name)).toEqual(['Đảo Ngọc', 'Đảo Rùa']);
    expect(landmarks.bridges.map((b) => b.name)).toEqual([
      'Cầu Thê Húc',
      'Hướng đi Trần Quang Khải',
      'Hướng đi cầu Chương Dương',
    ]);
  });

  it('hình dạng mạng không đổi ngoài ý muốn (golden)', () => {
    const summary = {
      nodes: network.nodes.length,
      boundary: network.nodes.filter((n) => n.boundary).length,
      signals: network.nodes.filter((n) => n.signal).length,
      edges: network.edges.length,
      movements: network.movements.length,
      phases: network.phases.length,
      lengthKm: Math.round(network.edges.reduce((s, e) => s + e.lengthM, 0) / 100) / 10,
    };
    expect(summary).toMatchSnapshot();
  });
});
