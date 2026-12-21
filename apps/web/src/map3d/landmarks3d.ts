import { lonLatToLocal, type BridgeLandmark, type IslandLandmark, type LandmarksData, type Origin } from '@smtf/shared';
import * as THREE from 'three';

type RGB = readonly [number, number, number];
const GRASS: RGB = [110 / 255, 168 / 255, 92 / 255];
const STONE: RGB = [219 / 255, 206 / 255, 178 / 255];
const DARK_ROOF: RGB = [145 / 255, 58 / 255, 42 / 255];
const THE_HUC_RED: RGB = [185 / 255, 28 / 255, 28 / 255];
const RAMP_ASPHALT: RGB = [47 / 255, 54 / 255, 64 / 255];
const CONCRETE: RGB = [188 / 255, 198 / 255, 210 / 255];
const TREE_LEAF: RGB = [56 / 255, 128 / 255, 64 / 255];
const TRUNK: RGB = [110 / 255, 76 / 255, 48 / 255];

export function bridgeElevation(br: BridgeLandmark, t: number): number {
  const c = Math.min(1, Math.max(0, t));
  const base = br.startZ + (br.endZ - br.startZ) * c;
  return base + (br.archHeightM ? br.archHeightM * Math.sin(Math.PI * c) : 0);
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function makeGeom(pos: number[], col: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const lin = new Float32Array(col.length);
  for (let i = 0; i < col.length; i++) lin[i] = srgbToLinear(col[i]!);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(lin, 3));
  g.computeVertexNormals();
  return g;
}

function pushBox(
  pos: number[], col: number[], u: number, cx: number, cy: number, z0: number,
  w: number, d: number, h: number, rgb: RGB,
): void {
  const hx = w / 2;
  const hy = d / 2;
  const z1 = z0 + h;
  const quad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], e: [number, number, number]) => {
    for (const p of [a, b, c, a, c, e]) {
      pos.push(p[0] * u, -p[1] * u, p[2] * u);
      col.push(rgb[0], rgb[1], rgb[2]);
    }
  };
  const A: [number, number, number] = [cx - hx, cy - hy, z0];
  const B: [number, number, number] = [cx + hx, cy - hy, z0];
  const C: [number, number, number] = [cx + hx, cy + hy, z0];
  const D: [number, number, number] = [cx - hx, cy + hy, z0];
  const E: [number, number, number] = [cx - hx, cy - hy, z1];
  const F: [number, number, number] = [cx + hx, cy - hy, z1];
  const G: [number, number, number] = [cx + hx, cy + hy, z1];
  const H: [number, number, number] = [cx - hx, cy + hy, z1];
  quad(E, F, G, H);
  quad(A, B, F, E);
  quad(B, C, G, F);
  quad(C, D, H, G);
  quad(D, A, E, H);
}

function addIslands(islands: readonly IslandLandmark[], origin: Origin, u: number, pos: number[], col: number[]): void {
  for (const isl of islands) {
    const pts = isl.ring.map(([lon, lat]) => {
      const [e, n] = lonLatToLocal(origin, lon, lat);
      return new THREE.Vector2(e, n);
    });
    const faces = THREE.ShapeUtils.triangulateShape(pts, []);
    for (const f of faces) {
      for (const idx of f) {
        const v = pts[idx];
        if (!v) continue;
        pos.push(v.x * u, -v.y * u, 0.14 * u);
        col.push(GRASS[0], GRASS[1], GRASS[2]);
      }
    }
    const [cx, cy] = lonLatToLocal(origin, isl.center[0], isl.center[1]);
    if (isl.towerName === 'Tháp Rùa') {
      pushBox(pos, col, u, cx, cy, 0.14, 11, 8, 1.4, STONE);
      pushBox(pos, col, u, cx, cy, 1.54, 8.2, 5.8, 3.2, STONE);
      pushBox(pos, col, u, cx, cy, 4.74, 8.8, 6.4, 0.45, DARK_ROOF);
      pushBox(pos, col, u, cx, cy, 5.19, 6.2, 4.4, 2.4, STONE);
      pushBox(pos, col, u, cx, cy, 7.59, 6.8, 5.0, 0.45, DARK_ROOF);
      pushBox(pos, col, u, cx, cy, 8.04, 3.8, 2.8, 1.7, STONE);
      pushBox(pos, col, u, cx, cy, 9.74, 4.4, 3.4, 0.6, DARK_ROOF);
    } else if (isl.towerName === 'Đền Ngọc Sơn') {
      pushBox(pos, col, u, cx, cy, 0.14, 16, 12, 0.8, STONE);
      pushBox(pos, col, u, cx, cy, 0.94, 12, 9, 3.4, STONE);
      pushBox(pos, col, u, cx, cy, 4.34, 13.4, 10.4, 1.1, DARK_ROOF);
      pushBox(pos, col, u, cx, cy, 5.44, 8.5, 6.5, 0.9, DARK_ROOF);
      const treeOffsets: ReadonlyArray<readonly [number, number]> = [[-13, -10], [13, -9], [-12, 11], [12, 10], [0, -14]];
      for (const [dx, dy] of treeOffsets) {
        pushBox(pos, col, u, cx + dx, cy + dy, 0.14, 0.7, 0.7, 2.4, TRUNK);
        pushBox(pos, col, u, cx + dx, cy + dy, 2.54, 4.4, 4.4, 3.6, TREE_LEAF);
      }
    }
  }
}

