import type { NetworkData, Rules } from '@smtf/shared';
import { largestScc } from './scc.ts';

const nfc = (s: string): string => s.normalize('NFC');

function checkEdges(net: NetworkData, errors: string[]): void {
  const nodeIds = new Set(net.nodes.map((n) => n.id));
  if (new Set(net.edges.map((e) => e.id)).size !== net.edges.length) errors.push('Có id cạnh trùng');
  for (const e of net.edges) {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) errors.push(`Cạnh ${e.id} trỏ tới nút không có`);
    if (e.coords.length < 2) errors.push(`Cạnh ${e.id} có dưới 2 điểm`);
    if (!(e.lengthM > 0)) errors.push(`Cạnh ${e.id} dài ${e.lengthM} m`);
    if (!(e.lanes >= 1)) errors.push(`Cạnh ${e.id} có ${e.lanes} làn`);
  }
}

function checkConnectivity(net: NetworkData, errors: string[]): void {
  const interior = net.nodes.filter((n) => !n.boundary).map((n) => n.id);
  const inner = new Set(interior);
  const core = largestScc(interior, net.edges.filter((e) => inner.has(e.from) && inner.has(e.to)));
  for (const id of interior) if (!core.has(id)) errors.push(`Nút ${id} không liên thông với lõi mạng`);
  for (const n of net.nodes) {
    if (!n.boundary) continue;
    const linked = net.edges.some((e) => (e.from === n.id && inner.has(e.to)) || (e.to === n.id && inner.has(e.from)));
    if (!linked) errors.push(`Nút biên ${n.id} không nối vào lõi`);
  }
  const movingOn = new Set(net.movements.map((m) => m.fromEdge));
  for (const e of net.edges) {
    if (inner.has(e.to) && !movingOn.has(e.id)) errors.push(`Cạnh ${e.id} vào nút ${e.to} nhưng không đi tiếp được`);
  }
}

function checkPhases(net: NetworkData, errors: string[]): void {
  const signal = new Map(net.nodes.map((n) => [n.id, n.signal]));
  const count = new Map<string, number>();
  for (const p of net.phases) {
    if (!signal.get(p.node)) errors.push(`Pha ${p.id} gắn vào nút không có đèn`);
    for (const m of p.movements) count.set(m, (count.get(m) ?? 0) + 1);
  }
  for (const m of net.movements) {
    const c = count.get(m.id) ?? 0;
    if (signal.get(m.node) && c !== 1) errors.push(`Chuyển động ${m.id} ở nút có đèn thuộc ${c} pha (cần đúng 1)`);
  }
}

function checkRules(net: NetworkData, rules: Rules, errors: string[]): void {
  const names = new Set(net.edges.map((e) => nfc(e.name)));
  for (const s of rules.pedestrianWeekend) {
    if (!names.has(nfc(s))) errors.push(`Luật phố đi bộ nhắc "${s}" nhưng mạng không có phố này`);
  }
  for (const b of rules.bannedTurns) {
    for (const s of [b.fromName, b.toName]) {
      if (!names.has(nfc(s))) errors.push(`Luật cấm rẽ nhắc "${s}" nhưng mạng không có phố này`);
    }
  }
}

export function validateNetwork(net: NetworkData, rules: Rules): string[] {
  const errors: string[] = [];
  checkEdges(net, errors);
  checkConnectivity(net, errors);
  checkPhases(net, errors);
  checkRules(net, rules, errors);
  return errors;
}
