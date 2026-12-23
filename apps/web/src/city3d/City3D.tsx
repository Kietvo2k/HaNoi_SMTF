import type { NetworkData, SignalView } from '@smtf/shared';
import { useEffect, useRef, useState } from 'react';
import type { OrbitView } from '../map/view-sync.ts';
import type { FramePair } from '../sim/frames.ts';
import './city3d.css';
import { DEFAULT_TIME, parseTime, TIME_ORDER, TIMES, type TimeOfDay } from './lighting.ts';
import type { CityMetaLite, CityUrls, WorkerOut } from './protocol.ts';
import { FpsGovernor, lowerQuality, QUALITY, QUALITY_LABEL, type Quality } from './quality.ts';
import type { CityScene, LiveState, SceneStats } from './scene.ts';
import { customView, type ViewName } from './views.ts';

// Cảnh thành phố 3D (M8): phủ lên bản đồ khi bật chế độ 3D. three.js và worker nạp lười; xe/đèn lấy từ sim đang chạy.
export interface City3DDebug {
  ready: boolean;
  loadMs: number;
  meta: CityMetaLite | null;
  stats(): SceneStats;
  frames(): number;
  setView(name: ViewName): void;
  lookAt(x: number, y: number, dist: number, polar: number, azimuth: number): void;
  setTime(t: TimeOfDay): void;
  signalStates(): Record<string, number>;
  /** Bản chép ảnh chụp xe mới nhất của sim (SNAPSHOT_STRIDE số mỗi xe), cho kiểm thử vị trí xe so với đường. */
  vehicleSnapshot(): number[];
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

const isQuality = (q: string | null): q is Quality => q === 'dep' || q === 'can-bang' || q === 'nhe';

/** Nấc mặc định: Nhẹ nếu GPU là bộ vẽ phần mềm, ngược lại Cân bằng. `chosen` = người dùng/URL đã chọn tường minh. */
function initialQuality(): { q: Quality; chosen: boolean } {
  const q = new URLSearchParams(window.location.search).get('quality');
  if (isQuality(q)) return { q, chosen: true };
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // trả chỗ ngay cho cảnh thật
    if (/swiftshader|llvmpipe|software/i.test(name)) return { q: 'nhe', chosen: false };
  } catch { /* không đọc được GPU: dùng nấc cân bằng */ }
  return { q: 'can-bang', chosen: false };
}


interface Props {
  enabled: boolean;
  network: NetworkData;
  frames: FramePair;
  signals: SignalView | null;
  emergencyIds: readonly number[];
  showVehicles: boolean;
  view: { current: OrbitView | null };
  scenarioId: string;
  focus: { x: number; y: number } | null;
  onPickGround(x: number, north: number): void;
}

