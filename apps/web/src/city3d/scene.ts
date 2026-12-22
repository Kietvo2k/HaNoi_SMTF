import type { NetworkData, SignalView } from '@smtf/shared';
import {
  BufferAttribute, BufferGeometry, Group, Mesh, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, ACESFilmicToneMapping, Vector4,
  WebGLRenderer, type Texture,
} from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import type { OrbitView } from '../map/view-sync.ts';
import type { FramePair } from '../sim/frames.ts';
import { GroundPicker } from './ground-picker.ts';
import { Labels } from './labels.ts';
import { LampLayer } from './lamps.ts';
import { DEFAULT_TIME, type TimeOfDay } from './lighting.ts';
import { LightRig } from './light-rig.ts';
import { createMaterials, type CityMaterials } from './materials.ts';
import type { CityMetaLite, MeshMsg } from './protocol.ts';
import { QUALITY, type Quality, type QualitySpec } from './quality.ts';
import { buildRoadMap, type RoadMap } from './road-map.ts';
import { riverDistanceTexture, shared } from './shaders.ts';
import { SignalHeads } from './signal-heads.ts';
import { TreeLayer } from './trees.ts';
import { cameraPlacement, openingView, orbitOf, VIEWS, type ViewName, type ViewSpec } from './views.ts';
import { deckHeightAt, type DeckGrid } from './deck-height.ts';
import { displayScale } from './vehicle-pose.ts';
import { Vehicles3D, type VehicleUpdate } from './vehicles3d.ts';

export type { Quality } from './quality.ts';
export { QUALITY } from './quality.ts';

export interface SceneStats { fps: number; calls: number; triangles: number; geometries: number; textures: number }
/** Trạng thái sống từ sim; React ghi, cảnh đọc mỗi khung. */
export interface LiveState { frames: FramePair; signals: SignalView | null; ambulances: ReadonlySet<number>; showVehicles: boolean }
export interface SceneOpts {
  quality: Quality; time: TimeOfDay; network: NetworkData; live: { current: LiveState };
  /** Góc nhìn mang sang từ bản đồ 2D; thiếu thì dùng góc mặc định. */
  view?: OrbitView | null;
  onPickGround?(x: number, north: number): void;
}

const CASTERS = new Set(['building', 'deck', 'truss', 'pier', 'railing', 'redwood']);

export class CityScene {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(45, 1, 5, 40000);
  readonly controls: MapControls;
  readonly spec: QualitySpec;
  vehicleStats: VehicleUpdate = { vehicles: 0, byClass: [0, 0, 0] };
  firstVehiclesFrameAt: number | null = null;
  private readonly mats: CityMaterials;
  private readonly rig: LightRig;
  private readonly world = new Group();
  private readonly vehicles: Vehicles3D;
  private readonly roadMap: RoadMap;
  private readonly heads: SignalHeads;
  private readonly picker: GroundPicker;
  private trees: TreeLayer | null = null;
  private lamps: LampLayer | null = null;
  private labels: Labels | null = null;
  private bounds: [number, number, number, number] = [-900, -1700, 3900, 2700];
  private landmarks = new Map<string, [number, number]>();
  private names = new Map<string, string>();
  private heightAt: (x: number, north: number) => number = () => 0;
  private raf = 0;
  private last = performance.now();
  private fpsEma = 0;
  private frames = 0;
  private disposed = false;
  private resetAt = 0;
  private readonly ro: ResizeObserver;
  private readonly host: HTMLElement;
  private readonly opts: SceneOpts;

