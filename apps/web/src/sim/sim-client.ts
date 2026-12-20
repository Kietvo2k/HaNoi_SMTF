import type { SimCommand, SimErrorCode, SimEvent } from '@smtf/shared';

// Phía UI của hợp đồng lệnh: mỗi lệnh là một Promise, xong khi Worker trả `ack`, hỏng khi trả `error` có mã,
// quá thời gian chờ, hoặc Worker chết. Không lệnh nào bị bỏ qua im lặng.
export interface WorkerPort {
  post(msg: unknown): void;
  listen(onMessage: (data: unknown) => void, onCrash: (message: string) => void): void;
  terminate(): void;
}

export type ClientErrorCode = SimErrorCode | 'TIMEOUT' | 'WORKER_DEAD';

export class SimCommandError extends Error {
  readonly code: ClientErrorCode;
  constructor(code: ClientErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface ClientHandlers { onEvent(ev: SimEvent): void; onCrash(message: string): void }
export interface SimClient { send(cmd: SimCommand): Promise<void>; dispose(): void }

export const COMMAND_TIMEOUT_MS = 5000;

const isEvent = (v: unknown): v is SimEvent =>
  typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string';

export function createSimClient(port: WorkerPort, h: ClientHandlers, timeoutMs = COMMAND_TIMEOUT_MS): SimClient {
  let nextId = 1;
  let dead = false;
  const waiting = new Map<number, { resolve: () => void; reject: (e: SimCommandError) => void; timer: ReturnType<typeof setTimeout> }>();
  const settle = (reqId: number, err: SimCommandError | null): void => {
    const w = waiting.get(reqId);
    if (!w) return;
    waiting.delete(reqId);
    clearTimeout(w.timer);
    if (err) w.reject(err);
    else w.resolve();
  };
  const failAll = (code: ClientErrorCode, message: string): void => {
    for (const id of [...waiting.keys()]) settle(id, new SimCommandError(code, message));
  };

  port.listen(
    (data) => {
      if (!isEvent(data)) return;
      if (data.type === 'ack') settle(data.reqId, null);
      if (data.type === 'error' && data.reqId !== null) settle(data.reqId, new SimCommandError(data.code, data.message));
      h.onEvent(data);
    },
    (message) => {
      dead = true;
      failAll('WORKER_DEAD', message);
      h.onCrash(message);
    },
  );

  return {
    send(cmd) {
      if (dead) return Promise.reject(new SimCommandError('WORKER_DEAD', 'Worker mô phỏng đã dừng'));
      const reqId = nextId++;
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => settle(reqId, new SimCommandError('TIMEOUT', `Lệnh ${cmd.type} quá ${timeoutMs} ms không có phản hồi`)), timeoutMs);
        waiting.set(reqId, { resolve, reject, timer });
        port.post({ reqId, cmd });
      });
    },
    dispose() {
      dead = true;
      failAll('WORKER_DEAD', 'Đã đóng kết nối tới Worker');
      port.terminate();
    },
  };
}

/** Bọc Worker thật thành WorkerPort. */
export function workerPort(w: Worker): WorkerPort {
  return {
    post: (msg) => w.postMessage(msg),
    listen(onMessage, onCrash) {
      w.addEventListener('message', (ev: MessageEvent<unknown>) => onMessage(ev.data));
      w.addEventListener('error', (ev: ErrorEvent) => onCrash(ev.message || 'Worker mô phỏng gặp lỗi'));
      w.addEventListener('messageerror', () => onCrash('Worker gửi dữ liệu không đọc được'));
    },
    terminate: () => w.terminate(),
  };
}
