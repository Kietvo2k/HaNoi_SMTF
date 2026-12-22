import type { Basemap, NetworkData, SignalMode, SimStats } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { NetworkMap } from '../map/NetworkMap.tsx';
import { VehicleLayer } from '../sim/VehicleLayer.tsx';
import { formatPct, isSynced, pctDiff, SYNCING_TEXT } from './compare-kpi.ts';
import { loadCompare, useCompareWorkers } from './compare-sim.ts';

const vi0 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const vi1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const MODE_OPTIONS: ReadonlyArray<{ id: SignalMode; label: string }> = [
  { id: 'fixed', label: 'Giờ cố định' },
  { id: 'actuated', label: 'Cảm ứng' },
  { id: 'max-pressure', label: 'AI áp lực' },
];
const FALLBACK_SCENARIOS = [
  { id: 'sang-cao-diem', name: 'Sáng cao điểm' },
  { id: 'cao-diem-tang-dan', name: 'Cao điểm tăng dần' },
  { id: 'trua', name: 'Buổi trưa' },
  { id: 'toi-cuoi-tuan', name: 'Tối cuối tuần (phố đi bộ)' },
];
const modeLabel = (m: SignalMode): string => MODE_OPTIONS.find((x) => x.id === m)?.label ?? m;

interface KpiRow {
  key: string;
  label: string;
  get: (s: SimStats | null) => number | null;
  fmt: (v: number) => string;
}
const KPI_ROWS: readonly KpiRow[] = [
  { key: 'active', label: 'Xe đang chạy', get: (s) => s?.active ?? null, fmt: (v) => vi0.format(v) },
  { key: 'arrived', label: 'Xe đã đến', get: (s) => s?.arrived ?? null, fmt: (v) => vi0.format(v) },
  { key: 'trip', label: 'Thời gian chuyến TB (s)', get: (s) => s?.avgTripS ?? null, fmt: (v) => vi1.format(v) },
  { key: 'wait', label: 'Thời gian chờ TB (s)', get: (s) => s?.kpi?.avgWaitS ?? null, fmt: (v) => vi1.format(v) },
  { key: 'queue', label: 'Hàng đợi dài nhất (xe)', get: (s) => s?.kpi?.maxQueue ?? null, fmt: (v) => vi0.format(v) },
  { key: 'throughput', label: 'Thông lượng (PCU/phút)', get: (s) => s?.kpi?.throughputPcuPerMin ?? null, fmt: (v) => vi1.format(v) },
  { key: 'avoided', label: 'Xe né kẹt', get: (s) => s?.kpi?.avoidedJams ?? null, fmt: (v) => vi0.format(v) },
];

type Props = { network: NetworkData; basemap: Basemap; autoRun?: boolean };

