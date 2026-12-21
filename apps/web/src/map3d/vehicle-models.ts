import * as THREE from 'three';

type RGB = readonly [number, number, number];
const PAINT: RGB = [1, 1, 1];
const TYRE: RGB = [0.16, 0.17, 0.2];
const GLASS: RGB = [0.22, 0.27, 0.34];
const JACKET: RGB = [0.85, 0.88, 0.92];
const AC_ROOF: RGB = [0.9, 0.92, 0.94];
const SIGN_SIGN: RGB = [0.96, 0.65, 0.12];
const HEADLIGHT: RGB = [1.0, 0.94, 0.72];
const TAILLIGHT: RGB = [0.9, 0.22, 0.22];

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function appendBox(
  pos: number[], nor: number[], col: number[],
  cx: number, cy: number, cz: number, l: number, w: number, h: number, rgb: RGB,
): void {
  const hx = l / 2;
  const hy = w / 2;
  const hz = h / 2;
  const x0 = cx - hx, x1 = cx + hx;
  const y0 = cy - hy, y1 = cy + hy;
  const z0 = cz - hz, z1 = cz + hz;
  const r = srgbToLinear(rgb[0]), g = srgbToLinear(rgb[1]), b = srgbToLinear(rgb[2]);
  const face = (
    nx: number, ny: number, nz: number,
    a: [number, number, number], c: [number, number, number], d: [number, number, number], e: [number, number, number],
  ) => {
    for (const p of [a, c, d, a, d, e]) {
      pos.push(p[0], p[1], p[2]);
      nor.push(nx, ny, nz);
      col.push(r, g, b);
    }
  };
  face(0, 0, 1, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); // nóc
  face(1, 0, 0, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]); // trước (+x)
  face(-1, 0, 0, [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]); // sau (-x)
  face(0, 1, 0, [x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]); // trái (+y)
  face(0, -1, 0, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); // phải (-y)
}

/** Dựng geometry đa khối chuẩn hoá trong [-0.5..0.5]^3 (đầu xe tại +x, đáy ở z = -0.5). */
export function buildVehicleGeometry(cls: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  if (cls === 0) {
    // Xe máy + 2 bánh + người lái đội mũ (50 tam giác)
    appendBox(pos, nor, col, 0.34, 0, -0.32, 0.28, 0.16, 0.36, TYRE);
    appendBox(pos, nor, col, -0.34, 0, -0.32, 0.28, 0.18, 0.36, TYRE);
    appendBox(pos, nor, col, -0.02, 0, -0.14, 0.78, 0.42, 0.28, PAINT);
    appendBox(pos, nor, col, -0.08, 0, 0.14, 0.26, 0.48, 0.34, JACKET);
    appendBox(pos, nor, col, -0.04, 0, 0.39, 0.22, 0.30, 0.22, PAINT);
  } else if (cls === 2) {
    // Xe buýt: thân + dải cửa sổ + bảng tuyến + điều hoà nóc (40 tam giác)
    appendBox(pos, nor, col, 0, 0, -0.06, 0.98, 0.96, 0.88, PAINT);
    appendBox(pos, nor, col, 0, 0, 0.12, 0.99, 0.98, 0.32, GLASS);
    appendBox(pos, nor, col, -0.06, 0, 0.43, 0.44, 0.64, 0.14, AC_ROOF);
    appendBox(pos, nor, col, 0.49, 0, 0.33, 0.02, 0.70, 0.10, SIGN_SIGN);
  } else {
    // Ô tô: thân dưới + cabin kính + nóc + đèn trước/sau (50 tam giác)
    appendBox(pos, nor, col, 0, 0, -0.20, 0.98, 0.96, 0.60, PAINT);
    appendBox(pos, nor, col, -0.05, 0, 0.22, 0.56, 0.86, 0.36, GLASS);
    appendBox(pos, nor, col, -0.07, 0, 0.45, 0.44, 0.80, 0.10, PAINT);
    appendBox(pos, nor, col, 0.49, 0, -0.18, 0.02, 0.78, 0.12, HEADLIGHT);
    appendBox(pos, nor, col, -0.49, 0, -0.16, 0.02, 0.78, 0.12, TAILLIGHT);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

const PALETTES: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  // Xe máy: xanh dương, đỏ, bạc, xám đậm, xanh lá, vàng đồng
  [[0.15, 0.39, 0.92], [0.86, 0.15, 0.15], [0.88, 0.90, 0.93], [0.24, 0.27, 0.32], [0.09, 0.52, 0.29], [0.85, 0.47, 0.06]],
  // Ô tô: trắng ngọc, bạc, xám titan, xanh navy, đỏ đô, xanh dương
  [[0.95, 0.96, 0.98], [0.79, 0.82, 0.86], [0.28, 0.32, 0.38], [0.14, 0.30, 0.62], [0.72, 0.16, 0.18], [0.19, 0.46, 0.78]],
  // Xe buýt Hà Nội: vàng-đỏ Transerco, xanh dương, xanh lá
  [[0.90, 0.52, 0.08], [0.82, 0.18, 0.18], [0.05, 0.52, 0.78], [0.12, 0.58, 0.34]],
];

export function vehicleColorRgb(id: number, cls: number): readonly [number, number, number] {
  const pal = PALETTES[cls] ?? PALETTES[1]!;
  const h = Math.imul((Math.floor(id) + 1) ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return pal[h % pal.length]!;
}
