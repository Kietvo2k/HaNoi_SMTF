import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
import { BAY_W_M, FLOOR_H_M } from './buildings-mesh.ts';
import { rand01 } from './rand.ts';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** Một nhịp cửa sổ (3,0 m × 3,2 m): nền trắng (nhân với màu tường), ô cửa tối có khung và gờ. */
export function windowTexture(): CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  const x = 26, y = 22, w = 76, h = 78;
  g.fillStyle = '#d9d4c8';
  g.fillRect(x - 5, y - 4, w + 10, h + 8);
  const grad = g.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, '#46586b');
  grad.addColorStop(1, '#2d3b49');
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);
  g.fillStyle = '#e6e1d4';
  g.fillRect(x + w / 2 - 2, y, 4, h);
  g.fillRect(x, y + h * 0.42, w, 3);
  g.fillStyle = '#b9b3a4';
  g.fillRect(x - 8, y + h + 4, w + 16, 5);
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(0, 118, 128, 10);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(1 / BAY_W_M, 1 / FLOOR_H_M);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

/** Nhiễu nhẹ nhân với màu mặt đất để không bệt (lặp mỗi 28 m). */
export function groundTexture(): CanvasTexture {
  const [c, g] = canvas(128, 128);
  const img = g.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    const v = 225 + Math.floor(rand01(i, 4) * 30);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Bản đồ pháp tuyến sóng nhẹ cho nước (hàm sin + nhiễu → Sobel), lặp được. */
export function waterNormalTexture(): CanvasTexture {
  const n = 128;
  const h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      h[y * n + x] = Math.sin((x / n) * Math.PI * 6) * Math.cos((y / n) * Math.PI * 4) * 0.5
        + Math.sin(((x + y * 1.7) / n) * Math.PI * 14) * 0.25 + (rand01(x, y) - 0.5) * 0.15;
    }
  }
  const [c, g] = canvas(n, n);
  const img = g.createImageData(n, n);
  const at = (x: number, y: number): number => h[((y + n) % n) * n + ((x + n) % n)]!;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = at(x + 1, y) - at(x - 1, y);
      const dy = at(x, y + 1) - at(x, y - 1);
      const o = (y * n + x) * 4;
      img.data[o] = Math.max(0, Math.min(255, 128 - dx * 120));
      img.data[o + 1] = Math.max(0, Math.min(255, 128 - dy * 120));
      img.data[o + 2] = 255;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = NoColorSpace;
  t.repeat.set(220, 220);
  return t;
}
