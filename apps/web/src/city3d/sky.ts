import { BackSide, Color, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture, type WebGLRenderer } from 'three';

// Bầu trời giờ vàng: gradient từ chân trời ấm tới thiên đỉnh xanh; dùng cả làm môi trường phản chiếu cho nước.
export const SKY = { top: '#5f95d2', mid: '#a9c8e6', horizon: '#f6d3a2', sun: '#ffe2ac' };

export function createSkyMesh(sunDir: [number, number, number]): Mesh {
  const mat = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new Color(SKY.top) }, mid: { value: new Color(SKY.mid) }, horizon: { value: new Color(SKY.horizon) },
      sunColor: { value: new Color(SKY.sun) }, sunDir: { value: sunDir },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 sunColor; uniform vec3 sunDir;
      varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.18, h));
        c = mix(c, top, smoothstep(0.12, 0.75, h));
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        c += sunColor * (pow(s, 12.0) * 0.35 + pow(s, 220.0) * 1.2);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new Mesh(new SphereGeometry(1, 32, 16), mat);
  m.scale.setScalar(18000);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

/** Môi trường phản chiếu (PMREM) dựng từ chính bầu trời, không cần ảnh HDRI. */
export function createSkyEnvironment(renderer: WebGLRenderer, sunDir: [number, number, number]): Texture {
  const s = new Scene();
  const sky = createSkyMesh(sunDir);
  sky.scale.setScalar(100);
  s.add(sky);
  const ground = new Mesh(new SphereGeometry(1, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new MeshBasicMaterial({ color: '#7d725c', side: BackSide }));
  ground.scale.setScalar(90);
  s.add(ground);
  const pm = new PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return tex;
}
