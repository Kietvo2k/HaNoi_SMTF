// Ma trận instance cho xe 3D: khối hộp dài theo hướng chạy, đầu xe tại toạ độ ảnh chụp
// (thân kéo về phía sau như VehicleLayer 2D), đáy đặt sát mặt đường.
export const ROAD_SURFACE_Z_M = 0.08;

// Phóng đại hiển thị (như cột đèn) để xe đọc được ở tầm nhìn toàn mạng (~0,65 px/mét):
// cùng một hệ số cho mọi loại xe nên giữ nguyên tỷ lệ tương đối xe máy < ô tô < buýt.
export const VEHICLE_SCALE_MAX = 1.8;
export const VEHICLE_SCALE_FULL_ZOOM = 17.5;

/** Hệ số phóng đại hiển thị theo mức zoom: tối đa 1,8× ở tầm xa, giảm dần về 1× từ zoom 17,5 trở lên. */
export function vehicleDisplayScale(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  const raw = 2 ** (VEHICLE_SCALE_FULL_ZOOM - zoom);
  return Math.min(VEHICLE_SCALE_MAX, Math.max(1, raw));
}

/** [dài, rộng, cao] (mét) cho xe máy, ô tô, buýt. */
export const VEHICLE_DIMS_M: ReadonlyArray<readonly [number, number, number]> = Object.freeze([
  [1.9, 0.8, 1.3],
  [4.5, 1.8, 1.6],
  [12.0, 2.5, 3.2],
]);

export function vehicleDims(cls: number): readonly [number, number, number] {
  return VEHICLE_DIMS_M[cls] ?? VEHICLE_DIMS_M[1]!;
}

/**
 * Ghi ma trận instance (cột, kiểu THREE.Matrix4) vào `out[index*16 .. index*16+15]`.
 * `eastM`/`northM` là toạ độ cục bộ (mét) của đầu xe; `headingRad` 0 = Đông, ngược chiều kim đồng hồ.
 * `sizeScale` > 1 là phóng đại hiển thị (không phải kích thước mô phỏng): kích thước nhân lên nhưng
 * đầu xe vẫn ở đúng toạ độ ảnh chụp và đáy vẫn sát mặt đường.
 */
export function writeVehicleInstance(
  out: Float32Array, index: number,
  eastM: number, northM: number, headingRad: number, cls: number,
  unitsPerMeter: number, baseAltitudeM = ROAD_SURFACE_Z_M, sizeScale = 1,
): void {
  const [length, width, height] = vehicleDims(cls);
  const scale = Number.isFinite(sizeScale) && sizeScale > 0 ? sizeScale : 1;
  const scaledLength = length * scale;
  const scaledHeight = height * scale;
  const heading = Number.isFinite(headingRad) ? headingRad : 0;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  // Trung điểm thân lùi nửa chiều dài (đã phóng đại) theo hướng chạy để đầu xe ở đúng vị trí ảnh chụp.
  const centerEast = eastM - cos * (scaledLength / 2);
  const centerNorth = northM - sin * (scaledLength / 2);
  const len = scaledLength * unitsPerMeter;
  const wid = width * scale * unitsPerMeter;
  const hgt = scaledHeight * unitsPerMeter;
  // Hướng cục bộ (đông, bắc) → cảnh (x = đông, y = −bắc) nên góc quay quanh z là −heading.
  const c = Math.cos(-heading);
  const s = Math.sin(-heading);
  const o = index * 16;
  out[o] = c * len;
  out[o + 1] = s * len;
  out[o + 2] = 0;
  out[o + 3] = 0;
  out[o + 4] = -s * wid;
  out[o + 5] = c * wid;
  out[o + 6] = 0;
  out[o + 7] = 0;
  out[o + 8] = 0;
  out[o + 9] = 0;
  out[o + 10] = hgt;
  out[o + 11] = 0;
  out[o + 12] = centerEast * unitsPerMeter;
  out[o + 13] = -centerNorth * unitsPerMeter;
  out[o + 14] = (baseAltitudeM + scaledHeight / 2) * unitsPerMeter;
  out[o + 15] = 1;
}
