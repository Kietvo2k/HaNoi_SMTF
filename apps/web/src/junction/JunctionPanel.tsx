import type { NetworkData, SimCommand } from '@smtf/shared';
import { useEffect, useMemo, useState } from 'react';
import { approachStates, buildApproachIndex } from '../city3d/signal-logic.ts';
import { roadMap } from '../sim/display.ts';
import { fmtSo } from '../sim/format.ts';
import type { FramePair } from '../sim/frames.ts';
import { GreenWaveChart } from '../sim/GreenWaveChart.tsx';
import { layersStore, useLayers } from '../sim/layers-store.ts';
import { useSimStore } from '../sim/store.ts';
import type { SelectedVehicle } from '../sim/vehicle-pick.ts';
import { JunctionCamera } from './JunctionCamera.tsx';
import { JunctionLog } from './JunctionLog.tsx';
import { IncomingList } from './IncomingList.tsx';
import { countApproaches, incomingVehicles, WATCH_M, type ApproachCount, type Incoming, type Junction } from './model.ts';
import { PhaseTable } from './PhaseTable.tsx';

// Tab "Giao lộ": bấm một giao lộ là thấy camera nhận diện xe, lượng xe từng hướng, AI đang cho hướng nào đi và vì sao.
const STATE = ['Đỏ', 'Vàng', 'Xanh'];
const VIOLATION_SHOW_S = 12;
const NO_IDS: readonly number[] = [];

interface Props {
  network: NetworkData; junctions: readonly Junction[]; selectedId: string | null; onSelect(id: string): void;
  frames: FramePair; send(cmd: SimCommand): Promise<void>; trackedId: number | null; onTrack(v: SelectedVehicle | null): void;
}

export function JunctionPanel({ network, junctions, selectedId, onSelect, frames, send, trackedId, onTrack }: Props) {
  const signals = useSimStore((s) => s.signals);
  const simTimeS = useSimStore((s) => s.stats?.simTimeS ?? 0);
  const violations = useSimStore((s) => s.violations);
  const ambulances = useSimStore((s) => s.emergency?.activeIds ?? NO_IDS);
  const greenWave = useLayers((s) => s.greenWave);
  const junction = junctions.find((j) => j.id === selectedId) ?? junctions[0] ?? null;
  const [facing, setFacing] = useState<string | null>(null);
  const [counts, setCounts] = useState<ReadonlyMap<string, ApproachCount>>(new Map());
  const [incoming, setIncoming] = useState<readonly Incoming[]>([]);
  const index = useMemo(() => buildApproachIndex(network), [network]);

  useEffect(() => {
    if (!junction) return;
    const read = (): void => {
      if (!frames.curr) return;
      setCounts(countApproaches(junction, roadMap(), frames.curr));
      setIncoming(incomingVehicles(junction, roadMap(), frames.curr));
    };
    read();
    const h = setInterval(read, 500);
    return () => clearInterval(h);
  }, [junction, frames]);

  if (!junction || !signals) return <p className="empty-state">Đang tải giao lộ…</p>;
  const controller = signals.controllers.find((c) => c.id === junction.id) ?? null;
  const approach = junction.approaches.find((a) => a.edgeId === facing) ?? junction.approaches[0] ?? null;
  const lamps = approachStates(index, signals);
  const violators = new Set(violations.filter((v) => v.kind === 'red_light' && simTimeS - v.simTime < VIOLATION_SHOW_S).map((v) => v.vehicleId));
  const total = [...counts.values()].reduce((s, c) => s + c.total, 0);
  const waiting = [...counts.values()].reduce((s, c) => s + c.waiting, 0);

  return (
    <div className="junction" data-testid="signal-panel">
      <label className="junction-pick">
        <span className="sr-only">Giao lộ</span>
        <select data-testid="signal-controller" value={junction.id} onChange={(e) => onSelect(e.target.value)}>
          <optgroup label="Có đèn tín hiệu">
            {junctions.filter((j) => j.signal).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
          </optgroup>
          <optgroup label="Không đèn">
            {junctions.filter((j) => !j.signal).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
          </optgroup>
        </select>
      </label>

      <JunctionCamera
        network={network} junction={junction} approach={approach} frames={frames}
        signals={signals} violators={violators} ambulances={ambulances} trackedId={trackedId}
      />
      <p className="camera-note">
        <b data-testid="junction-total" data-value={total}>{fmtSo(total)} xe</b> đang tới, {fmtSo(waiting)} xe đang chờ.
        Hình dựng từ mô phỏng, không phải camera thật.
      </p>

      <table className="approach-table">
        <thead><tr><th>Hướng vào</th><th>Đang tới</th><th>Đang chờ</th>{junction.signal && <th>Đèn</th>}</tr></thead>
        <tbody>
          {junction.approaches.map((a) => {
            const c = counts.get(a.edgeId);
            const st = lamps.get(a.edgeId) ?? 0;
            return (
              <tr key={a.edgeId} data-testid="junction-approach">
                <td>
                  <button type="button" className="link" aria-pressed={a.edgeId === approach?.edgeId} onClick={() => setFacing(a.edgeId)}>
                    {a.street} <span>từ {a.from}</span>
                  </button>
                </td>
                <td>{fmtSo(c?.total ?? 0)}</td>
                <td>{fmtSo(c?.waiting ?? 0)}</td>
                {junction.signal && <td className={`lamp-text s${st}`}>{STATE[st]}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="hint">Đếm trong {WATCH_M} m trước nút. Bấm một hướng để xoay camera về hướng đó.</p>

      <IncomingList junction={junction} items={incoming} trackedId={trackedId} onTrack={onTrack} />

      {controller
        ? <PhaseTable network={network} controller={controller} mode={signals.mode} send={send} />
        : <p className="empty-state">Giao lộ này không có đèn. Xe tự nhường nhau nên AI chỉ theo dõi.</p>}
      <JunctionLog network={network} junction={junction} controller={controller} mode={signals.mode} />
      <details open={greenWave} onToggle={(e) => layersStore.getState().setLayer('greenWave', e.currentTarget.open)}>
        <summary data-testid="layer-green-wave">Đèn các nút liền nhau có nối xanh không</summary>
        {greenWave && <GreenWaveChart signals={signals} simTimeS={simTimeS} />}
      </details>
    </div>
  );
}
