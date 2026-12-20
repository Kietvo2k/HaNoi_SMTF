import { loadNetwork } from '@smtf/network';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json';
import { SCENES, sceneCommands } from './scenes.ts';

const network = loadNetwork(networkJson as unknown);

describe('6 cảnh thuyết trình M6', () => {
  it('đúng 6 cảnh theo thứ tự spec, mỗi cảnh có tiêu đề và một câu chú thích', () => {
    expect(SCENES.map((s) => s.id)).toEqual(['binh-thuong', 'cao-diem', 'tai-nan', 'ne-ket', 'gating', 'cuu-thuong']);
    expect(SCENES.map((s) => s.title)).toEqual(['Bình thường', 'Cao điểm', 'Tai nạn chặn đường', 'Né kẹt', 'Gating vùng', 'Cứu thương']);
    for (const s of SCENES) {
      expect(s.caption.length).toBeGreaterThan(20);
      expect(s.caption).not.toContain('\n');
    }
  });

  it('lệnh tất định: gọi hai lần ra cùng chuỗi lệnh, chỉ dùng lệnh Worker sẵn có', () => {
    for (const s of SCENES) {
      const a = sceneCommands(s, network);
      const b = sceneCommands(s, network);
      expect(a).toEqual(b);
      expect(a[0]).toEqual({ type: 'pause' });
      expect(a[1]).toEqual({ type: 'setScenario', scenarioId: s.scenarioId, seed: s.seed });
      expect(a.at(-2)).toEqual({ type: 'setSpeed', speed: 10 });
      expect(a.at(-1)).toEqual({ type: 'play' });
    }
  });

  it('cấu hình từng cảnh đúng: cạnh đóng, dẫn đường, gating, cứu thương', () => {
    const cmdOf = (i: number) => sceneCommands(SCENES[i]!, network);
    // Tai nạn chặn Phố Tràng Tiền.
    expect(cmdOf(2)).toContainEqual({ type: 'closeEdge', edgeId: '9965723:0:f' });
    expect(SCENES[2]!.signalMode).toBe('fixed');
    // Né kẹt: 60% xe có app + chống bầy đàn, vẫn đóng cạnh tai nạn.
    expect(cmdOf(3)).toContainEqual({ type: 'setGuidanceShare', share: 0.6 });
    expect(cmdOf(3)).toContainEqual({ type: 'setAntiHerding', enabled: true });
    expect(cmdOf(3)).toContainEqual({ type: 'closeEdge', edgeId: '9965723:0:f' });
    // Gating: max-pressure + bật điều tiết, không đóng cạnh.
    expect(cmdOf(4)).toContainEqual({ type: 'setSignalMode', mode: 'max-pressure' });
    expect(cmdOf(4)).toContainEqual({ type: 'setGating', enabled: true });
    expect(cmdOf(4).some((c) => c.type === 'closeEdge')).toBe(false);
    // Cứu thương: có lệnh spawnEmergency với hai nút biên khác nhau.
    const spawn = cmdOf(5).find((c) => c.type === 'spawnEmergency');
    expect(spawn).toBeDefined();
    if (spawn?.type === 'spawnEmergency') {
      expect(spawn.fromNode).not.toBe(spawn.toNode);
      expect(spawn.fromNode).toMatch(/^n\d+$/);
    }
  });
});
