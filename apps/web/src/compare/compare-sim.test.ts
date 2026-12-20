import type { SimCommand } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { loadCompare, type CompareLoader } from './compare-sim.ts';

function fakeLoader(): { calls: Array<{ side: 'both' | 'left' | 'right'; cmd: SimCommand }>; loader: CompareLoader } {
  const calls: Array<{ side: 'both' | 'left' | 'right'; cmd: SimCommand }> = [];
  return {
    calls,
    loader: {
      sendBoth: async (cmd) => { calls.push({ side: 'both', cmd }); },
      sendSide: async (side, cmd) => { calls.push({ side, cmd }); },
    },
  };
}

describe('loadCompare', () => {
  it('nạp lại cả hai Worker cùng kịch bản và cùng seed trước khi đặt chế độ riêng rồi chạy', async () => {
    const { calls, loader } = fakeLoader();
    await loadCompare(loader, { scenarioId: 'sang-cao-diem', seed: 9, leftMode: 'fixed', rightMode: 'actuated', play: true });
    expect(calls).toEqual([
      { side: 'both', cmd: { type: 'setScenario', scenarioId: 'sang-cao-diem', seed: 9 } },
      { side: 'left', cmd: { type: 'setSignalMode', mode: 'fixed' } },
      { side: 'right', cmd: { type: 'setSignalMode', mode: 'actuated' } },
      { side: 'both', cmd: { type: 'setSpeed', speed: 10 } },
      { side: 'both', cmd: { type: 'play' } },
    ]);
  });

  it('play = false thì nạp xong dừng ở cùng điểm xuất phát, không gửi play', async () => {
    const { calls, loader } = fakeLoader();
    await loadCompare(loader, { scenarioId: 'trua', seed: 4, leftMode: 'max-pressure', rightMode: 'fixed', play: false });
    expect(calls.map((c) => c.cmd.type)).toEqual(['setScenario', 'setSignalMode', 'setSignalMode', 'setSpeed']);
    expect(calls[0]!.cmd).toEqual({ type: 'setScenario', scenarioId: 'trua', seed: 4 });
  });
});
