import {
  VEHICLE_CLASSES, bearingDeg, turnOf,
  type BannedTurnRule, type VehicleClass, type ViolationKind, type ViolationRecord,
} from '@smtf/shared';
import type { SimNetwork } from '../engine/network.ts';
import { DT, LIGHT_RED } from '../engine/params.ts';
import type { SimState } from '../engine/state.ts';
import { fakePlate } from './plate.ts';
import { detectRedLightCrossing } from './red-light.ts';

// Bộ phát hiện 3 loại vi phạm (spec 5.5, ref 4.2): chỉ dùng vị trí, trạng thái đèn, cạnh và rules;
// tuyệt đối không đọc cờ xe liều. Bản ghi tất định theo thứ tự phát hiện.
const nfc = (s: string): string => s.normalize('NFC');
const round3 = (x: number): number => Math.round(x * 1000) / 1000;
const DEFAULT_CAPACITY = 2000;
const arrivalBearing = (c: ReadonlyArray<readonly [number, number]>): number =>
  bearingDeg(c[c.length - 2]!, c[c.length - 1]!);
const departureBearing = (c: ReadonlyArray<readonly [number, number]>): number => bearingDeg(c[0]!, c[1]!);

export class ViolationMonitor {
  private readonly sn: SimNetwork;
  private readonly graceS: number;
  private readonly capacity: number;
  private readonly redSince: Float64Array;
  private readonly prevLight: Uint8Array;
  private readonly bannedPairs = new Set<number>();
  private readonly list: ViolationRecord[] = [];
  private readonly kindTotals: Record<ViolationKind, number> = { red_light: 0, wrong_way: 0, banned_left_turn: 0 };
  private nextSeq = 0;
  private totalCount = 0;

  constructor(sn: SimNetwork, bannedTurns: readonly BannedTurnRule[], graceS = 0.5, capacity = DEFAULT_CAPACITY) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error(`Sức chứa vi phạm phải nguyên ≥ 1, nhận ${capacity}`);
    this.sn = sn;
    this.graceS = graceS;
    this.capacity = capacity;
    const M = sn.movementIds.length;
    this.redSince = new Float64Array(M).fill(-1);
    this.prevLight = new Uint8Array(M).fill(255);
    const E0 = sn.source.edges.length;
    const E = sn.edgeIds.length;
    for (const rule of bannedTurns) {
      if (rule.turn !== 'left' || rule.fromName === '' || rule.toName === '') continue;
      const fn = nfc(rule.fromName);
      const tn = nfc(rule.toName);
      for (let a = 0; a < E0; a++) {
        if (sn.edgeName[a] !== fn) continue;
        for (let b = 0; b < E0; b++) {
          if (sn.edgeName[b] !== tn || sn.edgeTo[a] !== sn.edgeFrom[b]) continue;
          const ca = sn.source.edges[a]!.coords;
          const cb = sn.source.edges[b]!.coords;
          if (turnOf(arrivalBearing(ca), departureBearing(cb)) !== 'left') continue;
          this.bannedPairs.add(a * E + b);
        }
      }
    }
  }

  get records(): readonly ViolationRecord[] { return this.list; }
  /** Số bản ghi còn trong vòng đệm. */
  get count(): number { return this.list.length; }
  /** Tổng số bản ghi đã phát (kể cả bản ghi đã bị đẩy khỏi vòng đệm). */
  get total(): number { return this.totalCount; }
  /** Tổng số bản ghi theo từng loại (cộng dồn, không mất khi cắt vòng đệm). */
  get byKind(): Readonly<Record<ViolationKind, number>> { return { ...this.kindTotals }; }

  /** Gọi đầu mỗi bước sau khi cập nhật đèn: ghi thời điểm từng chuyển động chuyển sang đỏ. */
  beforeStep(st: SimState, moveState: Uint8Array): void {
    for (let m = 0; m < moveState.length; m++) {
      const cur = moveState[m]!;
      if (cur === LIGHT_RED) {
        if (this.prevLight[m] !== LIGHT_RED) this.redSince[m] = st.time;
      } else {
        this.redSince[m] = -1;
      }
      this.prevLight[m] = cur;
    }
  }

  /** Gọi từ observer khi một xe qua vạch/nút: phát hiện vi phạm ở bước [tPrev, tPrev+DT]. */
  onCross(
    st: SimState, vehicleId: number, fromEdge: number, toEdge: number, movement: number,
    tPrev: number, posPrev: number, posNew: number, cls: number,
  ): void {
    void st;
    const sn = this.sn;
    const vehicleClass = VEHICLE_CLASSES[cls] as VehicleClass;
    const nowT = tPrev + DT;
    const shadowOf = sn.shadowReal[toEdge] ?? -1;
    if (shadowOf >= 0) {
      this.push('wrong_way', vehicleId, vehicleClass, round3(nowT), { edgeId: sn.edgeIds[shadowOf]! });
      return;
    }
    const E = sn.edgeIds.length;
    if (this.bannedPairs.has(fromEdge * E + toEdge)) {
      const nodeId = sn.nodeIds[sn.edgeTo[fromEdge]!]!;
      this.push('banned_left_turn', vehicleId, vehicleClass, round3(nowT), { nodeId });
      return;
    }
    const redSince = this.redSince[movement]! >= 0 ? this.redSince[movement]! : null;
    const res = detectRedLightCrossing(
      { s: posPrev, t: tPrev }, { s: posNew, t: nowT }, sn.edgeLength[fromEdge]!, redSince, this.graceS,
    );
    if (res.crossed && res.violation) {
      this.push('red_light', vehicleId, vehicleClass, round3(res.tCross), {
        nodeId: sn.nodeIds[sn.edgeTo[fromEdge]!]!, edgeId: sn.edgeIds[fromEdge]!,
      });
    }
  }

  private push(kind: ViolationKind, vehicleId: number, vehicleClass: VehicleClass, simTime: number,
    where: { nodeId?: string; edgeId?: string }): void {
    const rec: ViolationRecord = {
      id: `V-${String(++this.nextSeq).padStart(6, '0')}`, kind, simTime, plate: fakePlate(vehicleId, vehicleClass),
      vehicleClass, vehicleId,
      ...(where.nodeId !== undefined ? { nodeId: where.nodeId } : {}),
      ...(where.edgeId !== undefined ? { edgeId: where.edgeId } : {}),
    };
    this.list.push(rec);
    if (this.list.length > this.capacity) this.list.shift();
    this.totalCount++;
    this.kindTotals[kind]++;
  }
}
