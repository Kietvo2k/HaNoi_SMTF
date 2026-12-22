import { type LandmarksData } from '@smtf/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import landmarksJson from '../../../../data/hoan-kiem/landmarks.json';
import { buildLandmarksGroup, bridgeElevation } from './landmarks3d.ts';
import { mercatorPerLocalMeter } from './mercator.ts';
import { WATER_Z_M } from './water.ts';

const ORIGIN = [105.8455, 21.0235] as const;
const U = mercatorPerLocalMeter(ORIGIN[1]);

describe('cầu và công trình 3D khu Hồ Gươm', () => {
  it('tính cao độ vòm Cầu Thê Húc và dốc dẫn cầu Chương Dương chính xác', () => {
    const data = landmarksJson as unknown as LandmarksData;
    const theHuc = data.bridges.find((b) => b.name.includes('Thê Húc'))!;
    expect(bridgeElevation(theHuc, 0)).toBeCloseTo(0.35, 4);
    expect(bridgeElevation(theHuc, 0.5)).toBeCloseTo(1.85, 4);
    expect(bridgeElevation(theHuc, 1)).toBeCloseTo(0.35, 4);

    const cd = data.bridges.find((b) => b.name.includes('Chương Dương'))!;
    expect(bridgeElevation(cd, 0)).toBeCloseTo(0.08, 4);
    expect(bridgeElevation(cd, 1)).toBeCloseTo(4.5, 4);
  });

  it('dựng nhóm Three.js từ landmarks.json hợp lệ, không NaN và cao hơn mặt nước', () => {
    const data = landmarksJson as unknown as LandmarksData;
    const group = buildLandmarksGroup(data, ORIGIN, U);
    expect(group.children.length).toBeGreaterThanOrEqual(1);
    let maxZ = -Infinity;
    let totalVerts = 0;
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.geometry) return;
      const pos = mesh.geometry.getAttribute('position');
      expect(pos).toBeDefined();
      totalVerts += pos.count;
      for (let i = 0; i < pos.array.length; i++) expect(Number.isFinite(pos.array[i]!)).toBe(true);
      for (let i = 2; i < pos.array.length; i += 3) {
        const zM = pos.array[i]! / U;
        if (zM > maxZ) maxZ = zM;
      }
    });
    expect(totalVerts).toBeGreaterThan(200);
    expect(maxZ).toBeGreaterThan(WATER_Z_M + 4);
  });
});
