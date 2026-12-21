import type { PolyIndex } from './spatial.ts';

// Trường khoảng cách (mét) từ mỗi ô tới vùng nước gần nhất, lượng tử hoá Uint8 (đơn vị `unit` m).
// Dùng cho tô màu bãi sông trong shader mặt đất, rải bụi cây ở bãi, và cho phép đặt trụ cầu trên lòng sông.
export interface DfSpec { x0: number; y0: number; x1: number; y1: number; cell: number; unit: number }
export interface DistanceField extends DfSpec { nx: number; ny: number; data: Uint8Array }

export function buildDistanceField(water: PolyIndex, spec: DfSpec): DistanceField {
  const nx = Math.max(1, Math.ceil((spec.x1 - spec.x0) / spec.cell));
  const ny = Math.max(1, Math.ceil((spec.y1 - spec.y0) / spec.cell));
  const d = new Float32Array(nx * ny);
  const BIG = 1e9;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      d[j * nx + i] = water.has(spec.x0 + (i + 0.5) * spec.cell, spec.y0 + (j + 0.5) * spec.cell) ? 0 : BIG;
    }
  }
  const diag = Math.SQRT2;
  const relax = (i: number, j: number, di: number, dj: number, w: number): void => {
    const a = i + di;
    const b = j + dj;
    if (a < 0 || b < 0 || a >= nx || b >= ny) return;
    const v = d[b * nx + a]! + w;
    if (v < d[j * nx + i]!) d[j * nx + i] = v;
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      relax(i, j, -1, 0, 1); relax(i, j, 0, -1, 1); relax(i, j, -1, -1, diag); relax(i, j, 1, -1, diag);
    }
  }
  for (let j = ny - 1; j >= 0; j--) {
    for (let i = nx - 1; i >= 0; i--) {
      relax(i, j, 1, 0, 1); relax(i, j, 0, 1, 1); relax(i, j, 1, 1, diag); relax(i, j, -1, 1, diag);
    }
  }
  const data = new Uint8Array(nx * ny);
  for (let k = 0; k < d.length; k++) data[k] = Math.min(255, Math.round((d[k]! * spec.cell) / spec.unit));
  return { ...spec, nx, ny, data };
}

/** Khoảng cách (m) tới nước tại (x, y) theo mét [Đông, Bắc]; ngoài vùng kẹp vào biên. */
export function sampleDistanceField(f: DistanceField, x: number, y: number): number {
  const i = Math.min(f.nx - 1, Math.max(0, Math.floor((x - f.x0) / f.cell)));
  const j = Math.min(f.ny - 1, Math.max(0, Math.floor((y - f.y0) / f.cell)));
  return f.data[j * f.nx + i]! * f.unit;
}
