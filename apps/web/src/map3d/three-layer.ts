import type { Basemap, NetworkData } from '@smtf/shared';
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl';
import * as THREE from 'three';
import type { Smtf3dDebug } from '../sim/debug-hook.ts';
import type { FramePair } from '../sim/frames.ts';
import { lonLatToMercator } from './mercator.ts';
import type { Live3DState } from './scene-types.ts';
import { createThreeScene, type ThreeScene } from './three-scene.ts';

// Lớp MapLibre CustomLayerInterface bọc three.js: một WebGLRenderer dùng chung ngữ cảnh GL của bản đồ,
// ma trận chiếu Mercator của MapLibre (mainMatrix), và cập nhật InstancedMesh mỗi khung.
const FPS_WINDOW_MS = 1_000;
export const LAYER_ID = 'canh-3d';

export interface ThreeLayerOptions {
  map: MapLibreMap;
  network: NetworkData;
  basemap: Basemap;
  frames: FramePair;
  live: { current: Live3DState };
  debug: Smtf3dDebug;
}

export function createThreeLayer(opts: ThreeLayerOptions): CustomLayerInterface {
  const { map, network, debug } = opts;
  const originLatLon = [network.bbox[0], network.bbox[1]] as const;
  const anchor = lonLatToMercator(originLatLon[0], originLatLon[1], 0);
  const anchorMat = new THREE.Matrix4().makeTranslation(anchor[0], anchor[1], 0);
  const projection = new THREE.Matrix4();
  let renderer: THREE.WebGLRenderer | null = null;
  let three: ThreeScene | null = null;
  let lastW = 0;
  let lastH = 0;
  let fpsStart = 0;
  let fpsFrames = 0;
  let framesSinceReset = 0;

  debug.resetFps = () => {
    fpsStart = performance.now();
    fpsFrames = 0;
    framesSinceReset = 0;
    debug.frames = 0;
    debug.fps = 0;
  };

  return {
    id: LAYER_ID,
    type: 'custom',
    renderingMode: '3d',
    onAdd(_map, gl) {
      const canvas = map.getCanvas();
      renderer = new THREE.WebGLRenderer({ canvas, context: gl as unknown as WebGLRenderingContext, antialias: true });
      renderer.autoClear = false;
      three = createThreeScene(network, opts.basemap, opts.frames.curr?.count ?? 0);
      lastW = canvas.width;
      lastH = canvas.height;
      renderer.setViewport(0, 0, lastW, lastH);
      fpsStart = performance.now();
      fpsFrames = 0;
      framesSinceReset = 0;
      debug.layerActive = true;
      debug.firstVehiclesFrameAt = null;
      debug.frames = 0;
      debug.fps = 0;
      debug.vehicles = 0;
      debug.byClass = [0, 0, 0];
    },
    render(_gl, options: CustomRenderMethodInput) {
      if (!renderer || !three) return;
      const canvas = map.getCanvas();
      if (canvas.width !== lastW || canvas.height !== lastH) {
        lastW = canvas.width;
        lastH = canvas.height;
        renderer.setViewport(0, 0, lastW, lastH);
      }
      const now = performance.now();
      const result = three.update(opts.frames, opts.live.current, now, map.getZoom());
      projection.fromArray(options.defaultProjectionData.mainMatrix as unknown as number[]);
      three.camera.projectionMatrix.copy(projection).multiply(anchorMat);
      renderer.resetState();
      renderer.render(three.scene, three.camera);
      const drawnAt = performance.now();
      fpsFrames++;
      framesSinceReset++;
      const elapsed = now - fpsStart;
      if (elapsed >= FPS_WINDOW_MS) {
        debug.fps = (fpsFrames * 1000) / elapsed;
        fpsFrames = 0;
        fpsStart = now;
      }
      debug.frames = framesSinceReset;
      debug.vehicles = result.vehicles;
      debug.byClass = result.byClass;
      if (debug.firstVehiclesFrameAt === null && result.vehicles > 0) debug.firstVehiclesFrameAt = drawnAt;
      map.triggerRepaint();
    },
    onRemove() {
      debug.layerActive = false;
      debug.resetFps = () => {};
      three?.dispose();
      three = null;
      renderer?.dispose();
      renderer = null;
    },
  };
}
