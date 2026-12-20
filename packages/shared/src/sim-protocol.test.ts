import { describe, expect, it } from 'vitest';
import { localToLonLat, lonLatToLocal } from './local-frame.ts';
import { SIM_COMMAND_TYPES, VEHICLE_CLASSES, type RoutingReport, type SimCommand, type SimCommandType, type SimEvent } from './sim-protocol.ts';
import { parseEnvelope } from './sim-protocol-parse.ts';

// Record theo SimCommandType: thiếu lệnh nào thì typecheck hỏng.
const VALID: Record<SimCommandType, SimCommand> = {
  setScenario: { type: 'setScenario', scenarioId: 'sang-cao-diem', seed: 42 },
  setSignalMode: { type: 'setSignalMode', mode: 'fixed' },
  setPhase: { type: 'setPhase', node: 'n1', phaseId: 'n1:A', durationS: 30 },
  closeEdge: { type: 'closeEdge', edgeId: '1:0:f' },
  openEdge: { type: 'openEdge', edgeId: '1:0:f' },
  spawnEmergency: { type: 'spawnEmergency', fromNode: 'n1', toNode: 'n2' },
  setGuidanceShare: { type: 'setGuidanceShare', share: 0.3 },
  setAntiHerding: { type: 'setAntiHerding', enabled: true },
  setGating: { type: 'setGating', enabled: false },
  play: { type: 'play' },
  pause: { type: 'pause' },
  step: { type: 'step', count: 1 },
  setSpeed: { type: 'setSpeed', speed: 10 },
};

const INVALID: Record<SimCommandType, Record<string, unknown>> = {
  setScenario: { type: 'setScenario', scenarioId: '', seed: 1 },
  setSignalMode: { type: 'setSignalMode', mode: 'turbo' },
  setPhase: { type: 'setPhase', node: 'n1', phaseId: 'n1:A', durationS: 0 },
  closeEdge: { type: 'closeEdge' },
  openEdge: { type: 'openEdge', edgeId: 5 },
  spawnEmergency: { type: 'spawnEmergency', fromNode: 'n1' },
  setGuidanceShare: { type: 'setGuidanceShare', share: 1.5 },
  setAntiHerding: { type: 'setAntiHerding', enabled: 'yes' },
  setGating: { type: 'setGating' },
  play: { type: 'play' },
  pause: { type: 'pause' },
  step: { type: 'step', count: 0 },
  setSpeed: { type: 'setSpeed', speed: 3 },
};

describe('hợp đồng lệnh', () => {
  it('có đủ 13 lệnh của spec mục 3.3, không trùng', () => {
    expect(SIM_COMMAND_TYPES).toEqual([
      'setScenario', 'setSignalMode', 'setPhase', 'closeEdge', 'openEdge', 'spawnEmergency',
      'setGuidanceShare', 'setAntiHerding', 'setGating', 'play', 'pause', 'step', 'setSpeed',
    ]);
    expect(new Set(SIM_COMMAND_TYPES).size).toBe(13);
  });

  it('mã loại xe trong ảnh chụp theo thứ tự xe máy, ô tô, buýt', () => {
    expect(VEHICLE_CLASSES).toEqual(['motorbike', 'car', 'bus']);
  });

  it.each(SIM_COMMAND_TYPES)('nhận lệnh %s hợp lệ', (type) => {
    const r = parseEnvelope({ reqId: 7, cmd: VALID[type] });
    expect(r).toEqual({ ok: true, env: { reqId: 7, cmd: VALID[type] } });
  });

  it.each(SIM_COMMAND_TYPES.filter((t) => t !== 'play' && t !== 'pause'))('từ chối tham số sai của %s bằng BAD_ARGUMENT', (type) => {
    const r = parseEnvelope({ reqId: 3, cmd: INVALID[type] });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r).toMatchObject({ reqId: 3, cmd: type, code: 'BAD_ARGUMENT' });
      expect(r.message.length).toBeGreaterThan(5);
    }
  });

  it('thông điệp sai dạng trả BAD_MESSAGE, giữ reqId nếu đọc được', () => {
    expect(parseEnvelope(null)).toMatchObject({ ok: false, reqId: null, code: 'BAD_MESSAGE' });
    expect(parseEnvelope({ cmd: { type: 'play' } })).toMatchObject({ ok: false, reqId: null, code: 'BAD_MESSAGE' });
    expect(parseEnvelope({ reqId: -1, cmd: { type: 'play' } })).toMatchObject({ ok: false, reqId: null, code: 'BAD_MESSAGE' });
    expect(parseEnvelope({ reqId: 9, cmd: 'play' })).toMatchObject({ ok: false, reqId: 9, code: 'BAD_MESSAGE' });
    expect(parseEnvelope({ reqId: 9, cmd: { type: 'fly' } })).toMatchObject({
      ok: false, reqId: 9, cmd: null, code: 'BAD_MESSAGE', message: 'Lệnh không có trong hợp đồng: fly',
    });
  });
});

describe('sự kiện định tuyến M3', () => {
  it('có đủ trường hiển thị: đếm né kẹt, tỉ lệ app, công tắc, ứng viên, A* đã duyệt, đường cũ/mới', () => {
    const report: RoutingReport = {
      simTimeS: 30, avoided: 4, noRoute: 0, guidedActive: 120, guidanceShare: 0.3, antiHerding: true, cycle: 1,
      decisionsThisCycle: 4,
      decision: {
        vehicleId: 17,
        oldEdgeIds: ['a', 'b'], newEdgeIds: ['a', 'c'],
        candidates: [
          { edgeIds: ['a', 'c'], costS: 331, probability: 0.42, picked: true },
          { edgeIds: ['a', 'b'], costS: 412, probability: 0.58, picked: false },
        ],
        expandedEdgeIds: ['a', 'd', 'c'],
        costOldS: 412, costNewS: 331, gain: 0.197, reason: 'Xe 17 đổi đường: 412,0 s → 331,0 s (−19,7%), P = 0,420',
      },
    };
    const ev: SimEvent = { type: 'routing', report };
    expect(ev.type).toBe('routing');
    expect(ev.report.decision?.candidates).toHaveLength(2);
    expect(ev.report.decision?.newEdgeIds).toEqual(['a', 'c']);
  });
});

describe('khung toạ độ cục bộ', () => {
  const origin = [105.8455, 21.0235] as const;
  it('gốc là (0, 0); 0,001 độ vĩ ≈ 111,32 m', () => {
    expect(lonLatToLocal(origin, 105.8455, 21.0235)).toEqual([0, 0]);
    expect(lonLatToLocal(origin, 105.8455, 21.0245)[1]).toBeCloseTo(111.32, 6);
  });
  it('hàm ngược trả lại đúng điểm', () => {
    const [x, y] = lonLatToLocal(origin, 105.852, 21.03);
    const [lon, lat] = localToLonLat(origin, x, y);
    expect(lon).toBeCloseTo(105.852, 10);
    expect(lat).toBeCloseTo(21.03, 10);
  });
});
