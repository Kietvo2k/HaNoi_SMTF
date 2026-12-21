import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4,
  MeshStandardMaterial, Object3D, type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rand01 } from './rand.ts';

// Cây (thân + 3 kiểu tán) và cột đèn dựng bằng InstancedMesh: mỗi loại một draw call.
const GREENS = ['#4f7a3a', '#5d8a41', '#3f6b34', '#6a9446', '#7aa04b', '#557f3d'];

function plain(g: BufferGeometry): BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g;
  o.deleteAttribute('uv');
  return o;
}

export function createTrees(pts: Float32Array, castShadow: boolean): Group {
  const group = new Group();
  const n = pts.length / 4;
  const trunkGeo = new CylinderGeometry(0.14, 0.22, 2.4, 5);
  trunkGeo.translate(0, 1.2, 0);
  const trunk = new InstancedMesh(trunkGeo, new MeshStandardMaterial({ color: '#5b4632', roughness: 1 }), n);
  const crowns: Array<{ geo: BufferGeometry; y: number }> = [
    { geo: new IcosahedronGeometry(1, 0).scale(3.0, 2.6, 3.0), y: 4.9 },
    { geo: new ConeGeometry(2.2, 7.0, 6), y: 5.8 },
    { geo: new IcosahedronGeometry(1, 0).scale(4.0, 2.2, 4.0), y: 4.6 },
  ];
  const counts = [0, 0, 0];
  for (let i = 0; i < n; i++) counts[pts[i * 4 + 3]!]!++;
  const meshes = crowns.map((c, k) => new InstancedMesh(c.geo, new MeshStandardMaterial({ roughness: 1, flatShading: true }), Math.max(1, counts[k]!)));
  const fill = [0, 0, 0];
  const m = new Matrix4();
  const o = new Object3D();
  const col = new Color();
  for (let i = 0; i < n; i++) {
    const x = pts[i * 4]!, z = pts[i * 4 + 1]!, s = pts[i * 4 + 2]!, v = pts[i * 4 + 3]!;
    o.position.set(x, 0, z);
    o.rotation.set(0, rand01(i, 6) * Math.PI * 2, 0);
    o.scale.setScalar(s);
    o.updateMatrix();
    trunk.setMatrixAt(i, o.matrix);
    const k = fill[v]!++;
    m.copy(o.matrix);
    o.position.set(x, crowns[v]!.y * s, z);
    o.updateMatrix();
    meshes[v]!.setMatrixAt(k, o.matrix);
    col.set(GREENS[Math.floor(rand01(i, 8) * GREENS.length)]!).multiplyScalar(0.85 + rand01(i, 9) * 0.3);
    meshes[v]!.setColorAt(k, col);
  }
  for (const [k, mesh] of meshes.entries()) {
    mesh.count = counts[k]!;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  trunk.instanceMatrix.setUsage(DynamicDrawUsage);
  trunk.instanceMatrix.needsUpdate = true;
  for (const mesh of [trunk, ...meshes]) {
    mesh.castShadow = castShadow;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

export function createLamps(pts: Float32Array, castShadow: boolean): InstancedMesh {
  const pole = new CylinderGeometry(0.07, 0.1, 7.2, 6);
  pole.translate(0, 3.6, 0);
  const arm = new BoxGeometry(1.7, 0.1, 0.1);
  arm.translate(0.8, 7.1, 0);
  const head = new BoxGeometry(0.7, 0.14, 0.3);
  head.translate(1.6, 7.0, 0);
  const geo = mergeGeometries([plain(pole), plain(arm), plain(head)])!;
  const n = pts.length / 3;
  const mesh = new InstancedMesh(geo, new MeshStandardMaterial({ color: '#4a4d52', roughness: 0.6, metalness: 0.4 }), n);
  const o = new Object3D();
  for (let i = 0; i < n; i++) {
    o.position.set(pts[i * 3]!, 0, pts[i * 3 + 1]!);
    o.rotation.set(0, pts[i * 3 + 2]!, 0);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.frustumCulled = false;
  return mesh;
}
