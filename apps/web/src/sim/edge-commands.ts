import type { SimCommand } from '@smtf/shared';
import { closedEdgesStore } from './closed-store.ts';
import { simStore } from './store.ts';

// Gửi closeEdge/openEdge tới Worker rồi cập nhật tập cạnh đóng của UI khi Worker ack.
export function setEdgeClosed(send: (cmd: SimCommand) => Promise<void>, edgeId: string, closed: boolean): Promise<void> {
  return send({ type: closed ? 'closeEdge' : 'openEdge', edgeId })
    .then(() => {
      closedEdgesStore.getState().setClosed(edgeId, closed);
    })
    .catch((e: unknown) => {
      simStore.getState().fail(e);
      throw e;
    });
}
