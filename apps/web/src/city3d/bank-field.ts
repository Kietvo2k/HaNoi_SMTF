import type { CityPoly } from './city-types.ts';

// Trường khoảng cách (m) từ ô trong nước tới bờ gần nhất (ô ngoài nước = 0), lượng tử Uint8 1 m.
// Dùng cho shader nước: mép bờ chuyển màu cát. Raster hoá đa giác theo hàng quét (even-odd) rồi lan khoảng cách 2 lượt.
export interface BankField { x0: number; y0: number; cell: number; nx: number; ny: number; data: Uint8Array }

export function buildBankField(water: readonly CityPoly[], box: { x0: number; y0: number; x1: number; y1: number }, cell = 8): BankField {
  const nx = Math.max(1, Math.ceil((box.x1 - box.x0) / cell) + 1);
  const ny = Math.max(1, Math.ceil((box.y1 - box.y0) / cell) + 1);
  const inside = new Uint8Array(nx * ny);
  const xs: number[] = [];
  for (let gy = 0; gy < ny; gy++) {
    const y = box.y0 + (gy + 0.5) * cell;
    for (const w of water) {
      xs.length = 0;
      for (const ring of w.p) {
        const n = ring.length / 2;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const ax = ring[j * 2]!, ay = ring[j * 2 + 1]!;
          const bx = ring[i * 2]!, by = ring[i * 2 + 1]!;
          if ((ay > y) === (by > y)) continue;
          xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
        }
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const g0 = Math.max(0, Math.ceil((xs[k]! - box.x0) / cell - 0.5));
        const g1 = Math.min(nx - 1, Math.floor((xs[k + 1]! - box.x0) / cell - 0.5));
        for (let gx = g0; gx <= g1; gx++) inside[gy * nx + gx] = 1;
      }
    }
  }
  const INF = 60000;
  const dist = new Uint16Array(nx * ny);
  for (let i = 0; i < dist.length; i++) dist[i] = inside[i] ? INF : 0;
  const relax = (i: number, j: number, w: number): void => {
    const v = dist[j]! + w;
    if (v < dist[i]!) dist[i] = v;
  };
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      if (dist[i] === 0) continue;
      if (x > 0) relax(i, i - 1, 10);
      if (y > 0) {
        relax(i, i - nx, 10);
        if (x > 0) relax(i, i - nx - 1, 14);
        if (x + 1 < nx) relax(i, i - nx + 1, 14);
      }
    }
  }
  for (let y = ny - 1; y >= 0; y--) {
    for (let x = nx - 1; x >= 0; x--) {
      const i = y * nx + x;
      if (dist[i] === 0) continue;
      if (x + 1 < nx) relax(i, i + 1, 10);
      if (y + 1 < ny) {
        relax(i, i + nx, 10);
        if (x + 1 < nx) relax(i, i + nx + 1, 14);
        if (x > 0) relax(i, i + nx - 1, 14);
      }
    }
  }
  const data = new Uint8Array(nx * ny);
  for (let i = 0; i < dist.length; i++) {
    if (!inside[i]) continue;
    data[i] = Math.min(255, Math.round(((dist[i]! / 10) * cell)));
  }
  return { x0: box.x0, y0: box.y0, cell, nx, ny, data };
}

export function sampleBankField(f: BankField, x: number, y: number): number {
  const gx = Math.floor((x - f.x0) / f.cell);
  const gy = Math.floor((y - f.y0) / f.cell);
  if (gx < 0 || gy < 0 || gx >= f.nx || gy >= f.ny) return 0;
  return f.data[gy * f.nx + gx]!;
}
