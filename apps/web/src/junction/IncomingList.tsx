import { fmtSo } from '../sim/format.ts';
import type { SelectedVehicle } from '../sim/vehicle-pick.ts';
import type { Incoming, Junction } from './model.ts';

// Xe đang chạy vào giao lộ, gần vạch nhất đứng trước. Bấm một xe để bản đồ bám theo xe đó.
const KIND = ['Xe máy', 'Ô tô', 'Buýt'];
const SHOWN = 6;

interface Props { junction: Junction; items: readonly Incoming[]; trackedId: number | null; onTrack(v: SelectedVehicle | null): void }

export function IncomingList({ junction, items, trackedId, onTrack }: Props) {
  const street = (edgeId: string): string => junction.approaches.find((a) => a.edgeId === edgeId)?.street ?? '';
  return (
    <section aria-label="Xe đang chạy vào">
      <h3>Xe đang chạy vào</h3>
      {items.length === 0
        ? <p className="empty-state">Chưa có xe nào trong tầm 80 m.</p>
        : (
          <table className="incoming" data-testid="incoming">
            <thead><tr><th>Xe</th><th>Từ phố</th><th>Còn</th><th>km/h</th></tr></thead>
            <tbody>
              {items.slice(0, SHOWN).map((v) => (
                <tr key={v.id}>
                  <td>
                    <button
                      type="button" className="link" aria-pressed={trackedId === v.id}
                      onClick={() => onTrack(trackedId === v.id ? null : {
                        id: v.id, cls: v.cls, clsLabel: (KIND[v.cls] ?? 'Xe').toLowerCase(), speedMs: v.speedMs,
                        edgeId: v.edgeId, roadName: street(v.edgeId), zoomIn: true,
                      })}
                    >
                      {KIND[v.cls] ?? 'Xe'} #{v.id}
                    </button>
                  </td>
                  <td>{street(v.edgeId)}</td>
                  <td>{fmtSo(Math.round(v.distM))} m</td>
                  <td>{fmtSo(Math.round(v.speedMs * 3.6))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      <p className="hint">Bấm một xe để bản đồ bám theo xe đó.{items.length > SHOWN ? ` Còn ${fmtSo(items.length - SHOWN)} xe ở xa hơn.` : ''}</p>
    </section>
  );
}
