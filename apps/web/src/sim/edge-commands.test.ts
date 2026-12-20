import type { SimCommand } from '@smtf/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { closedEdgesStore } from './closed-store.ts';
import { setEdgeClosed } from './edge-commands.ts';
import { SimCommandError } from './sim-client.ts';
import { simStore } from './store.ts';

beforeEach(() => {
  closedEdgesStore.getState().reset();
  simStore.getState().reset();
});

describe('chặn/mở cạnh qua lệnh Worker', () => {
  it('gửi closeEdge/openEdge rồi cập nhật tập cạnh đóng sau khi ack', async () => {
    const sent: SimCommand[] = [];
    const send = async (cmd: SimCommand): Promise<void> => { sent.push(cmd); };
    await setEdgeClosed(send, 'A', true);
    expect(sent).toEqual([{ type: 'closeEdge', edgeId: 'A' }]);
    expect(closedEdgesStore.getState().closed).toEqual({ A: true });
    await setEdgeClosed(send, 'A', false);
    expect(sent[1]).toEqual({ type: 'openEdge', edgeId: 'A' });
    expect(closedEdgesStore.getState().closed).toEqual({});
  });

  it('Worker báo lỗi thì không đổi tập cạnh đóng và ghi lỗi vào store', async () => {
    const send = async (): Promise<void> => { throw new SimCommandError('BAD_ARGUMENT', 'Không có cạnh'); };
    await expect(setEdgeClosed(send, 'x', true)).rejects.toThrow('Không có cạnh');
    expect(closedEdgesStore.getState().closed).toEqual({});
    expect(simStore.getState().lastError).toMatchObject({ code: 'BAD_ARGUMENT' });
  });
});
