import { fmtVi } from '@smtf/sim';
import type { EmergencyView, NetworkData, SimCommand } from '@smtf/shared';
import { useMemo, useState } from 'react';
import { simStore } from './store.ts';

// Gọi xe cứu thương từ nút biên tới nút biên và hiện thời gian đến có/không ưu tiên (spec 5.4, 6).
type Props = { network: NetworkData; emergency: EmergencyView | null; send: (cmd: SimCommand) => Promise<void> };

const distM = (a: { lon: number; lat: number }, b: { lon: number; lat: number }): number => {
  const R = 6371000;
  const p1 = (a.lat * Math.PI) / 180;
  const p2 = (b.lat * Math.PI) / 180;
  const dp = ((b.lat - a.lat) * Math.PI) / 180;
  const dl = ((b.lon - a.lon) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

function defaultPair(network: NetworkData): [string, string] {
  const b = network.nodes.filter((n) => n.boundary);
  const bset = new Set(b.map((n) => n.id));
  const byId = new Map(network.nodes.map((n) => [n.id, n]));
  const edgeById = new Map(network.edges.map((e) => [e.id, e]));
  const adj = new Map<string, Set<string>>();
  for (const m of network.movements) {
    const a = edgeById.get(m.fromEdge);
    const c = edgeById.get(m.toEdge);
    if (!a || !c) continue;
    const set = adj.get(a.from) ?? new Set<string>();
    set.add(c.to);
    adj.set(a.from, set);
  }
  const reachable = (a: string, z: string): boolean => {
    const seen = new Set([a]);
    const q = [a];
    while (q.length > 0) {
      const u = q.shift()!;
      if (u === z) return true;
      for (const v of adj.get(u) ?? []) if (!seen.has(v)) { seen.add(v); q.push(v); }
    }
    return false;
  };
  const orig = [...new Set(network.edges.filter((e) => bset.has(e.from) && !bset.has(e.to)).map((e) => e.from))].sort();
  const dest = [...new Set(network.edges.filter((e) => !bset.has(e.from) && bset.has(e.to)).map((e) => e.to))].sort();
  for (const a of orig) {
    for (const z of dest) {
      const na = byId.get(a);
      const nz = byId.get(z);
      if (!na || !nz || a === z) continue;
      const d = distM(na, nz);
      if (d > 350 && d < 560 && reachable(a, z)) return [a, z];
    }
  }
  return [orig[0] ?? b[0]?.id ?? '', dest[0] ?? b[1]?.id ?? ''];
}

export function EmergencyPanel({ network, emergency, send }: Props) {
  const boundaries = useMemo(() => network.nodes.filter((n) => n.boundary), [network]);
  const [pair] = useState(() => defaultPair(network));
  const [from, setFrom] = useState(pair[0]);
  const [to, setTo] = useState(pair[1]);
  const fire = (cmd: SimCommand): void => {
    send(cmd).catch((e: unknown) => simStore.getState().fail(e));
  };
  const latest = emergency?.latest ?? null;
  const active = (emergency?.activeIds.length ?? 0) > 0;
  return (
    <section className="emergency-panel" data-testid="emergency-panel" aria-label="Xe cứu thương">
      <h2>Xe cứu thương</h2>
      <div className="row">
        <label>Từ{' '}
          <select data-testid="emergency-from" value={from} onChange={(e) => setFrom(e.target.value)}>
            {boundaries.map((n) => <option key={n.id} value={n.id}>{n.id}</option>)}
          </select>
        </label>
        <label>Đến{' '}
          <select data-testid="emergency-to" value={to} onChange={(e) => setTo(e.target.value)}>
            {boundaries.map((n) => <option key={n.id} value={n.id}>{n.id}</option>)}
          </select>
        </label>
      </div>
      <button
        type="button" data-testid="emergency-call" disabled={from === to}
        onClick={() => fire({ type: 'spawnEmergency', fromNode: from, toNode: to })}
      >
        Gọi cứu thương
      </button>
      {latest && (
        <div className="emergency-latest" data-testid="emergency-latest">
          <dl>
            <dt>Xe</dt><dd>#{latest.vehicleId} từ {latest.fromNode} → {latest.toNode}</dd>
            <dt>Trạng thái</dt>
            <dd data-testid="emergency-status" data-active={String(active)}>
              {latest.arrivalS !== null ? `Đã đến lúc ${fmtVi(latest.arrivalS, 1)} s` : active ? 'Đang chạy' : 'Đang chờ vào mạng'}
            </dd>
            <dt>Thời gian đến (có ưu tiên)</dt>
            <dd data-testid="emergency-arrival" data-value={latest.travelS ?? ''}>
              {latest.travelS !== null ? `${fmtVi(latest.travelS, 1)} giây (thực đo)` : `dự kiến ${fmtVi(latest.estPriorityS, 1)} giây`}
            </dd>
            <dt>Dự kiến không ưu tiên</dt>
            <dd data-testid="emergency-normal-est" data-value={latest.estNoPriorityS}>{fmtVi(latest.estNoPriorityS, 1)} giây</dd>
            <dt>Ưu tiên đèn</dt><dd>{emergency?.priorityEnabled ? 'bật' : 'tắt'}{latest.stoppedAtRed ? ' · đã dừng đèn đỏ' : ''}</dd>
          </dl>
          {emergency && emergency.preemptions.length > 0 && (
            <p className="hint" data-testid="emergency-preemptions">
              Đang chuyển xanh trước: {emergency.preemptions.map((p) => `${p.nodeId} (còn ${fmtVi(p.etaS, 1)} s)`).join(', ')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
