import { loadBasemap, loadLandmarks, loadNetwork } from '@smtf/network';
import type { Rules } from '@smtf/shared';
import basemapJson from '../../../../data/hoan-kiem/basemap.json';
import landmarksJson from '../../../../data/hoan-kiem/landmarks.json';
import networkJson from '../../../../data/hoan-kiem/network.json';
import rulesJson from '../../../../data/hoan-kiem/rules.json';

export const network = loadNetwork(networkJson as unknown);
export const basemap = loadBasemap(basemapJson as unknown);
export const landmarks = loadLandmarks(landmarksJson as unknown);
export const rules = rulesJson as Rules;
