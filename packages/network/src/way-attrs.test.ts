import { describe, expect, it } from 'vitest';
import { isDrivable, type OsmWay } from './osm.ts';
import { directions, lanesFor, speedKmh } from './way-attrs.ts';

const way = (tags: Record<string, string>): OsmWay => ({ type: 'way', id: 1, nodes: [1, 2], tags });

describe('isDrivable', () => {
  it('nhận đường cho xe, loại đường đi bộ và đường cấm', () => {
    expect(isDrivable(way({ highway: 'primary' }))).toBe(true);
    expect(isDrivable(way({ highway: 'residential' }))).toBe(true);
    expect(isDrivable(way({ highway: 'footway' }))).toBe(false);
    expect(isDrivable(way({ highway: 'pedestrian' }))).toBe(false);
    expect(isDrivable(way({ highway: 'service' }))).toBe(false);
    expect(isDrivable(way({ highway: 'tertiary', access: 'no' }))).toBe(false);
    expect(isDrivable(way({ highway: 'tertiary', motor_vehicle: 'no' }))).toBe(false);
    expect(isDrivable({ type: 'way', id: 2, nodes: [1, 2] })).toBe(false);
  });
});

describe('directions', () => {
  it('hai chiều mặc định, một chiều theo oneway/vòng xuyến', () => {
    expect(directions({ highway: 'tertiary' })).toEqual({ forward: true, backward: true });
    expect(directions({ oneway: 'yes' })).toEqual({ forward: true, backward: false });
    expect(directions({ oneway: '-1' })).toEqual({ forward: false, backward: true });
    expect(directions({ junction: 'roundabout' })).toEqual({ forward: true, backward: false });
  });
});

describe('lanesFor', () => {
  it('ưu tiên lanes:forward, rồi chia đôi lanes, rồi mặc định theo cấp đường', () => {
    expect(lanesFor({ 'lanes:forward': '3', lanes: '4' }, 'forward')).toBe(3);
    expect(lanesFor({ lanes: '4' }, 'backward')).toBe(2);
    expect(lanesFor({ lanes: '3', oneway: 'yes' }, 'forward')).toBe(3);
    expect(lanesFor({ highway: 'primary' }, 'forward')).toBe(2);
    expect(lanesFor({ highway: 'residential' }, 'forward')).toBe(1);
    expect(lanesFor({ lanes: 'abc', highway: 'tertiary' }, 'forward')).toBe(1);
  });
});

describe('speedKmh', () => {
  it('dùng maxspeed nếu là số, nếu không theo cấp đường', () => {
    expect(speedKmh({ maxspeed: '50' })).toBe(50);
    expect(speedKmh({ highway: 'primary' })).toBe(40);
    expect(speedKmh({ highway: 'primary_link' })).toBe(40);
    expect(speedKmh({ highway: 'residential' })).toBe(25);
    expect(speedKmh({ highway: 'tertiary', maxspeed: 'walk' })).toBe(30);
  });
});
