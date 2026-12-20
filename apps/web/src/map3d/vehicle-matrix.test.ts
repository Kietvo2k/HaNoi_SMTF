import { describe, expect, it } from 'vitest';
import { mercatorPerLocalMeter } from './mercator.ts';
import { ROAD_SURFACE_Z_M, VEHICLE_DIMS_M, writeVehicleInstance } from './vehicle-matrix.ts';

const U = mercatorPerLocalMeter(21.03);
const OUT = new Float32Array(16 * 2);

function run(eastM: number, northM: number, heading: number, cls: number, index = 0): number[] {
  OUT.fill(0);
  OUT[15] = 1;
  writeVehicleInstance(OUT, index, eastM, northM, heading, cls, U);
  return Array.from(OUT.slice(index * 16, index * 16 + 16));
}

/** Biến đổi một điểm của khối hộp đơn vị (−0,5..0,5) bởi ma trận cột; trả kết quả theo mét cục bộ. */
function transformM(m: number[], x: number, y: number, z: number): [number, number, number] {
  const sx = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!;
  const sy = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!;
  const sz = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
  return [sx / U, -sy / U, sz / U];
}

const mOf = (v: number): number => v / U;

describe('vị trí/hướng xe → ma trận instance', () => {
  it('kích thước theo loại xe: xe máy < ô tô < buýt, đều dương', () => {
    expect(VEHICLE_DIMS_M.length).toBe(3);
    expect(VEHICLE_DIMS_M[0]![0]).toBeCloseTo(1.9, 6);
    expect(VEHICLE_DIMS_M[1]![0]).toBeCloseTo(4.5, 6);
    expect(VEHICLE_DIMS_M[2]![0]).toBeCloseTo(12, 6);
    for (const d of VEHICLE_DIMS_M) for (const v of d) expect(v).toBeGreaterThan(0);
  });

  it('hướng đông: đầu xe ở vị trí ảnh chụp, thân kéo về sau, đáy sát mặt đường', () => {
    const cls = 1;
    const [len, wid, h] = VEHICLE_DIMS_M[cls]!;
    const m = run(100, 50, 0, cls);
    const centerEast = 100 - len / 2;
    expect(mOf(m[12]!)).toBeCloseTo(centerEast, 4);
    expect(-mOf(m[13]!)).toBeCloseTo(50, 4);
    expect(mOf(m[14]!)).toBeCloseTo(ROAD_SURFACE_Z_M + h / 2, 4);
    expect(m[15]).toBe(1);
    // Cột xoay/co giãn: trục dọc làn (x) = dài, ngang (y) = rộng, đứng (z) = cao.
    expect(mOf(m[0]!)).toBeCloseTo(len, 4);
    expect(mOf(m[5]!)).toBeCloseTo(wid, 4);
    expect(mOf(m[10]!)).toBeCloseTo(h, 4);
    expect(mOf(m[1]!)).toBeCloseTo(0, 4);
    expect(mOf(m[4]!)).toBeCloseTo(0, 4);
    // Mặt trước (nửa chiều dài theo +x) đúng tại toạ độ ảnh chụp: đông = 100 m, bắc = 50 m.
    const front = transformM(m, 0.5, 0, 0);
    expect(front[0]).toBeCloseTo(100, 4);
    expect(front[1]).toBeCloseTo(50, 4);
    const bottom = transformM(m, 0, 0, -0.5);
    expect(bottom[2]).toBeCloseTo(ROAD_SURFACE_Z_M, 4);
    for (const v of m) expect(Number.isFinite(v)).toBe(true);
  });

  it('hướng bắc (π/2): trục dài quay về bắc (y scene giảm), đầu xe vẫn tại vị trí ảnh chụp', () => {
    const cls = 2;
    const [len, wid, h] = VEHICLE_DIMS_M[cls]!;
    const m = run(20, 80, Math.PI / 2, cls);
    const centerNorth = 80 - len / 2;
    expect(mOf(m[12]!)).toBeCloseTo(20, 4);
    expect(-mOf(m[13]!)).toBeCloseTo(centerNorth, 4);
    expect(mOf(m[0]!)).toBeCloseTo(0, 4);
    expect(mOf(m[1]!)).toBeCloseTo(-len, 4);
    expect(mOf(m[4]!)).toBeCloseTo(wid, 4);
    expect(mOf(m[5]!)).toBeCloseTo(0, 4);
    expect(mOf(m[10]!)).toBeCloseTo(h, 4);
    const front = transformM(m, 0.5, 0, 0);
    expect(front[0]).toBeCloseTo(20, 4);
    expect(front[1]).toBeCloseTo(80, 4);
  });

  it('hướng chéo giữ nguyên độ dài các trục; loại lạ rơi về ô tô; ghi đúng ô theo chỉ số', () => {
    const m = run(10, 20, 1.1, 0, 1);
    const invU = 1 / U;
    const norm = (i: number): number => Math.hypot(m[i]!, m[i + 1]!, m[i + 2]!) * invU;
    expect(norm(0)).toBeCloseTo(VEHICLE_DIMS_M[0]![0], 4);
    expect(norm(4)).toBeCloseTo(VEHICLE_DIMS_M[0]![1], 4);
    expect(norm(8)).toBeCloseTo(VEHICLE_DIMS_M[0]![2], 4);
    expect(OUT.slice(0, 16).every((v) => v === 0 || v === 1)).toBe(true);
    expect(run(0, 0, 0, 99)).toEqual(run(0, 0, 0, 1));
  });
});
