import { pixel, type Rect, type RGBA } from '../image/rgba';

// El recuadro de «My stats» que WPT enseña encima de la mesa al acabar: fondo gris azulado, con un
// botón azul abajo que va casi de lado a lado.
const near = (c: readonly number[], to: readonly number[], d: number) => c.every((v, i) => Math.abs(v - to[i]) <= d);
const isPanel = (c: readonly number[]) => near(c, [27, 28, 39], 5);
const isButton = (c: readonly number[]) => near(c, [43, 99, 243], 20);

/** Cuánto se puede avanzar desde (x, y) sin dejar de cumplir `ok`. */
function walk(img: RGBA, x: number, y: number, dx: number, dy: number, ok: (c: readonly number[]) => boolean): number {
  let n = 0;
  for (;;) {
    const nx = x + dx * (n + 1);
    const ny = y + dy * (n + 1);
    if (nx < 0 || ny < 0 || nx >= img.width || ny >= img.height || !ok(pixel(img, nx, ny))) return n;
    n++;
  }
}

/** Dónde está el recuadro de «My stats» en la mesa recortada, o null si no está a la vista. */
export function findStatsPanel(table: RGBA): Rect | null {
  const cx = Math.round(table.width / 2);
  for (let y = Math.round(table.height * 0.3); y < table.height * 0.95; y++) {
    if (!isButton(pixel(table, cx, y))) continue;
    // Un poco por debajo del borde de arriba del botón, donde ya no hay esquinas redondeadas ni ha empezado el texto.
    const row = y + Math.round(table.height * 0.01);
    const left = cx - walk(table, cx, row, -1, 0, isButton);
    const right = cx + walk(table, cx, row, 1, 0, isButton);
    const button = right - left + 1;
    if (button < table.width * 0.1) continue;
    // El borde del botón sale difuminado: la franja lisa empieza unos píxeles más allá.
    const skip = Math.max(3, Math.round(button * 0.02));
    const gutter = walk(table, left - skip, row, -1, 0, isPanel);
    if (gutter < 3) continue;
    const column = left - skip - Math.floor(gutter / 2);
    const top = row - walk(table, column, row, 0, -1, isPanel);
    const bottom = row + walk(table, column, row, 0, 1, isPanel);
    const x = left - skip - gutter;
    const w = right + (left - x) - x + 1;
    const h = bottom - top + 1;
    if (x < 0 || x + w > table.width || w / h < 1 || w / h > 1.6) continue;
    return { x, y: top, w, h };
  }
  return null;
}
