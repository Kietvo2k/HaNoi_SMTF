// Kho xe dạng cấu trúc mảng (SoA): mỗi thuộc tính một mảng gõ, chỉ số là slot.
// Slot cấp theo ngăn xếp LIFO nên thứ tự cấp phát xác định theo seed.
export interface VehicleStore {
  cap: number;
  count: number;
  free: number[];
  alive: Uint8Array;
  id: Int32Array;
  cls: Uint8Array;
  sub: Int8Array;      // -1 chiếm cả làn; 0 hoặc 1 là nửa làn của xe máy
  edge: Int32Array;
  lane: Int32Array;    // chỉ số làn toàn cục
  route: Int32Array;
  step: Int32Array;    // vị trí của cạnh hiện tại trong tuyến
  mark: Int32Array;    // bước gần nhất đã cập nhật xe này
  pos: Float64Array;   // vị trí đầu xe tính từ đầu cạnh (m)
  speed: Float64Array;
  v0f: Float64Array;   // hệ số vận tốc mong muốn riêng của xe
  spawnT: Float64Array;
  lastLc: Float64Array; // lần đổi làn/nửa làn gần nhất (s)
  dest: Int32Array;     // nút đích của xe (chỉ số nút trong RoutingGraph)
  app: Uint8Array;      // 1 nếu xe dùng app dẫn đường
  lastReroute: Float64Array; // thời điểm sim đổi đường gần nhất (s)
  wait: Float64Array;   // thời gian chờ cộng dồn của xe (s), cho KPI M4
  emg: Uint8Array;      // M5: 1 nếu là xe cứu thương
  reckless: Uint8Array; // M5: kiểu xe liều (0 không, 1 vượt đỏ, 2 sai chiều, 3 rẽ trái cấm)
}

function freeList(from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = to - 1; i >= from; i--) out.push(i);
  return out; // pop() trả slot nhỏ nhất trước
}

export function createStore(cap = 1024): VehicleStore {
  if (!Number.isInteger(cap) || cap < 1) throw new Error(`Sức chứa kho xe không hợp lệ: ${cap}`);
  return {
    cap, count: 0, free: freeList(0, cap),
    alive: new Uint8Array(cap), id: new Int32Array(cap), cls: new Uint8Array(cap), sub: new Int8Array(cap),
    edge: new Int32Array(cap), lane: new Int32Array(cap), route: new Int32Array(cap), step: new Int32Array(cap),
    mark: new Int32Array(cap), pos: new Float64Array(cap), speed: new Float64Array(cap), v0f: new Float64Array(cap),
    spawnT: new Float64Array(cap), lastLc: new Float64Array(cap).fill(-Infinity),
    dest: new Int32Array(cap).fill(-1), app: new Uint8Array(cap), lastReroute: new Float64Array(cap).fill(-Infinity),
    wait: new Float64Array(cap), emg: new Uint8Array(cap), reckless: new Uint8Array(cap),
  };
}

function grown<T extends Uint8Array | Int8Array | Int32Array | Float64Array>(a: T, make: (n: number) => T, cap: number): T {
  const b = make(cap);
  b.set(a);
  return b;
}

function grow(s: VehicleStore): void {
  const cap = s.cap * 2;
  s.alive = grown(s.alive, (n) => new Uint8Array(n), cap);
  s.id = grown(s.id, (n) => new Int32Array(n), cap);
  s.cls = grown(s.cls, (n) => new Uint8Array(n), cap);
  s.sub = grown(s.sub, (n) => new Int8Array(n), cap);
  s.edge = grown(s.edge, (n) => new Int32Array(n), cap);
  s.lane = grown(s.lane, (n) => new Int32Array(n), cap);
  s.route = grown(s.route, (n) => new Int32Array(n), cap);
  s.step = grown(s.step, (n) => new Int32Array(n), cap);
  s.mark = grown(s.mark, (n) => new Int32Array(n), cap);
  s.pos = grown(s.pos, (n) => new Float64Array(n), cap);
  s.speed = grown(s.speed, (n) => new Float64Array(n), cap);
  s.v0f = grown(s.v0f, (n) => new Float64Array(n), cap);
  s.spawnT = grown(s.spawnT, (n) => new Float64Array(n), cap);
  s.lastLc = grown(s.lastLc, (n) => new Float64Array(n).fill(-Infinity), cap);
  s.dest = grown(s.dest, (n) => new Int32Array(n).fill(-1), cap);
  s.app = grown(s.app, (n) => new Uint8Array(n), cap);
  s.lastReroute = grown(s.lastReroute, (n) => new Float64Array(n).fill(-Infinity), cap);
  s.wait = grown(s.wait, (n) => new Float64Array(n), cap);
  s.emg = grown(s.emg, (n) => new Uint8Array(n), cap);
  s.reckless = grown(s.reckless, (n) => new Uint8Array(n), cap);
  s.free.push(...freeList(s.cap, cap));
  s.cap = cap;
}

export function allocSlot(s: VehicleStore): number {
  if (s.free.length === 0) grow(s);
  const i = s.free.pop()!;
  s.alive[i] = 1;
  s.count++;
  return i;
}

export function freeSlot(s: VehicleStore, i: number): void {
  if (s.alive[i] !== 1) throw new Error(`Slot ${i} không có xe`);
  s.alive[i] = 0;
  s.count--;
  s.free.push(i);
}
