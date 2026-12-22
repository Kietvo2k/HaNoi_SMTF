// Bộ tích luỹ đỉnh/chỉ số để gộp nhiều hình thành một BufferGeometry (dựng trong worker).
export class MeshBuilder {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  win: number[] = [];
  idx: number[] = [];
  readonly withBuildingAttrs: boolean;
  readonly withUv: boolean;

  constructor(withBuildingAttrs = false, withUv = false) {
    this.withBuildingAttrs = withBuildingAttrs;
    this.withUv = withUv;
  }

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  /** Thêm một đỉnh; trả về chỉ số. Với lớp nhà, `col`/`uv`/`win` đi kèm. */
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, r = 1, g = 1, b = 1, u = 0, v = 0, w = 0): number {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.nrm.push(nx, ny, nz);
    if (this.withBuildingAttrs) {
      this.col.push(r, g, b);
      this.uv.push(u, v);
      this.win.push(w);
    } else if (this.withUv) {
      this.uv.push(u, v);
    }
    return i;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  get triangles(): number {
    return this.idx.length / 3;
  }
}
