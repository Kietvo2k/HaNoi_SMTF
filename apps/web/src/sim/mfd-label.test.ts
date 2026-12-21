import { describe, expect, it } from 'vitest';
import { mfdKcLabelProps } from './InfoTabs.tsx';

describe('mfdKcLabelProps', () => {
  it('neo bên phải khi đường k_c nằm ở nửa trái đồ thị', () => {
    expect(mfdKcLabelProps(100, 276)).toEqual({ x: 103, anchor: 'start' });
  });

  it('lật neo sang trái khi đường k_c sát mép phải để không bị cắt chữ', () => {
    expect(mfdKcLabelProps(242, 276)).toEqual({ x: 238, anchor: 'end' });
  });
});
