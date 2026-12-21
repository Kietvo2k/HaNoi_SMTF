import earcut from 'earcut';
import { MeshBuilder } from './mesh-builder.ts';

/** Tam giác hoá đa giác phẳng (vòng ngoài + lỗ; toạ độ mét [x, Bắc]) đặt ở độ cao y; hướng pháp tuyến +Y. */
export function addFlatPolygon(mb: MeshBuilder, rings: readonly number[][], y: number): void {
  const flat: number[] = [];
  const holes: number[] = [];
  for (let r = 0; r < rings.length; r++) {
    if (r > 0) holes.push(flat.length / 2);
    const ring = rings[r]!;
    for (let k = 0; k < ring.length; k += 2) flat.push(ring[k]!, ring[k + 1]!);
  }
  const tris = earcut(flat, holes, 2);
  if (tris.length === 0) return;
  const base = mb.vertexCount;
  for (let k = 0; k < flat.length; k += 2) mb.vertex(flat[k]!, y, -flat[k + 1]!, 0, 1, 0);
  // earcut trả tam giác theo thứ tự đã kiểm bằng test (mặt trên quay ra +Y sau khi đổi Bắc thành −z).
  for (let k = 0; k < tris.length; k += 3) mb.tri(base + tris[k]!, base + tris[k + 1]!, base + tris[k + 2]!);
}
