import { describe, expect, it } from 'vitest';
import type { RGBA } from '../image/rgba';
import { cropTable, findTable } from './tableShot';

// Pantallas dibujadas: las capturas reales llevan nombres de rivales y no van al repositorio.
function screen(width: number, height: number): RGBA {
  return { width, height, data: new Uint8Array(width * height * 4).fill(255) };
}
function fill(img: RGBA, x0: number, y0: number, x1: number, y1: number, rgb: number[]) {
  for (let y = y0; y < y1; y++) for (let x = Math.max(0, x0); x < Math.min(img.width, x1); x++) img.data.set(rgb, (y * img.width + x) * 4);
}
const BAR = [9, 10, 13];
/** Ventana con las esquinas de arriba redondeadas; `h` es el alto sin la barra de título. */
function win(img: RGBA, x: number, y: number, w: number, h: number, bar = 32) {
  fill(img, x, y, x + w, y + bar, BAR);
  for (const cx of [x, x + w - 4]) fill(img, cx, y, cx + 4, y + 3, [200, 200, 200]);
  fill(img, x, y + bar, x + w, y + bar + h, [90, 60, 40]);
}

describe('findTable', () => {
  it('encuentra la ventana de siempre', () => {
    const img = screen(1920, 1080);
    win(img, 100, 150, 985, 630);
    expect(findTable(img)).toMatchObject({ x: 100, y: 182, w: 985, h: 630 });
  });

  it('si asoma fuera por la izquierda, cuenta la parte que no se ve', () => {
    const img = screen(1920, 1080);
    win(img, -17, 150, 985, 630);
    expect(findTable(img)).toMatchObject({ x: -17, w: 985, h: 630, left: 0, right: 967 });
  });

  it('en una captura de dos monitores, centra la mesa de una ventana más estrecha', () => {
    const img = screen(3840, 1223);
    win(img, 218, 144, 1484, 1000);
    const r = findTable(img)!;
    expect(r).toMatchObject({ x: 179, y: 176, w: 1563, h: 1000, left: 218, right: 1701 });
    const crop = cropTable(img, r);
    // Lo que queda a los lados de la ventana no se guarda.
    expect([...crop.data.slice(0, 4)]).toEqual([0, 0, 0, 255]);
    expect([...crop.data.slice(39 * 4, 40 * 4)]).toEqual([90, 60, 40, 255]);
  });

  it('encuentra una ventana pequeña aunque al lado haya otra barra más ancha', () => {
    const img = screen(3840, 1223);
    fill(img, 1920, 300, 3840, 360, BAR);
    win(img, 0, 313, 933, 603);
    expect(findTable(img)).toMatchObject({ y: 345, h: 603, left: 0, right: 932 });
  });

  it('una ventana con otra forma no es la mesa', () => {
    const img = screen(1920, 1080);
    win(img, 100, 100, 700, 600);
    expect(findTable(img)).toBeNull();
  });
});
