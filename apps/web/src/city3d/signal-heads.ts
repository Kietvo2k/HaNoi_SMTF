import type { NetworkData } from '@smtf/shared';
import {
  BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Matrix4, Object3D,
} from 'three';
import { addBox, type V3 } from './box.ts';
import { MeshBuilder } from './mesh-builder.ts';
import { patchEdgeFog } from './shaders.ts';
import { approachStates, buildApproachIndex, headPlacements } from './signal-logic.ts';
import type { SignalView } from '@smtf/shared';

// Đèn giao thông tại mỗi hướng vào nút có đèn: cột ở vỉa hè bên phải, cần vươn ra phía lòng đường, hộp 3 bóng
// (đỏ trên, vàng giữa, xanh dưới) quay mặt về phía xe đang tới; bóng sáng theo pha sim của đúng hướng đó.
const ARM_M = 4.2;
const BULB_Y = [5.85, 5.5, 5.15] as const;
const LIT = ['#ff2b2b', '#ffc21a', '#35ff75'] as const;
const DIM = ['#2c1111', '#2c2611', '#10261a'] as const;
const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
const Z: V3 = [0, 0, 1];

function headGeometry(): BufferGeometry {
  const mb = new MeshBuilder(true);
  const grey: [number, number, number] = [0.2, 0.21, 0.23];
  const black: [number, number, number] = [0.03, 0.03, 0.035];
  addBox(mb, [0, 3.1, 0], X, Y, Z, [0.09, 3.1, 0.09], grey);
  addBox(mb, [0, 5.95, -ARM_M / 2], X, Y, Z, [0.07, 0.07, ARM_M / 2], grey);
  addBox(mb, [0, 5.5, -ARM_M], X, Y, Z, [0.16, 0.55, 0.18], black);
  addBox(mb, [-0.22, 5.5, -ARM_M], X, Y, Z, [0.05, 0.6, 0.24], black);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(mb.pos), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(mb.nrm), 3));
  g.setAttribute('color', new BufferAttribute(Float32Array.from(mb.col), 3));
  g.setIndex(new BufferAttribute(Uint32Array.from(mb.idx), 1));
  return g;
}

export class SignalHeads {
  readonly group = new Group();
  private readonly idx;
  private readonly bulbs: InstancedMesh;
  private readonly heads: InstancedMesh;
  private readonly edgeOrder: string[] = [];
  private last: Map<string, number> | null = null;
  private readonly lit = LIT.map((c) => new Color(c));
  private readonly dim = DIM.map((c) => new Color(c));
  private readonly bulbMat = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  private readonly bulbGeo: BufferGeometry;
  private readonly headGeo = headGeometry();
  private readonly headMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 });

  constructor(net: NetworkData) {
    this.idx = buildApproachIndex(net);
    const places = headPlacements(net);
    this.headMat.onBeforeCompile = (s) => patchEdgeFog(s);
    this.heads = new InstancedMesh(this.headGeo, this.headMat, Math.max(1, places.length));
    const bulb = new MeshBuilder();
    addBox(bulb, [0, 0, 0], X, Y, Z, [0.03, 0.12, 0.12]);
    this.bulbGeo = new BufferGeometry();
    this.bulbGeo.setAttribute('position', new BufferAttribute(Float32Array.from(bulb.pos), 3));
    this.bulbGeo.setAttribute('normal', new BufferAttribute(Float32Array.from(bulb.nrm), 3));
    this.bulbGeo.setIndex(new BufferAttribute(Uint32Array.from(bulb.idx), 1));
    this.bulbs = new InstancedMesh(this.bulbGeo, this.bulbMat, Math.max(1, places.length * 3));
    this.bulbs.instanceMatrix.setUsage(DynamicDrawUsage);
    const o = new Object3D();
    const m = new Matrix4();
    places.forEach((p, i) => {
      o.position.set(p.x, 0, -p.y);
      o.rotation.set(0, p.heading, 0);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      this.heads.setMatrixAt(i, o.matrix);
      for (let k = 0; k < 3; k++) {
        m.makeTranslation(-0.27, BULB_Y[k]!, -ARM_M);
        m.premultiply(o.matrix);
        this.bulbs.setMatrixAt(i * 3 + k, m);
        this.bulbs.setColorAt(i * 3 + k, this.dim[k]!);
      }
      this.edgeOrder.push(p.edgeId);
    });
    this.heads.count = places.length;
    this.bulbs.count = places.length * 3;
    for (const mesh of [this.heads, this.bulbs]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
    }
    this.apply(approachStates(this.idx, null));
  }

  /** Cập nhật màu bóng từ ảnh chụp đèn của sim (chỉ ghi lại khi có thay đổi). */
  update(signals: SignalView | null): void {
    this.apply(approachStates(this.idx, signals));
  }

  private apply(states: Map<string, number>): void {
    if (this.last && this.edgeOrder.every((e) => states.get(e) === this.last!.get(e))) return;
    this.last = states;
    this.edgeOrder.forEach((edge, i) => {
      const s = states.get(edge) ?? 0;
      for (let k = 0; k < 3; k++) this.bulbs.setColorAt(i * 3 + k, k === s ? this.lit[k]! : this.dim[k]!);
    });
    // mã sim: 0 đỏ, 1 vàng, 2 xanh = chỉ số bóng 0, 1, 2
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
  }

  /** Trạng thái hiện tại (cho kiểm thử/gỡ lỗi): mã sim theo cạnh vào nút. */
  states(): ReadonlyMap<string, number> {
    return this.last ?? new Map();
  }

  dispose(): void {
    this.heads.dispose();
    this.bulbs.dispose();
    this.headGeo.dispose();
    this.bulbGeo.dispose();
    this.headMat.dispose();
    this.bulbMat.dispose();
  }
}
