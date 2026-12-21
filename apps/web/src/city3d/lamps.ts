import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, Float32BufferAttribute, InstancedMesh,
  Group, MeshStandardMaterial, Object3D, Points, PointsMaterial,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchVehicle } from './shaders.ts';

// Cột đèn đường (một InstancedMesh); ban đêm đầu đèn phát sáng, kèm quầng sáng rẻ (Points cộng sáng) và vệt sáng trên mặt đường.
function part(g: BufferGeometry, glow: number, color: [number, number, number]): BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g;
  o.deleteAttribute('uv');
  const n = o.attributes.position!.count;
  o.setAttribute('color', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => color[i % 3]!), 3));
  o.setAttribute('glow', new Float32BufferAttribute(new Float32Array(n).fill(glow), 1));
  return o;
}

function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

export class LampLayer {
  readonly group = new Group();
  private readonly mesh: InstancedMesh;
  private readonly halo: Points | null;
  private readonly pool: Points | null;
  private readonly mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 });
  private readonly tex: CanvasTexture | null;

  constructor(pts: Float32Array) {
    patchVehicle(this.mat);
    const pole = new CylinderGeometry(0.07, 0.1, 7.2, 6);
    pole.translate(0, 3.6, 0);
    const arm = new BoxGeometry(1.7, 0.1, 0.1);
    arm.translate(0.8, 7.1, 0);
    const head = new BoxGeometry(0.7, 0.14, 0.3);
    head.translate(1.6, 7.0, 0);
    const geo = mergeGeometries([part(pole, 0, [0.3, 0.31, 0.33]), part(arm, 0, [0.3, 0.31, 0.33]), part(head, 1, [1, 0.85, 0.55])])!;
    const n = pts.length / 3;
    this.mesh = new InstancedMesh(geo, this.mat, Math.max(1, n));
    const o = new Object3D();
    const halo = new Float32Array(n * 3);
    const pool = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = pts[i * 3]!, z = pts[i * 3 + 1]!, a = pts[i * 3 + 2]!;
      o.position.set(x, 0, z);
      o.rotation.set(0, a, 0);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
      const hx = x + 1.6 * Math.cos(a);
      const hz = z - 1.6 * Math.sin(a);
      halo.set([hx, 6.9, hz], i * 3);
      pool.set([x + 4.2 * Math.cos(a), 0.4, z - 4.2 * Math.sin(a)], i * 3);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    if (n === 0) { this.halo = null; this.pool = null; this.tex = null; return; }
    this.tex = glowTexture();
    const mk = (positions: Float32Array, size: number, color: string): Points => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(positions, 3));
      const p = new Points(g, new PointsMaterial({ map: this.tex, size, sizeAttenuation: true, transparent: true, depthWrite: false, blending: AdditiveBlending, color, opacity: 0 }));
      p.frustumCulled = false;
      p.visible = false;
      this.group.add(p);
      return p;
    };
    this.halo = mk(halo, 9, '#ffcf8a');
    this.pool = mk(pool, 22, '#ffb860');
  }

  /** Độ sáng quầng theo độ đêm 0..1. */
  setNight(night: number): void {
    for (const [p, k] of [[this.halo, 0.9], [this.pool, 0.35]] as const) {
      if (!p) continue;
      p.visible = night > 0.05;
      (p.material as PointsMaterial).opacity = night * k;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.mat.dispose();
    this.tex?.dispose();
    for (const p of [this.halo, this.pool]) {
      if (!p) continue;
      p.geometry.dispose();
      (p.material as PointsMaterial).dispose();
    }
  }
}
