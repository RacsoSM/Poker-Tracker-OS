import type { OcrWord } from '../ocr/types';
import { isNegativeSign, parseAmount } from './money';

// Con el botón "BB" de WPT activado, la captura escribe todos los importes en ciegas grandes
// ("+15.50 BB", "3.50 BB") en vez de en yuanes ("+¥ 31.00").
const NUMBER = /^([+\-–—−])?(\d[\d.,]*)$/;
const NUMBER_BB = /^([+\-–—−])?(\d[\d.,]*?)(?:BB|B8|8B)$/i;
const UNIT = /^(?:BB|B8|8B|88)$/i;
const MIN_AMOUNTS = 4;

interface BbAmount { first: number; last: number; sign: string; value: number }

// El "BB" que cuenta va pegado a la derecha de su número, en la misma línea. El de la ciega
// grande ("BB" sobre "1 BB") y el del puesto, bajo el avatar, no tienen número a la izquierda.
function bbAmounts(words: OcrWord[]): BbAmount[] {
  const out: BbAmount[] = [];
  words.forEach((w, i) => {
    const joined = NUMBER_BB.exec(w.text);
    const alone = NUMBER.exec(w.text);
    if (joined) {
      const value = parseAmount(joined[2]);
      if (value !== null) out.push({ first: i, last: i, sign: joined[1] ?? '', value });
      return;
    }
    if (!alone) return;
    const h = w.y1 - w.y0;
    const unit = words.findIndex(
      (u) => UNIT.test(u.text) && Math.abs(u.y0 + u.y1 - w.y0 - w.y1) / 2 <= h * 0.6 && u.x0 >= w.x1 - h * 0.3 && u.x0 - w.x1 <= h,
    );
    const value = parseAmount(alone[2]);
    if (unit >= 0 && value !== null) out.push({ first: i, last: unit, sign: alone[1] ?? '', value });
  });
  return out;
}

/** Si la captura tiene los importes en ciegas grandes: se ven varios "N BB" y casi ningún "¥". */
export function isBbCapture(full: OcrWord[]): boolean {
  const yuan = full.filter((w) => /¥/.test(w.text)).length;
  const bb = bbAmounts(full).length;
  return bb >= MIN_AMOUNTS && bb > yuan * 2;
}

/** Reescribe cada "N BB" como "¥N×bb", para que el resto del lector trabaje siempre en yuanes. */
export function bbWordsToCny(words: OcrWord[], bb: number): OcrWord[] {
  const amounts = bbAmounts(words);
  const byFirst = new Map(amounts.map((a) => [a.first, a]));
  const units = new Set(amounts.filter((a) => a.last !== a.first).map((a) => a.last));
  return words.flatMap((w, i) => {
    if (units.has(i)) return [];
    const a = byFirst.get(i);
    if (!a) return [w];
    const sign = a.sign ? (isNegativeSign(a.sign) ? '-' : '+') : '';
    return [{ ...w, text: `${sign}¥${(a.value * bb).toFixed(2)}`, x1: Math.max(w.x1, words[a.last].x1) }];
  });
}
