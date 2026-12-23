import { loadNetwork } from '@smtf/network';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json';
import { SCENES, sceneCommands } from './scenes.ts';

const network = loadNetwork(networkJson as unknown);

describe('tình huống giả định', () => {
  it('bốn tình huống, mỗi cái có tên và lời mô tả riêng, tua sẵn tới lúc có chuyện để xem', () => {
    expect(SCENES.map((s) => s.id)).toEqual(['tai-nan', 'ne-ket', 'gating', 'cuu-thuong']);
    expect(new Set(SCENES.map((s) => s.title)).size).toBe(4);
    for (const s of SCENES) {
      expect(s.caption.length).toBeGreaterThan(20);
      expect(s.advanceSteps).toBeGreaterThan(0);
      expect(s.signalMode).toBe('max-pressure'); // không lặng lẽ tắt AI của người dùng
    }
  });

  it('lệnh tất định: gọi hai lần ra cùng chuỗi lệnh, chỉ dùng lệnh Worker sẵn có', () => {
    for (const s of SCENES) {
      const a = sceneCommands(s, network, 1);
      const b = sceneCommands(s, network, 1);
      expect(a).toEqual(b);
      expect(a[0]).toEqual({ type: 'pause' });
      expect(a[1]).toEqual({ type: 'setScenario', scenarioId: s.scenarioId, seed: s.seed });
      expect(a.at(-2)).toEqual({ type: 'setSpeed', speed: 1 });
      expect(a.at(-1)).toEqual({ type: 'play' });
    }
  });

  it('cấu hình từng cảnh đúng: cạnh đóng, dẫn đường, gating, cứu thương', () => {
    const cmdOf = (i: number) => sceneCommands(SCENES[i]!, network, 1);
    // Tai nạn chặn Phố Tràng Tiền.
    expect(cmdOf(0)).toContainEqual({ type: 'closeEdge', edgeId: '9965723:0:f' });
    // Né kẹt: 60% xe có app + chống bầy đàn, vẫn đóng cạnh tai nạn.
    expect(cmdOf(1)).toContainEqual({ type: 'setGuidanceShare', share: 0.6 });
    expect(cmdOf(1)).toContainEqual({ type: 'setAntiHerding', enabled: true });
    expect(cmdOf(1)).toContainEqual({ type: 'closeEdge', edgeId: '9965723:0:f' });
    // Gating: max-pressure + bật điều tiết, không đóng cạnh; dùng kịch bản tải tăng dần và tua trước khi phát.
    expect(cmdOf(2)).toContainEqual({ type: 'setSignalMode', mode: 'max-pressure' });
    expect(cmdOf(2)).toContainEqual({ type: 'setGating', enabled: true });
    expect(cmdOf(2).some((c) => c.type === 'closeEdge')).toBe(false);
    expect(SCENES[2]!.scenarioId).toBe('cao-diem-tang-dan');
    const steps = cmdOf(2).filter((c): c is { type: 'step'; count: number } => c.type === 'step');
    expect(steps.reduce((s, c) => s + c.count, 0)).toBe(2450);
    expect(steps.every((c) => c.count >= 1 && c.count <= 200)).toBe(true); // chia nhỏ để không quá watchdog 5 s
    const stepIdx = cmdOf(2).findIndex((c) => c.type === 'step');
    const playIdx = cmdOf(2).findIndex((c) => c.type === 'play');
    expect(stepIdx).toBeGreaterThan(1);
    expect(stepIdx).toBeLessThan(playIdx);
    // Cứu thương: có lệnh spawnEmergency với hai nút biên khác nhau.
    const spawn = cmdOf(3).find((c) => c.type === 'spawnEmergency');
    expect(spawn).toBeDefined();
    if (spawn?.type === 'spawnEmergency') {
      expect(spawn.fromNode).not.toBe(spawn.toNode);
      expect(spawn.fromNode).toMatch(/^n\d+$/);
    }
  });
});
