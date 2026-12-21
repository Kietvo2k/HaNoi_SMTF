import type { Pt } from './geom.ts';
import type { CityLandmark, RawElement } from './types.ts';

interface Spec { id: string; name: string; match: RegExp }

const SPECS: Spec[] = [
  { id: 'ho-guom', name: 'Hồ Gươm', match: /^hồ (hoàn kiếm|gươm)$/ },
  { id: 'thap-rua', name: 'Tháp Rùa', match: /^tháp rùa$/ },
  { id: 'den-ngoc-son', name: 'Đền Ngọc Sơn', match: /^đền ngọc sơn$/ },
  { id: 'cau-the-huc', name: 'Cầu Thê Húc', match: /^cầu thê húc$/ },
  { id: 'nha-hat-lon', name: 'Nhà hát Lớn', match: /^nhà hát lớn/ },
  { id: 'buu-dien', name: 'Bưu điện Hà Nội', match: /^bưu điện (hà nội|trung tâm|bờ hồ)/ },
  { id: 'nha-tho-lon', name: 'Nhà thờ Lớn', match: /^nhà thờ lớn/ },
  { id: 'cho-dong-xuan', name: 'Chợ Đồng Xuân', match: /^chợ đồng xuân$/ },
  { id: 'cau-long-bien', name: 'Cầu Long Biên', match: /^cầu long biên$/ },
  { id: 'cau-chuong-duong', name: 'Cầu Chương Dương', match: /^cầu chương dương$/ },
  { id: 'ga-ha-noi', name: 'Ga Hà Nội', match: /^ga hà nội$/ },
  { id: 'hoa-lo', name: 'Nhà tù Hỏa Lò', match: /^(di tích )?nhà tù hỏa lò$/ },
];

/** Tâm hộp bao của tập điểm. */
function center(pts: readonly Pt[]): Pt {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** Địa danh lấy từ chính tên OSM; không tìm thấy thì bỏ qua, không bịa toạ độ. */
export function findLandmarks(els: readonly RawElement[], project: (lon: number, lat: number) => Pt): CityLandmark[] {
  const out: CityLandmark[] = [];
  for (const spec of SPECS) {
    let best: { n: number; at: Pt; src: string } | null = null;
    for (const el of els) {
      const t = el.tags;
      if (!t) continue;
      const names = [t.name, t['name:vi']].filter((s): s is string => !!s).map((s) => s.normalize('NFC').toLowerCase());
      if (!names.some((s) => spec.match.test(s))) continue;
      const geo = el.geometry ?? el.members?.flatMap((m) => m.geometry ?? []);
      const pts: Pt[] = geo?.length
        ? geo.map((g) => project(g.lon, g.lat))
        : el.lat !== undefined && el.lon !== undefined ? [project(el.lon, el.lat)] : [];
      if (pts.length === 0) continue;
      if (!best || pts.length > best.n) best = { n: pts.length, at: center(pts), src: `${el.type}/${el.id}` };
    }
    if (best) out.push({ id: spec.id, name: spec.name, x: Math.round(best.at[0] * 10) / 10, y: Math.round(best.at[1] * 10) / 10, src: best.src });
  }
  return out;
}
