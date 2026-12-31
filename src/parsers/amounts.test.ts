import { describe, expect, it } from 'vitest';
import type { OcrWord } from '../ocr/types';
import { bbWordsToCny, isBbCapture } from './bbUnits';
import { parseMoneyText, restoreLostMinus } from './hand';

const word = (text: string, x0: number, y0: number): OcrWord => ({ text, conf: 90, x0, y0, x1: x0 + text.length * 14, y1: y0 + 24 });
const line = (t: string, x: number, y: number) => {
  let at = x;
  return t.split(' ').map((p) => {
    const w = word(p, at, y);
    at = w.x1 + 8;
    return w;
  });
};
// Como la mano #887: importes "N BB", el puesto "BB" y la ciega "BB" encima de "1 BB".
const BB_CAPTURE = [
  ...line('3.50 BB', 300, 0), ...line('14.50 BB', 600, 0), ...line('28.50 BB', 1100, 0),
  ...line('BB', 100, 100), ...line('1BB', 100, 130), ...line('Call', 860, 100), ...line('7 BB', 860, 130),
  ...line('+15.50 BB', 1100, 300), ...line('-13BB', 1100, 400), ...line('-0.50 BB', 1100, 500), ...line('0 BB', 1100, 600),
];
const texts = (ws: OcrWord[]) => ws.map((w) => w.text);

describe('capturas con los importes en BB', () => {
  it('las distingue de las que están en yuanes', () => {
    expect(isBbCapture(BB_CAPTURE)).toBe(true);
    expect(isBbCapture([...line('¥ 50.00', 0, 0), ...line('+¥ 209.53', 0, 100), ...line('BB', 0, 200), ...line('¥ 2.00', 0, 230)])).toBe(false);
  });
  it('pasa cada importe a yuanes con su signo y deja las etiquetas', () => {
    expect(texts(bbWordsToCny(BB_CAPTURE, 2))).toEqual([
      '¥7.00', '¥29.00', '¥57.00', 'BB', '¥2.00', 'Call', '¥14.00', '+¥31.00', '-¥26.00', '-¥1.00', '¥0.00',
    ]);
  });
});

describe('parseMoneyText', () => {
  it('no toma por importe un nombre con una Y seguida de cifras', () => {
    expect(parseMoneyText('abAY5b851 -¥2.00')).toBe(-2);
    expect(parseMoneyText('may0123 Call')).toBeNull();
    expect(parseMoneyText('RacsoSM UTG+1 2Y8 1s +¥258.95')).toBe(258.95); // mano #913
    expect(parseMoneyText('CNY 12')).toBe(12);
    expect(parseMoneyText('+Y 47.00')).toBe(47);
  });
});

describe('restoreLostMinus', () => {
  const fix = (...vs: (number | null)[]) => {
    const rows = vs.map((value) => ({ value, conf: 90 }));
    restoreLostMinus(rows);
    return rows.map((r) => r.value);
  };
  it('devuelve el "-" a la única fila que descuadra la suma', () => {
    expect(fix(223.1, 230.1, -4, -2, -1, 0)).toEqual([-223.1, 230.1, -4, -2, -1, 0]);
  });
  it('no toca nada si cuadra, si hay seguro o si falta una fila', () => {
    expect(fix(3.5, 3.5, -4, -2, -1)).toEqual([3.5, 3.5, -4, -2, -1]);
    expect(fix(232, -226, -4, -1)).toEqual([232, -226, -4, -1]);
    expect(fix(223.1, 230.1, null)).toEqual([223.1, 230.1, null]);
  });
});
