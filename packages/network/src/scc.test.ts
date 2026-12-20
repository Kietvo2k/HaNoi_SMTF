import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { largestScc } from './scc.ts';

const e = (from: string, to: string) => ({ from, to });

describe('largestScc', () => {
  it('chu trình là một thành phần, nhánh cụt một chiều bị loại', () => {
    const scc = largestScc(['a', 'b', 'c', 'd'], [e('a', 'b'), e('b', 'c'), e('c', 'a'), e('c', 'd')]);
    expect([...scc].sort()).toEqual(['a', 'b', 'c']);
  });

  it('cạnh hai chiều giữ nhánh cụt', () => {
    const scc = largestScc(['a', 'b', 'c'], [e('a', 'b'), e('b', 'a'), e('b', 'c'), e('c', 'b')]);
    expect(scc.size).toBe(3);
  });

  it('bỏ qua cạnh tới nút lạ', () => {
    expect([...largestScc(['a', 'b'], [e('a', 'b'), e('b', 'a'), e('a', 'x')])].sort()).toEqual(['a', 'b']);
  });

  it('chuỗi dài 50.000 nút không tràn stack', () => {
    const ids = Array.from({ length: 50_000 }, (_, i) => `n${i}`);
    const edges = ids.map((id, i) => e(id, ids[(i + 1) % ids.length]!));
    expect(largestScc(ids, edges).size).toBe(50_000);
  });

  it('mọi cặp trong kết quả tới được nhau (kiểm theo thuộc tính)', () => {
    fc.assert(fc.property(
      fc.array(fc.tuple(fc.integer({ min: 0, max: 7 }), fc.integer({ min: 0, max: 7 })), { maxLength: 30 }),
      (pairs) => {
        const ids = Array.from({ length: 8 }, (_, i) => `n${i}`);
        const edges = pairs.map(([a, b]) => e(`n${a}`, `n${b}`));
        const scc = [...largestScc(ids, edges)];
        const reach = (s: string) => {
          const seen = new Set([s]);
          const st = [s];
          while (st.length) {
            const v = st.pop()!;
            for (const x of edges) if (x.from === v && !seen.has(x.to)) { seen.add(x.to); st.push(x.to); }
          }
          return seen;
        };
        return scc.every((a) => scc.every((b) => reach(a).has(b)));
      },
    ));
  });
});
