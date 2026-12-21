import {
  BufferAttribute, Color, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial, Object3D,
  type BufferGeometry, type Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rand01 } from './rand.ts';
import { patchEdgeFog } from './shaders.ts';
import { chunkTrees, lodFor, type TreeChunk } from './tree-chunks.ts';

// Cây lá rộng Hà Nội (sấu, xà cừ, bàng, phượng): tán tròn nhiều khối, thân và cành rõ; 3 biến thể + bụi.
// Mỗi ô lưới có bản "gần" (4 InstancedMesh: 3 cây + bụi) và bản "xa" (một tán+gốc gộp: 1 draw call).
const GREENS = ['#4f7a3a', '#5d8a41', '#3f6b34', '#6a9446', '#7aa04b', '#557f3d'];
const BUSH = ['#6f7d3e', '#7d8545', '#8a8a4d', '#5f7339'];
// Màu đỉnh thân bù cho màu instance xanh lá (instanceColor nhân cả cây): thân ra nâu xám ấm, không bị xanh hoá.
const WOOD: [number, number, number] = [1.35, 0.42, 0.78];

function paint(g: BufferGeometry, r: number, gr: number, b: number): BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g;
  o.deleteAttribute('uv');
  const n = o.attributes.position!.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gr; c[i * 3 + 2] = b; }
  o.setAttribute('color', new BufferAttribute(c, 3));
  return o;
}

const leaf = (r: number, gr: number, b: number): BufferGeometry => paint(new IcosahedronGeometry(1, 1), r, gr, b);

function lobe(x: number, y: number, z: number, rx: number, ry: number, rz: number, detail: 0 | 1 = 1): BufferGeometry {
  const g = new IcosahedronGeometry(1, detail);
  g.scale(rx, ry, rz);
  g.translate(x, y, z);
  return g;
}

function branch(x: number, y: number, z: number, tilt: number, len: number, detail = 5): BufferGeometry {
  const g = new CylinderGeometry(0.07, 0.13, len, detail);
  g.translate(0, len / 2, 0);
  g.rotateZ(tilt);
  g.translate(x, y, z);
  return g;
}

function trunk(h: number, r0: number, r1: number, detail = 6): BufferGeometry {
  const g = new CylinderGeometry(r0, r1, h, detail);
  g.translate(0, h / 2, 0);
  return g;
}

function makeTree(parts: BufferGeometry[], wood: BufferGeometry[]): BufferGeometry {
  return mergeGeometries([
    ...wood.map((g) => paint(g, WOOD[0], WOOD[1], WOOD[2])),
    ...parts.map((g) => paint(g, 1, 1, 1)),
  ])!;
}

/** 3 biến thể cây lá rộng (cao gốc 7,8–9,2 m, tán rộng 5,2–5,6 m) + bụi thấp; bản xa là một tán gộp. */
export function treeGeometries(): { near: BufferGeometry[]; far: BufferGeometry } {
  // 0 — sấu: thân thẳng, tán thuôn tròn nhiều khối.
  const v0 = makeTree([
    leaf(1, 1, 1).scale(2.3, 2.2, 2.3).translate(0, 5.6, 0),
    leaf(1, 1, 1).scale(1.6, 1.5, 1.6).translate(-1.0, 5.3, -0.3),
    leaf(1, 1, 1).scale(1.5, 1.4, 1.5).translate(1.0, 5.1, 0.4),
    leaf(1, 1, 1).scale(1.4, 1.2, 1.4).translate(0.1, 6.7, -0.1),
  ], [
    trunk(3.6, 0.18, 0.28),
    branch(0.05, 3.2, 0, 0.55, 1.9),
    branch(-0.05, 3.3, 0.05, -0.5, 1.8),
  ]);
  // 1 — bàng/xà cừ: tán xoè rộng, thấp hơn.
  const v1 = makeTree([
    leaf(1, 1, 1).scale(2.4, 1.9, 2.4).translate(0, 5.5, 0),
    leaf(1, 1, 1).scale(1.35, 1.25, 1.35).translate(1.3, 5.0, 0.3),
    leaf(1, 1, 1).scale(1.35, 1.25, 1.35).translate(-1.3, 5.1, -0.3),
    leaf(1, 1, 1).scale(1.25, 1.15, 1.25).translate(0, 6.5, 0),
  ], [
    trunk(3.1, 0.22, 0.34),
    branch(0.08, 2.8, 0, 0.7, 1.8),
    branch(-0.08, 2.9, 0.05, -0.65, 1.7),
  ]);
  // 2 — phượng: tán lệch nhiều khối, thân vươn cao.
  const v2 = makeTree([
    leaf(1, 1, 1).scale(2.0, 1.9, 2.0).translate(0, 5.6, 0),
    leaf(1, 1, 1).scale(1.35, 1.3, 1.35).translate(1.2, 5.3, 0.3),
    leaf(1, 1, 1).scale(1.4, 1.35, 1.4).translate(-1.15, 5.5, -0.3),
    leaf(1, 1, 1).scale(1.3, 1.2, 1.3).translate(0.2, 6.9, 0.2),
    leaf(1, 1, 1).scale(1.1, 1.1, 1.1).translate(-0.2, 4.9, 1.0),
  ], [
    trunk(3.8, 0.17, 0.27),
    branch(0.04, 3.4, 0, 0.6, 1.9),
    branch(-0.04, 3.5, 0, -0.55, 1.8),
  ]);
  const bush = mergeGeometries([
    lobe(0, 0.75, 0, 1.1, 0.85, 1.1, 1),
    lobe(0.75, 0.55, 0.2, 0.75, 0.6, 0.75, 0),
    lobe(-0.7, 0.5, -0.25, 0.7, 0.55, 0.7, 0),
  ].map((g) => paint(g, 1, 1, 1)))!;
  const far = mergeGeometries([
    paint(trunk(3.4, 0.2, 0.3, 5), WOOD[0], WOOD[1], WOOD[2]),
    paint(lobe(0, 5.5, 0, 2.3, 2.1, 2.3, 0), 1, 1, 1),
    paint(lobe(1.0, 5.1, 0.3, 1.4, 1.3, 1.4, 0), 1, 1, 1),
    paint(lobe(-1.0, 5.2, -0.3, 1.4, 1.3, 1.4, 0), 1, 1, 1),
    paint(lobe(0, 6.6, 0, 1.3, 1.2, 1.3, 0), 1, 1, 1),
  ])!;
  return { near: [v0, v1, v2, bush], far };
}

