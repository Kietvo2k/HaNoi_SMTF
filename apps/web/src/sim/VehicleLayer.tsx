import { SNAPSHOT_STRIDE, type Origin } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { displayedVehicles } from './display.ts';
import type { FramePair } from './frames.ts';
import { makeProjector, pxAlong, toScreen } from './projector.ts';

// Lớp canvas vẽ xe trên bản đồ. Mỗi xe là một tứ giác 4 góc chiếu đúng phối cảnh nên nằm trọn trên làn ở mọi góc xoay,
// nghiêng. Vẽ theo nhịp màn hình và vẽ lại ngay sau mỗi khung bản đồ để không trễ một khung khi kéo.
const SIZE_M: ReadonlyArray<readonly [number, number]> = [[1.9, 0.8], [4.5, 1.8], [12, 2.5]]; // dài, rộng
const MIN_LEN_PX = [3.2, 5, 9];
const MIN_WID_PX = [1.8, 2.6, 3.2];

type Props = { map: MapLibreMap | null; frames: FramePair; origin: Origin | null };

export function VehicleLayer({ map, frames, origin }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !map || !origin) return;
    const ctx = el.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas 2D');
    const css = getComputedStyle(document.documentElement);
    const colors = ['--vehicle-motorbike', '--vehicle-car', '--vehicle-bus'].map((name) => css.getPropertyValue(name).trim());
    let raf = 0;
    let lastMark = -Infinity;
    const draw = (): void => {
      const now = performance.now();
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const { buf, count } = displayedVehicles(frames, now);
      const proj = makeProjector(origin, (ll) => map.project(ll));
      const paths = [new Path2D(), new Path2D(), new Path2D()];
      let drawn = 0;
      for (let k = 0; k < count; k++) {
        const o = k * SNAPSHOT_STRIDE;
        const x = buf[o + 1]!;
        const y = buf[o + 2]!;
        const [sx, sy] = toScreen(proj, x, y);
        if (sx < -30 || sy < -30 || sx > w + 30 || sy > h + 30) continue;
        const cls = SIZE_M[buf[o + 4]!] ? buf[o + 4]! : 1;
        const head = buf[o + 3]!;
        const len = Math.max(SIZE_M[cls]![0], MIN_LEN_PX[cls]! / pxAlong(proj, head, x, y));
        const half = Math.max(SIZE_M[cls]![1], MIN_WID_PX[cls]! / pxAlong(proj, head + Math.PI / 2, x, y)) / 2;
        const c = Math.cos(head);
        const s = Math.sin(head);
        // Đầu xe ở (x, y), thân kéo về phía sau.
        const p = paths[cls]!;
        p.moveTo(...toScreen(proj, x - s * half, y + c * half));
        p.lineTo(...toScreen(proj, x + s * half, y - c * half));
        p.lineTo(...toScreen(proj, x - c * len + s * half, y - s * len - c * half));
        p.lineTo(...toScreen(proj, x - c * len - s * half, y - s * len + c * half));
        p.closePath();
        drawn++;
      }
      paths.forEach((p, i) => {
        ctx.fillStyle = colors[i]!;
        ctx.fill(p);
      });
      if (now - lastMark > 500) {
        el.dataset.vehiclesDrawn = String(drawn);
        lastMark = now;
      }
    };
    const loop = (): void => {
      raf = requestAnimationFrame(loop);
      if (!map.isMoving()) draw(); // đang kéo thì sự kiện render của bản đồ lo
    };
    raf = requestAnimationFrame(loop);
    map.on('render', draw);
    return () => {
      cancelAnimationFrame(raf);
      map.off('render', draw);
    };
  }, [map, frames, origin]);

  return (
    <>
      <canvas ref={canvas} className="vehicle-layer" data-testid="vehicle-layer" data-vehicles-drawn="0" aria-hidden="true" />
      <div className="vehicle-legend"><i />Xe máy <i className="car" />Ô tô <i className="bus" />Buýt</div>
    </>
  );
}
