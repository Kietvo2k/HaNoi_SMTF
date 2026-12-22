import { Mesh, MeshBasicMaterial, Plane, Raycaster, RingGeometry, Vector2, Vector3, type PerspectiveCamera } from 'three';

// Bấm lên cảnh 3D để chọn giao lộ: đổi điểm bấm thành toạ độ mặt đất (x Đông, north Bắc). Kéo camera không tính là bấm.
const CLICK_SLOP_PX = 5;

export class GroundPicker {
  readonly ring: Mesh;
  private readonly dom: HTMLElement;
  private readonly down: (e: PointerEvent) => void;
  private readonly up: (e: PointerEvent) => void;

  constructor(dom: HTMLElement, camera: PerspectiveCamera, onPick: (x: number, north: number) => void) {
    this.dom = dom;
    const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || 'white';
    this.ring = new Mesh(new RingGeometry(13, 15.5, 48), new MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 5;
    this.ring.visible = false;
    const ray = new Raycaster();
    const ground = new Plane(new Vector3(0, 1, 0), 0);
    const hit = new Vector3();
    let from = { x: 0, y: 0 };
    this.down = (e) => { from = { x: e.clientX, y: e.clientY }; };
    this.up = (e) => {
      if (e.button !== 0 || Math.hypot(e.clientX - from.x, e.clientY - from.y) > CLICK_SLOP_PX) return;
      const r = dom.getBoundingClientRect();
      ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
      if (ray.ray.intersectPlane(ground, hit)) onPick(hit.x, -hit.z);
    };
    dom.addEventListener('pointerdown', this.down);
    dom.addEventListener('pointerup', this.up);
  }

  mark(at: { x: number; y: number } | null): void {
    this.ring.visible = at !== null;
    if (at) this.ring.position.set(at.x, 0.3, -at.y);
  }

  dispose(): void {
    this.dom.removeEventListener('pointerdown', this.down);
    this.dom.removeEventListener('pointerup', this.up);
    (this.ring.material as MeshBasicMaterial).dispose();
  }
}
