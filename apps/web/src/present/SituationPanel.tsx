import type { EmergencyView, NetworkData, SimCommand } from '@smtf/shared';
import type { ReactNode } from 'react';
import { DispatchPanel } from '../sim/DispatchPanel.tsx';
import { EmergencyPanel } from '../sim/EmergencyPanel.tsx';
import { RoutingControls } from '../sim/RoutingControls.tsx';
import { SCENES, type SceneDef } from './scenes.ts';

// Tab "Tình huống": bấm một dòng là chạy ngay, số liệu của tình huống hiện ngay dưới dòng đó.
interface Props {
  network: NetworkData; emergency: EmergencyView | null; send: (cmd: SimCommand) => Promise<void>;
  scene: SceneDef | null; ready: boolean; onScene: (scene: SceneDef) => void;
}

export function SituationPanel({ network, emergency, send, scene, ready, onScene }: Props) {
  const detail = (id: string): ReactNode => {
    if (id === 'ne-ket') return <RoutingControls send={send} />;
    if (id === 'gating') return <DispatchPanel network={network} send={send} />;
    return null;
  };
  return (
    <>
      <ul className="situations">
        {SCENES.map((s) => {
          const on = s.id === scene?.id;
          return (
            <li key={s.id}>
              <button type="button" data-testid={`scene-${s.id}`} aria-pressed={on} onClick={() => onScene(s)}>
                <b>{s.title}</b>
                <span>{s.caption}</span>
              </button>
              {on && ready && detail(s.id)}
            </li>
          );
        })}
      </ul>
      <EmergencyPanel network={network} emergency={emergency} send={send} />
      <h3>Tự chặn một con đường</h3>
      <p className="hint">Trên bản đồ, bấm vào đoạn đường muốn chặn rồi chọn Chặn đường. Xe sẽ tự tìm lối khác.</p>
    </>
  );
}
