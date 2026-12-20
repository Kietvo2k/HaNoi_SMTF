import type { Rules } from '@smtf/shared';
import type { OsmElement, Tags } from './osm.ts';
import type { Bbox } from './build-graph.ts';

const node = (id: number, lon: number, lat: number, tags?: Tags): OsmElement =>
  (tags ? { type: 'node', id, lon, lat, tags } : { type: 'node', id, lon, lat });

export const FIXTURE_BBOX: Bbox = [105.849, 21.029, 105.851, 21.031];

export const FIXTURE_ELEMENTS: OsmElement[] = [
  node(1, 105.85, 21.03),
  node(2, 105.85, 21.0305),
  node(3, 105.85, 21.0295),
  node(4, 105.8505, 21.03),
  node(5, 105.8495, 21.03),
  node(6, 105.8507, 21.0302),
  node(7, 105.8501, 21.0301),
  node(12, 105.85, 21.032),
  node(20, 105.85002, 21.03002, { highway: 'traffic_signals' }),
  node(30, 105.8496, 21.0296),
  node(31, 105.8498, 21.0296),
  node(32, 105.8497, 21.0298),
  { type: 'way', id: 100, nodes: [12, 2, 1, 3], tags: { highway: 'secondary', name: 'Phố Dọc' } },
  { type: 'way', id: 101, nodes: [5, 1, 4], tags: { highway: 'tertiary', name: 'Phố Ngang', oneway: 'yes' } },
  { type: 'way', id: 102, nodes: [2, 4, 3, 5, 2], tags: { highway: 'residential', name: 'Vành Đai' } },
  { type: 'way', id: 103, nodes: [4, 6], tags: { highway: 'residential', name: 'Ngõ Cụt' } },
  { type: 'way', id: 104, nodes: [1, 7], tags: { highway: 'footway' } },
  { type: 'way', id: 200, nodes: [30, 31, 32, 30], tags: { natural: 'water', name: 'Hồ Thử' } },
  {
    type: 'relation', id: 300,
    members: [
      { type: 'way', ref: 101, role: 'from' },
      { type: 'node', ref: 1, role: 'via' },
      { type: 'way', ref: 100, role: 'to' },
    ],
    tags: { type: 'restriction', restriction: 'no_left_turn' },
  },
];

export const FIXTURE_RULES: Rules = {
  area: 'thu', pedestrianWeekend: ['Vành Đai'], bannedTurns: [], truckBanPeak: false,
};
