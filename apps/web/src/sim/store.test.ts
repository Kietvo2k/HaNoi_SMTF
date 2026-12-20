import { beforeEach, describe, expect, it } from 'vitest';
import { SimCommandError } from './sim-client.ts';
import { simStore } from './store.ts';

beforeEach(() => simStore.getState().reset());

describe('store Zustand của mô phỏng', () => {
  it('nhận sự kiện qua apply và đổi trạng thái', () => {
    simStore.getState().apply({ type: 'ready', scenarios: [{ id: 'trua', name: 'Buổi trưa' }] });
    expect(simStore.getState()).toMatchObject({ status: 'ready', scenarios: [{ id: 'trua', name: 'Buổi trưa' }] });
  });

  it('fail ghi lỗi phía client kèm mã; crash chuyển sang crashed; reset về ban đầu', () => {
    simStore.getState().fail(new SimCommandError('TIMEOUT', 'Lệnh play quá 5000 ms không có phản hồi'));
    expect(simStore.getState().lastError).toEqual({ code: 'TIMEOUT', message: 'Lệnh play quá 5000 ms không có phản hồi' });
    simStore.getState().crash('Worker chết');
    expect(simStore.getState().status).toBe('crashed');
    simStore.getState().reset();
    expect(simStore.getState()).toMatchObject({ status: 'starting', lastError: null, crashMessage: null });
  });
});
