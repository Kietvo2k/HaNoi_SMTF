import {
  ClampToEdgeWrapping, DataTexture, LinearFilter, RedFormat, UnsignedByteType, Vector2, Vector4,
  type MeshStandardMaterial, type Texture, type WebGLProgramParametersWithUniforms,
} from 'three';

// Mảnh shader dùng chung: sương che mép dữ liệu, cửa sổ atlas + ánh sáng đêm, màu bãi sông cho mặt đất.
export const shared = {
  /** 0 ngày … 1 đêm: cường độ cửa sổ sáng, đèn. */
  night: { value: 0 },
  /** Hộp dữ liệu (x0, z0, x1, z1) theo toạ độ cảnh. */
  edge: { value: new Vector4(-1e6, -1e6, 1e6, 1e6) },
  /** (vào trong, ra ngoài) m: sương bắt đầu từ `vào trong` m bên trong hộp, đặc hẳn sau `ra ngoài` m bên ngoài. */
  edgeSoft: { value: new Vector2(1300, 1400) },
};

const FOG_EDGE = `
#ifdef USE_FOG
  vec3 wpE = cameraPosition + transpose(mat3(viewMatrix)) * (-vViewPosition);
  vec2 cE = (uEdge.xy + uEdge.zw) * 0.5;
  vec2 dE = abs(wpE.xz - cE) - (uEdge.zw - uEdge.xy) * 0.5;
  float sdE = length(max(dE, vec2(0.0))) + min(max(dE.x, dE.y), 0.0);
  float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  fogFactor = max(fogFactor, smoothstep(-uEdgeSoft.x, uEdgeSoft.y, sdE));
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;

type Shader = WebGLProgramParametersWithUniforms;

/** Sương theo khoảng cách tới hộp dữ liệu: rìa thành phố tan vào chân trời, không lộ cạnh chữ nhật. */
export function patchEdgeFog(shader: Shader): void {
  shader.uniforms.uEdge = shared.edge;
  shader.uniforms.uEdgeSoft = shared.edgeSoft;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec4 uEdge;\nuniform vec2 uEdgeSoft;')
    .replace('#include <fog_fragment>', FOG_EDGE);
}

const HASH = 'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }';

const MAP_FRAGMENT = `
  float gPane = 0.0;
  vec2 gCell = vec2(0.0);
  vec2 gdx = dFdx(vMapUv) * vec2(1.0 / 3.0, 1.0);
  vec2 gdy = dFdy(vMapUv) * vec2(1.0 / 3.0, 1.0);
  float wKind = floor(vWin);
  if (wKind > 0.5) {
    vec2 f = fract(vMapUv);
    vec2 auv = vec2((f.x + wKind - 1.0) / 3.0, f.y);
    diffuseColor.rgb *= textureGrad(map, auv, gdx, gdy).rgb;
    gPane = textureGrad(paneMap, auv, gdx, gdy).r;
    gCell = floor(vMapUv);
  }`;

const EMISSIVE_FRAGMENT = `#include <emissivemap_fragment>
  if (uNight > 0.01 && gPane > 0.5) {
    float seed = fract(vWin);
    float lit = step(hash21(gCell + seed * 91.7), 0.16 + seed * 0.5);
    float h2 = hash21(gCell * 1.37 + 5.1);
    vec3 warm = mix(vec3(1.0, 0.7, 0.36), vec3(0.72, 0.84, 1.0), step(0.88, h2));
    totalEmissiveRadiance += warm * lit * uNight * (0.7 + 0.7 * h2);
  }`;

/** Nhà: màu đỉnh × ô cửa sổ trong atlas (kiểu theo thuộc tính win), cửa sổ sáng đèn ban đêm. */
export function patchBuilding(m: MeshStandardMaterial, pane: Texture): void {
  m.onBeforeCompile = (shader) => {
    patchEdgeFog(shader);
    shader.uniforms.paneMap = { value: pane };
    shader.uniforms.uNight = shared.night;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float win;\nvarying float vWin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWin = win;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vWin;\nuniform sampler2D paneMap;\nuniform float uNight;\n${HASH}`)
      .replace('#include <map_fragment>', MAP_FRAGMENT)
      .replace('#include <emissivemap_fragment>', EMISSIVE_FRAGMENT);
  };
}