export function City3D({ enabled, network, frames, signals, emergencyIds, showVehicles, view, scenarioId, focus, onPickGround }: Props) {
  const host = useRef<HTMLDivElement>(null);
  // Hàm khởi tạo của useState chỉ chạy một lần: dò GPU tạo hẳn một ngữ cảnh WebGL, gọi mỗi lần render sẽ làm trình duyệt cắt cảnh.
  const [first] = useState(initialQuality);
  const [quality, setQuality] = useState<Quality>(first.q);
  const chosen = useRef(first.chosen);
  const [time, setTime] = useState<TimeOfDay>(() => parseTime(new URLSearchParams(window.location.search).get('time')));
  const [progress, setProgress] = useState({ p: 0, label: 'Chuẩn bị' });
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [hint, setHint] = useState('');
  const [full, setFull] = useState(() => new URLSearchParams(window.location.search).has('full'));
  const live = useRef<LiveState>({ frames, signals, ambulances: new Set(), showVehicles });
  live.current.frames = frames;
  live.current.signals = signals;
  live.current.showVehicles = showVehicles;
  live.current.ambulances = new Set(emergencyIds);
  const sceneRef = useRef<CityScene | null>(null);
  const timeRef = useRef(time);
  timeRef.current = time;

  const pickRef = useRef(onPickGround);
  pickRef.current = onPickGround;
  const focusRef = useRef(focus);
  focusRef.current = focus;

  useEffect(() => {
    sceneRef.current?.setTime(time);
  }, [time]);

  // Trời theo buổi đang mô phỏng: sáng sớm nắng xiên, trưa nắng đứng, tối lên đèn. Người dùng vẫn đổi được bằng nút.
  const firstScenario = useRef(true);
  useEffect(() => {
    const fromUrl = firstScenario.current && new URLSearchParams(window.location.search).has('time');
    firstScenario.current = false;
    if (!fromUrl) setTime(scenarioId === 'trua' ? 'ngay' : scenarioId === 'toi-cuoi-tuan' ? 'dem' : 'gio-vang');
  }, [scenarioId]);

  useEffect(() => { sceneRef.current?.setFocus(focus); }, [focus]);

  useEffect(() => {
    if (!enabled || !host.current) return;
    const el = host.current;
    let cancelled = false;
    let scene: CityScene | null = null;
    let worker: Worker | null = null;
    let timer = 0;
    setReady(false);
    setError('');
    setHint('');
    setProgress({ p: 0, label: 'Chuẩn bị' });
    const t0 = performance.now();
    const gov = new FpsGovernor();
    const debug: City3DDebug = {
      ready: false, loadMs: 0, meta: null, quality, frames: () => 0,
      stats: () => ({ fps: 0, calls: 0, triangles: 0, geometries: 0, textures: 0 }), setView: () => {}, lookAt: () => {},
      setTime: () => {}, signalStates: () => ({}),
      vehicleSnapshot: () => { const f = live.current.frames.curr; return f ? Array.from(f.buf.subarray(0, f.count * 6)) : []; },
    };
    const debugOn = new URLSearchParams(window.location.search).has('debug');
    const hook = {
      layerActive: false,
      get firstVehiclesFrameAt() { return scene?.firstVehiclesFrameAt ?? null; },
      get frames() { return scene?.framesSinceReset ?? 0; },
      get fps() { return scene?.stats().fps ?? 0; },
      get vehicles() { return scene?.vehicleStats.vehicles ?? 0; },
      get byClass(): [number, number, number] { return scene?.vehicleStats.byClass ?? [0, 0, 0]; },
      pitch: () => (scene ? scene.pitchDeg() : 0),
      resetFps: () => scene?.resetFps(),
    };
    if (debugOn) {
      window.__city3d = debug;
      window.__smtf3d = hook as unknown as NonNullable<Window['__smtf3d']>;
    }

    void (async () => {
      try {
        const [{ CityScene: Scene }, urls] = await Promise.all([import('./scene.ts'), resolveUrls()]);
        if (cancelled) return;
        scene = new Scene(el, { quality, time: timeRef.current, network, live, view: view.current, onPickGround: (x, n) => pickRef.current(x, n) });
        scene.setFocus(focusRef.current);
        sceneRef.current = scene;
        const s = scene;
        hook.layerActive = true;
        debug.stats = () => s.stats();
        debug.frames = () => s.frameCount;
        debug.setView = (n) => s.setView(n);
        debug.lookAt = (x, y, d, p, a) => s.setView(customView(x, y, d, p, a));
        debug.setTime = (t) => setTime(t);
        debug.signalStates = () => Object.fromEntries(s.signalStates());
        timer = window.setInterval(() => {
          if (debug.ready && gov.feed(s.stats().fps, 500) === 'suggest') onLowFps();
        }, 500);
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<WorkerOut>) => {
          const m = e.data;
          if (cancelled) return;
          if (m.t === 'progress') setProgress({ p: m.p, label: m.label });
          else if (m.t === 'mesh') s.addMesh(m);
          else if (m.t === 'meta') { s.setMeta(m.meta); debug.meta = m.meta; }
          else if (m.t === 'anchors') s.setAnchors(m.anchors);
          else if (m.t === 'trees') s.setTrees(m.pts);
          else if (m.t === 'lamps') s.setLamps(m.pts);
          else if (m.t === 'df') s.setRiverField(m.nx, m.ny, m.data, m.box);
          else if (m.t === 'deck') s.setDeck(m);
          else if (m.t === 'bank') s.setBank(m.nx, m.ny, m.data, m.box);
          else if (m.t === 'error') setError(m.message);
          else if (m.t === 'done') {
            debug.loadMs = performance.now() - t0;
            debug.ready = true;
            setProgress({ p: 1, label: 'Xong' });
            setReady(true);
          }
        };
        worker.onerror = (ev) => setError(ev.message || 'Lỗi worker');
        worker.postMessage({ t: 'start', urls, treeDensity: QUALITY[quality].trees, detail: QUALITY[quality].detail });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    })();

    // FPS thấp kéo dài: nếu nấc là mặc định thì tự hạ một bậc; nếu người dùng đã chọn thì chỉ gợi ý.
    function onLowFps(): void {
      const lower = lowerQuality(quality);
      if (!lower) return;
      if (!chosen.current) {
        setHint(`FPS thấp nên đã chuyển sang nấc ${QUALITY_LABEL[lower]}.`);
        setQuality(lower);
      } else {
        setHint(`FPS đang thấp. Có thể chọn nấc ${QUALITY_LABEL[lower]} để mượt hơn.`);
      }
    }

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      worker?.terminate();
      hook.layerActive = false;
      sceneRef.current = null;
      if (scene) view.current = scene.orbit();
      scene?.dispose();
      scene = null;
      if (window.__city3d === debug) delete window.__city3d;
      if (window.__smtf3d === (hook as unknown)) {
        // Tắt 3D: giữ móc gỡ lỗi M7 ở trạng thái nghỉ (lớp 3D không hoạt động, camera 2D phẳng).
        window.__smtf3d = {
          layerActive: false, firstVehiclesFrameAt: null, frames: 0, fps: 0, vehicles: 0, byClass: [0, 0, 0], pitch: () => 0, resetFps: () => {},
        } as unknown as NonNullable<Window['__smtf3d']>;
      }
    };
  }, [enabled, quality, network, live, view]);

  if (!enabled) return null;
  return (
    <div
      ref={host} data-testid="city3d" data-ready={ready ? 'true' : 'false'} data-quality={quality} data-time={time}
      className={`city3d${full ? ' city3d--full' : ''}`}
    >
      {!ready && !error && (
        <div role="status" data-testid="city3d-loading" className="city3d-loading">
          <div className="city3d-loading-text">Đang dựng Hà Nội 3D: {progress.label}</div>
          <div className="city3d-progress">
            <div className="city3d-progress-bar" style={{ width: `${Math.round(progress.p * 100)}%` }} />
          </div>
        </div>
      )}
      {error && (
        <div role="alert" data-testid="city3d-error" className="city3d-error">
          Không dựng được cảnh 3D: {error}
        </div>
      )}
      {hint && (
        <div role="status" data-testid="city3d-hint" className="city3d-hint">
          <span>{hint}</span>
          <button type="button" className="city3d-btn" onClick={() => setHint('')}>Đóng</button>
        </div>
      )}
      <div className="city3d-toolbar" data-testid="city3d-toolbar" role="toolbar" aria-label="Điều khiển cảnh 3D">
        <button
          type="button" className="city3d-btn" data-testid="city3d-full" aria-pressed={full} onClick={() => setFull(!full)}
        >{full ? 'Thu nhỏ' : 'Toàn màn hình'}</button>
        <details className="city3d-options">
          <summary data-testid="city3d-options">Ánh sáng và chất lượng</summary>
          <div>
            <span role="group" aria-label="Thời điểm trong ngày" className="city3d-seg">
              {TIME_ORDER.map((t) => (
                <button
                  key={t} type="button" className="city3d-seg-btn"
                  data-testid={`city3d-time-${t}`} aria-pressed={time === t} onClick={() => setTime(t)}
                >{TIMES[t].label}</button>
              ))}
            </span>
            <label className="city3d-field">
              <span className="city3d-field-label">Chất lượng</span>
              <select
                className="city3d-select" data-testid="city3d-quality" aria-label="Chất lượng" value={quality}
                onChange={(e) => { chosen.current = true; setQuality(e.target.value as Quality); }}
              >
                {(Object.keys(QUALITY_LABEL) as Quality[]).map((q) => <option key={q} value={q}>{QUALITY_LABEL[q]}</option>)}
              </select>
            </label>
          </div>
        </details>
      </div>
    </div>
  );
}

export { DEFAULT_TIME };
