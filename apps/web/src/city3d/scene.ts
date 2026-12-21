import {
  ACESFilmicToneMapping, AmbientLight, BufferAttribute, BufferGeometry, DirectionalLight, Fog, Group, HemisphereLight, Mesh,
  PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { createLamps, createTrees } from './instances.ts';
import { Labels } from './labels.ts';
import { createMaterials, type CityMaterials } from './materials.ts';
import type { CityMetaLite, MeshMsg } from './protocol.ts';
import { createSkyEnvironment, createSkyMesh, SKY } from './sky.ts';
import { cameraPlacement, VIEWS, type ViewName, type ViewSpec } from './views.ts';

export type Quality = 'dep' | 'can-bang' | 'nhe';
export const QUALITY: Record<Quality, { ratio: number; shadow: number; aa: boolean; trees: number }> = {
  dep: { ratio: 2, shadow: 4096, aa: true, trees: 0.7 },
  'can-bang': { ratio: 1.5, shadow: 2048, aa: true, trees: 0.6 },
  nhe: { ratio: 1, shadow: 0, aa: false, trees: 0.3 },
};

export interface SceneStats { fps: number; calls: number; triangles: number; geometries: number; textures: number }

const SUN_DIR: [number, number, number] = [-0.55, 0.5, 0.67];

export class CityScene {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(45, 1, 5, 40000);
  readonly controls: MapControls;
  private readonly mats: CityMaterials;
  private readonly sun = new DirectionalLight('#ffd7a0', 3.3);
  private readonly sky;
  private readonly world = new Group();
  private labels: Labels | null = null;
  private bounds: [number, number, number, number] = [-900, -1700, 3900, 2700];
  private landmarks = new Map<string, [number, number]>();
  private raf = 0;
  private last = performance.now();
  private fpsEma = 0;
  private frames = 0;
  private readonly ro: ResizeObserver;
  private disposed = false;
  private readonly shadowRes: number;

  private readonly host: HTMLElement;
  readonly quality: Quality;

  constructor(host: HTMLElement, quality: Quality) {
    this.host = host;
    this.quality = quality;
    const q = QUALITY[quality];
    this.renderer = new WebGLRenderer({ antialias: q.aa, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.shadowRes = q.shadow;
    if (q.shadow > 0) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFSoftShadowMap;
    }
    const dom = this.renderer.domElement;
    dom.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    dom.dataset.testid = 'city3d-canvas';
    host.appendChild(dom);

    this.mats = createMaterials();
    const env = createSkyEnvironment(this.renderer, SUN_DIR);
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.45;
    this.mats.layers.lake.envMap = env;
    this.mats.layers.river.envMap = env;
    this.scene.fog = new Fog(SKY.horizon, 2200, 9500);
    this.sky = createSkyMesh(SUN_DIR);
    this.scene.add(this.sky, this.world);
    this.scene.add(new HemisphereLight('#bcd2ee', '#85755a', 0.75), new AmbientLight('#ffffff', 0.05));

    const ground = new Mesh(new PlaneGeometry(60000, 60000), this.mats.ground);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(2400, -0.02, -2200);
    ground.receiveShadow = true;
    this.world.add(ground);

    this.sun.castShadow = q.shadow > 0;
    if (q.shadow > 0) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.6;
    }
    this.scene.add(this.sun, this.sun.target);

    this.controls = new MapControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.screenSpacePanning = false;
    this.controls.maxPolarAngle = (80 * Math.PI) / 180;
    this.controls.minPolarAngle = 0.12;
    this.controls.minDistance = 60;
    this.controls.maxDistance = 7500;
    this.controls.zoomToCursor = true;

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.setView('toan-canh');
    const loop = (t: number): void => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      this.frame(t);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private resize(): void {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setMeta(meta: CityMetaLite): void {
    this.bounds = meta.boundsM;
    this.landmarks = new Map(meta.landmarks.map((l) => [l.id, [l.x, l.y]]));
    this.labels?.dispose();
    this.labels = new Labels(this.host, meta.landmarks.map((l) => ({ id: l.id, name: l.name, x: l.x, z: -l.y, y: 28 })));
    this.setView('toan-canh');
  }

  addMesh(m: MeshMsg): void {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(m.pos, 3));
    g.setAttribute('normal', new BufferAttribute(m.nrm, 3));
    if (m.col) g.setAttribute('color', new BufferAttribute(m.col, 3));
    if (m.uv) g.setAttribute('uv', new BufferAttribute(m.uv, 2));
    if (m.win) g.setAttribute('win', new BufferAttribute(m.win, 1));
    g.setIndex(new BufferAttribute(m.idx, 1));
    g.computeBoundingSphere();
    const mesh = new Mesh(g, this.mats.layers[m.layer]);
    const casts = m.layer === 'building' || m.layer === 'deck';
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    mesh.name = `${m.layer}:${m.chunk}`;
    this.world.add(mesh);
  }

  setTrees(pts: Float32Array): void {
    this.world.add(createTrees(pts, this.shadowRes > 0));
  }

  setLamps(pts: Float32Array): void {
    if (pts.length > 0) this.world.add(createLamps(pts, false));
  }

  /** Đặt camera theo góc nhìn có tên; điểm nhìn lấy từ địa danh OSM nếu có. */
  setView(name: ViewName | ViewSpec): void {
    const v = typeof name === 'string' ? VIEWS[name] : name;
    const at = (v.landmark ? this.landmarks.get(v.landmark) : undefined) ?? v.fallback;
    const t: [number, number, number] = [at[0] + (v.shift?.[0] ?? 0), 0, -(at[1] + (v.shift?.[1] ?? 0))];
    const p = cameraPlacement(t, v);
    this.controls.target.set(...t);
    this.camera.position.set(...p);
    this.controls.update();
  }

  stats(): SceneStats {
    const i = this.renderer.info;
    return { fps: this.fpsEma, calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures };
  }

  get frameCount(): number {
    return this.frames;
  }

  private frame(t: number): void {
    const dt = Math.max(1, t - this.last);
    this.last = t;
    this.fpsEma = this.fpsEma === 0 ? 1000 / dt : this.fpsEma * 0.9 + (1000 / dt) * 0.1;
    const c = this.controls;
    const [x0, y0, x1, y1] = this.bounds;
    c.target.x = Math.min(x1, Math.max(x0, c.target.x));
    c.target.z = Math.min(-y0, Math.max(-y1, c.target.z));
    c.update();
    const dist = this.camera.position.distanceTo(c.target);
    this.camera.near = Math.min(250, Math.max(2, dist * 0.02));
    this.camera.far = 40000;
    this.camera.updateProjectionMatrix();
    this.sky.position.copy(this.camera.position);
    this.mats.waterNormal.offset.x += dt * 0.00002;
    this.mats.waterNormal.offset.y += dt * 0.000012;
    if (this.shadowRes > 0) {
      const ext = Math.min(2600, Math.max(260, dist * 0.8));
      const s = this.sun.shadow.camera;
      s.left = -ext; s.right = ext; s.top = ext; s.bottom = -ext;
      s.near = 10; s.far = ext * 6;
      s.updateProjectionMatrix();
      const dir = new Vector3(...SUN_DIR).normalize();
      this.sun.target.position.copy(c.target);
      this.sun.position.copy(c.target).addScaledVector(dir, ext * 3);
    } else {
      this.sun.position.copy(c.target).addScaledVector(new Vector3(...SUN_DIR).normalize(), 1000);
      this.sun.target.position.copy(c.target);
    }
    this.renderer.render(this.scene, this.camera);
    this.labels?.update(this.camera, this.host.clientWidth, this.host.clientHeight);
    this.frames++;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.labels?.dispose();
    this.controls.dispose();
    this.world.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
