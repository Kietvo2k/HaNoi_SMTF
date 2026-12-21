import { DoubleSide, MeshStandardMaterial, Vector4, type MeshStandardMaterialParameters, type Texture } from 'three';
import type { LayerId } from './protocol.ts';
import { patchBuilding, patchEdgeFog, patchGround, patchWater, riverDistanceTexture, type GroundUniforms, type WaterUniforms } from './shaders.ts';
import { groundTexture, waterNormalTexture, windowAtlas } from './textures.ts';

export interface CityMaterials {
  layers: Record<LayerId, MeshStandardMaterial>;
  ground: MeshStandardMaterial;
  groundUniforms: GroundUniforms;
  waterUniforms: WaterUniforms;
  waterNormal: Texture;
}

const std = (p: MeshStandardMaterialParameters): MeshStandardMaterial => {
  const m = new MeshStandardMaterial(p);
  m.onBeforeCompile = (shader) => patchEdgeFog(shader);
  return m;
};
const flat = (color: string, offset: number, extra: MeshStandardMaterialParameters = {}): MeshStandardMaterial =>
  std({ color, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset, ...extra });

export function createMaterials(): CityMaterials {
  const waterNormal = waterNormalTexture();
  const atlas = windowAtlas();
  const building = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, map: atlas.map });
  patchBuilding(building, atlas.pane);
  const waterUniforms: WaterUniforms = { bank: { value: riverDistanceTexture(null) }, box: { value: new Vector4(0, 0, 1, 1) } };
  const water = (color: string, wave: number, rough: number, env: number, bankWidth: number): MeshStandardMaterial => {
    const m = std({
      color, roughness: rough, metalness: 0.02, normalMap: waterNormal, envMapIntensity: env,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    m.normalScale.set(wave, wave);
    patchWater(m, waterUniforms, bankWidth);
    return m;
  };
  const ground = new MeshStandardMaterial({ color: '#a09d94', roughness: 1, map: groundTexture() });
  ground.map!.repeat.set(280, 280);
  const groundUniforms: GroundUniforms = { river: { value: riverDistanceTexture(null) }, box: { value: new Vector4(0, 0, 1, 1) } };
  patchGround(ground, groundUniforms);
  const layers: Record<LayerId, MeshStandardMaterial> = {
    green: flat('#6d8d49', -1),
    lake: water('#2f7f6b', 0.34, 0.12, 1.2, 14),
    river: water('#8b6747', 0.3, 0.17, 1.5, 32),
    sidewalk: flat('#bbb6a8', -2),
    curb: flat('#d3cfc3', -3),
    asphalt: flat('#4b4b4d', -4),
    marking: flat('#f0ede0', -6),
    path: flat('#c9c0aa', -2),
    rail: flat('#5d5851', -3),
    deck: flat('#a9a598', 0, { side: DoubleSide, polygonOffset: false }),
    truss: flat('#6a4a3a', 0, { roughness: 0.55, metalness: 0.3, polygonOffset: false }),
    pier: flat('#a39d90', 0, { polygonOffset: false }),
    railing: flat('#8c9196', 0, { roughness: 0.6, metalness: 0.2, polygonOffset: false }),
    redwood: flat('#a42d19', 0, { roughness: 0.7, side: DoubleSide, polygonOffset: false }),
    building,
  };
  return { ground, groundUniforms, waterUniforms, waterNormal, layers };
}
