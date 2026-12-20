import { fmtVi } from '@smtf/sim';
import type { SignalControllerView, SignalView } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo, useState } from 'react';

// Lớp vòng pha trên bản đồ (spec mục 5.2): mỗi bộ điều khiển một vòng chia múi theo nhóm pha,
// tô màu trạng thái đèn; hover hiện áp lực từng pha; bấm để chọn và đổi pha tay.
const STATE_COLOR: Readonly<Record<number, string>> = { 0: '#dc2626', 1: '#eab308', 2: '#16a34a' };
const STATE_LABEL: Readonly<Record<number, string>> = { 0: 'đỏ', 1: 'vàng', 2: 'xanh' };

type NodePos = { id: string; lon: number; lat: number };

type Props = {
  map: MapLibreMap | null;
  nodes: readonly NodePos[];
  signals: SignalView | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

function Ring({ ctrl }: { ctrl: SignalControllerView }) {
  const n = Math.max(1, ctrl.groups.length);
  const r = 10;
  const circ = 2 * Math.PI * r;
  const seg = n === 1 ? circ : Math.max(0, circ / n - 3);
  return (
    <svg width={28} height={28} viewBox="0 0 28 28" aria-hidden="true">
      <circle cx={14} cy={14} r={12} fill="rgba(255,255,255,0.85)" stroke="#334155" strokeWidth={1} />
      {ctrl.groups.map((g, i) => (
        <circle
          key={i} cx={14} cy={14} r={r} fill="none"
          stroke={STATE_COLOR[g.state] ?? '#64748b'} strokeWidth={i === ctrl.activeGroup ? 5 : 4}
          strokeDasharray={`${seg} ${Math.max(0, circ - seg)}`} strokeDashoffset={-i * (circ / n)}
          transform="rotate(-90 14 14)"
        />
      ))}
    </svg>
  );
}

export function SignalLayer({ map, nodes, signals, selectedId, onSelect }: Props) {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!map) return;
    const bump = (): void => setTick((t) => t + 1);
    bump();
    map.on('move', bump);
    map.on('resize', bump);
    return () => {
      map.off('move', bump);
      map.off('resize', bump);
    };
  }, [map]);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const items = useMemo(() => {
    if (!map || !signals) return [];
    void tick;
    return signals.controllers.map((ctrl) => {
      let lon = 0;
      let lat = 0;
      let count = 0;
      for (const id of ctrl.nodes) {
        const n = nodeById.get(id);
        if (n) {
          lon += n.lon;
          lat += n.lat;
          count++;
        }
      }
      const p = count > 0 ? map.project([lon / count, lat / count]) : null;
      return { ctrl, x: p?.x ?? 0, y: p?.y ?? 0 };
    });
  }, [map, signals, nodeById, tick]);
  const hover = hoverId ? items.find((it) => it.ctrl.id === hoverId) ?? null : null;

  return (
    <div className="signal-layer" data-testid="signal-layer" data-controllers={items.length}>
      {items.map(({ ctrl, x, y }) => (
        <button
          key={ctrl.id} type="button"
          className={`signal-ring${selectedId === ctrl.id ? ' selected' : ''}`}
          style={{ left: x, top: y }}
          data-testid={`signal-ring-${ctrl.id}`}
          aria-label={`Vòng pha ${ctrl.id}`}
          aria-pressed={selectedId === ctrl.id}
          onMouseEnter={() => setHoverId(ctrl.id)}
          onMouseLeave={() => setHoverId((h) => (h === ctrl.id ? null : h))}
          onFocus={() => setHoverId(ctrl.id)}
          onBlur={() => setHoverId((h) => (h === ctrl.id ? null : h))}
          onClick={() => onSelect(ctrl.id)}
        >
          <Ring ctrl={ctrl} />
        </button>
      ))}
      {hover && (
        <div className="signal-tooltip" data-testid="signal-tooltip" style={{ left: hover.x + 18, top: hover.y + 8 }}>
          <strong>{hover.ctrl.id}</strong> · {hover.ctrl.nodes.join(', ')}
          {hover.ctrl.groups.map((g, gi) => (
            <div key={gi} data-testid={`signal-tooltip-group-${gi}`}>
              {g.phaseIds.join(', ')}: {STATE_LABEL[g.state] ?? '?'} · áp lực {fmtVi(g.pressure, 1)} · chờ {fmtVi(g.waitS, 1)} s
            </div>
          ))}
          {hover.ctrl.manualRemainingS !== null && (
            <div>Điều khiển tay còn {fmtVi(hover.ctrl.manualRemainingS, 1)} s</div>
          )}
        </div>
      )}
    </div>
  );
}
