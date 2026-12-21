// Ba nấc chất lượng (Đẹp / Cân bằng / Nhẹ). Không nấc nào hạ ngưỡng kiểm: nấc Nhẹ là mức mặc định cho GPU phần mềm.
export type Quality = 'dep' | 'can-bang' | 'nhe';

export interface QualitySpec {
  /** Tỉ lệ điểm ảnh tối đa. */
  ratio: number;
  /** Độ phân giải bản đồ bóng (0 = tắt bóng). */
  shadow: number;
  aa: boolean;
  /** Mật độ cây rải thêm (0..1). */
  trees: number;
  /** Tầm (m) mà cây còn vẽ đủ thân + tán; xa hơn dùng tán gộp. */
  treeNear: number;
  /** Chi tiết nhà/cầu: 0 trơn, 1 gờ mái + thiết bị lớn, 2 đầy đủ. */
  detail: 0 | 1 | 2;
  /** Chi tiết mô hình xe. */
  vehicle: 0 | 1 | 2;
  fogNear: number;
  fogFar: number;
}

export const QUALITY: Record<Quality, QualitySpec> = {
  dep: { ratio: 2, shadow: 4096, aa: true, trees: 0.7, treeNear: 1600, detail: 2, vehicle: 2, fogNear: 2600, fogFar: 11000 },
  'can-bang': { ratio: 1.5, shadow: 2048, aa: true, trees: 0.6, treeNear: 1100, detail: 1, vehicle: 1, fogNear: 2200, fogFar: 9500 },
  nhe: { ratio: 1, shadow: 0, aa: false, trees: 0.3, treeNear: 500, detail: 0, vehicle: 0, fogNear: 1800, fogFar: 7000 },
};

export const QUALITY_LABEL: Record<Quality, string> = { dep: 'Đẹp', 'can-bang': 'Cân bằng', nhe: 'Nhẹ' };

export const lowerQuality = (q: Quality): Quality | null => (q === 'dep' ? 'can-bang' : q === 'can-bang' ? 'nhe' : null);

export interface GovernorOpts { warmupS: number; lowFps: number; lowS: number }

/** Theo dõi FPS: FPS dưới ngưỡng liên tục đủ lâu (sau khởi động) thì gợi ý hạ nấc, một lần. */
export class FpsGovernor {
  private readonly o: GovernorOpts;
  private elapsed = 0;
  private low = 0;
  private done = false;

  constructor(opts: Partial<GovernorOpts> = {}) {
    this.o = { warmupS: 8, lowFps: 18, lowS: 10, ...opts };
  }

  feed(fps: number, dtMs: number): 'ok' | 'suggest' {
    this.elapsed += dtMs;
    if (this.done || this.elapsed < this.o.warmupS * 1000) return 'ok';
    this.low = fps < this.o.lowFps ? this.low + dtMs : 0;
    if (this.low >= this.o.lowS * 1000) {
      this.done = true;
      return 'suggest';
    }
    return 'ok';
  }

  /** Người dùng đã bỏ qua hoặc đã chọn nấc: không gợi ý nữa. */
  dismiss(): void {
    this.done = true;
  }
}
