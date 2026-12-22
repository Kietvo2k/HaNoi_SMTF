import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
import { BAY_W_M, FLOOR_H_M } from './walls.ts';
import { rand01 } from './rand.ts';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

const CELL = 128;

/** Vẽ một ô cửa sổ vào cột `col` của atlas; `mask` = true vẽ bản mặt nạ ô kính (trắng) cho ánh sáng đêm. */
function drawCell(g: CanvasRenderingContext2D, col: number, mask: boolean): void {
  g.save();
  g.translate(col * CELL, 0);
  const rect = (c: string, x: number, y: number, w: number, h: number): void => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  rect(mask ? '#000000' : '#ffffff', 0, 0, CELL, CELL);
  if (col === 0) {
    // Cửa sổ thường: khung xám nhạt, kính xanh tối, song đứng + ngang, gờ dưới.
    const x = 26, y = 22, w = 76, h = 78;
    if (mask) rect('#ffffff', x, y, w, h);
    else {
      rect('#d9d4c8', x - 5, y - 4, w + 10, h + 8);
      const grad = g.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, '#46586b');
      grad.addColorStop(1, '#2d3b49');
      g.fillStyle = grad;
      g.fillRect(x, y, w, h);
      rect('#e6e1d4', x + w / 2 - 2, y, 4, h);
      rect('#e6e1d4', x, y + h * 0.42, w, 3);
      rect('#b9b3a4', x - 8, y + h + 4, w + 16, 5);
      rect('rgba(0,0,0,0.12)', 0, 118, CELL, 10);
    }
  } else if (col === 1) {
    // Khu Pháp: cửa cao có hai cánh chớp xanh lục, gờ cửa kem.
    const x = 40, y = 16, w = 48, h = 92;
    if (mask) rect('#ffffff', x, y, w, h);
    else {
      rect('#f0e8d2', x - 6, y - 5, w + 12, h + 10);
      rect('#41566a', x, y, w, h);
      rect('#e6e1d4', x + w / 2 - 1.5, y, 3, h);
      for (const sx of [x - 20, x + w]) {
        rect('#8fc088', sx, y - 2, 20, h + 4);
        for (let ly = y + 4; ly < y + h; ly += 6) rect('rgba(30,60,30,0.55)', sx + 2, ly, 16, 2);
      }
      rect('#cfc7b0', x - 10, y + h + 5, w + 20, 5);
      rect('rgba(0,0,0,0.1)', 0, 118, CELL, 10);
    }
  } else {
    // Mặt dựng kính: kính xanh nhạt phản sáng, khung nhôm mảnh.
    if (mask) rect('#ffffff', 5, 14, 118, 98);
    else {
      const grad = g.createLinearGradient(0, 0, CELL, CELL);
      grad.addColorStop(0, '#d9e7f3');
      grad.addColorStop(0.5, '#a9c2d6');
      grad.addColorStop(1, '#c8d9e8');
      g.fillStyle = grad;
      g.fillRect(0, 0, CELL, CELL);
      rect('#f4f6f8', 0, 0, CELL, 5);
      rect('#f4f6f8', 0, 0, 4, CELL);
      rect('#8e9aa6', 0, 112, CELL, 16);
      rect('#f4f6f8', CELL / 2 - 1.5, 5, 3, 107);
    }
  }
  g.restore();
}

/** Atlas 3 ô: màu cửa sổ (nhân với màu tường) và mặt nạ ô kính; ô = 3,0 m × 3,2 m.
 * Bật mipmap + lọc bất đẳng hướng cho cả hai bản đồ để toà kính không bị nhiễu hạt (moiré) ở xa. */
export function windowAtlas(maxAnisotropy = 8): { map: CanvasTexture; pane: CanvasTexture } {
  const aniso = Math.max(1, Math.min(16, Math.floor(maxAnisotropy)));
  const make = (mask: boolean): CanvasTexture => {
    const [c, g] = canvas(CELL * 3, CELL);
    for (let k = 0; k < 3; k++) drawCell(g, k, mask);
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(1 / BAY_W_M, 1 / FLOOR_H_M);
    t.colorSpace = mask ? NoColorSpace : SRGBColorSpace;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = aniso;
    return t;
  };
  return { map: make(false), pane: make(true) };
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

/** Bản đồ pháp tuyến sóng cho nước: nhiễu mây nhiều tầng (tuần hoàn → lặp kín không đường nối), gợn tự nhiên. */
export function waterNormalTexture(): CanvasTexture {
  const n = 128;
  const hash = (ix: number, iy: number, seed: number): number => rand01(((ix & 255) << 8) + (iy & 255), seed);
  const vnoise = (u: number, v: number, cells: number, seed: number): number => {
    const fx = u * cells, fy = v * cells;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const wrap = (k: number): number => ((k % cells) + cells) % cells;
    const x0 = wrap(ix), x1 = wrap(ix + 1), y0 = wrap(iy), y1 = wrap(iy + 1);
    const top = hash(x0, y0, seed) * (1 - sx) + hash(x1, y0, seed) * sx;
    const bot = hash(x0, y1, seed) * (1 - sx) + hash(x1, y1, seed) * sx;
    return top * (1 - sy) + bot * sy;
  };
  const octaves: ReadonlyArray<readonly [number, number, number]> = [[5, 1, 11], [11, 0.5, 23], [23, 0.25, 37]];
  const h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let v = 0;
      for (const [cells, amp, seed] of octaves) v += amp * vnoise(x / n, y / n, cells, seed);
      h[y * n + x] = v;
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
      img.data[o] = Math.max(0, Math.min(255, 128 - dx * 150));
      img.data[o + 1] = Math.max(0, Math.min(255, 128 - dy * 150));
      img.data[o + 2] = 255;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = NoColorSpace;
  t.repeat.set(1, 1);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  return t;
}
