import type { VehicleClass } from '@smtf/shared';

// Biển số giả (spec mục 5.5): "GIẢ-<M|O|B>-<6 chữ số>" duy nhất theo xe, tất định;
// không thể trùng mẫu biển thật đã cấp (bắt đầu bằng 2 chữ số tỉnh hoặc 1–2 chữ cái rồi chữ số).
const CODE: Readonly<Record<VehicleClass, string>> = Object.freeze({ motorbike: 'M', car: 'O', bus: 'B' });

export function fakePlate(vehicleId: number, cls: VehicleClass): string {
  if (!Number.isInteger(vehicleId) || vehicleId < 0) throw new Error(`vehicleId không hợp lệ cho biển giả: ${vehicleId}`);
  const code = CODE[cls];
  if (code === undefined) throw new Error(`Loại xe không hợp lệ cho biển giả: ${String(cls)}`);
  return `GIẢ-${code}-${String(vehicleId).padStart(6, '0')}`;
}

/**
 * Bảo thủ, rộng hơn mẫu biển thật: bỏ dấu, viết hoa, bỏ ký tự ngoài [A-Z0-9];
 * coi là giống biển thật nếu bắt đầu bằng 2 chữ số hoặc 1–2 chữ cái rồi chữ số.
 */
export function looksLikeRealPlate(plate: string): boolean {
  const norm = plate
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^(\d{2}|[A-Z]{1,2}\d)/.test(norm);
}
