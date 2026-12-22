import {
  ClampToEdgeWrapping, Color, DataTexture, LinearFilter, RedFormat, UnsignedByteType, Vector2, Vector3, Vector4,
  type MeshStandardMaterial, type Texture, type WebGLProgramParametersWithUniforms,
} from 'three';
import type { BankStyle } from './water-look.ts';
import { GLASS_NIGHT, LIT_MAX, LIT_MIN, TONE_NEUTRAL_MAX, TONE_WARM_MAX, WINDOW_DIST, WINDOW_FOOTPRINT } from './windows.ts';

// Mảnh shader dùng chung: sương che mép dữ liệu, cửa sổ atlas + ánh sáng đêm, màu bãi sông cho mặt đất.
export const shared = {
  /** 0 ngày … 1 đêm: cường độ cửa sổ sáng, đèn. */
  night: { value: 0 },
  /** Hộp dữ liệu (x0, z0, x1, z1) theo toạ độ cảnh. */
  edge: { value: new Vector4(-1e6, -1e6, 1e6, 1e6) },
  /** (vào trong, ra ngoài) m: sương bắt đầu từ `vào trong` m bên trong hộp, đặc hẳn sau `ra ngoài` m bên ngoài. */
  edgeSoft: { value: new Vector2(1300, 1400) },
  /** Thời gian (giây) cho dòng phù sa/nước chảy. */
  time: { value: 0 },
  /** Màu bầu trời phản chiếu ở góc nghiêng (cập nhật theo giờ trong ngày). */
  skyReflect: { value: new Color('#9ec3e8') },
  /** Hướng tới mặt trời/trăng (khung cảnh) và màu/cường độ để vẽ tia lấp lánh trên nước. */
  sunDir: { value: new Vector3(-0.62, 0.36, 0.7).normalize() },
  sunTint: { value: new Color('#ffc98a') },
  sunGlow: { value: 3.4 },
  /** Hệ số nhân phần phản xạ trực tiếp của đèn trời trên nước: ngày 1, đêm ≈ 0 (không loá trắng khi không có nắng). */
  waterSun: { value: 1 },
  /** Hệ số nhân phản xạ môi trường trên nước (đêm thấp để đĩa trăng không thành mảng loá). */
  waterEnv: { value: 1 },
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
const glf = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const MAP_FRAGMENT = `
  float gPane = 0.0;
  vec2 gCell = vec2(0.0);
  float gFar1 = 0.0;
  float gFar2 = 0.0;
  vec2 gdx = dFdx(vMapUv) * vec2(1.0 / 3.0, 1.0);
  vec2 gdy = dFdy(vMapUv) * vec2(1.0 / 3.0, 1.0);
  float wKind = floor(vWin);
  if (wKind > 0.5) {
    vec2 f = fract(vMapUv);
    vec2 auv = vec2((f.x + wKind - 1.0) / 3.0, f.y);
    diffuseColor.rgb *= textureGrad(map, auv, gdx, gdy).rgb;
    // Tường kính ban đêm: nền kính xanh đen (phản chiếu trời tối), không còn màu be của ban ngày.
    if (wKind > 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${glf(GLASS_NIGHT.dark[0])}, ${glf(GLASS_NIGHT.dark[1])}, ${glf(GLASS_NIGHT.dark[2])}), uNight * ${glf(GLASS_NIGHT.darkMix)});
    gPane = textureGrad(paneMap, auv, gdx, gdy).r;
    gCell = floor(vMapUv);
    // Bề rộng một ô cửa trên điểm ảnh (ô/px): ở xa hoặc góc nghiêng thì gộp ô thô rồi về tỉ lệ
    // trung bình để cửa sổ sinh trong shader không nhấp nháy thành moiré.
    vec2 fp = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv)));
    // Tường kính phủ gần kín ô nên hạt cửa sổ nổi hơn hẳn: lọc sớm gấp ~2,4 lần.
    float p = max(fp.x, fp.y) * (wKind > 2.5 ? 2.4 : 1.0);
    float dist = length(cameraPosition - vGw);
    gFar1 = max(smoothstep(${glf(WINDOW_FOOTPRINT.coarseStart)}, ${glf(WINDOW_FOOTPRINT.coarseEnd)}, p),
      smoothstep(${glf(WINDOW_DIST.coarseStart)}, ${glf(WINDOW_DIST.coarseEnd)}, dist));
    gFar2 = max(smoothstep(${glf(WINDOW_FOOTPRINT.flatStart)}, ${glf(WINDOW_FOOTPRINT.flatEnd)}, p),
      smoothstep(${glf(WINDOW_DIST.flatStart)}, ${glf(WINDOW_DIST.flatEnd)}, dist));
  }`;

const EMISSIVE_FRAGMENT = `#include <emissivemap_fragment>
  // Mặt nạ ô kính: gần cắt sắc theo mip gốc; tường kính ở xa (ô đã trộn về trung bình) phủ kín ô để hết vân lưới.
  float paneMask = wKind > 2.5 ? mix(smoothstep(0.4, 0.6, gPane), 0.6, gFar2) : smoothstep(0.4, 0.6, gPane);
  if (uNight > 0.01 && paneMask > 0.01) {
    // Lượng tử hạt giống 1/256: nội suy biến win lệch ~1e-7 giữa các điểm ảnh, hash21 khuếch đại thành nhiễu hạt trong ô cửa.
    float seed = floor(fract(vWin) * 256.0 + 0.5) / 256.0;
    float fracLit = ${LIT_MIN} + (${LIT_MAX} - ${LIT_MIN}) * clamp((seed - 0.05) / 0.85, 0.0, 1.0);
    vec2 coarse = floor(gCell / 3.0);
    // Kính: chỉ một phần tầng bật đèn (tầng sáng thì phần lớn ô sáng); nhà thường: tỉ lệ ô sáng như cũ.
    float gl = wKind > 2.5 ? 1.0 : 0.0;
    float fracUse = mix(fracLit, ${glf(GLASS_NIGHT.pane)}, gl);
    float litNear = step(hash21(gCell + seed * 91.7), fracUse);
    float litCoarse = step(hash21(coarse + seed * 37.3), fracUse);
    float rowNear = step(hash21(vec2(gCell.y * 0.73, seed * 53.7)), ${glf(GLASS_NIGHT.floorOn)});
    float rowCoarse = step(hash21(vec2(coarse.y * 0.73, seed * 53.7 + 7.1)), ${glf(GLASS_NIGHT.floorOn)});
    float floorMask = mix(1.0, mix(rowNear, rowCoarse, gFar1), gl);
    float h2Near = hash21(gCell * 1.37 + 5.1);
    float h2Coarse = hash21(coarse * 1.37 + 9.3);
    // Gần: từng ô cửa; xa/nghiêng: ô thô 3×3 rồi trộn về tỉ lệ sáng trung bình của toà (giảm tần số, hết moiré).
    // Xa: nhà thường về tỉ lệ sáng trung bình; kính về mức rất thấp có dải tầng (6 tầng/dải) để toà vẫn tối, không phẳng một màu.
    float band = 0.35 + 0.65 * hash21(vec2(floor(gCell.y / 6.0) * 0.73, seed * 53.7 + 3.3));
    float farLit = mix(fracUse, ${glf(GLASS_NIGHT.farAvg)} * band, gl);
    float lit = mix(mix(litNear, litCoarse, gFar1) * floorMask, farLit, gFar2);
    float h2 = mix(mix(h2Near, h2Coarse, gFar1), 0.42, gFar2);
    vec3 warm = vec3(1.0, 0.68, 0.34);
    vec3 neutral = vec3(1.0, 0.86, 0.66);
    vec3 cool = vec3(0.68, 0.82, 1.0);
    vec3 tone = h2 < ${TONE_WARM_MAX} ? warm : (h2 < ${TONE_NEUTRAL_MAX} ? neutral : cool);
    tone = mix(tone, cool, gl * 0.3);
    float bright = 0.55 + 0.55 * fract(h2 * 13.7);
    totalEmissiveRadiance += tone * lit * paneMask * uNight * bright * mix(1.0, 0.6, gl);
    totalEmissiveRadiance += gl * paneMask * uNight * vec3(0.012, 0.024, 0.05);
  }`;

/** Nhà: màu đỉnh × ô cửa sổ trong atlas (kiểu theo thuộc tính win), cửa sổ sáng đèn ban đêm. */
export function patchBuilding(m: MeshStandardMaterial, pane: Texture): void {
  m.onBeforeCompile = (shader) => {
    patchEdgeFog(shader);
    shader.uniforms.paneMap = { value: pane };
    shader.uniforms.uNight = shared.night;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float win;\nvarying float vWin;\nvarying vec3 vGw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWin = win;\nvGw = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vWin;\nvarying vec3 vGw;\nuniform sampler2D paneMap;\nuniform float uNight;\n${HASH}`)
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
    vec2 w = vGw.xz;
    float n1 = vnoise(w * 0.0045);
    float n2 = vnoise(vec2(w.x * 0.021 + w.y * 0.007, w.y * 0.006 - w.x * 0.004) * 1.7);
    float streak = vnoise(vec2(w.x * 0.014 + w.y * 0.0045, w.y * 0.004 - uTime * 0.035));
    float n = n1 * 0.42 + n2 * 0.28 + streak * 0.30;
    vec3 base = diffuseColor.rgb;
    // Phù sa lắng đỏ nâu sáng xen dòng nước sâu hơn; không để cả mặt sông thành một mảng sẫm.
    vec3 shallow = base * vec3(1.14, 1.03, 0.84);
    vec3 deep = base * vec3(0.8, 0.86, 0.92);
    diffuseColor.rgb = mix(deep, shallow, smoothstep(0.24, 0.78, n)) * (0.76 + 0.3 * n);
    // Gợn sóng ngắn trôi theo dòng chảy.
    float ripple = vnoise(vec2(w.x * 0.085 + w.y * 0.02, w.y * 0.075 - uTime * 0.24));
    diffuseColor.rgb *= 0.94 + 0.14 * ripple;
    vec2 q = vec2((vGw.x - uBankBox.x) / (uBankBox.z - uBankBox.x), (-vGw.z - uBankBox.y) / (uBankBox.w - uBankBox.y));
    float bd = texture2D(uBank, clamp(q, 0.0, 1.0)).r * 255.0;
    float edge = 1.0 - smoothstep(0.0, uBankWidth, bd);
    vec3 sand = vec3(0.6, 0.47, 0.3) * (0.84 + 0.32 * vnoise(w * 0.09 + 3.1));
    diffuseColor.rgb = mix(diffuseColor.rgb, sand, edge * uSand);
    // Hồ: nước sẫm dần sát kè đá (không có cát).
    diffuseColor.rgb *= 1.0 - uDarken * edge;
  }`;

const WATER_FRESNEL = `#include <opaque_fragment>
  {
    vec3 vd = normalize(cameraPosition - vGw);
    vec3 nW = normalize(transpose(mat3(viewMatrix)) * normal);
    float fres = pow(1.0 - clamp(dot(vd, nW), 0.0, 1.0), 3.0);
    vec3 reflectC = uSkyReflect * 0.78;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, reflectC, clamp(fres * 0.32, 0.0, 0.14) * (1.0 - uNight * 0.78));
    float spec = pow(max(dot(reflect(-vd, nW), normalize(uSunDir)), 0.0), 90.0);
    gl_FragColor.rgb += uSunTint * spec * uSunGlow * 0.5;
  }`;

export interface WaterUniforms { bank: { value: Texture }; box: { value: Vector4 } }

/**
 * Nước: biến thiên phù sa/sâu-nông theo vị trí (nhiễu rẻ, dòng chảy trôi nhẹ), mép bờ chuyển màu cát theo trường
 * khoảng cách tới bờ, phản chiếu bầu trời ở góc nghiêng; gợn sóng và specular dùng normal map động + đèn mặt trời.
 */
export function patchWater(m: MeshStandardMaterial, u: WaterUniforms, style: BankStyle): void {
  m.onBeforeCompile = (shader) => {
    patchEdgeFog(shader);
    shader.uniforms.uBank = u.bank;
    shader.uniforms.uBankBox = u.box;
    shader.uniforms.uBankWidth = { value: style.widthM };
    shader.uniforms.uSand = { value: style.sand };
    shader.uniforms.uDarken = { value: style.darken };
    shader.uniforms.uWaterSun = shared.waterSun;
    shader.uniforms.uWaterEnv = shared.waterEnv;
    shader.uniforms.uTime = shared.time;
    shader.uniforms.uSkyReflect = shared.skyReflect;
    shader.uniforms.uNight = shared.night;
    shader.uniforms.uSunDir = shared.sunDir;
    shader.uniforms.uSunTint = shared.sunTint;
    shader.uniforms.uSunGlow = shared.sunGlow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGw = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGw;\nuniform sampler2D uBank;\nuniform vec4 uBankBox;\nuniform float uBankWidth;\nuniform float uSand;\nuniform float uDarken;\nuniform float uWaterSun;\nuniform float uWaterEnv;\nuniform float uTime;\nuniform vec3 uSkyReflect;\nuniform float uNight;\nuniform vec3 uSunDir;\nuniform vec3 uSunTint;\nuniform float uSunGlow;\n${HASH}\nfloat vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);\n  return mix(mix(hash21(i), hash21(i+vec2(1.0,0.0)), f.x), mix(hash21(i+vec2(0.0,1.0)), hash21(i+vec2(1.0,1.0)), f.x), f.y); }`)
      .replace('#include <map_fragment>', WATER_MAP)
      // Nắng/trăng trực tiếp trên nước theo thời điểm: đêm không còn vệt trắng không có nguồn sáng.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n  reflectedLight.directSpecular *= uWaterSun;\n  reflectedLight.indirectSpecular *= uWaterEnv;')
      .replace('#include <opaque_fragment>', WATER_FRESNEL);
  };
}
