import { loadBasemap, loadNetwork } from '@smtf/network';
import basemapJson from '../../../../data/hoan-kiem/basemap.json';
import networkJson from '../../../../data/hoan-kiem/network.json';

export const network = loadNetwork(networkJson as unknown);
export const basemap = loadBasemap(basemapJson as unknown);
