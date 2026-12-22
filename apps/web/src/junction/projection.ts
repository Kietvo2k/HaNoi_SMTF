// Máy ảnh lỗ kim cho khung nhìn giao lộ: đặt cao phía sau nút, nhìn về hướng xe đi tới. Thuần toán, không DOM.
export type V3 = readonly [number, number, number];
export interface Camera { eye: V3; right: V3; up: V3; fwd: V3; focal: number; cx: number; cy: number }

const NEAR = 1;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export function lookAt(eye: V3, target: V3, width: number, height: number, fovDeg: number): Camera {
  const fwd = unit(sub(target, eye));
  const right = unit(cross(fwd, [0, 0, 1]));
  return { eye, fwd, right, up: cross(right, fwd), focal: height / 2 / Math.tan((fovDeg * Math.PI) / 360), cx: width / 2, cy: height / 2 };
}

/** Camera gắn cao phía đối diện hướng vào `dir`, nhìn qua nút tới hàng xe đang chờ của hướng đó. */
export function junctionCamera(x: number, y: number, dir: readonly [number, number], width: number, height: number): Camera {
  return lookAt([x - dir[0] * 30, y - dir[1] * 30, 27], [x + dir[0] * 11, y + dir[1] * 11, 0], width, height, 46);
}

const toCam = (c: Camera, p: V3): V3 => { const d = sub(p, c.eye); return [dot(d, c.right), dot(d, c.up), dot(d, c.fwd)]; };
const toPx = (c: Camera, q: V3): [number, number] => [c.cx + (q[0] * c.focal) / q[2], c.cy - (q[1] * c.focal) / q[2]];

export const depthOf = (c: Camera, p: V3): number => dot(sub(p, c.eye), c.fwd);

/** Đa giác 3D → đa giác màn hình, cắt phần nằm sau máy ảnh; mảng rỗng nếu không thấy. */
export function projectPolygon(c: Camera, pts: readonly V3[]): Array<[number, number]> {
  const q = pts.map((p) => toCam(c, p));
  const out: Array<[number, number]> = [];
  q.forEach((a, i) => {
    const b = q[(i + 1) % q.length]!;
    if (a[2] >= NEAR) out.push(toPx(c, a));
    if ((a[2] >= NEAR) !== (b[2] >= NEAR)) {
      const t = (NEAR - a[2]) / (b[2] - a[2]);
      out.push(toPx(c, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]));
    }
  });
  return out;
}

export interface Solid { faces: Array<{ pts: Array<[number, number]>; shade: number }>; box: [number, number, number, number] }

/** Khối hộp của một xe (đầu xe tại x, y) và khung bao 2D quanh nó; null nếu nằm sau máy ảnh. */
export function vehicleSolid(c: Camera, x: number, y: number, heading: number, size: V3): Solid | null {
  const [len, wid, hei] = size;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const at = (back: number, side: number, z: number): V3 => [x - cos * back + sin * side, y - sin * back - cos * side, z];
  const h = wid / 2;
  const lo = [at(0, -h, 0), at(0, h, 0), at(len, h, 0), at(len, -h, 0)];
  const hi = [at(0, -h, hei), at(0, h, hei), at(len, h, hei), at(len, -h, hei)];
  if ([...lo, ...hi].some((p) => depthOf(c, p) < NEAR)) return null;
  const px = [...lo, ...hi].map((p) => toPx(c, toCam(c, p)));
  const xs = px.map((p) => p[0]);
  const ys = px.map((p) => p[1]);
  const faces = [0, 1, 2, 3].flatMap((i) => {
    const n = (i + 1) % 4;
    const pts = [px[i]!, px[n]!, px[n + 4]!, px[i + 4]!];
    return signedArea(pts) > 0 ? [{ pts, shade: i % 2 === 0 ? 0.62 : 0.78 }] : [];
  });
  faces.push({ pts: px.slice(4), shade: 1 });
  return { faces, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}

function signedArea(p: ReadonlyArray<readonly [number, number]>): number {
  return p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
}