  constructor(host: HTMLElement, opts: SceneOpts) {
    this.host = host;
    this.opts = opts;
    const q = (this.spec = QUALITY[opts.quality]);
    this.renderer = new WebGLRenderer({ antialias: q.aa, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    const dom = this.renderer.domElement;
    dom.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    dom.dataset.testid = 'city3d-canvas';
    host.appendChild(dom);

    this.mats = createMaterials(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    this.rig = new LightRig(this.scene, this.renderer, q.shadow, (env: Texture) => {
      this.mats.layers.lake.envMap = env;
      this.mats.layers.river.envMap = env;
    }, opts.time, [q.fogNear, q.fogFar]);
    this.scene.add(this.world);

    const ground = new Mesh(new PlaneGeometry(60000, 60000), this.mats.ground);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(2400, -0.02, -2200);
    ground.receiveShadow = true;
    this.world.add(ground);

    this.roadMap = buildRoadMap(opts.network);
    this.vehicles = new Vehicles3D(q.vehicle);
    this.heads = new SignalHeads(opts.network);
    this.world.add(this.vehicles.group, this.heads.group);

    this.controls = new MapControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.screenSpacePanning = false;
    this.controls.maxPolarAngle = (80 * Math.PI) / 180;
    this.controls.minPolarAngle = 0.12;
    this.controls.minDistance = 60;
    this.controls.maxDistance = 7500;
    this.controls.zoomToCursor = true;

    this.picker = new GroundPicker(dom, this.camera, (x, north) => opts.onPickGround?.(x, north));
    this.world.add(this.picker.ring);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.setView(openingView(opts.view, this.controls.minDistance));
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
    shared.edge.value = new Vector4(meta.boundsM[0], -meta.boundsM[3], meta.boundsM[2], -meta.boundsM[1]);
    this.landmarks = new Map(meta.landmarks.map((l) => [l.id, [l.x, l.y]]));
    this.labels?.dispose();
    this.names = new Map(meta.landmarks.map((l) => [l.id, l.name]));
    this.setAnchors(meta.landmarks.map((l) => ({ id: l.id, x: l.x, y: l.y, h: 12 })));
    if (!this.opts.view) this.setView('mac-dinh');
  }

  /** Góc nhìn hiện tại để trả lại cho bản đồ 2D. */
  orbit(): OrbitView {
    return orbitOf(this.camera.position, this.controls.target);
  }

  /** Khoanh giao lộ đang chọn để 3D và bản đồ cùng chỉ một chỗ. */
  setFocus(at: { x: number; y: number } | null): void {
    this.picker.mark(at);
  }

  /** Nhãn địa danh neo đúng tâm đối tượng (label-anchors.ts); trước khi worker gửi neo thì dùng toạ độ OSM thô. */
  setAnchors(anchors: ReadonlyArray<{ id: string; x: number; y: number; h: number }>): void {
    this.labels?.dispose();
    this.labels = new Labels(this.host, anchors.map((a) => ({ id: a.id, name: this.names.get(a.id) ?? a.id, x: a.x, z: -a.y, y: a.h })));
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
    mesh.castShadow = CASTERS.has(m.layer) && this.spec.shadow > 0;
    mesh.receiveShadow = this.spec.shadow > 0;
    mesh.name = `${m.layer}:${m.chunk}`;
    mesh.matrixAutoUpdate = false;
    this.world.add(mesh);
  }

  setTrees(pts: Float32Array): void {
    this.trees?.dispose();
    this.trees = new TreeLayer(pts, { shadow: this.spec.shadow > 0, nearMax: this.spec.treeNear, chunk: 800 });
    this.world.add(this.trees.group);
  }

  setLamps(pts: Float32Array): void {
    this.lamps?.dispose();
    this.lamps = new LampLayer(pts);
    this.lamps.setNight(this.rig.night);
    this.world.add(this.lamps.group);
  }

  setRiverField(nx: number, ny: number, data: Uint8Array, box: [number, number, number, number]): void {
    this.mats.groundUniforms.river.value = riverDistanceTexture(data, nx, ny);
    this.mats.groundUniforms.box.value.set(box[0], box[1], box[2], box[3]);
  }

  setBank(nx: number, ny: number, data: Uint8Array, box: [number, number, number, number]): void {
    this.mats.waterUniforms.bank.value = riverDistanceTexture(data, nx, ny);
    this.mats.waterUniforms.box.value.set(box[0], box[1], box[2], box[3]);
  }

  /** Nối lưới cao độ bản mặt cầu vào chỗ đặt xe: xe trên cầu bám đúng mặt cầu và dốc dẫn. */
  setDeck(m: { x0: number; y0: number; cell: number; nx: number; ny: number; data: Float32Array }): void {
    const g: DeckGrid = { x0: m.x0, y0: m.y0, cell: m.cell, nx: m.nx, ny: m.ny, data: m.data };
    this.heightAt = (x, north) => deckHeightAt(g, x, north);
  }

  setTime(time: TimeOfDay): void {
    this.rig.apply(time);
    this.lamps?.setNight(this.rig.night);
  }

  /** Đặt camera theo góc nhìn có tên; điểm nhìn lấy từ địa danh OSM nếu có. */
  setView(name: ViewName | ViewSpec): void {
    const v = typeof name === 'string' ? VIEWS[name] : name;
    const at = (v.landmark ? this.landmarks.get(v.landmark) : undefined) ?? v.fallback;
    const t: [number, number, number] = [at[0] + (v.shift?.[0] ?? 0), 0, -(at[1] + (v.shift?.[1] ?? 0))];
    this.controls.target.set(...t);
    this.camera.position.set(...cameraPlacement(t, v));
    this.controls.update();
  }

  /** Góc lệch khỏi phương thẳng đứng (độ) của camera so với điểm nhìn. */
  pitchDeg(): number {
    return this.orbit().polar;
  }

  stats(): SceneStats {
    const i = this.renderer.info;
    return { fps: this.fpsEma, calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures };
  }

  /** Đặt lại bộ đo FPS (cho e2e). */
  resetFps(): void {
    this.fpsEma = 0;
    this.resetAt = this.frames;
  }

  get frameCount(): number { return this.frames; }

  get framesSinceReset(): number { return this.frames - this.resetAt; }

  signalStates(): ReadonlyMap<string, number> {
    return this.heads.states();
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
    this.camera.far = this.spec.fogFar * 1.15;
    this.camera.updateProjectionMatrix();
    this.rig.setSkyCenter(this.camera.position, this.camera.far * 0.92);
    this.rig.follow(c.target, dist);
    this.mats.waterNormal.offset.x += dt * 0.000012;
    this.mats.waterNormal.offset.y += dt * 0.000008;
    shared.time.value += dt * 0.001;
    this.trees?.update(this.camera.position);

    const live = this.opts.live.current;
    this.heads.update(live.signals);
    this.vehicleStats = this.vehicles.update(live.frames, {
      ambulances: live.ambulances, scale: displayScale(dist), heightAt: this.heightAt, show: live.showVehicles, now: performance.now(), roadMap: this.roadMap,
    });
    this.renderer.render(this.scene, this.camera);
    if (this.firstVehiclesFrameAt === null && this.vehicleStats.vehicles > 0) this.firstVehiclesFrameAt = performance.now();
    this.labels?.update(this.camera, this.host.clientWidth, this.host.clientHeight);
    this.frames++;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.picker.dispose();
    this.labels?.dispose();
    this.controls.dispose();
    this.trees?.dispose();
    this.lamps?.dispose();
    this.vehicles.dispose();
    this.heads.dispose();
    this.rig.dispose();
    this.world.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export { DEFAULT_TIME };
