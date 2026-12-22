import { fmtSo } from './format.ts';
import type { SelectedVehicle } from './vehicle-pick.ts';

type Props = { vehicle: SelectedVehicle | null; onClear: () => void };

export function SelectedVehiclePanel({ vehicle, onClear }: Props) {
  if (!vehicle) return null;
  return (
    <section className="picked" data-testid="selected-vehicle" aria-label="Xe đang chọn">
      <h3>Đang theo dõi</h3>
      <dl>
        <dt>Mã xe</dt><dd data-testid="vehicle-id">#{vehicle.id}</dd>
        <dt>Loại</dt><dd>{vehicle.clsLabel}</dd>
        <dt>Tốc độ</dt><dd>{fmtSo(vehicle.speedMs * 3.6)} km/h</dd>
        <dt>Đoạn đường</dt><dd className="wrap" data-testid="vehicle-road">{vehicle.roadName}</dd>
      </dl>
      <button type="button" className="link" data-testid="vehicle-clear" onClick={onClear}>Thôi theo dõi</button>
    </section>
  );
}
