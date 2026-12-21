import { fmtSo } from './format.ts';
import type { SelectedVehicle } from './vehicle-pick.ts';

type Props = { vehicle: SelectedVehicle | null; onClear: () => void };

export function SelectedVehiclePanel({ vehicle, onClear }: Props) {
  if (!vehicle) return null;
  return (
    <section className="vehicle-panel" data-testid="selected-vehicle" aria-label="Xe đang chọn">
      <h2>Xe đang chọn</h2>
      <dl>
        <dt>Mã xe</dt><dd data-testid="vehicle-id">#{vehicle.id}</dd>
        <dt>Loại</dt><dd>{vehicle.clsLabel}</dd>
        <dt>Tốc độ</dt><dd>{fmtSo(vehicle.speedMs, 1)} m/s</dd>
        <dt>Đoạn đường</dt><dd className="wrap" data-testid="vehicle-road">{vehicle.roadName}</dd>
      </dl>
      <button type="button" data-testid="vehicle-clear" onClick={onClear}>Bỏ chọn</button>
    </section>
  );
}
