import { describe, expect, it } from 'vitest';
import { addRailing, addSlab, pierStations, pointAtS, sampleDeck, trussMembers } from './bridge-geom.ts';
import { MeshBuilder } from './mesh-builder.ts';

const line: Array<[number, number]> = [[0, 0], [400, 0]];
const rise = (x: number): number => 9 * Math.min(1, Math.min(x, 400 - x) / 60);

describe('mẫu mặt cầu', () => {
  const s = sampleDeck(line, (x) => rise(x), 12);
  it('dày đặc, đi đúng chiều, chiều dài cung tăng dần, cao độ theo hàm', () => {
    expect(s.length).toBeGreaterThanOrEqual(34);
    expect(s[0]!.x).toBe(0);
    expect(s.at(-1)!.x).toBeCloseTo(400, 6);
    for (let i = 1; i < s.length; i++) expect(s[i]!.s).toBeGreaterThan(s[i - 1]!.s);
    expect(s[0]!.y).toBeCloseTo(0, 6);
    expect(Math.max(...s.map((p) => p.y))).toBeCloseTo(9, 6);
  });
  it('pháp tuyến trái là vectơ đơn vị vuông góc hướng đi (hướng +Đông thì trái là +Bắc)', () => {
    for (const p of s) {
      expect(Math.hypot(p.nx, p.ny)).toBeCloseTo(1, 6);
      expect(p.nx).toBeCloseTo(0, 6);
      expect(p.ny).toBeCloseTo(1, 6);
    }
  });
  it('pointAtS nội suy trên cung', () => {
    const p = pointAtS(s, 100);
    expect(p.x).toBeCloseTo(100, 4);
    expect(p.y).toBeCloseTo(rise(100), 1);
  });
});

describe('trụ cầu', () => {
  const s = sampleDeck(line, (x) => rise(x), 12);
  it('chỉ đặt ở nơi cho phép (trên nước), cách nhau đúng bước, có tất định', () => {
    const water = (x: number): boolean => x > 120 && x < 330;
    const st = pierStations(s, 40, (x) => water(x), 2);
    expect(st.length).toBeGreaterThanOrEqual(4);
    for (const p of st) expect(water(p.x)).toBe(true);
    for (let i = 1; i < st.length; i++) expect(st[i]!.s - st[i - 1]!.s).toBeCloseTo(40, 3);
    expect(pierStations(s, 40, (x) => water(x), 2)).toEqual(st);
  });
  it('không có nước thì không có trụ', () => {
    expect(pierStations(s, 40, () => false, 2)).toEqual([]);
  });
  it('không đặt trụ ở đoạn mặt cầu thấp hơn ngưỡng (dốc dẫn sát đất)', () => {
    for (const p of pierStations(s, 20, () => true, 2)) expect(p.y).toBeGreaterThanOrEqual(2);
  });
});

describe('giàn thép', () => {
  const m = trussMembers(90, { panel: 8, h0: 5, h1: 9 });
  it('thanh nằm trong đường bao, có thanh đứng ở mọi mắt, đủ cánh dưới/trên/chéo', () => {
    expect(m.length).toBeGreaterThan(30);
    for (const t of m) {
      for (const [u, v] of [[t.u0, t.v0], [t.u1, t.v1]] as const) {
        expect(u).toBeGreaterThanOrEqual(-1e-9);
        expect(u).toBeLessThanOrEqual(90 + 1e-9);
        expect(v).toBeGreaterThanOrEqual(-1e-9);
        expect(v).toBeLessThanOrEqual(9 + 1e-9);
      }
      expect(Math.hypot(t.u1 - t.u0, t.v1 - t.v0)).toBeGreaterThan(0.1);
    }
    const panels = Math.round(90 / 8);
    expect(m.filter((t) => t.kind === 'vertical').length).toBe(panels + 1);
    expect(m.filter((t) => t.kind === 'bottom').length).toBe(panels);
    expect(m.filter((t) => t.kind === 'top').length).toBe(panels);
    expect(m.filter((t) => t.kind === 'diagonal').length).toBe(panels);
  });
  it('cánh trên liên tục (đầu cuối khớp nhau) và cao nhất giữa nhịp', () => {
    const top = m.filter((t) => t.kind === 'top');
    for (let i = 1; i < top.length; i++) {
      expect(top[i]!.u0).toBeCloseTo(top[i - 1]!.u1, 6);
      expect(top[i]!.v0).toBeCloseTo(top[i - 1]!.v1, 6);
    }
    expect(Math.max(...top.map((t) => Math.max(t.v0, t.v1)))).toBeGreaterThan(8);
    expect(top[0]!.v0).toBeCloseTo(5, 6);
  });
});

describe('bản mặt dày', () => {
  const s = sampleDeck(line, (x) => rise(x), 12);
  it('mặt trên đúng cao độ, đáy thấp hơn đúng độ dày; đoạn đặc (tường chắn) hạ tới đất', () => {
    const mb = new MeshBuilder();
    addSlab(mb, s, 4, 1.2, 1, (x) => x < 100);
    let top = -Infinity;
    for (let i = 1; i < mb.pos.length; i += 3) top = Math.max(top, mb.pos[i]!);
    expect(top).toBeCloseTo(9, 1);
    let bottomOver = Infinity;
    let bottomWall = Infinity;
    for (let i = 0; i < mb.vertexCount; i++) {
      const x = mb.pos[i * 3]!;
      const y = mb.pos[i * 3 + 1]!;
      if (x > 200 && x < 300) bottomOver = Math.min(bottomOver, y);
      if (x < 60) bottomWall = Math.min(bottomWall, y);
    }
    expect(bottomOver).toBeCloseTo(9 - 1.2, 1);
    expect(bottomWall).toBeCloseTo(0, 6);
  });
  it('pháp tuyến khớp thứ tự tam giác (hướng ra ngoài vật rắn)', () => {
    const mb = new MeshBuilder();
    addSlab(mb, s.slice(10, 14), 3, 1, 0.8, () => false);
    for (let t = 0; t < mb.idx.length; t += 3) {
      const [a, b, c] = [mb.idx[t]!, mb.idx[t + 1]!, mb.idx[t + 2]!];
      const p = (k: number): number[] => [mb.pos[k * 3]!, mb.pos[k * 3 + 1]!, mb.pos[k * 3 + 2]!];
      const [pa, pb, pc] = [p(a), p(b), p(c)];
      const u = [pb[0]! - pa[0]!, pb[1]! - pa[1]!, pb[2]! - pa[2]!];
      const v = [pc[0]! - pa[0]!, pc[1]! - pa[1]!, pc[2]! - pa[2]!];
      const cr = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const dot = cr[0]! * mb.nrm[a * 3]! + cr[1]! * mb.nrm[a * 3 + 1]! + cr[2]! * mb.nrm[a * 3 + 2]!;
      expect(dot).toBeGreaterThan(0);
    }
  });
});

describe('lan can', () => {
  it('hai bên, cột cách nhau đều, thanh ngang liên tục', () => {
    const s = sampleDeck(line, () => 5, 12);
    const mb = new MeshBuilder();
    addRailing(mb, s, 3, 3, 1.1);
    // 2 bên × (≈ 400/3 cột + thanh ngang) hộp 24 đỉnh
    const boxes = mb.vertexCount / 24;
    expect(boxes).toBeGreaterThan(2 * (400 / 3));
    let ymax = -Infinity;
    for (let i = 1; i < mb.pos.length; i += 3) ymax = Math.max(ymax, mb.pos[i]!);
    expect(ymax).toBeGreaterThan(5.9);
    expect(ymax).toBeLessThan(6.3);
  });
});
