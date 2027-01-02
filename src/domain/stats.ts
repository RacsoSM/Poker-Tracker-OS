import { round2 } from './format';
import type { AllinData, Hand, SessionChunk } from './types';

const HOUR = 3_600_000;
const pad = (n: number) => String(n).padStart(2, '0');
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export function playingDay(t: number, cutoffHour: number): string {
  return dayKey(new Date(t - cutoffHour * HOUR));
}

export function allinEv(a: AllinData): number {
  return round2(a.heroEquity * a.potContested - a.heroInvested);
}

export function handLuck(h: Hand): number {
  return h.kind === 'allin' && h.allin ? round2(h.heroResultCny - allinEv(h.allin)) : 0;
}

export function wentToShowdown(h: Hand): boolean {
  return h.kind === 'allin' || h.showdown === true;
}

/** Etiqueta con la que el jugador marca a mano las manos que considera un cooler. */
export const COOLER_TAG = 'cooler';

export function isCooler(h: Hand): boolean {
  return h.tags.includes(COOLER_TAG);
}

/** Etiqueta para los flips: all-ins parejos (AK contra QQ) donde nadie iba muy atrás. */
export const FLIP_TAG = 'flip';

export function isFlip(h: Hand): boolean {
  return h.tags.includes(FLIP_TAG);
}

/** Etiqueta para las manos que se perdieron pero el jugador volvería a jugar igual: no es un cooler, es la jugada correcta. */
export const WELL_PLAYED_TAG = 'bien jugada';

export function isWellPlayed(h: Hand): boolean {
  return h.tags.includes(WELL_PLAYED_TAG);
}

/** Etiqueta para las manos que el jugador reconoce que jugó mal; lo contrario de "bien jugada". */
export const BAD_PLAY_TAG = 'mal jugada';

export function isBadPlay(h: Hand): boolean {
  return h.tags.includes(BAD_PLAY_TAG);
}

/** Etiqueta para las manos que el jugador quiere estudiar o analizar a fondo. */
export const STUDY_TAG = 'estudiar';

export function isStudy(h: Hand): boolean {
  return h.tags.includes(STUDY_TAG);
}

/**
 * Etiqueta que pone la app a las manos que guardó sola con algún dato que el lector de capturas no pudo confirmar.
 * Dice que la lectura puede estar mal, no que la mano sea interesante.
 */
export const REVIEW_TAG = 'revisar';

/**
 * Etiqueta que pone la app a las manos sacadas de una captura de pantalla a media mano: se supone que
 * hice fold justo después, y el resultado es lo que llevaba puesto hasta ahí.
 */
export const ESTIMATED_TAG = 'estimada';

/** Etiqueta para los bad beats: el rival llegó con una mano que no debía (pagar un 4bet con T9o) y la suerte lo salvó. */
export const BAD_BEAT_TAG = 'bad beat';

export function isBadBeat(h: Hand): boolean {
  return h.tags.includes(BAD_BEAT_TAG);
}

/** Hasta esta puntuación, una mano tuvo un error que cuenta: la app dice cuántas hubo y cuánto se perdió en ellas. */
export const LOW_SCORE = 7;

export interface Aggregate {
  chunks: number;
  hands: number;
  durationSec: number;
  resultCny: number;
  cnyPerHour: number | null;
  bbPer100: number | null;
  handsPerHour: number | null;
  allins: number;
  luckCny: number;
  showdownHands: number;
  /** Suma del resultado de las manos subidas que llegaron a showdown. */
  showdownCny: number;
  coolers: number;
  /** Suma del resultado de las manos marcadas como cooler. */
  coolerCny: number;
  wellPlayed: number;
  /** Suma del resultado de las manos marcadas como "bien jugada". */
  wellPlayedCny: number;
  flips: number;
  /** Suma del resultado de las manos marcadas como flip. */
  flipCny: number;
  badPlays: number;
  /** Suma del resultado de las manos marcadas como "mal jugada". */
  badPlayCny: number;
  badBeats: number;
  /** Suma del resultado de las manos marcadas como bad beat. */
  badBeatCny: number;
  /** Suma de las manos marcadas como cooler o flip, cada una una sola vez aunque tenga las dos marcas. */
  coolerOrFlipCny: number;
  /** Lo mismo, contando también los bad beats. */
  coolerFlipOrBadBeatCny: number;
  /** Manos con puntuación. */
  scored: number;
  /** Las puntuadas con `LOW_SCORE` o menos. */
  lowScored: number;
  /** Lo que se perdió en ellas (cero o negativo); lo ganado en otras no lo compensa. */
  lowScoredLossCny: number;
}

export interface DayStats extends Aggregate { day: string }