/** Trường khoảng cách tới sông (Uint8, 4 m/đơn vị). */
export function riverDistanceTexture(data: Uint8Array | null, nx = 1, ny = 1): DataTexture {
  const t = new DataTexture(data ?? new Uint8Array([255]), nx, ny, RedFormat, UnsignedByteType);
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export interface GroundUniforms { river: { value: Texture }; box: { value: Vector4 } }

const GROUND_COMMON = `#include <common>
varying vec3 vGw;
uniform sampler2D uRiver;
uniform vec4 uBox;
${HASH}
float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i), hash21(i+vec2(1.0,0.0)), f.x), mix(hash21(i+vec2(0.0,1.0)), hash21(i+vec2(1.0,1.0)), f.x), f.y); }`;

const GROUND_MAP = `#include <map_fragment>
  {
    vec2 q = vec2((vGw.x - uBox.x) / (uBox.z - uBox.x), (-vGw.z - uBox.y) / (uBox.w - uBox.y));
    float dm = texture2D(uRiver, clamp(q, 0.0, 1.0)).r * 1020.0;
    float inBox = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
    float n = vnoise(vGw.xz * 0.004) * 0.6 + vnoise(vGw.xz * 0.02) * 0.3 + vnoise(vGw.xz * 0.11) * 0.1;
    float sand = smoothstep(380.0, 50.0, dm) * inBox;
    vec3 sandC = mix(vec3(0.58, 0.46, 0.30), vec3(0.47, 0.39, 0.24), n);
    vec3 grassC = mix(vec3(0.27, 0.33, 0.14), vec3(0.40, 0.44, 0.19), n);
    float tuft = smoothstep(0.40, 0.60, n);
    vec3 wild = mix(sandC, grassC, tuft * (1.0 - sand * 0.55));
    float wildMix = clamp(sand + (1.0 - inBox) * 0.35, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.94 + 0.12 * n), wild, wildMix);
  }`;

/** Mặt đất: nhiễu mảng cát/cỏ, bãi sông theo trường khoảng cách; ngoài hộp dữ liệu ngả sang cỏ khô. */
export function patchGround(m: MeshStandardMaterial, u: GroundUniforms): void {
  m.onBeforeCompile = (shader) => {
    patchEdgeFog(shader);
    shader.uniforms.uRiver = u.river;
    shader.uniforms.uBox = u.box;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGw = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', GROUND_COMMON)
      .replace('#include <map_fragment>', GROUND_MAP);
  };
}

/** Xe: thuộc tính `glow` đánh dấu đèn pha/đèn hậu; sáng lên theo độ đêm. */
export function patchVehicle(m: MeshStandardMaterial): void {
  m.onBeforeCompile = (shader) => {
    patchEdgeFog(shader);
    shader.uniforms.uNight = shared.night;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform float uNight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vGlow * (0.15 + 2.6 * uNight);');
  };
}

const WATER_MAP = `#include <map_fragment>
  {
    float n = vnoise(vGw.xz * 0.0035) * 0.55 + vnoise(vGw.xz * 0.012) * 0.3 + vnoise(vGw.xz * 0.05) * 0.15;
    float streak = vnoise(vec2(vGw.x * 0.02 + vGw.z * 0.006, vGw.z * 0.002) * 3.0);
    diffuseColor.rgb *= 0.68 + 0.75 * n + 0.12 * streak;
  }`;

/** Nước: biến thiên sắc độ theo vùng (sâu/nông, vệt phù sa) để mặt nước không phẳng một màu. */
export function patchWater(m: MeshStandardMaterial): void {
  m.onBeforeCompile = (shader) => {
    patchEdgeFog(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGw = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGw;\n${HASH}\nfloat vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);\n  return mix(mix(hash21(i), hash21(i+vec2(1.0,0.0)), f.x), mix(hash21(i+vec2(0.0,1.0)), hash21(i+vec2(1.0,1.0)), f.x), f.y); }`)
      .replace('#include <map_fragment>', WATER_MAP);
  };
}
