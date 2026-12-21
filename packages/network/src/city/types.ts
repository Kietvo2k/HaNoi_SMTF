import type { Tags } from '../osm.ts';

export interface LatLon { lat: number; lon: number }
export interface RawMember { type: string; ref: number; role: string; geometry?: LatLon[] }
export interface RawElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  tags?: Tags;
  lat?: number;
  lon?: number;
  geometry?: LatLon[];
  members?: RawMember[];
}

export interface CityBuilding {
  i: number;
  /** Vòng ngoài rồi các lỗ; mỗi vòng là mảng phẳng [x0,y0,x1,y1,...] (m, làm tròn 0,1). */
  p: number[][];
  h: number;
  min?: number;
  q: 'height' | 'levels' | 'estimated';
  t: string;
  z: number;
  n?: string;
  pod?: 1;
  roof?: string;
}
export interface CityRoad { i: number; k: string; w: number; p: number[]; b: 0 | 1; l: number; o?: 1; n?: string }
export interface CityPoly { i: number; p: number[][]; k?: string; n?: string }
export interface CityLandmark { id: string; name: string; x: number; y: number; src: string }

export interface CityMeta {
  source: string;
  license: string;
  fetchedAt: string;
  bbox: [number, number, number, number];
  origin: [number, number];
  boundsM: [number, number, number, number];
  counts: Record<string, number>;
  buildingQuality: Record<string, number>;
  rules: Record<string, string>;
  zones: Array<{ id: number; name: string; bbox: [number, number, number, number] }>;
  landmarks: CityLandmark[];
}

export interface CityData {
  buildings: CityBuilding[];
  roads: CityRoad[];
  water: CityPoly[];
  green: CityPoly[];
  trees: number[];
  lamps: number[];
  meta: CityMeta;
}
