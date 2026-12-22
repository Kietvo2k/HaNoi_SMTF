import { describe, expect, it } from 'vitest';
import { centerFromHead, displayScale, kindOf, MODEL_LENGTH_M, poseFromCenter, vehiclePose, variantOf } from './vehicle-pose.ts';

describe('tư thế xe trong cảnh', () => {
  it('xe hướng Đông: tâm lùi nửa thân về phía Tây, quay 0, z = −Bắc', () => {
    const p = vehiclePose(100, 50, 0, 'car', 1);
    expect(p.x).toBeCloseTo(100 - MODEL_LENGTH_M.car / 2, 6);
    expect(p.z).toBeCloseTo(-50, 6);
    expect(p.rotY).toBeCloseTo(0, 6);
  });
  it('xe hướng Bắc: mũi xe quay về −z, tâm lùi về phía Nam (z lớn hơn)', () => {
    const p = vehiclePose(10, 20, Math.PI / 2, 'car', 1);
    expect(p.x).toBeCloseTo(10, 6);
    expect(p.z).toBeCloseTo(-20 + MODEL_LENGTH_M.car / 2, 6);
    // trục +x của mô hình sau khi quay = (cos, 0, −sin) = (0, 0, −1)
    expect(Math.cos(p.rotY)).toBeCloseTo(0, 6);
    expect(-Math.sin(p.rotY)).toBeCloseTo(-1, 6);
  });
  it('mũi xe luôn đúng toạ độ đầu xe của sim (kể cả khi phóng đại)', () => {
    for (const scale of [1, 1.6]) {
      for (const h of [0, 0.7, 2.1, -1.2, 3.0]) {
        const p = vehiclePose(33, -12, h, 'bus', scale);
        const half = (MODEL_LENGTH_M.bus * scale) / 2;
        expect(p.x + Math.cos(h) * half).toBeCloseTo(33, 6);
        expect(-p.z + Math.sin(h) * half).toBeCloseTo(-12, 6);
      }
    }
  });
  it('góc không hữu hạn rơi về 0 (không NaN)', () => {
    const p = vehiclePose(1, 1, Number.NaN, 'moto', 1);
    expect(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.rotY)).toBe(true);
  });
});

describe('tâm xe và đầu xe', () => {
  it('đổi qua lại giữa đầu xe và tâm xe giữ nguyên mũi xe, đúng chiều dài thật từng loại', () => {
    const kinds = ['moto', 'car', 'bus', 'truck', 'ambulance'] as const;
    for (const kind of kinds) {
      for (const scale of [1, 1.6]) {
        for (const h of [0, 0.7, Math.PI / 2, -1.2]) {
          const [cx, cn] = centerFromHead(33, -12, h, kind, scale);
          const p = poseFromCenter(cx, cn, h);
          const half = (MODEL_LENGTH_M[kind] * scale) / 2;
          expect(p.x + Math.cos(p.rotY) * half).toBeCloseTo(33, 6);
          expect(-p.z + Math.sin(p.rotY) * half).toBeCloseTo(-12, 6);
          const back = vehiclePose(33, -12, h, kind, scale);
          expect(p.x).toBeCloseTo(back.x, 6);
          expect(p.z).toBeCloseTo(back.z, 6);
        }
      }
    }
  });
});

describe('loại và biến thể xe', () => {
  it('mã loại 0 xe máy, 2 buýt, 1 ô tô; xe cứu thương ưu tiên', () => {
    expect(kindOf(0, 5, new Set())).toBe('moto');
    expect(kindOf(2, 5, new Set())).toBe('bus');
    expect(kindOf(1, 5, new Set([5]))).toBe('ambulance');
    expect(kindOf(0, 5, new Set([5]))).toBe('moto');
  });
  it('xe tải là một phần nhỏ (6–12%) của nhóm ô tô, tất định theo id', () => {
    let trucks = 0;
    for (let id = 0; id < 5000; id++) if (kindOf(1, id, new Set()) === 'truck') trucks++;
    expect(trucks / 5000).toBeGreaterThan(0.06);
    expect(trucks / 5000).toBeLessThan(0.12);
    expect(kindOf(1, 77, new Set())).toBe(kindOf(1, 77, new Set()));
  });
  it('biến thể nằm trong [0, n) và phân bố đều', () => {
    const c = [0, 0, 0, 0, 0];
    for (let id = 0; id < 5000; id++) c[variantOf(id, 5)]!++;
    for (const k of c) expect(k).toBeGreaterThan(800);
  });
  it('phóng đại hiển thị: 1 khi gần, tăng dần khi xa, có trần', () => {
    expect(displayScale(200)).toBe(1);
    expect(displayScale(1500)).toBeGreaterThan(1);
    expect(displayScale(1500)).toBeLessThan(displayScale(3000));
    expect(displayScale(99_999)).toBeLessThanOrEqual(1.6);
  });
});
