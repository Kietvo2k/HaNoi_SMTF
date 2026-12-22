import {
  AmbientLight, Color, DirectionalLight, Fog, HemisphereLight, PCFSoftShadowMap, Vector3, type Mesh, type Scene, type Texture, type WebGLRenderer,
} from 'three';
import { TIMES, type LightingPreset, type TimeOfDay } from './lighting.ts';
import { shared } from './shaders.ts';
import { waterEnvFactor, waterSunFactor, waterSunGlow } from './water-look.ts';
import { createSky, createSkyEnvironment, type SkyHandle } from './sky.ts';

// Bộ đèn của cảnh: mặt trời/trăng có bóng, đèn bán cầu, sương, bầu trời, môi trường phản chiếu; đổi theo giờ trong ngày.
const SHADOW_MAX_DIST_M = 2200;

export class LightRig {
  readonly sky: SkyHandle;
  private readonly sun = new DirectionalLight('#ffffff', 1);
  private readonly hemi = new HemisphereLight('#ffffff', '#888888', 1);
  private readonly ambient = new AmbientLight('#ffffff', 0.05);
  private readonly fog = new Fog('#cccccc', 2200, 9500);
  private readonly envs = new Map<TimeOfDay, Texture>();
  private preset: LightingPreset;
  private readonly dir = new Vector3();
  private readonly skyRef = new Color();
  private readonly scene: Scene;
  private readonly renderer: WebGLRenderer;
  private readonly shadowRes: number;
  private readonly onEnv: (env: Texture) => void;

  constructor(scene: Scene, renderer: WebGLRenderer, shadowRes: number, onEnv: (env: Texture) => void, time: TimeOfDay, fogRange: [number, number]) {
    this.scene = scene;
    this.renderer = renderer;
    this.shadowRes = shadowRes;
    this.onEnv = onEnv;
    this.preset = TIMES[time];
    this.sky = createSky(this.preset);
    this.fog.near = fogRange[0];
    this.fog.far = fogRange[1];
    scene.fog = this.fog;
    scene.add(this.sky.mesh, this.sun, this.sun.target, this.hemi, this.ambient);
    this.sun.castShadow = shadowRes > 0;
    if (shadowRes > 0) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFSoftShadowMap;
      this.sun.shadow.mapSize.set(shadowRes, shadowRes);
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.6;
    }
    this.apply(time);
  }

  get night(): number {
    return this.preset.night;
  }

  apply(time: TimeOfDay): void {
    const p = (this.preset = TIMES[time]);
    this.sun.color.set(p.sunColor);
    this.sun.intensity = p.sunIntensity;
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity;
    this.ambient.intensity = p.ambient;
    this.fog.color = new Color(p.fog);
    this.sky.apply(p);
    this.renderer.toneMappingExposure = p.exposure;
    shared.night.value = p.night;
    shared.skyReflect.value.copy(this.skyRef.set(p.skyMid).lerp(new Color(p.skyTop), 0.2));
    shared.sunDir.value.set(...p.sunDir).normalize();
    shared.sunTint.value.set(p.sunColor);
    shared.sunGlow.value = waterSunGlow(time);
    shared.waterSun.value = waterSunFactor(time);
    shared.waterEnv.value = waterEnvFactor(time);
    let env = this.envs.get(time);
    if (!env) {
      env = createSkyEnvironment(this.renderer, p);
      this.envs.set(time, env);
    }
    this.scene.environment = env;
    this.scene.environmentIntensity = p.envIntensity;
    this.onEnv(env);
  }

  /** Mặt trời bám điểm nhìn; vùng đổ bóng co theo khoảng cách camera. */
  follow(target: Vector3, camDist: number): void {
    this.dir.set(...this.preset.sunDir).normalize();
    if (this.shadowRes > 0) {
      // Toàn cảnh xa: bóng không đáng kể nhưng tốn gần một nửa số draw call, nên tắt.
      this.sun.castShadow = camDist < SHADOW_MAX_DIST_M;
      const ext = Math.min(1500, Math.max(260, camDist * 0.8));
      const s = this.sun.shadow.camera;
      s.left = -ext; s.right = ext; s.top = ext; s.bottom = -ext;
      s.near = 10; s.far = ext * 6;
      s.updateProjectionMatrix();
      this.sun.position.copy(target).addScaledVector(this.dir, ext * 3);
    } else {
      this.sun.position.copy(target).addScaledVector(this.dir, 1000);
    }
    this.sun.target.position.copy(target);
  }

  setSkyCenter(p: Vector3, radius: number): void {
    this.sky.mesh.position.copy(p);
    this.sky.mesh.scale.setScalar(radius);
  }

  dispose(): void {
    for (const t of this.envs.values()) t.dispose();
    (this.sky.mesh as Mesh).geometry.dispose();
  }
}
