import { readFileSync, writeFileSync } from 'node:fs';
import { computeMeters, type MeterData, type RegionLike } from './m8-meter-data.ts';

// Sinh/ghi lại `meters` vào data/hoan-kiem/gating-region.json (xem phương pháp ở m8-meter-data.ts).
//   node packages/sim/scripts/m8-gen-meters.ts          — ghi tệp
//   node packages/sim/scripts/m8-gen-meters.ts --check  — chỉ kiểm tệp đang có khớp kết quả sinh
const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const net = JSON.parse(readFileSync(new URL('network.json', dir), 'utf8'));
const path = new URL('gating-region.json', dir);
const region = JSON.parse(readFileSync(path, 'utf8')) as RegionLike & { meters?: MeterData[]; method?: string };
const meters = computeMeters(net, region);
if (process.argv.includes('--check')) {
  const same = JSON.stringify(region.meters) === JSON.stringify(meters);
  console.log(same ? `khớp: ${meters.length} meter` : 'KHÔNG khớp');
  process.exitCode = same ? 0 : 1;
} else {
  region.meters = meters;
  writeFileSync(path, `${JSON.stringify(region, null, 2)}\n`);
  console.log(`đã ghi ${meters.length} meter`);
}
