export type Tags = Readonly<Record<string, string>>;
export interface OsmNode { type: 'node'; id: number; lat: number; lon: number; tags?: Tags }
export interface OsmWay { type: 'way'; id: number; nodes: number[]; tags?: Tags }
export interface OsmMember { type: 'node' | 'way' | 'relation'; ref: number; role: string }
export interface OsmRelation { type: 'relation'; id: number; members: OsmMember[]; tags?: Tags }
export type OsmElement = OsmNode | OsmWay | OsmRelation;
export interface OsmIndex { nodes: Map<number, OsmNode>; ways: OsmWay[]; relations: OsmRelation[] }

export const DRIVABLE: ReadonlySet<string> = new Set([
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street',
  'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link',
]);

export function indexOsm(elements: readonly OsmElement[]): OsmIndex {
  const nodes = new Map<number, OsmNode>();
  const ways: OsmWay[] = [];
  const relations: OsmRelation[] = [];
  for (const el of elements) {
    if (el.type === 'node') nodes.set(el.id, el);
    else if (el.type === 'way') ways.push(el);
    else relations.push(el);
  }
  ways.sort((a, b) => a.id - b.id);
  relations.sort((a, b) => a.id - b.id);
  return { nodes, ways, relations };
}

export function isDrivable(way: OsmWay): boolean {
  const t = way.tags ?? {};
  const hw = t.highway;
  if (!hw || !DRIVABLE.has(hw)) return false;
  if (t.access === 'no' || t.access === 'private') return false;
  if (t.motor_vehicle === 'no' || t.area === 'yes') return false;
  return true;
}
