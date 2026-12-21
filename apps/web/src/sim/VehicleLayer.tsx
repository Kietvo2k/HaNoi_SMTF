import { SNAPSHOT_STRIDE, type Origin } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { interpolate, type FramePair } from './frames.ts';
import { makeProjector, screenAngle, toScreen } from './projector.ts';

// Lớp canvas vẽ xe trên bản đồ, 60 FPS, nội suy giữa hai ảnh chụp liên tiếp (chu kỳ đo được).
const SIZE_M: ReadonlyArray<readonly [number, number]> = [[1.9, 0.8], [4.5, 1.8], [12, 2.5]]; // dài, rộng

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
    let scratch = new Float32Array(0);
    let lastMark = -Infinity;
    const draw = (now: number): void => {
      raf = requestAnimationFrame(draw);
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const need = (frames.curr?.count ?? 0) * SNAPSHOT_STRIDE;
      if (scratch.length < need) scratch = new Float32Array(need * 2);
      const n = interpolate(frames, now, scratch);
      const proj = makeProjector(origin, (ll) => map.project(ll));
      let drawn = 0;
      for (let k = 0; k < n; k++) {
        const o = k * SNAPSHOT_STRIDE;
        const [x, y] = toScreen(proj, scratch[o + 1]!, scratch[o + 2]!);
        if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
        const cls = scratch[o + 4]!;
        const size = SIZE_M[cls] ?? SIZE_M[1]!;
        const len = Math.max(3, size[0] * proj.pxPerM);
        const wid = Math.max(2, size[1] * proj.pxPerM);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(screenAngle(proj, scratch[o + 3]!));
        ctx.fillStyle = colors[cls] ?? colors[1]!;
        ctx.fillRect(-len, -wid / 2, len, wid); // đầu xe ở (x, y), thân kéo về phía sau
        ctx.restore();
        drawn++;
      }
      if (now - lastMark > 500) {
        el.dataset.vehiclesDrawn = String(drawn);
        lastMark = now;
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [map, frames, origin]);

  return <canvas ref={canvas} className="vehicle-layer" data-testid="vehicle-layer" data-vehicles-drawn="0" aria-hidden="true" />;
}
