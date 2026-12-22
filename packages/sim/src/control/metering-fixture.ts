import type { NetworkData } from '@smtf/shared';
import type { GatingRegionData } from './gating.ts';

// Vùng thử cho test meter: toàn bộ cạnh nội bộ lưới 3×3; cửa ngõ có đèn = g0_1, g2_1, g1_2;
// g1_0 (đã gỡ đèn) là meter với cạnh vào từ nút biên bS1.
export function meterTestRegions(net: NetworkData): { region: GatingRegionData; regionNoMeter: GatingRegionData } {
  const isInner = (id: string): boolean => id.startsWith('g');
  const regionNoMeter: GatingRegionData = {
    regionEdgeIds: net.edges.filter((e) => isInner(e.from) && isInner(e.to)).map((e) => e.id),
    gateways: ['g0_1', 'g2_1', 'g1_2'].map((nodeId) => ({
      nodeId,
      inboundEdgeIds: net.edges.filter((e) => e.to === nodeId && !isInner(e.from)).map((e) => e.id),
    })),
  };
  return { regionNoMeter, region: { ...regionNoMeter, meters: [{ nodeId: 'g1_0', inboundEdgeIds: ['bS1~g1_0'] }] } };
}
