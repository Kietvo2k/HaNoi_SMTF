import { fmtVi } from '@smtf/sim';
import { lonLatToLocal, type NetworkData, type Origin } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo, useRef } from 'react';
import { makeProjector, toScreen, type Projector } from './projector.ts';
import { useRoutingStore } from './routing-store.ts';

// Lớp canvas tĩnh cho M3: tô các cạnh A* đã duyệt theo thứ tự, vẽ 3 đường ứng viên,
// đường cũ nét đứt và đường mới nét liền. Bật/tắt bằng hai công tắc trong RoutingControls.
type Props = { map: MapLibreMap | null; origin: Origin | null; network: NetworkData };

export function RoutingLayer({ map, origin, network }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const report = useRoutingStore((s) => s.report);
  const showAstar = useRoutingStore((s) => s.showAstar);
  const showCandidates = useRoutingStore((s) => s.showCandidates);
  const edgesById = useMemo(() => new Map(network.edges.map((e) => [e.id, e.coords])), [network]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !map || !origin) return;
    const ctx = el.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas 2D');
    const css = getComputedStyle(document.documentElement);
    const col = (name: string): string => css.getPropertyValue(name).trim();
    const candidateColors = [col('--route-candidate-1'), col('--route-candidate-2'), col('--route-candidate-3')];
    const oldColor = col('--route-old');
    const newColor = col('--route-new');
    const labelBg = col('--route-label-bg');
    const labelInk = col('--route-label-ink');

    const draw = (): void => {
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      el.dataset.astarEdges = '0';
      el.dataset.candidates = '0';
      el.dataset.oldEdges = '0';
      el.dataset.newEdges = '0';
      if (!report?.decision) return;
      const proj: Projector = makeProjector(origin, (ll) => map.project(ll));
      const screenOf = (lon: number, lat: number): [number, number] => {
        const [x, y] = lonLatToLocal(origin, lon, lat);
        return toScreen(proj, x, y);
      };
      const tracePath = (edgeIds: readonly string[]): [number, number] | null => {
        let last: [number, number] | null = null;
        for (const id of edgeIds) {
          const coords = edgesById.get(id);
          if (!coords) continue;
          ctx.beginPath();
          coords.forEach(([lon, lat], k) => {
            const pt = screenOf(lon, lat);
            if (k === 0) ctx.moveTo(pt[0], pt[1]);
            else ctx.lineTo(pt[0], pt[1]);
            last = pt;
          });
          ctx.stroke();
        }
        return last;
      };
      const dec = report.decision;
      if (showCandidates) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash([]);
        dec.candidates.forEach((c, i) => {
          ctx.strokeStyle = candidateColors[i % candidateColors.length]!;
          ctx.globalAlpha = c.picked ? 0.9 : 0.45;
          ctx.lineWidth = c.picked ? 5 : 3;
          tracePath(c.edgeIds);
        });
        ctx.globalAlpha = 1;
        ctx.strokeStyle = oldColor;
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 7]);
        tracePath(dec.oldEdgeIds);
        ctx.setLineDash([]);
        ctx.strokeStyle = newColor;
        ctx.lineWidth = 5;
        tracePath(dec.newEdgeIds);
        ctx.font = '12px "Be Vietnam Pro", system-ui, sans-serif';
        dec.candidates.forEach((c, i) => {
          let end: [number, number] | null = null;
          for (const id of c.edgeIds) {
            const coords = edgesById.get(id);
            if (coords && coords.length > 0) {
              const p = coords[coords.length - 1]!;
              end = screenOf(p[0], p[1]);
            }
          }
          if (!end) return;
          const label = `P${i + 1} ${fmtVi(c.costS, 1)} s · ${fmtVi(c.probability * 100, 0)}%`;
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = labelBg;
          ctx.fillRect(end[0] + 4, end[1] - 16, tw + 8, 16);
          ctx.fillStyle = labelInk;
          ctx.fillText(label, end[0] + 8, end[1] - 4);
        });
        el.dataset.candidates = String(dec.candidates.length);
        el.dataset.oldEdges = String(dec.oldEdgeIds.length);
        el.dataset.newEdges = String(dec.newEdgeIds.length);
      }
      if (showAstar) {
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.85;
        const n = dec.expandedEdgeIds.length;
        dec.expandedEdgeIds.forEach((id, i) => {
          const frac = n > 1 ? i / (n - 1) : 0;
          ctx.strokeStyle = `hsl(${Math.round(240 - 240 * frac)} 85% 50%)`;
          ctx.lineWidth = 3;
          tracePath([id]);
        });
        ctx.globalAlpha = 1;
        el.dataset.astarEdges = String(n);
      }
    };

    draw();
    map.on('move', draw);
    map.on('resize', draw);
    return () => {
      map.off('move', draw);
      map.off('resize', draw);
    };
  }, [map, origin, report, showAstar, showCandidates, edgesById]);

  return <canvas ref={canvas} className="routing-layer" data-testid="routing-layer" aria-hidden="true" />;
}
