import type { SceneDef } from './scenes.ts';

// Thanh thuyết trình: mỗi cảnh một câu chú thích + nút "Tiếp" (spec mục 6).
type Props = { scene: SceneDef; index: number; total: number; onNext: () => void; onExit: () => void };

export function PresentationBar({ scene, index, total, onNext, onExit }: Props) {
  return (
    <section className="present-bar" data-testid="present-bar" aria-label="Thuyết trình">
      <div className="present-text">
        <span className="present-count" data-testid="present-count">Cảnh {index + 1}/{total}</span>
        <strong data-testid="present-title">{scene.title}</strong>
        <span className="present-caption" data-testid="present-caption" aria-live="polite">{scene.caption}</span>
      </div>
      <div className="present-actions">
        <button type="button" className="primary" data-testid="present-next" onClick={onNext}>Tiếp</button>
        <button type="button" data-testid="present-exit" onClick={onExit}>Thoát</button>
      </div>
    </section>
  );
}
