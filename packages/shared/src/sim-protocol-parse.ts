import { SIM_COMMAND_TYPES, type CommandEnvelope, type SimCommand, type SimCommandType } from './sim-protocol.ts';

export type ParseResult =
  | { ok: true; env: CommandEnvelope }
  | { ok: false; reqId: number | null; cmd: SimCommandType | null; code: 'BAD_MESSAGE' | 'BAD_ARGUMENT'; message: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): boolean => typeof v === 'string' && v.length > 0;
const numIn = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const intIn = (v: unknown, min: number, max: number): boolean => Number.isInteger(v) && numIn(v, min, max);

// null nếu tham số hợp lệ; nếu không, trả thông báo lỗi tiếng Việt.
function argProblem(c: Obj, type: SimCommandType): string | null {
  switch (type) {
    case 'setScenario':
      return isText(c.scenarioId) && intIn(c.seed, 0, 0xffff_ffff) ? null : 'setScenario cần scenarioId (chuỗi) và seed (số nguyên 0..4294967295)';
    case 'setSignalMode':
      return ['fixed', 'actuated', 'max-pressure'].includes(c.mode as string) ? null : 'setSignalMode cần mode là fixed, actuated hoặc max-pressure';
    case 'setPhase':
      return isText(c.node) && isText(c.phaseId) && numIn(c.durationS, 1, 600) ? null : 'setPhase cần node, phaseId và durationS trong 1..600 giây';
    case 'closeEdge':
    case 'openEdge':
      return isText(c.edgeId) ? null : `${type} cần edgeId`;
    case 'spawnEmergency':
      return isText(c.fromNode) && isText(c.toNode) ? null : 'spawnEmergency cần fromNode và toNode';
    case 'setGuidanceShare':
      return numIn(c.share, 0, 1) ? null : 'setGuidanceShare cần share trong 0..1';
    case 'setAntiHerding':
    case 'setGating':
      return typeof c.enabled === 'boolean' ? null : `${type} cần enabled là true hoặc false`;
    case 'play':
    case 'pause':
      return null;
    case 'step':
      return intIn(c.count, 1, 1000) ? null : 'step cần count nguyên 1..1000';
    case 'setSpeed':
      return c.speed === 1 || c.speed === 5 || c.speed === 10 ? null : 'setSpeed cần speed là 1, 5 hoặc 10';
  }
}

export function parseEnvelope(raw: unknown): ParseResult {
  if (!isObj(raw)) {
    return { ok: false, reqId: null, cmd: null, code: 'BAD_MESSAGE', message: 'Thông điệp phải là object { reqId, cmd }' };
  }
  if (!intIn(raw.reqId, 0, Number.MAX_SAFE_INTEGER)) {
    return { ok: false, reqId: null, cmd: null, code: 'BAD_MESSAGE', message: 'Thiếu reqId (số nguyên ≥ 0)' };
  }
  const reqId = raw.reqId as number;
  const c = raw.cmd;
  if (!isObj(c) || typeof c.type !== 'string') {
    return { ok: false, reqId, cmd: null, code: 'BAD_MESSAGE', message: 'Thiếu cmd.type' };
  }
  const type = SIM_COMMAND_TYPES.find((t) => t === c.type);
  if (type === undefined) {
    return { ok: false, reqId, cmd: null, code: 'BAD_MESSAGE', message: `Lệnh không có trong hợp đồng: ${c.type}` };
  }
  const problem = argProblem(c, type);
  if (problem !== null) return { ok: false, reqId, cmd: type, code: 'BAD_ARGUMENT', message: problem };
  return { ok: true, env: { reqId, cmd: c as unknown as SimCommand } };
}
