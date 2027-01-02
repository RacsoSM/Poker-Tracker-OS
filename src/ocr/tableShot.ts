import { encodePng, pixel, resizeToWidth, type RGBA } from '../image/rgba';
import { TEXT_BOX_NAMES, textBox, type TextBox } from '../vision/tableShot';
import type { OcrEngine } from './engine';

const SCALES = [2, 3];
const AMOUNT = /(\d+(?:[.,]\d+)?)\s*(?:BB|B8|8B|88)/i;
// A veces junta «BB» en una sola letra, que sale como B o como un 8: «20 BB» se lee «208». Si el
// número era otro, la suma no cuadra con el «Total pot» y la mano queda para revisar.
const SQUEEZED = /(\d+(?:[.,]\d+)?)\s*[B8]$/i;

export function parseAmount(line: string): number | undefined {
  const m = AMOUNT.exec(line) ?? SQUEEZED.exec(line.trim());
  return m ? Number(m[1].replace(',', '.')) : undefined;
}

/** Importes de la mesa en ciegas grandes. Falta el que no está a la vista o no se pudo leer. */
export type TableAmounts = Partial<Record<TextBox, number>>;

// Blanco y amarillo sobre la madera: el verde y el rojo altos a la vez. La madera se queda en gris claro.
const ink = (r: number, g: number) => Math.max(0, Math.min(1, (Math.min(r, g) - 110) / 90));

/** Los letreros que tienen algo escrito, uno debajo de otro, en negro sobre blanco. */
function sheet(table: RGBA): { img: RGBA; rows: TextBox[]; rowH: number } | null {
  const rows = TEXT_BOX_NAMES.filter((name) => {
    const b = textBox(name);
    let n = 0;
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
      const [r, g] = pixel(table, x, y);
      if (ink(r, g) > 0.7) n++;
    }
    return n >= 60;
  });
  if (!rows.length) return null;
  const pad = 12;
  const boxes = rows.map(textBox);
  const rowH = boxes[0].h + pad * 2;
  const width = Math.max(...boxes.map((b) => b.w)) + pad * 2;
  const height = rowH * rows.length;
  const data = new Uint8Array(width * height * 4).fill(255);
  boxes.forEach((b, i) => {
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
      const [r, g] = pixel(table, b.x + x, b.y + y);
      const o = ((i * rowH + pad + y) * width + pad + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = Math.round(255 * (1 - ink(r, g)));
    }
  });
  return { img: { width, height, data }, rows, rowH };
}

/** Lee los importes a dos tamaños. `readings` va de la lectura más fiable a la menos. */
export async function ocrTableAmounts(engine: OcrEngine, table: RGBA): Promise<TableAmounts[]> {
  const s = sheet(table);
  if (!s) return [];
  const readings: TableAmounts[] = [];
  for (const scale of SCALES) {
    const words = await engine.recognize(encodePng(resizeToWidth(s.img, s.img.width * scale)), 'block');
    const out: TableAmounts = {};
    s.rows.forEach((name, i) => {
      const line = words
        .filter((w) => Math.floor((w.y0 + w.y1) / 2 / scale / s.rowH) === i)
        .sort((a, b) => a.x0 - b.x0)
        .map((w) => w.text)
        .join(' ');
      const amount = parseAmount(line);
      if (amount !== undefined) out[name] = amount;
    });
    readings.push(out);
  }
  return readings;
}
