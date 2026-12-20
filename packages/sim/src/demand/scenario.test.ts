import { describe, expect, it } from 'vitest';
import caoJson from '../../../../data/hoan-kiem/scenarios/cao-diem-tang-dan.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import { parseScenario, profileFactor } from './scenario.ts';

const base = {
  id: 'thu', name: 'Thử', description: 'Kịch bản thử', source: 'giả định',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: [{ from: 'bac', to: 'nam', vehPerHour: 3600 }], closedStreets: [], warmStartVehicles: 0,
};

describe('hồ sơ tải theo thời gian (profile)', () => {
  it('không có profile thì hệ số luôn bằng 1', () => {
    expect(parseScenario(base).profile).toBeUndefined();
    expect(profileFactor(undefined, 0)).toBe(1);
    expect(profileFactor(undefined, 1234.5)).toBe(1);
  });

  it('nội suy tuyến tính từng đoạn, giữ giá trị cuối sau điểm cuối', () => {
    const p = [{ tS: 0, factor: 1 }, { tS: 1800, factor: 5 }, { tS: 3600, factor: 5 }];
    expect(profileFactor(p, 0)).toBe(1);
    expect(profileFactor(p, 900)).toBeCloseTo(3, 12);
    expect(profileFactor(p, 1800)).toBe(5);
    expect(profileFactor(p, 2700)).toBe(5);
    expect(profileFactor(p, 9999)).toBe(5);
  });

  it('profile một điểm: hệ số giữ nguyên', () => {
    const p = [{ tS: 0, factor: 2.5 }];
    expect(profileFactor(p, 0)).toBe(2.5);
    expect(profileFactor(p, 500)).toBe(2.5);
  });

  it('parse nhận profile hợp lệ', () => {
    const p = [{ tS: 0, factor: 1 }, { tS: 1800, factor: 3 }, { tS: 3600, factor: 3 }];
    expect(parseScenario({ ...base, profile: p }).profile).toEqual(p);
  });

  it.each([
    [{ ...base, profile: 'sai' }, 'profile phải là mảng'],
    [{ ...base, profile: [] }, 'profile phải là mảng khác rỗng'],
    [{ ...base, profile: [{ tS: 10, factor: 1 }] }, 'tS đầu tiên phải bằng 0'],
    [{ ...base, profile: [{ tS: 0, factor: 1 }, { tS: 0, factor: 2 }] }, 'tS phải tăng dần'],
    [{ ...base, profile: [{ tS: 0, factor: 1 }, { tS: 100, factor: 2 }, { tS: 50, factor: 3 }] }, 'tS phải tăng dần'],
    [{ ...base, profile: [{ tS: 0, factor: -1 }] }, 'factor phải là số hữu hạn ≥ 0'],
    [{ ...base, profile: [{ tS: 0, factor: Number.NaN }] }, 'factor phải là số hữu hạn ≥ 0'],
    [{ ...base, profile: [{ tS: -5, factor: 1 }] }, 'tS đầu tiên phải bằng 0'],
    [{ ...base, profile: [{ tS: 0, factor: 1 }, { tS: Number.POSITIVE_INFINITY, factor: 2 }] }, 'tS phải là số hữu hạn'],
  ])('từ chối profile sai (%#)', (json, msg) => {
    expect(() => parseScenario(json)).toThrow(msg);
  });

  it('kịch bản cao-diem-tang-dan: OD và nạp sẵn như sang-cao-diem, hệ số 1→2 tới 1.800 s rồi giữ 2', () => {
    const cao = parseScenario(caoJson);
    const sang = parseScenario(sangJson);
    expect(cao.id).toBe('cao-diem-tang-dan');
    expect(cao.name).toBe('Cao điểm tăng dần');
    expect(cao.od).toEqual(sang.od);
    expect(cao.mix).toEqual(sang.mix);
    expect(cao.warmStartVehicles).toBe(sang.warmStartVehicles);
    expect(cao.source).toContain('giả định cho thử điều tiết, tải tăng dần từ OD sáng cao điểm');
    expect(cao.profile).toEqual([{ tS: 0, factor: 1 }, { tS: 1800, factor: 2 }, { tS: 3600, factor: 2 }]);
  });
});
