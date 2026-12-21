// Chia cây theo ô lưới để cắt theo khung nhìn và đổi mức chi tiết theo khoảng cách (thuần hàm, có test).
export interface TreeChunk {
  /** Mỗi cây 4 số [x, z, tỉ lệ, biến thể]. */
  pts: Float32Array;
  cx: number;
  cz: number;
  radius: number;
}

export function chunkTrees(pts: Float32Array, size: number): TreeChunk[] {
  const groups = new Map<string, number[]>();
  for (let i = 0; i < pts.length; i += 4) {
    const key = `${Math.floor(pts[i]! / size)},${Math.floor(pts[i + 1]! / size)}`;
    const g = groups.get(key);
    if (g) g.push(pts[i]!, pts[i + 1]!, pts[i + 2]!, pts[i + 3]!);
    else groups.set(key, [pts[i]!, pts[i + 1]!, pts[i + 2]!, pts[i + 3]!]);
  }
  const out: TreeChunk[] = [];
  for (const key of [...groups.keys()].sort()) {
    const g = Float32Array.from(groups.get(key)!);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < g.length; i += 4) {
      x0 = Math.min(x0, g[i]!); x1 = Math.max(x1, g[i]!);
      z0 = Math.min(z0, g[i + 1]!); z1 = Math.max(z1, g[i + 1]!);
    }
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    out.push({ pts: g, cx, cz, radius: Math.hypot(x1 - x0, z1 - z0) / 2 + 8 });
  }
  return out;
}

/** 'near' khi mép gần nhất của ô còn trong tầm `nearMax`; ngược lại 'far' (tán gộp một hình). */
export function lodFor(distToCentre: number, radius: number, nearMax: number): 'near' | 'far' {
  return distToCentre - radius < nearMax ? 'near' : 'far';
}
