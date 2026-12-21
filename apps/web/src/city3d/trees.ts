import {
  BufferAttribute, Color, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial, Object3D,
  type BufferGeometry, type Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rand01 } from './rand.ts';
import { patchEdgeFog } from './shaders.ts';
import { chunkTrees, lodFor, type TreeChunk } from './tree-chunks.ts';

// Cây theo ô lưới: mỗi ô có bản "gần" (thân + tán 3 kiểu + bụi: 4 draw call) và bản "xa" (một tán gộp: 1 draw call);
// ô ngoài khung nhìn bị three.js bỏ qua (bán kính bao tính từ các instance), ô ở xa đổi sang bản gộp.
const GREENS = ['#4f7a3a', '#5d8a41', '#3f6b34', '#6a9446', '#7aa04b', '#557f3d'];
const BUSH = ['#6f7d3e', '#7d8545', '#8a8a4d', '#5f7339'];

function paint(g: BufferGeometry, r: number, gr: number, b: number): BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g;
  o.deleteAttribute('uv');
  const n = o.attributes.position!.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gr; c[i * 3 + 2] = b; }
  o.setAttribute('color', new BufferAttribute(c, 3));
  return o;
}

const TRUNK = new Color('#5b4632');
function tree(crown: BufferGeometry, y: number): BufferGeometry {
  const trunk = new CylinderGeometry(0.14, 0.22, 2.4, 5);
  trunk.translate(0, 1.2, 0);
  crown.translate(0, y, 0);
  return mergeGeometries([paint(trunk, TRUNK.r, TRUNK.g, TRUNK.b), paint(crown, 1, 1, 1)])!;
}

export function treeGeometries(): { near: BufferGeometry[]; far: BufferGeometry } {
  const far = paint(new ConeGeometry(2.6, 8, 5).translate(0, 4.2, 0), 1, 1, 1);
  return {
    near: [
      tree(new IcosahedronGeometry(1, 0).scale(3.0, 2.6, 3.0), 4.9),
      tree(new ConeGeometry(2.2, 7.0, 6), 5.8),
      tree(new IcosahedronGeometry(1, 0).scale(4.0, 2.2, 4.0), 4.6),
      paint(new IcosahedronGeometry(1, 0).scale(1.5, 1.0, 1.5).translate(0, 0.7, 0), 1, 1, 1),
    ],
    far,
  };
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
