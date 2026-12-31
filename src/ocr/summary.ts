import { encodePng, resizeToWidth, type RGBA } from '../image/rgba';
import { parseSummary, type SummaryDraft, type SummaryField } from '../parsers/summary';
import type { OcrEngine } from './engine';
import type { OcrWord } from './types';

// Anchos medidos con las capturas reales. Los recortes del escritorio rondan los 260 píxeles de
// ancho: leídos tal cual, el OCR confunde el 5 con el 6 o el 2 con el 0 y encima da por buena la
// lectura. Los del móvil pasan de 1000 y a ese tamaño a veces se salta el importe.
const FULL_WIDTH = 700;
const LINE_WIDTHS = [1000, 1300];
const AMOUNT_WIDTHS = [500, 900];

/**
 * Franja horizontal de la captura en negro sobre blanco, con el contraste estirado (las pérdidas
 * salen en gris sobre fondo oscuro) y un margen, para que no se pierda una cifra pegada al borde.
 */
export function textStrip(img: RGBA, top: number, bottom: number, margin: number): RGBA | null {
  const y0 = Math.max(0, Math.round(top));
  const h = Math.min(img.height, Math.round(bottom)) - y0;
  if (h < 1) return null;
  const pad = Math.max(1, Math.round(margin));
  const n = img.width * h;
  const light = new Uint8Array(n);
  const counts = new Array<number>(256).fill(0);
  for (let i = 0; i < n; i++) {
    const o = (y0 * img.width + i) * 4;
    light[i] = Math.max(img.data[o], img.data[o + 1], img.data[o + 2]);
    counts[light[i]]++;
  }
  // El fondo es el tono de la mitad de los píxeles; la tinta, el del 0.5 % más claro.
  let background = 0;
  for (let seen = counts[0]; seen < n / 2; seen += counts[background]) background++;
  let ink = 255;
  for (let seen = counts[255]; seen < n * 0.005; seen += counts[ink]) ink--;
  const width = img.width + 2 * pad;
  const height = h + 2 * pad;
  const data = new Uint8Array(width * height * 4).fill(255);
  for (let i = 0; i < n; i++) {
    const t = Math.max(0, Math.min(1, (light[i] - background) / Math.max(1, ink - background)));
    const o = ((Math.floor(i / img.width) + pad) * width + (i % img.width) + pad) * 4;
    data[o] = data[o + 1] = data[o + 2] = Math.round(255 * (1 - t));
  }
  return { width, height, data };
}

/** El valor en el que coinciden al menos dos lecturas; si no lo hay, el primero leído, en duda. */
export function agreed(values: (number | null)[]): { value: number | null; sure: boolean } {
  const read = values.filter((v) => v !== null);
  const twice = read.find((v, i) => read.indexOf(v) !== i);
  return twice !== undefined ? { value: twice, sure: true } : { value: read[0] ?? null, sure: false };
}

/**
 * Lee un resumen de "My stats" varias veces, a distintos tamaños, y se queda con lo que coincide.
 * `full` es la lectura de la captura sin ampliar, por si no se encuentran las líneas.
 */
export async function ocrSummary(engine: OcrEngine, img: RGBA, full: OcrWord[]): Promise<SummaryDraft> {
  const scale = img.width / FULL_WIDTH;
  const scaled = await engine.recognize(encodePng(resizeToWidth(img, FULL_WIDTH)), 'block');
  const first = parseSummary(scaled);
  const title = scaled.find((w) => /stats|estad/i.test(w.text));
  const line = scaled.find((w) => /^(hands|manos)/i.test(w.text)) ?? scaled.find((w) => /^dura/i.test(w.text));
  const read = async (top: number, bottom: number, margin: number, widths: number[]): Promise<SummaryDraft[]> => {
    const strip = textStrip(img, top, bottom, margin);
    if (!strip) return [];
    const out: SummaryDraft[] = [];
    for (const width of widths) out.push(parseSummary(await engine.recognize(encodePng(resizeToWidth(strip, width)), 'block')));
    return out;
  };

  const original = parseSummary(full);
  let lines: SummaryDraft[] = [];
  let amounts: SummaryDraft[] = [];
  if (line) {
    const top = line.y0 * scale;
    const bottom = line.y1 * scale;
    const h = bottom - top;
    lines = await read(top - h * 0.6, bottom + h * 0.6, h, LINE_WIDTHS);
    if (title) amounts = await read(title.y1 * scale + h * 0.9, top - h * 0.4, h, AMOUNT_WIDTHS);
  }
  const result = agreed([...amounts, first, original].map((d) => d.resultCny));
  const hands = agreed([first, ...lines, ...(lines.length ? [] : [original])].map((d) => d.hands));
  const duration = agreed([first, ...lines, ...(lines.length ? [] : [original])].map((d) => d.durationSec));
  const uncertain: SummaryField[] = [];
  if (!result.sure) uncertain.push('resultCny');
  if (!hands.sure) uncertain.push('hands');
  if (!duration.sure) uncertain.push('durationSec');
  return { resultCny: result.value, hands: hands.value, durationSec: duration.value, uncertain };
}
