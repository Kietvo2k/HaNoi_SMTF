import { Vector3, type Camera } from 'three';

// Nhãn địa danh dạng HTML phủ lên canvas, cập nhật vị trí mỗi khung.
export interface LabelSpec { id: string; name: string; x: number; z: number; y: number }

export class Labels {
  private readonly els: Array<{ spec: LabelSpec; el: HTMLDivElement }> = [];
  private readonly v = new Vector3();

  private readonly host: HTMLElement;

  constructor(host: HTMLElement, specs: readonly LabelSpec[]) {
    this.host = host;
    for (const spec of specs) {
      const el = document.createElement('div');
      el.textContent = spec.name;
      el.dataset.landmark = spec.id;
      el.style.cssText = 'position:absolute;left:0;top:0;transform:translate(-50%,-100%);pointer-events:none;white-space:nowrap;'
        + 'font:600 12px/1.2 system-ui,"Segoe UI",sans-serif;color:#fff8e8;background:rgba(40,32,24,0.62);padding:3px 9px;border-radius:11px;'
        + 'border:1px solid rgba(255,235,190,0.45);text-shadow:0 1px 2px rgba(0,0,0,0.5);display:none;';
      this.host.appendChild(el);
      this.els.push({ spec, el });
    }
  }

  update(camera: Camera, width: number, height: number): void {
    const placed: Array<[number, number, number, number]> = [];
    for (const { spec, el } of this.els) {
      this.v.set(spec.x, spec.y, spec.z).project(camera);
      const dist = camera.position.distanceTo(new Vector3(spec.x, spec.y, spec.z));
      const sx = ((this.v.x + 1) / 2) * width;
      const sy = ((1 - this.v.y) / 2) * height;
      const w = spec.name.length * 7 + 24;
      const box: [number, number, number, number] = [sx - w / 2, sy - 26, sx + w / 2, sy];
      let visible = this.v.z > -1 && this.v.z < 1 && dist < 5200 && Math.abs(this.v.x) < 1.05 && Math.abs(this.v.y) < 1.05;
      // Nhãn đứng trước (ưu tiên theo thứ tự khai báo) giữ chỗ; nhãn chồng lên thì ẩn.
      if (visible && placed.some((p) => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1])) visible = false;
      el.style.display = visible ? 'block' : 'none';
      if (visible) {
        placed.push(box);
        el.style.transform = `translate(-50%,-100%) translate(${sx}px,${sy}px)`;
      }
    }
  }

  dispose(): void {
    for (const { el } of this.els) el.remove();
    this.els.length = 0;
  }
}
