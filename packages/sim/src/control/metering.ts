import { LIGHT_RED } from '../engine/params.ts';
import type { SimNetwork } from '../engine/network.ts';
import type { GatewayGeometry } from './pi.ts';

// Điều tiết lối vào không đèn (M8, "ramp meter"): đèn 2 trạng thái lắp thêm trên các chuyển động đi từ cạnh vào
// của một nút KHÔNG có đèn sang cạnh trong vùng gating. Chỉ hoạt động khi gating active (có xanh yêu cầu);
// ngược lại không đụng vào trạng thái đèn. Hằng số chốt trước (kế hoạch M8 mục 2).
export const METER_CYCLE_S = 30;
// Được đóng hẳn: với sàn 3 s, mức siết thấp nhất vẫn cho vào ~98 PCU/phút trong khi vùng kẹt chỉ nhận ~53 (vòng 2).
export const METER_G_MIN = 0;
export const METER_LAMBDA_FLOOR = 1; // PCU/chu kỳ: lối đang đỏ đo được 0 xe vẫn được chia phần nhỏ, không đỏ vĩnh viễn
export const METER_G_MAX = 30;

export interface MeterData { nodeId: string; inboundEdgeIds: string[] }
export interface MeterView { greenS: Record<string, number> | null; open: Record<string, boolean> | null }

interface Meter { nodeId: string; lanes: number; moves: Int32Array }

export class MeterSet {
  readonly nodeIds: string[];
  /** Hình học đưa vào `GatingConfig.gateways`: cùng bộ đổi xanh với cửa ngõ có đèn. */
  readonly geometries: GatewayGeometry[];
  private readonly meters: Meter[];
  private current: Map<string, number> | null = null;
  private pending: Map<string, number> | null = null;
  private pendingCycle = Infinity;

  /** `claimed` là bảng cạnh vào → nút đã có chủ (cửa ngõ); meter ghi thêm cạnh vào của mình vào đó. */
  constructor(sn: SimNetwork, regionMask: Uint8Array, data: readonly MeterData[], claimed: Map<number, string>) {
    this.meters = [];
    this.geometries = [];
    const seen = new Set<string>();
    for (const d of data) {
      const nodeIdx = sn.nodeIndex.get(d.nodeId);
      if (nodeIdx === undefined) throw new Error(`gating: nút meter "${d.nodeId}" không có trong mạng`);
      if (sn.source.nodes[nodeIdx]!.signal === true) throw new Error(`gating: nút meter "${d.nodeId}" có đèn sẵn (là cửa ngõ, không phải lối không đèn)`);
      if (seen.has(d.nodeId)) throw new Error(`gating: nút meter "${d.nodeId}" bị khai báo hai lần`);
      seen.add(d.nodeId);
      if (d.inboundEdgeIds.length === 0) throw new Error(`gating: meter "${d.nodeId}" không có cạnh vào`);
      let lanes = 0;
      const moves: number[] = [];
      for (const eid of d.inboundEdgeIds) {
        const e = sn.edgeIndex.get(eid);
        if (e === undefined) throw new Error(`gating: cạnh vào "${eid}" của meter "${d.nodeId}" không có trong mạng`);
        if (regionMask[e] === 1) throw new Error(`gating: cạnh vào "${eid}" của meter "${d.nodeId}" nằm trong vùng`);
        if (sn.edgeTo[e] !== nodeIdx) throw new Error(`gating: cạnh vào "${eid}" không tới meter "${d.nodeId}"`);
        if (claimed.has(e)) throw new Error(`gating: cạnh vào "${eid}" bị gán cho hai nút điều tiết`);
        claimed.set(e, d.nodeId);
        const into = Array.from(sn.outMoves[e]!).filter((m) => regionMask[sn.moveTo[m]!] === 1);
        if (into.length === 0) throw new Error(`gating: cạnh vào "${eid}" của meter "${d.nodeId}" không có chuyển động vào vùng`);
        moves.push(...into);
        lanes += sn.edgeLanes[e]!;
      }
      this.meters.push({ nodeId: d.nodeId, lanes, moves: Int32Array.from(moves) });
      this.geometries.push({ nodeId: d.nodeId, cycleS: METER_CYCLE_S, lanes, gMin: METER_G_MIN, gCap: METER_G_MAX });
    }
    this.nodeIds = this.meters.map((m) => m.nodeId);
  }

  /** Đặt xanh (giây/chu kỳ 30 s) cho từng meter; null = trả xanh ngay. Khi đang chạy, đổi ở ranh giới chu kỳ kế. */
  setGreens(greens: ReadonlyMap<string, number> | null, t: number): void {
    if (greens === null) {
      this.current = null;
      this.pending = null;
      this.pendingCycle = Infinity;
      return;
    }
    const mine = new Map<string, number>();
    for (const id of this.nodeIds) if (greens.has(id)) mine.set(id, greens.get(id)!);
    if (this.current === null) {
      this.current = mine;
      return;
    }
    this.pending = mine;
    this.pendingCycle = Math.floor(t / METER_CYCLE_S + 1e-9) + 1;
  }

  private adopt(t: number): void {
    if (this.pending !== null && Math.floor(t / METER_CYCLE_S + 1e-9) >= this.pendingCycle) {
      this.current = this.pending;
      this.pending = null;
      this.pendingCycle = Infinity;
    }
  }

  private isRed(m: Meter, t: number): boolean {
    const g = this.current?.get(m.nodeId);
    if (g === undefined) return false;
    return (((t % METER_CYCLE_S) + METER_CYCLE_S) % METER_CYCLE_S) >= g - 1e-9;
  }

  /** Phủ đỏ lên chuyển động vào vùng. Trả đúng `moveState` nếu không meter nào đỏ; chưa sở hữu bản sao thì sao chép. */
  overlay(moveState: Uint8Array, t: number, owned: boolean): Uint8Array {
    if (this.current === null) return moveState;
    this.adopt(t);
    let out = moveState;
    for (const m of this.meters) {
      if (!this.isRed(m, t)) continue;
      if (out === moveState && !owned) out = Uint8Array.from(moveState);
      for (const mv of m.moves) out[mv] = LIGHT_RED;
    }
    return out;
  }

  view(t: number): MeterView {
    if (this.current === null) return { greenS: null, open: null };
    const open: Record<string, boolean> = {};
    for (const m of this.meters) open[m.nodeId] = !this.isRed(m, t);
    return { greenS: Object.fromEntries(this.current), open };
  }
}
