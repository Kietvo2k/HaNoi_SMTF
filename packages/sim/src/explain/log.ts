import type { DecisionRecord } from '@smtf/shared';

// Bộ đệm vòng nhật ký "vì sao" (spec 5.6, ref 5.3): seq tăng nghiêm ngặt không tái sử dụng,
// đẩy bản ghi cũ nhất khi đầy và đếm `dropped`; giới hạn 1 bản ghi/(nodeId, kind)/5 s với phần bị gộp đếm `suppressed`.
export type DecisionInput = Omit<DecisionRecord, 'seq'>;
const DEFAULT_CAPACITY = 2000;
const MIN_INTERVAL_S = 5;

export class DecisionLog {
  readonly capacity: number;
  private readonly list: DecisionRecord[] = [];
  private readonly lastByKey = new Map<string, number>();
  private seq = 0;
  private droppedCount = 0;
  private suppressedCount = 0;

  constructor(capacity = DEFAULT_CAPACITY) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 10000) {
      throw new Error(`Sức chứa nhật ký phải nguyên trong 1..10000, nhận ${capacity}`);
    }
    this.capacity = capacity;
  }

  get size(): number { return this.list.length; }
  get dropped(): number { return this.droppedCount; }
  get suppressed(): number { return this.suppressedCount; }
  get lastSeq(): number { return this.seq; }

  push(d: DecisionInput): number {
    if (!Number.isFinite(d.simTime)) throw new Error(`Nhật ký: simTime không hợp lệ: ${d.simTime}`);
    const rec: DecisionRecord = {
      seq: ++this.seq, simTime: d.simTime, kind: d.kind, choice: d.choice, factors: { ...d.factors }, code: d.code,
      ...(d.nodeId !== undefined ? { nodeId: d.nodeId } : {}),
      ...(d.edgeId !== undefined ? { edgeId: d.edgeId } : {}),
      ...(d.vehicleId !== undefined ? { vehicleId: d.vehicleId } : {}),
    };
    this.list.push(rec);
    if (this.list.length > this.capacity) {
      this.list.shift();
      this.droppedCount++;
    }
    return rec.seq;
  }

  /** Như push nhưng gộp theo (nodeId, kind, code, vehicleId) tối đa 1 bản ghi / 5 s sim (trừ reroute để giữ mọi lần đổi đường). */
  tryPush(d: DecisionInput): number | null {
    if (d.kind !== 'reroute') {
      const key = `${d.nodeId ?? ''}|${d.kind}|${d.code}|${d.vehicleId ?? ''}`;
      const last = this.lastByKey.get(key);
      if (last !== undefined && d.simTime - last < MIN_INTERVAL_S - 1e-9) {
        this.suppressedCount++;
        return null;
      }
      this.lastByKey.set(key, d.simTime);
    }
    return this.push(d);
  }

  /** Các bản ghi còn trong bộ đệm có seq > `seq` (UI hỏi từ seq đã nhận). */
  since(seq: number): readonly DecisionRecord[] {
    return this.list.filter((d) => d.seq > seq);
  }

  all(): readonly DecisionRecord[] { return this.list.slice(); }
}
