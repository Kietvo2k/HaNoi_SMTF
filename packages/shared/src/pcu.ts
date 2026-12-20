export type VehicleClass = 'motorbike' | 'car' | 'bus';

// Hệ số quy đổi xe con (spec mục 4).
export const PCU: Readonly<Record<VehicleClass, number>> = Object.freeze({
  motorbike: 0.3,
  car: 1,
  bus: 2,
});

export function toPcu(counts: Partial<Record<VehicleClass, number>>): number {
  let total = 0;
  for (const cls of Object.keys(PCU) as VehicleClass[]) {
    const n = counts[cls] ?? 0;
    if (!Number.isFinite(n) || n < 0) throw new Error(`Số xe không hợp lệ cho ${cls}: ${n}`);
    total += n * PCU[cls];
  }
  return total;
}
