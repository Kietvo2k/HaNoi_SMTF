import { DoubleSide, MeshStandardMaterial, type MeshStandardMaterialParameters, type Texture } from 'three';
import type { LayerId } from './protocol.ts';
import { groundTexture, waterNormalTexture, windowTexture } from './textures.ts';

export interface CityMaterials {
  layers: Record<LayerId, MeshStandardMaterial>;
  ground: MeshStandardMaterial;
  waterNormal: Texture;
}

/** Nhà: màu đỉnh × texture cửa sổ, chỉ ở tường (thuộc tính win = 1); mái giữ màu thuần. */
function patchBuilding(m: MeshStandardMaterial): void {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float win;\nvarying float vWin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWin = win;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWin;')
      .replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  diffuseColor.rgb *= mix( vec3( 1.0 ), sampledDiffuseColor.rgb, vWin );
#endif`);
  };
}

const flat = (color: string, offset: number, extra: MeshStandardMaterialParameters = {}): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset, ...extra });

export function createMaterials(): CityMaterials {
  const waterNormal = waterNormalTexture();
  const building = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, map: windowTexture() });
  patchBuilding(building);
  const water = (color: string, wave: number): MeshStandardMaterial => {
    const m = new MeshStandardMaterial({
      color, roughness: 0.1, metalness: 0.05, normalMap: waterNormal, envMapIntensity: 0.7,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    m.normalScale.set(wave, wave);
    return m;
  };
  const ground = new MeshStandardMaterial({ color: '#a9a18d', roughness: 1, map: groundTexture() });
  ground.map!.repeat.set(280, 280);
  return {
    ground,
    waterNormal,
    layers: {
      green: flat('#6d8d49', -1),
      lake: water('#2c6e66', 0.3),
      river: water('#946b47', 0.25),
      sidewalk: flat('#bbb6a8', -2),
      curb: flat('#d3cfc3', -3),
      asphalt: flat('#4b4b4d', -4),
      marking: flat('#f0ede0', -6),
      path: flat('#c9c0aa', -2),
      rail: flat('#5d5851', -3),
      deck: flat('#a9a598', 0, { side: DoubleSide, polygonOffset: false }),
      building,
    },
  };
}
