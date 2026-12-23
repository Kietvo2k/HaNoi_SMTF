import { fmtSo } from '../sim/format.ts';
import { useSimStore } from '../sim/store.ts';
import type { SceneDef } from './scenes.ts';

// Dải báo đang xem một tình huống giả định, để người xem luôn biết mình không ở dòng thời gian bình thường và thoát được ngay.
type Props = { scene: SceneDef; ready: boolean; onExit: () => void };

export function SituationBar({ scene, ready, onExit }: Props) {
  const timeS = useSimStore((s) => s.stats?.simTimeS ?? 0);
  const done = Math.min(100, (timeS / (scene.advanceSteps / 2)) * 100); // 2 bước mỗi giây mô phỏng
  return (
    <section className="situation-bar" data-testid="situation-bar" aria-label="Tình huống đang xem">
      <p role="status">
        <strong data-testid="situation-title">{scene.title}</strong>{' '}
        <span data-testid="situation-state">{ready ? 'đang diễn ra' : `đang chuẩn bị, ${fmtSo(done)}%`}</span>
      </p>
      <button type="button" data-testid="situation-exit" onClick={onExit}>Về bình thường</button>
    </section>
  );
}
