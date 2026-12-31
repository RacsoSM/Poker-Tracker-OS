import { describe, expect, it } from 'vitest';
import type { RGBA } from '../image/rgba';
import { resizeToWidth } from '../image/rgba';
import type { OcrEngine } from './engine';
import { agreed, ocrSummary, textStrip } from './summary';
import type { OcrWord } from './types';

const flat = (width: number, height: number, v: number): RGBA => ({ width, height, data: new Uint8Array(width * height * 4).fill(v) });
const w = (text: string, y0: number, x0: number): OcrWord => ({ text, conf: 96, x0, y0, x1: x0 + 60, y1: y0 + 20 });
const page = (amount: string, hands: string, time: string): OcrWord[] => [
  w('My', 40, 20), w('stats', 40, 90), w(amount, 200, 200), w('Total:', 400, 20), w(hands, 400, 100), w('hands,', 400, 170), w('Game', 400, 240), w('Duration:', 400, 310), w(time, 400, 400),
];
/** Devuelve una lectura por llamada, en orden. */
const scripted = (reads: OcrWord[][]): OcrEngine => ({ recognize: async () => reads.shift() ?? [], terminate: async () => {} });

describe('ocrSummary', () => {
  it('corrige con las lecturas ampliadas lo que la captura sin ampliar leyó mal', async () => {
    const good = page('+CN¥359.95', '257', '00:42:47');
    const d = await ocrSummary(scripted([good, good, good, good, good]), flat(260, 200, 20), page('+CN¥359.95', '267', '00:42:47'));
    expect(d).toEqual({ resultCny: 359.95, hands: 257, durationSec: 2567, uncertain: [] });
  });
  it('gana lo que coincide en dos lecturas', async () => {
    const d = await ocrSummary(scripted([page('+CN¥3557', '404', '00:54:56'), page('', '404', '00:54:55'), page('', '409', '00:54:55'), page('+CN¥35.57', '', ''), page('+CN¥35.57', '', '')]), flat(260, 200, 20), page('+CN¥35.57', '404', '00:55:06'));
    expect(d).toEqual({ resultCny: 35.57, hands: 404, durationSec: 3295, uncertain: [] });
  });
  it('deja en duda lo que no coincide en ninguna', async () => {
    const d = await ocrSummary(scripted([page('+CN¥8', '1', '00:00:10'), page('', '2', '00:00:11'), page('', '3', '00:00:12'), [], []]), flat(260, 200, 20), page('+CN¥8', '4', '00:00:13'));
    expect(d.resultCny).toBe(8);
    expect(d.uncertain).toEqual(['hands', 'durationSec']);
  });
  it('sin encontrar las líneas usa la captura sin ampliar', async () => {
    const d = await ocrSummary(scripted([[]]), flat(260, 200, 20), page('+CN¥8', '4', '00:00:13'));
    expect(d).toMatchObject({ resultCny: 8, hands: 4, durationSec: 13, uncertain: ['resultCny', 'hands', 'durationSec'] });
  });
});

describe('agreed', () => {
  it('ignora lo que no se leyó', () => {
    expect(agreed([null, 5, null, 5])).toEqual({ value: 5, sure: true });
    expect(agreed([null, 5])).toEqual({ value: 5, sure: false });
    expect(agreed([null])).toEqual({ value: null, sure: false });
  });
});

describe('imagen', () => {
  it('textStrip pone el texto gris en negro sobre blanco y añade margen', () => {
    const img = flat(10, 10, 30);
    for (let c = 0; c < 3; c++) img.data[(5 * 10 + 5) * 4 + c] = 90;
    const s = textStrip(img, 3, 8, 2)!;
    expect([s.width, s.height]).toEqual([14, 9]);
    expect(s.data[((5 - 3 + 2) * 14 + 5 + 2) * 4]).toBe(0);
    expect(s.data[(2 * 14 + 2) * 4]).toBe(255);
    expect(textStrip(img, 12, 20, 2)).toBeNull();
  });
  it('resizeToWidth mantiene la proporción y un color liso', () => {
    for (const width of [35, 4]) {
      const r = resizeToWidth(flat(10, 6, 120), width);
      expect([r.width, r.height]).toEqual([width, Math.round(0.6 * width)]);
      expect([...r.data].filter((_, i) => i % 4 !== 3).every((v) => v === 120)).toBe(true);
    }
  });
});
