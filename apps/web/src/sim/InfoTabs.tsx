import type { NetworkData } from '@smtf/shared';
import type { KeyboardEvent } from 'react';
import { JunctionPanel } from '../junction/JunctionPanel.tsx';
import type { Junction } from '../junction/model.ts';
import type { SceneDef } from '../present/scenes.ts';
import { SituationPanel } from '../present/SituationPanel.tsx';
import { AreaPanel } from './AreaPanel.tsx';
import { useSimStore } from './store.ts';
import type { SimHandle } from './useSim.ts';
import type { SelectedVehicle } from './vehicle-pick.ts';

export type InfoTab = 'junction' | 'area' | 'situation';
type Tab = InfoTab;
type Props = {
  network: NetworkData; sim: SimHandle; junctions: readonly Junction[]; junctionId: string | null; onJunction: (id: string) => void;
  trackedId: number | null; onTrack: (v: SelectedVehicle | null) => void;
  scene: SceneDef | null; sceneReady: boolean; onScene: (scene: SceneDef) => void; tab: InfoTab; onTabChange: (tab: InfoTab) => void;
};

const TABS: ReadonlyArray<{ id: Tab; label: string; testId: string }> = [
  { id: 'junction', label: 'Giao lộ', testId: 'tab-junction' },
  { id: 'area', label: 'Toàn khu', testId: 'tab-area' },
  { id: 'situation', label: 'Tình huống', testId: 'tab-situation' },
];

export function InfoTabs({ network, sim, junctions, junctionId, onJunction, trackedId, onTrack, scene, sceneReady, onScene, tab, onTabChange }: Props) {
  const emergency = useSimStore((s) => s.emergency);
  const send = sim.send;

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const idx = TABS.findIndex((t) => t.id === tab);
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    const id = TABS[next]!.id;
    onTabChange(id);
    requestAnimationFrame(() => document.getElementById(`tab-${id}`)?.focus());
  };

  const panelProps = (id: Tab, testId: string) => ({
    role: 'tabpanel' as const,
    id: `panel-${id}`,
    'aria-labelledby': `tab-${id}`,
    'data-testid': testId,
    tabIndex: 0,
  });

  return (
    <section className="info-tabs" data-testid="info-tabs" aria-label="Bảng phân tích">
      <div className="tabbar" role="tablist" aria-label="Bảng phân tích" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button
            key={t.id} type="button" role="tab" id={`tab-${t.id}`} data-testid={t.testId}
            aria-controls={`panel-${t.id}`} aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1}
            onClick={() => onTabChange(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'junction' && (
        <div {...panelProps('junction', 'panel-junction')}>
          <JunctionPanel
            network={network} junctions={junctions} selectedId={junctionId} onSelect={onJunction}
            frames={sim.frames} send={send} trackedId={trackedId} onTrack={onTrack}
          />
        </div>
      )}
      {tab === 'area' && (
        <div {...panelProps('area', 'panel-area')}><AreaPanel network={network} send={send} /></div>
      )}
      {tab === 'situation' && (
        <div {...panelProps('situation', 'panel-situation')}>
          <SituationPanel network={network} emergency={emergency} send={send} scene={scene} ready={sceneReady} onScene={onScene} />
        </div>
      )}
    </section>
  );
}
