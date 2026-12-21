import { useEffect, useRef, useState } from 'react';
import type { CityScene, Quality, SceneStats } from './scene.ts';
import { customView, type ViewName } from './views.ts';
import type { CityMetaLite, CityUrls, WorkerOut } from './protocol.ts';

// Cảnh thành phố 3D (M8): phủ lên bản đồ khi bật chế độ 3D. three.js và worker nạp lười.
export interface City3DDebug {
  ready: boolean;
  loadMs: number;
  meta: CityMetaLite | null;
  stats(): SceneStats;
  frames(): number;
  setView(name: ViewName): void;
  lookAt(x: number, y: number, dist: number, polar: number, azimuth: number): void;
  quality: Quality;
}
declare global {
  interface Window { __city3d?: City3DDebug }
}

async function resolveUrls(): Promise<CityUrls> {
  const [buildings, roads, water, green, trees, lamps, meta, network] = await Promise.all([
    import('../../../../data/hoan-kiem/city/buildings.json?url'),
    import('../../../../data/hoan-kiem/city/roads.json?url'),
    import('../../../../data/hoan-kiem/city/water.json?url'),
    import('../../../../data/hoan-kiem/city/green.json?url'),
    import('../../../../data/hoan-kiem/city/trees.json?url'),
    import('../../../../data/hoan-kiem/city/lamps.json?url'),
    import('../../../../data/hoan-kiem/city/meta.json?url'),
    import('../../../../data/hoan-kiem/network.json?url'),
  ]);
  return {
    buildings: buildings.default, roads: roads.default, water: water.default, green: green.default,
    trees: trees.default, lamps: lamps.default, meta: meta.default, network: network.default,
  };
}

function initialQuality(): Quality {
  const q = new URLSearchParams(window.location.search).get('quality');
  if (q === 'dep' || q === 'can-bang' || q === 'nhe') return q;
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (/swiftshader|llvmpipe|software/i.test(name)) return 'nhe';
  } catch { /* không đọc được GPU: dùng nấc cân bằng */ }
  return 'can-bang';
}

const QUALITY_LABEL: Record<Quality, string> = { dep: 'Đẹp', 'can-bang': 'Cân bằng', nhe: 'Nhẹ' };

export function City3D({ enabled }: { enabled: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [quality, setQuality] = useState<Quality>(initialQuality);
  const [progress, setProgress] = useState({ p: 0, label: 'Chuẩn bị' });
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [full, setFull] = useState(() => new URLSearchParams(window.location.search).has('full'));

  useEffect(() => {
    if (!enabled || !host.current) return;
    const el = host.current;
    let cancelled = false;
    let scene: CityScene | null = null;
    let worker: Worker | null = null;
    setReady(false);
    setError('');
    setProgress({ p: 0, label: 'Chuẩn bị' });
    const t0 = performance.now();
    const debug: City3DDebug = {
      ready: false, loadMs: 0, meta: null, quality, frames: () => 0,
      stats: () => ({ fps: 0, calls: 0, triangles: 0, geometries: 0, textures: 0 }), setView: () => {}, lookAt: () => {},
    };
    if (new URLSearchParams(window.location.search).has('debug')) window.__city3d = debug;

    void (async () => {
      try {
        const [{ CityScene: Scene, QUALITY }, urls] = await Promise.all([import('./scene.ts'), resolveUrls()]);
        if (cancelled) return;
        scene = new Scene(el, quality);
        const s = scene;
        debug.stats = () => s.stats();
        debug.frames = () => s.frameCount;
        debug.setView = (n) => s.setView(n);
        debug.lookAt = (x, y, d, p, a) => s.setView(customView(x, y, d, p, a));
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<WorkerOut>) => {
          const m = e.data;
          if (cancelled) return;
          if (m.t === 'progress') setProgress({ p: m.p, label: m.label });
          else if (m.t === 'mesh') s.addMesh(m);
          else if (m.t === 'meta') { s.setMeta(m.meta); debug.meta = m.meta; }
          else if (m.t === 'trees') s.setTrees(m.pts);
          else if (m.t === 'lamps') s.setLamps(m.pts);
          else if (m.t === 'error') setError(m.message);
          else if (m.t === 'done') {
            debug.loadMs = performance.now() - t0;
            debug.ready = true;
            setProgress({ p: 1, label: 'Xong' });
            setReady(true);
          }
        };
        worker.onerror = (ev) => setError(ev.message || 'Lỗi worker');
        worker.postMessage({ t: 'start', urls, treeDensity: QUALITY[quality].trees });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    })();

    return () => {
      cancelled = true;
      worker?.terminate();
      scene?.dispose();
      if (window.__city3d === debug) delete window.__city3d;
    };
  }, [enabled, quality]);

  if (!enabled) return null;
  return (
    <div
      ref={host} data-testid="city3d" data-ready={ready ? 'true' : 'false'} data-quality={quality}
      style={{ position: full ? 'fixed' : 'absolute', inset: 0, zIndex: full ? 80 : 40, background: '#e9d9b8', overflow: 'hidden' }}
    >
      {!ready && !error && (
        <div role="status" data-testid="city3d-loading" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', zIndex: 3, width: 300, padding: '16px 18px', borderRadius: 12, background: 'rgba(36,30,24,0.82)', color: '#fff4dc', font: '14px system-ui,sans-serif' }}>
          <div style={{ marginBottom: 8 }}>Đang dựng Hà Nội 3D: {progress.label}</div>
          <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.2)' }}>
            <div style={{ height: 6, borderRadius: 3, background: '#f2b45a', width: `${Math.round(progress.p * 100)}%` }} />
          </div>
        </div>
      )}
      {error && (
        <div role="alert" data-testid="city3d-error" style={{ position: 'absolute', left: 12, top: 12, zIndex: 3, padding: '8px 12px', borderRadius: 8, background: '#fff', color: '#b91c1c', font: '13px system-ui,sans-serif' }}>
          Không dựng được cảnh 3D: {error}
        </div>
      )}
      <button type="button" data-testid="city3d-full" onClick={() => setFull(!full)} style={{ position: 'absolute', right: 12, top: 52, zIndex: 3 }}>
        {full ? 'Thu nhỏ' : 'Toàn màn hình'}
      </button>
      <label style={{ position: 'absolute', right: 12, top: 12, zIndex: 3, padding: '6px 10px', borderRadius: 8, background: 'rgba(36,30,24,0.72)', color: '#fff4dc', font: '12px system-ui,sans-serif' }}>
        Chất lượng{' '}
        <select data-testid="city3d-quality" value={quality} onChange={(e) => setQuality(e.target.value as Quality)} style={{ marginLeft: 4 }}>
          {(Object.keys(QUALITY_LABEL) as Quality[]).map((q) => <option key={q} value={q}>{QUALITY_LABEL[q]}</option>)}
        </select>
      </label>
    </div>
  );
}
