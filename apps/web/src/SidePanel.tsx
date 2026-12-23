import type { NetworkData } from '@smtf/shared';
import { useState } from 'react';
import type { Junction } from './junction/model.ts';
import type { EdgeProps } from './map/network-geojson.ts';
import type { SceneDef } from './present/scenes.ts';
import { useClosedEdges } from './sim/closed-store.ts';
import { setEdgeClosed } from './sim/edge-commands.ts';
import { fmtSo } from './sim/format.ts';
import { InfoTabs, type InfoTab } from './sim/InfoTabs.tsx';
import { SelectedVehiclePanel } from './sim/SelectedVehiclePanel.tsx';
import { SimControls } from './sim/SimControls.tsx';
import type { SimHandle } from './sim/useSim.ts';
import type { SelectedVehicle } from './sim/vehicle-pick.ts';

interface Props {
  network: NetworkData; sim: SimHandle; junctions: readonly Junction[]; junctionId: string | null; onJunction(id: string): void;
  tab: InfoTab; onTab(tab: InfoTab): void; scene: SceneDef | null; sceneReady: boolean; onScene(s: SceneDef): void;
  edge: EdgeProps | null; onClearEdge(): void; vehicle: SelectedVehicle | null; onVehicle(v: SelectedVehicle | null): void;
}

export function SidePanel(p: Props) {
  const [open, setOpen] = useState(true);
  return (
    <aside className={`side-panel${open ? '' : ' collapsed'}`} aria-label="Bảng theo dõi">
      <button
        type="button" className="panel-toggle" data-testid="panel-toggle" aria-expanded={open} aria-controls="panel-body"
        onClick={() => setOpen(!open)}
      >
        {open ? 'Ẩn bảng' : 'Hiện bảng'}
      </button>
      <div className="panel-body" id="panel-body" hidden={!open}>
        <SimControls restart={p.sim.restart} />
        <SelectedVehiclePanel vehicle={p.vehicle} onClear={() => p.onVehicle(null)} />
        {p.edge && <SelectedEdge edge={p.edge} send={p.sim.send} onClear={p.onClearEdge} />}
        <InfoTabs
          network={p.network} sim={p.sim} junctions={p.junctions} junctionId={p.junctionId} onJunction={p.onJunction}
          trackedId={p.vehicle?.id ?? null} onTrack={p.onVehicle} scene={p.scene} sceneReady={p.sceneReady} onScene={p.onScene} tab={p.tab} onTabChange={p.onTab}
        />
      </div>
    </aside>
  );
}

function SelectedEdge({ edge, send, onClear }: { edge: EdgeProps; send: SimHandle['send']; onClear(): void }) {
  const closed = useClosedEdges((s) => s.closed[edge.id] === true);
  return (
    <section className="picked" aria-label="Đoạn đường đang chọn">
      <h3 data-testid="selected-edge-name">{edge.name || 'Đường chưa có tên'}</h3>
      <p>
        {fmtSo(edge.lanes)} làn, {fmtSo(edge.speedKmh)} km/h, dài {fmtSo(Math.round(edge.lengthM))} m.{' '}
        <b data-testid="selected-edge-state">{closed ? 'Đang chặn' : 'Đang mở'}</b>
      </p>
      <div className="row">
        <button type="button" data-testid="edge-toggle-panel" onClick={() => { void setEdgeClosed(send, edge.id, !closed).catch(() => {}); }}>
          {closed ? 'Mở đường' : 'Chặn đường'}
        </button>
        <button type="button" className="link" onClick={onClear}>Bỏ chọn đoạn đường</button>
      </div>
    </section>
  );
}
