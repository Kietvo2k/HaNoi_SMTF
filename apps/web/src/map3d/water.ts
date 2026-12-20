import { lonLatToLocal, type Basemap, type Origin } from '@smtf/shared';
import * as THREE from 'three';

// Mặt nước phẳng từ basemap.json (trích OSM, không tải thêm dữ liệu).
export const WATER_Z_M = 0.02;

export function buildWaterMesh(basemap: Basemap, origin: Origin, unitsPerMeter: number): THREE.Mesh {
  const positions: number[] = [];
  const z = WATER_Z_M * unitsPerMeter;
  for (const feature of basemap.features) {
    const rings = feature.geometry.coordinates;
    if (rings.length === 0) continue;
    const toVec = (ring: Array<[number, number]>): THREE.Vector2[] => ring.map(([lon, lat]) => {
      const [east, north] = lonLatToLocal(origin, lon, lat);
      return new THREE.Vector2(east, north);
    });
    const contour = toVec(rings[0]!);
    const holes = rings.slice(1).map(toVec);
    const faces = THREE.ShapeUtils.triangulateShape(contour, holes);
    const verts = [...contour, ...holes.flat()];
    for (const face of faces) {
      for (const idx of face) {
        const v = verts[idx];
        if (!v) continue;
        positions.push(v.x * unitsPerMeter, -v.y * unitsPerMeter, z);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeBoundingSphere();
  const material = new THREE.MeshBasicMaterial({ color: '#a9cfe8', side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
