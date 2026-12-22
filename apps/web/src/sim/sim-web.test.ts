import { SNAPSHOT_STRIDE, type SimEvent, type SimStats } from '@smtf/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearFrames, interpolate, makeFrame, pushFrame, type FramePair } from './frames.ts';
import { makeProjector, screenAngle, toScreen } from './projector.ts';
import { createSimClient, SimCommandError, type WorkerPort } from './sim-client.ts';
import { INITIAL_SIM_STATE, reduceCrash, reduceSimEvent } from './sim-state.ts';

function fakePort() {
  const sent: unknown[] = [];
  let onMessage: (d: unknown) => void = () => {};
  let onCrash: (m: string) => void = () => {};
  const port: WorkerPort = {
    post: (m) => sent.push(m),
    listen: (a, b) => { onMessage = a; onCrash = b; },
    terminate: vi.fn(),
  };
  return { port, sent, reply: (d: unknown) => onMessage(d), crash: (m: string) => onCrash(m) };
}

afterEach(() => { vi.useRealTimers(); });

describe('sim-client', () => {
  it('gửi { reqId, cmd }, xong khi có ack đúng reqId', async () => {
    const f = fakePort();
    const events: SimEvent[] = [];
    const c = createSimClient(f.port, { onEvent: (e) => events.push(e), onCrash: () => {} });
    const p = c.send({ type: 'play' });
    expect(f.sent).toEqual([{ reqId: 1, cmd: { type: 'play' } }]);
    f.reply({ type: 'ack', reqId: 1, cmd: 'play' });
    await expect(p).resolves.toBeUndefined();
    expect(events).toEqual([{ type: 'ack', reqId: 1, cmd: 'play' }]);
  });

  it('error có mã thì Promise hỏng với đúng mã và thông báo', async () => {
    const f = fakePort();
    const c = createSimClient(f.port, { onEvent: () => {}, onCrash: () => {} });
    const p = c.send({ type: 'setSignalMode', mode: 'actuated' });
    f.reply({ type: 'error', reqId: 1, cmd: 'setSignalMode', code: 'NOT_IMPLEMENTED', message: 'thuộc M4' });
    await expect(p).rejects.toMatchObject({ code: 'NOT_IMPLEMENTED', message: 'thuộc M4' });
    await expect(p).rejects.toBeInstanceOf(SimCommandError);
  });

  it('không có phản hồi trong 5 giây thì hỏng TIMEOUT', async () => {
    vi.useFakeTimers();
    const f = fakePort();
    const c = createSimClient(f.port, { onEvent: () => {}, onCrash: () => {} });
    const p = c.send({ type: 'pause' });
    vi.advanceTimersByTime(5000);
    await expect(p).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('Worker chết: lệnh đang chờ và lệnh sau đều hỏng WORKER_DEAD, báo onCrash', async () => {
    const f = fakePort();
    const crashes: string[] = [];
    const c = createSimClient(f.port, { onEvent: () => {}, onCrash: (m) => crashes.push(m) });
    const p = c.send({ type: 'play' });
    f.crash('hết bộ nhớ');
    await expect(p).rejects.toMatchObject({ code: 'WORKER_DEAD' });
    await expect(c.send({ type: 'pause' })).rejects.toMatchObject({ code: 'WORKER_DEAD' });
    expect(crashes).toEqual(['hết bộ nhớ']);
  });
});

describe('nội suy khung hình', () => {
  const frame = (t: number, rows: number[][], at: number) => makeFrame(t, rows.length, Float32Array.from(rows.flat()), at);

  it('vị trí nội suy tuyến tính theo thời gian kể từ khi nhận ảnh mới', () => {
    const p: FramePair = { prev: null, curr: null };
    pushFrame(p, frame(0, [[7, 0, 0, 0, 1, 5]], 1000));
    pushFrame(p, frame(0.5, [[7, 10, 4, 0, 1, 5], [9, 3, 3, 0, 0, 2]], 1100));
    const out = new Float32Array(2 * SNAPSHOT_STRIDE);
    expect(interpolate(p, 1150, out)).toBe(2);
    expect(Array.from(out.slice(0, 3))).toEqual([7, 5, 2]);
    expect(Array.from(out.slice(6, 9))).toEqual([9, 3, 3]); // xe mới: vẽ ở vị trí mới
    interpolate(p, 5000, out);
    expect(out[1]).toBe(10); // quá một nhịp thì đứng ở ảnh mới nhất
  });

  it('chu kỳ đo từ hai ảnh: cách 500 ms thì tại 250 ms sau ảnh mới nhất trả điểm giữa', () => {
    const p: FramePair = { prev: null, curr: null };
    pushFrame(p, frame(0, [[7, 0, 0, 0, 1, 5]], 1000));
    pushFrame(p, frame(1, [[7, 10, 0, 0, 1, 5]], 1500));
    const out = new Float32Array(SNAPSHOT_STRIDE);
    expect(interpolate(p, 1750, out)).toBe(1);
    expect(out[1]).toBeCloseTo(5, 6);
    interpolate(p, 2200, out);
    expect(out[1]).toBeCloseTo(10, 6);
  });

  it('hướng nội suy theo cung ngắn qua ±π', () => {
    const p: FramePair = { prev: null, curr: null };
    pushFrame(p, frame(0, [[1, 0, 0, 3, 1, 0]], 0));
    pushFrame(p, frame(0.5, [[1, 0, 0, -3, 1, 0]], 100));
    const out = new Float32Array(SNAPSHOT_STRIDE);
    interpolate(p, 150, out);
    expect(Math.abs(out[3]!)).toBeGreaterThan(3.1);
  });

  it('không có ảnh thì không vẽ gì; clearFrames xoá cả hai', () => {
    const p: FramePair = { prev: null, curr: null };
    expect(interpolate(p, 0, new Float32Array(6))).toBe(0);
    pushFrame(p, frame(0, [[1, 0, 0, 0, 1, 0]], 0));
    clearFrames(p);
    expect(p).toEqual({ prev: null, curr: null });
  });
});

describe('projector', () => {
  // Bản đồ giả: 1 m = 2 px, trục y màn hình hướng xuống.
  const origin = [105.85, 21.03] as const;
  const project = ([lon, lat]: [number, number]) => ({ x: (lon - origin[0]) * 111_320 * Math.cos((21.03 * Math.PI) / 180) * 2 + 50, y: 400 - (lat - origin[1]) * 111_320 * 2 });

  it('đổi mét sang pixel đúng tỉ lệ và hướng', () => {
    const p = makeProjector(origin, project);
    const [x, y] = toScreen(p, 10, 20);
    expect(x).toBeCloseTo(70, 6);
    expect(y).toBeCloseTo(360, 6);
    expect(p.pxPerM).toBeCloseTo(2, 6);
  });

  it('hướng Bắc (π/2 cục bộ) thành góc −π/2 trên màn hình', () => {
    expect(screenAngle(makeProjector(origin, project), Math.PI / 2)).toBeCloseTo(-Math.PI / 2, 9);
  });
});

describe('sim-state (reducer của store)', () => {
  const stats = (running: boolean): SimStats => ({
    simTimeS: 5, steps: 10, active: 3, pending: 0, spawned: 3, arrived: 0, avgTripS: null,
    capacityX: null, achievedX: null, speed: 1, running, hash: 'abcd1234',
  });

  it('ready → paused khi nạp kịch bản → running theo thống kê', () => {
    let s = reduceSimEvent(INITIAL_SIM_STATE, { type: 'ready', scenarios: [{ id: 'a', name: 'A' }] });
    expect(s).toMatchObject({ status: 'ready', scenarios: [{ id: 'a', name: 'A' }] });
    s = reduceSimEvent(s, { type: 'scenarioLoaded', info: { id: 'a', name: 'A', seed: 1, vehiclesPerHour: 10, signalControllers: 2, origin: [105.8, 21] } });
    expect(s.status).toBe('paused');
    s = reduceSimEvent(s, { type: 'stats', stats: stats(true) });
    expect(s.status).toBe('running');
    expect(s.stats?.hash).toBe('abcd1234');
  });

  it('error giữ mã và thông báo; ảnh chụp không đổi trạng thái; crash thì báo', () => {
    const s = reduceSimEvent(INITIAL_SIM_STATE, { type: 'error', reqId: 1, cmd: 'play', code: 'NO_SCENARIO', message: 'Chưa nạp kịch bản' });
    expect(s.lastError).toEqual({ code: 'NO_SCENARIO', message: 'Chưa nạp kịch bản' });
    expect(reduceSimEvent(s, { type: 'snapshot', simTimeS: 0, count: 0, buf: new Float32Array(0), path: new Float32Array(0) })).toBe(s);
    expect(reduceCrash(s, 'chết')).toMatchObject({ status: 'crashed', crashMessage: 'chết' });
  });
});