export function CompareView({ network, basemap, autoRun = false }: Props) {
  const cmp = useCompareWorkers();
  const leftScenarios = useStore(cmp.leftStore, (s) => s.scenarios);
  const rightScenarios = useStore(cmp.rightStore, (s) => s.scenarios);
  const leftStats = useStore(cmp.leftStore, (s) => s.stats);
  const rightStats = useStore(cmp.rightStore, (s) => s.stats);
  const leftInfo = useStore(cmp.leftStore, (s) => s.scenario);
  const rightInfo = useStore(cmp.rightStore, (s) => s.scenario);
  const leftError = useStore(cmp.leftStore, (s) => s.lastError);
  const rightError = useStore(cmp.rightStore, (s) => s.lastError);
  const [scenarioId, setScenarioId] = useState('sang-cao-diem');
  const [seed, setSeed] = useState(1);
  const [leftMode, setLeftMode] = useState<SignalMode>('fixed');
  const [rightMode, setRightMode] = useState<SignalMode>('max-pressure');
  const [mapLeft, setMapLeft] = useState<MapLibreMap | null>(null);
  const [mapRight, setMapRight] = useState<MapLibreMap | null>(null);
  const onMapLeft = useCallback((m: MapLibreMap | null) => setMapLeft(m), []);
  const onMapRight = useCallback((m: MapLibreMap | null) => setMapRight(m), []);
  const noopEdge = useCallback(() => {}, []);
  const ready = leftScenarios.length > 0 && rightScenarios.length > 0;
  const running = leftStats?.running ?? false;
  const fire = (fn: () => Promise<void>): void => {
    fn().catch((e: unknown) => {
      cmp.leftStore.getState().fail(e);
      cmp.rightStore.getState().fail(e);
    });
  };
  const loadAndPlay = (): void => fire(() => loadCompare(cmp, { scenarioId, seed, leftMode, rightMode, play: true }));
  // Người dùng thường: vào là hai bên tự chạy; đổi kịch bản thì tự nạp lại. Nút Nạp, Chạy chỉ dành cho kiểm thử.
  const started = useRef('');
  useEffect(() => {
    if (!autoRun || !ready || started.current === scenarioId) return;
    started.current = scenarioId;
    loadAndPlay();
  });
  const togglePlay = (): void => fire(() => cmp.sendBoth({ type: running ? 'pause' : 'play' }));
  const changeMode = (side: 'left' | 'right', mode: SignalMode): void => {
    const nextLeft = side === 'left' ? mode : leftMode;
    const nextRight = side === 'right' ? mode : rightMode;
    if (side === 'left') setLeftMode(mode);
    else setRightMode(mode);
    if (leftInfo && rightInfo) {
      // Đổi chế độ khi đang chạy/đã nạp: nạp lại cả hai bên từ cùng seed để so công bằng từ cùng điểm xuất phát.
      const wasRunning = leftStats?.running ?? false;
      fire(() => loadCompare(cmp, {
        scenarioId: leftInfo.id, seed: leftInfo.seed, leftMode: nextLeft, rightMode: nextRight, play: wasRunning,
      }));
    }
  };
  const options = leftScenarios.length > 0 ? leftScenarios : FALLBACK_SCENARIOS;
  const scenarioName = leftInfo ? options.find((s) => s.id === leftInfo.id)?.name ?? leftInfo.id : 'chưa nạp';
  const trim = (v: number | null): string => (v === null ? '' : String(Math.round(v * 100) / 100));
  const synced = isSynced(leftStats?.simTimeS, rightStats?.simTimeS);

  return (
    <div className="compare" data-testid="compare-view">
      <section className="compare-controls" aria-label="Điều khiển so sánh">
        <div className="row">
          <label>Kịch bản{' '}
            <select data-testid="compare-scenario" value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
              {options.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          {!autoRun && <label>Seed{' '}
            <input data-testid="compare-seed" type="number" min={0} value={seed}
              onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
          </label>}
          <label>Trái{' '}
            <select data-testid="compare-mode-left" value={leftMode} onChange={(e) => changeMode('left', e.target.value as SignalMode)}>
              {MODE_OPTIONS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <label>Phải{' '}
            <select data-testid="compare-mode-right" value={rightMode} onChange={(e) => changeMode('right', e.target.value as SignalMode)}>
              {MODE_OPTIONS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          {!autoRun && <button type="button" className="primary" data-testid="compare-load" disabled={!ready} onClick={loadAndPlay}>Nạp &amp; chạy</button>}
          {!autoRun && <button type="button" data-testid="compare-play" disabled={!leftInfo || !rightInfo} onClick={togglePlay}>
            {running ? 'Tạm dừng' : 'Chạy'}
          </button>}
        </div>
        {(leftError || rightError) && (
          <p role="alert" className="alert" data-testid="compare-error">{leftError?.message ?? rightError?.message}</p>
        )}
      </section>
      <div className="compare-panes">
        <section className="compare-pane" data-testid="compare-pane-left" data-seed={leftInfo?.seed ?? ''}>
          <h2>Trái: {modeLabel(leftMode)}</h2>
          <div className="compare-map">
            <NetworkMap network={network} basemap={basemap} onSelectEdge={noopEdge} onMapReady={onMapLeft} />
            <VehicleLayer map={mapLeft} frames={cmp.framesLeft} origin={leftInfo?.origin ?? null} />
          </div>
        </section>
        <section className="compare-pane" data-testid="compare-pane-right" data-seed={rightInfo?.seed ?? ''}>
          <h2>Phải: {modeLabel(rightMode)}</h2>
          <div className="compare-map">
            <NetworkMap network={network} basemap={basemap} onSelectEdge={noopEdge} onMapReady={onMapRight} />
            <VehicleLayer map={mapRight} frames={cmp.framesRight} origin={rightInfo?.origin ?? null} />
          </div>
        </section>
      </div>
      <section className="compare-kpis" aria-label="KPI so sánh">
        <h2>Kết quả hai bên, kịch bản {scenarioName}</h2>
        <p className="hint">
          Thời gian mô phỏng: trái <span data-testid="compare-time-left" data-value={leftStats?.simTimeS ?? ''}>{leftStats ? vi1.format(leftStats.simTimeS) : '—'}</span> s
          {' · '}phải <span data-testid="compare-time-right" data-value={rightStats?.simTimeS ?? ''}>{rightStats ? vi1.format(rightStats.simTimeS) : '—'}</span> s
        </p>
        <table>
          <thead>
            <tr><th>KPI</th><th>Trái ({modeLabel(leftMode)})</th><th>Phải ({modeLabel(rightMode)})</th><th>Chênh lệch %</th></tr>
          </thead>
          <tbody>
            {KPI_ROWS.map((row) => {
              const l = row.get(leftStats);
              const r = row.get(rightStats);
              const diff = synced ? pctDiff(l, r) : null;
              return (
                <tr key={row.key}>
                  <td>{row.label}</td>
                  <td data-testid={`compare-kpi-${row.key}-left`} data-value={trim(l)}>{l === null ? '—' : row.fmt(l)}</td>
                  <td data-testid={`compare-kpi-${row.key}-right`} data-value={trim(r)}>{r === null ? '—' : row.fmt(r)}</td>
                  <td data-testid={`compare-kpi-${row.key}-diff`} data-synced={synced ? 'true' : 'false'}
                    data-value={diff === null ? '' : String(Math.round(diff * 100) / 100)}>
                    {synced ? formatPct(diff) : SYNCING_TEXT}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