export function aggregate(chunks: SessionChunk[], hands: Hand[]): Aggregate {
  const resultCny = round2(sum(chunks.map((c) => c.resultCny)));
  const handCount = sum(chunks.map((c) => c.hands));
  const durationSec = sum(chunks.map((c) => c.durationSec));
  const resultBb = sum(chunks.map((c) => c.resultCny / c.stakes.bb));
  const hours = durationSec / 3600;
  const allinHands = hands.filter((h) => h.kind === 'allin' && h.allin);
  const showdownHands = hands.filter(wentToShowdown);
  const coolerHands = hands.filter(isCooler);
  const wellPlayedHands = hands.filter(isWellPlayed);
  const flipHands = hands.filter(isFlip);
  const badBeatHands = hands.filter(isBadBeat);
  const badPlayHands = hands.filter(isBadPlay);
  const lowScoredHands = hands.filter((h) => h.score !== undefined && h.score <= LOW_SCORE);
  return {
    chunks: chunks.length,
    hands: handCount,
    durationSec,
    resultCny,
    cnyPerHour: hours > 0 ? round2(resultCny / hours) : null,
    bbPer100: handCount > 0 ? round2((resultBb / handCount) * 100) : null,
    handsPerHour: hours > 0 ? round2(handCount / hours) : null,
    allins: allinHands.length,
    luckCny: round2(sum(allinHands.map(handLuck))),
    showdownHands: showdownHands.length,
    showdownCny: round2(sum(showdownHands.map((h) => h.heroResultCny))),
    coolers: coolerHands.length,
    coolerCny: round2(sum(coolerHands.map((h) => h.heroResultCny))),
    wellPlayed: wellPlayedHands.length,
    wellPlayedCny: round2(sum(wellPlayedHands.map((h) => h.heroResultCny))),
    flips: flipHands.length,
    flipCny: round2(sum(flipHands.map((h) => h.heroResultCny))),
    badPlays: badPlayHands.length,
    badPlayCny: round2(sum(badPlayHands.map((h) => h.heroResultCny))),
    badBeats: badBeatHands.length,
    badBeatCny: round2(sum(badBeatHands.map((h) => h.heroResultCny))),
    coolerOrFlipCny: round2(sum(hands.filter((h) => isCooler(h) || isFlip(h)).map((h) => h.heroResultCny))),
    coolerFlipOrBadBeatCny: round2(sum(hands.filter((h) => isCooler(h) || isFlip(h) || isBadBeat(h)).map((h) => h.heroResultCny))),
    scored: hands.filter((h) => h.score !== undefined).length,
    lowScored: lowScoredHands.length,
    lowScoredLossCny: round2(sum(lowScoredHands.map((h) => Math.min(0, h.heroResultCny)))),
  };
}

export function groupByDay(chunks: SessionChunk[], hands: Hand[], cutoffHour: number): DayStats[] {
  const groups = new Map<string, { chunks: SessionChunk[]; hands: Hand[] }>();
  const get = (day: string) => {
    let g = groups.get(day);
    if (!g) groups.set(day, (g = { chunks: [], hands: [] }));
    return g;
  };
  for (const c of chunks) get(playingDay(c.startedAt, cutoffHour)).chunks.push(c);
  for (const h of hands) get(playingDay(h.playedAt, cutoffHour)).hands.push(h);
  return [...groups.entries()]
    .map(([day, g]) => ({ day, ...aggregate(g.chunks, g.hands) }))
    .sort((a, b) => b.day.localeCompare(a.day));
}

export type Period = { kind: 'today' | 'week' | 'month' | 'year' | 'all' } | { kind: 'range'; from: string; to: string };

export function periodRange(p: Period, today: string): { from: string; to: string } | null {
  if (p.kind === 'all') return null;
  if (p.kind === 'range') return { from: p.from, to: p.to };
  if (p.kind === 'today') return { from: today, to: today };
  const d = parseDay(today);
  if (p.kind === 'week') {
    const dow = (d.getDay() + 6) % 7;
    return { from: dayKey(addDays(d, -dow)), to: dayKey(addDays(d, 6 - dow)) };
  }
  if (p.kind === 'month') {
    return { from: dayKey(new Date(d.getFullYear(), d.getMonth(), 1)), to: dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
  }
  return { from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-12-31` };
}

export function inRange(day: string, range: { from: string; to: string } | null): boolean {
  return !range || (day >= range.from && day <= range.to);
}

export interface WeekProgress {
  /** Los siete días, de lunes a domingo, con lo jugado en cada uno. */
  days: { day: string; durationSec: number }[];
  durationSec: number;
  hands: number;
}

/** Lo jugado según las sesiones de "My stats" en la semana (de lunes a domingo) en la que cae `today`. */
export function weekProgress(chunks: SessionChunk[], today: string, cutoffHour: number): WeekProgress {
  const range = periodRange({ kind: 'week' }, today)!;
  const days = Array.from({ length: 7 }, (_, i) => ({ day: dayKey(addDays(parseDay(range.from), i)), durationSec: 0 }));
  let hands = 0;
  for (const c of chunks) {
    const d = days.find((x) => x.day === playingDay(c.startedAt, cutoffHour));
    if (!d) continue;
    d.durationSec += c.durationSec;
    hands += c.hands;
  }
  return { days, durationSec: sum(days.map((d) => d.durationSec)), hands };
}

// cum: lo ganado (línea verde). sd: lo ganado en manos con showdown (azul). nsd: el resto, sin showdown (roja).
// ev: lo ganado quitando la suerte de los all-ins (naranja).
export function cumulativeResult(days: DayStats[]): { day: string; cum: number; sd: number; nsd: number; ev: number }[] {
  let cum = 0;
  let sd = 0;
  let luck = 0;
  return [...days]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((d) => {
      cum = round2(cum + d.resultCny);
      sd = round2(sd + d.showdownCny);
      luck = round2(luck + d.luckCny);
      return { day: d.day, cum, sd, nsd: round2(cum - sd), ev: round2(cum - luck) };
    });
}

export function allinSeries(hands: Hand[]): { n: number; real: number; ev: number }[] {
  const out = [{ n: 0, real: 0, ev: 0 }];
  let real = 0;
  let ev = 0;
  const allins = hands.filter((h) => h.kind === 'allin' && h.allin).sort((a, b) => a.playedAt - b.playedAt);
  allins.forEach((h, i) => {
    real = round2(real + h.heroResultCny);
    ev = round2(ev + allinEv(h.allin!));
    out.push({ n: i + 1, real, ev });
  });
  return out;
}