interface ChunkMeshes { chunk: TreeChunk; near: Group; far: InstancedMesh }

export class TreeLayer {
  readonly group = new Group();
  private readonly chunks: ChunkMeshes[] = [];
  private readonly geos = treeGeometries();
  private readonly mat = new MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
  private readonly nearMax: number;

  constructor(pts: Float32Array, opts: { shadow: boolean; nearMax: number; chunk: number }) {
    this.nearMax = opts.nearMax;
    this.mat.onBeforeCompile = (s) => patchEdgeFog(s);
    const o = new Object3D();
    const col = new Color();
    for (const chunk of chunkTrees(pts, opts.chunk)) {
      const n = chunk.pts.length / 4;
      const counts = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) counts[chunk.pts[i * 4 + 3]!]!++;
      const near = new Group();
      const meshes = this.geos.near.map((g, k) => new InstancedMesh(g, this.mat, Math.max(1, counts[k]!)));
      const far = new InstancedMesh(this.geos.far, this.mat, n);
      const fill = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) {
        const x = chunk.pts[i * 4]!, z = chunk.pts[i * 4 + 1]!, s = chunk.pts[i * 4 + 2]!, v = chunk.pts[i * 4 + 3]!;
        o.position.set(x, 0, z);
        o.rotation.set(0, rand01(i + Math.round(x), 6) * Math.PI * 2, 0);
        o.scale.setScalar(s);
        o.updateMatrix();
        const list = v === 3 ? BUSH : GREENS;
        col.set(list[Math.floor(rand01(i + Math.round(z), 8) * list.length)]!).multiplyScalar(0.85 + rand01(i, 9) * 0.3);
        const k = fill[v]!++;
        meshes[v]!.setMatrixAt(k, o.matrix);
        meshes[v]!.setColorAt(k, col);
        far.setMatrixAt(i, o.matrix);
        far.setColorAt(i, col);
      }
      for (const [k, m] of meshes.entries()) {
        m.count = counts[k]!;
        m.castShadow = opts.shadow;
        m.computeBoundingSphere();
        near.add(m);
      }
      far.computeBoundingSphere();
      near.visible = false;
      this.group.add(near, far);
      this.chunks.push({ chunk, near, far });
    }
  }

  /** Mỗi khung: ô gần dùng bản đầy đủ, ô xa dùng bản gộp. */
  update(camera: Vector3): void {
    for (const c of this.chunks) {
      const near = lodFor(Math.hypot(camera.x - c.chunk.cx, camera.z - c.chunk.cz), c.chunk.radius, this.nearMax) === 'near';
      c.near.visible = near;
      c.far.visible = !near;
    }
  }

  dispose(): void {
    for (const g of [...this.geos.near, this.geos.far]) g.dispose();
    this.mat.dispose();
  }
}
