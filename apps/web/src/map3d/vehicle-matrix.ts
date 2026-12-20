// Ma trận instance cho xe 3D: khối hộp dài theo hướng chạy, đầu xe tại toạ độ ảnh chụp
// (thân kéo về phía sau như VehicleLayer 2D), đáy đặt sát mặt đường.
export const ROAD_SURFACE_Z_M = 0.08;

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
 */
export function writeVehicleInstance(
  out: Float32Array, index: number,
  eastM: number, northM: number, headingRad: number, cls: number,
  unitsPerMeter: number, baseAltitudeM = ROAD_SURFACE_Z_M,
): void {
  const [length, width, height] = vehicleDims(cls);
  const heading = Number.isFinite(headingRad) ? headingRad : 0;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  // Trung điểm thân lùi nửa chiều dài theo hướng chạy để đầu xe ở đúng vị trí ảnh chụp.
  const centerEast = eastM - cos * (length / 2);
  const centerNorth = northM - sin * (length / 2);
  const len = length * unitsPerMeter;
  const wid = width * unitsPerMeter;
  const hgt = height * unitsPerMeter;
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
  out[o + 14] = (baseAltitudeM + height / 2) * unitsPerMeter;
  out[o + 15] = 1;
}
