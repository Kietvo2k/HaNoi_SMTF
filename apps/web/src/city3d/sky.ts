import { BackSide, Color, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer } from 'three';
import type { LightingPreset } from './lighting.ts';

// Bầu trời gradient: chân trời (màu sương) → giữa → thiên đỉnh; đĩa/quầng mặt trời; ban đêm thêm sao thưa.
export interface SkyHandle { mesh: Mesh; apply(p: LightingPreset): void }

export function createSky(p: LightingPreset): SkyHandle {
  const uniforms = {
    top: { value: new Color(p.skyTop) }, mid: { value: new Color(p.skyMid) }, horizon: { value: new Color(p.skyHorizon) },
    sunColor: { value: new Color(p.sunGlow) }, sunDir: { value: new Vector3(...p.sunDir).normalize() }, night: { value: p.night },
  };
  const mat = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 sunColor; uniform vec3 sunDir; uniform float night;
      varying vec3 vDir;
      float h21(vec2 p){ p = fract(p * vec2(233.34, 851.74)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.22, h));
        c = mix(c, top, smoothstep(0.15, 0.8, h));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        c += sunColor * (pow(s, 8.0) * 0.28 + pow(s, 64.0) * 0.5 + pow(s, 900.0) * 1.6) * (1.0 - night * 0.55);
        if (night > 0.5 && d.y > 0.05) {
          vec2 g = floor(vec2(atan(d.x, d.z) * 90.0, d.y * 160.0));
          c += vec3(1.0) * step(0.9965, h21(g)) * smoothstep(0.05, 0.4, d.y) * 0.8;
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(1, 32, 16), mat);
  mesh.scale.setScalar(18000);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return {
    mesh,
    apply(q) {
      uniforms.top.value.set(q.skyTop);
      uniforms.mid.value.set(q.skyMid);
      uniforms.horizon.value.set(q.skyHorizon);
      uniforms.sunColor.value.set(q.sunGlow);
      uniforms.sunDir.value.set(...q.sunDir).normalize();
      uniforms.night.value = q.night;
    },
  };
}

/** Môi trường phản chiếu (PMREM) dựng từ chính bầu trời, không cần ảnh HDRI. */
export function createSkyEnvironment(renderer: WebGLRenderer, p: LightingPreset): Texture {
  const s = new Scene();
  const sky = createSky(p);
  sky.mesh.scale.setScalar(100);
  s.add(sky.mesh);
  const ground = new Mesh(new SphereGeometry(1, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new MeshBasicMaterial({ color: p.hemiGround, side: BackSide }));
  ground.scale.setScalar(90);
  s.add(ground);
  const pm = new PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  sky.mesh.geometry.dispose();
  return tex;
}