function subdivideBridge(br: BridgeLandmark, origin: Origin, minSteps: number): Array<{ x: number; y: number; z: number }> {
  const raw = br.coords.map(([lon, lat]) => lonLatToLocal(origin, lon, lat));
  const cum = [0];
  for (let i = 1; i < raw.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(raw[i]![0] - raw[i - 1]![0], raw[i]![1] - raw[i - 1]![1]));
  }
  const total = cum[cum.length - 1] || 1;
  const pts: Array<{ x: number; y: number; z: number }> = [];
  if (raw.length === 2 || br.archHeightM) {
    for (let k = 0; k <= minSteps; k++) {
      const t = k / minSteps;
      const target = t * total;
      let seg = 1;
      while (seg < cum.length - 1 && cum[seg]! < target) seg++;
      const segLen = cum[seg]! - cum[seg - 1]!;
      const f = segLen > 1e-9 ? (target - cum[seg - 1]!) / segLen : 0;
      const x = raw[seg - 1]![0] + (raw[seg]![0] - raw[seg - 1]![0]) * f;
      const y = raw[seg - 1]![1] + (raw[seg]![1] - raw[seg - 1]![1]) * f;
      pts.push({ x, y, z: bridgeElevation(br, t) });
    }
    return pts;
  }
  for (let i = 0; i < raw.length; i++) {
    pts.push({ x: raw[i]![0], y: raw[i]![1], z: bridgeElevation(br, cum[i]! / total) });
  }
  return pts;
}

function extrudeDeck(
  pts: Array<{ x: number; y: number; z: number }>, halfW: number, thick: number, railH: number,
  topRgb: RGB, sideRgb: RGB, railRgb: RGB, u: number, pos: number[], col: number[], addPiers: boolean,
): void {
  const norms: Array<[number, number]> = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    norms.push([-dy / l, dx / l]);
  }
  const emitQuad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], rgb: RGB) => {
    for (const p of [a, b, c, a, c, d]) {
      pos.push(p[0] * u, -p[1] * u, p[2] * u);
      col.push(rgb[0], rgb[1], rgb[2]);
    }
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const A = pts[i]!;
    const B = pts[i + 1]!;
    const na = norms[i]!;
    const nb = norms[i + 1]!;
    const botA = Math.max(0.02, A.z - thick);
    const botB = Math.max(0.02, B.z - thick);
    const aL: [number, number, number] = [A.x + na[0] * halfW, A.y + na[1] * halfW, A.z];
    const aR: [number, number, number] = [A.x - na[0] * halfW, A.y - na[1] * halfW, A.z];
    const bL: [number, number, number] = [B.x + nb[0] * halfW, B.y + nb[1] * halfW, B.z];
    const bR: [number, number, number] = [B.x - nb[0] * halfW, B.y - nb[1] * halfW, B.z];
    emitQuad(aL, aR, bR, bL, topRgb);
    emitQuad(aL, bL, [bL[0], bL[1], botB], [aL[0], aL[1], botA], sideRgb);
    emitQuad(aR, [aR[0], aR[1], botA], [bR[0], bR[1], botB], bR, sideRgb);
    emitQuad([aL[0], aL[1], A.z + railH], aL, bL, [bL[0], bL[1], B.z + railH], railRgb);
    emitQuad(aR, [aR[0], aR[1], A.z + railH], [bR[0], bR[1], B.z + railH], bR, railRgb);
    if (addPiers && i % 2 === 1 && botA > 1.0) {
      pushBox(pos, col, u, A.x, A.y, 0.02, 1.5, 1.5, botA, sideRgb);
    }
  }
}

/** Dựng đảo Hồ Gươm (Đảo Ngọc, Tháp Rùa), Cầu Thê Húc và nhánh cầu Trần Quang Khải – Chương Dương. */
export function buildLandmarksGroup(landmarks: LandmarksData, origin: Origin, u: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'hoan-kiem-landmarks-3d';
  const pos: number[] = [];
  const col: number[] = [];

  addIslands(landmarks.islands, origin, u, pos, col);
  for (const br of landmarks.bridges) {
    const isFoot = br.kind === 'footbridge';
    const pts = subdivideBridge(br, origin, isFoot ? 12 : 8);
    const halfW = isFoot ? 1.7 : (br.lanes * 3.2) / 2 + 0.5;
    extrudeDeck(
      pts, halfW, isFoot ? 0.35 : 0.95, isFoot ? 0.85 : 0.75,
      isFoot ? THE_HUC_RED : RAMP_ASPHALT,
      isFoot ? THE_HUC_RED : CONCRETE,
      isFoot ? THE_HUC_RED : CONCRETE,
      u, pos, col, !isFoot,
    );
  }

  const mesh = new THREE.Mesh(
    makeGeom(pos, col),
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  mesh.frustumCulled = false;
  group.add(mesh);
  return group;
}
