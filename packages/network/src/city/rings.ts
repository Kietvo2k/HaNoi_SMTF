import type { Pt } from './geom.ts';

const key = (p: Pt): string => `${p[0]},${p[1]}`;

/** Ghép các đoạn (way) của relation multipolygon thành vòng kín; đoạn không khép được bị bỏ. */
export function assembleRings(ways: readonly (readonly Pt[])[]): Pt[][] {
  const rings: Pt[][] = [];
  const open: Pt[][] = [];
  for (const w of ways) {
    if (w.length < 2) continue;
    const pts = w.map((p) => [p[0], p[1]] as Pt);
    if (key(pts[0]!) === key(pts.at(-1)!)) {
      if (pts.length >= 4) rings.push(pts.slice(0, -1));
    } else open.push(pts);
  }
  const used = new Array<boolean>(open.length).fill(false);
  for (let s = 0; s < open.length; s++) {
    if (used[s]) continue;
    used[s] = true;
    const chain = [...open[s]!];
    for (let progress = true; progress && key(chain[0]!) !== key(chain.at(-1)!);) {
      progress = false;
      for (let i = 0; i < open.length; i++) {
        if (used[i]) continue;
        const w = open[i]!;
        const tail = key(chain.at(-1)!);
        if (key(w[0]!) === tail) chain.push(...w.slice(1));
        else if (key(w.at(-1)!) === tail) chain.push(...[...w].reverse().slice(1));
        else continue;
        used[i] = true;
        progress = true;
        break;
      }
    }
    if (key(chain[0]!) === key(chain.at(-1)!) && chain.length >= 4) rings.push(chain.slice(0, -1));
  }
  return rings;
}
