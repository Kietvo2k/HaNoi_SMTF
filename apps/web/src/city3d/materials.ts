import { DoubleSide, MeshStandardMaterial, Vector4, type MeshStandardMaterialParameters, type Texture } from 'three';
import { LAYER_COLORS as C, WATER_COLORS as W } from './palette.ts';
import type { LayerId } from './protocol.ts';
import { patchBuilding, patchEdgeFog, patchGround, patchWater, riverDistanceTexture, type GroundUniforms, type WaterUniforms } from './shaders.ts';
import { bankStyle, type BankStyle } from './water-look.ts';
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

export function createMaterials(maxAnisotropy = 8): CityMaterials {
  const waterNormal = waterNormalTexture();
  const atlas = windowAtlas(maxAnisotropy);
  const building = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, map: atlas.map });
  patchBuilding(building, atlas.pane);
  const waterUniforms: WaterUniforms = { bank: { value: riverDistanceTexture(null) }, box: { value: new Vector4(0, 0, 1, 1) } };
  const water = (color: string, wave: number, rough: number, env: number, bank: BankStyle): MeshStandardMaterial => {
    const m = std({
      color, roughness: rough, metalness: 0.02, normalMap: waterNormal, envMapIntensity: env,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    m.normalScale.set(wave, wave);
    patchWater(m, waterUniforms, bank);
    return m;
  };
  const ground = new MeshStandardMaterial({ color: C.ground, roughness: 1, map: groundTexture() });
  ground.map!.repeat.set(280, 280);
  const groundUniforms: GroundUniforms = { river: { value: riverDistanceTexture(null) }, box: { value: new Vector4(0, 0, 1, 1) } };
  patchGround(ground, groundUniforms);
  const layers: Record<LayerId, MeshStandardMaterial> = {
    green: flat(C.green, -1),
    lake: water(W.lake, 0.36, 0.16, 0.7, bankStyle('lake')),
    river: water(W.river, 0.48, 0.2, 0.5, bankStyle('river')),
    sidewalk: flat(C.sidewalk, -2),
    curb: flat(C.curb, -3),
    asphalt: flat(C.asphalt, -4),
    marking: flat(C.marking, -6),
    path: flat(C.path, -2),
    rail: flat(C.rail, -3),
    deck: flat(C.deck, 0, { side: DoubleSide, polygonOffset: false }),
    truss: flat(C.truss, 0, { roughness: 0.55, metalness: 0.3, polygonOffset: false }),
    pier: flat(C.pier, 0, { polygonOffset: false }),
    railing: flat(C.railing, 0, { roughness: 0.6, metalness: 0.2, polygonOffset: false }),
    redwood: flat(C.redwood, 0, { roughness: 0.7, side: DoubleSide, polygonOffset: false }),
    building,
  };
  return { ground, groundUniforms, waterUniforms, waterNormal, layers };
}
