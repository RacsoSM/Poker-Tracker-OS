import type { OcrWord } from '../ocr/types';
import { AMOUNT, CURRENCY, isNegativeSign, parseAmount, SIGN } from './money';
import { readingOrder } from './words';

export type SummaryField = 'resultCny' | 'hands' | 'durationSec';
export interface SummaryDraft { resultCny: number | null; hands: number | null; durationSec: number | null; uncertain: SummaryField[] }

const RESULT = new RegExp(`(${SIGN})?\\s*${CURRENCY}\\s*(${AMOUNT})`, 'i');
// "18 hands" en inglés, "29 manos" en español.
const HANDS = /(\d[\d.,]*)\s*(?:hands|manos)/i;
// Unos minutos o segundos de 60 o más son una cifra mal leída.
const DURATION = /(\d{1,3}):([0-5]\d):([0-5]\d)/;
const MIN_CONF = 60;

export function emptySummaryDraft(): SummaryDraft {
  return { resultCny: null, hands: null, durationSec: null, uncertain: ['resultCny', 'hands', 'durationSec'] };
}

function lowConf(words: OcrWord[], token: string): boolean {
  return words.some((w) => w.text.includes(token) && w.conf < MIN_CONF);
}

export function parseSummary(words: OcrWord[]): SummaryDraft {
  const ordered = readingOrder(words);
  const text = ordered.map((w) => w.text).join(' ');
  const uncertain: SummaryField[] = [];

  let resultCny: number | null = null;
  const r = RESULT.exec(text);
  const rv = r ? parseAmount(r[2]) : null;
  if (r && rv !== null) {
    resultCny = isNegativeSign(r[1]) ? -rv : rv;
    if (lowConf(ordered, r[2])) uncertain.push('resultCny');
  } else uncertain.push('resultCny');

  let hands: number | null = null;
  const h = HANDS.exec(text);
  const hv = h ? parseAmount(h[1]) : null;
  if (h && hv !== null) {
    hands = hv;
    if (lowConf(ordered, h[1])) uncertain.push('hands');
  } else uncertain.push('hands');

  let durationSec: number | null = null;
  const d = DURATION.exec(text);
  if (d) {
    durationSec = Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]);
    if (lowConf(ordered, d[0])) uncertain.push('durationSec');
  } else uncertain.push('durationSec');

  return { resultCny, hands, durationSec, uncertain };
}
