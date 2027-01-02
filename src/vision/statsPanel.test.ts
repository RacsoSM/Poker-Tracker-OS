import { describe, expect, it } from 'vitest';
import type { RGBA } from '../image/rgba';
import { findStatsPanel } from './statsPanel';

function table(w: number, h: number): RGBA {
  const img = { width: w, height: h, data: new Uint8Array(w * h * 4).fill(255) };
  fill(img, 0, 0, w, h, [29, 18, 11]);
  return img;
}
function fill(img: RGBA, x0: number, y0: number, x1: number, y1: number, rgb: number[]) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) img.data.set(rgb, (y * img.width + x) * 4);
}

describe('findStatsPanel', () => {
  it.each([[985, 630, 1], [1563, 1000, 1.587]])('encuentra el recuadro en una mesa de %i×%i', (w, h, k) => {
    const s = (n: number) => Math.round(n * k);
    const img = table(w, h);
    const x = Math.round(w / 2) - s(137);
    fill(img, x, s(204), x + s(274), s(426), [27, 28, 39]);
    fill(img, x + s(16), s(376), x + s(258), s(414), [43, 99, 243]);
    const r = findStatsPanel(img)!;
    for (const [got, want] of [[r.x, x], [r.y, s(204)], [r.w, s(274)], [r.h, s(222)]]) expect(Math.abs(got - want)).toBeLessThanOrEqual(3);
  });

  it('no confunde una mesa normal ni un botón azul suelto', () => {
    const img = table(985, 630);
    expect(findStatsPanel(img)).toBeNull();
    fill(img, 370, 376, 615, 414, [43, 99, 243]);
    expect(findStatsPanel(img)).toBeNull();
  });
});
