import { scoreHands } from './dayRating';
import { fmtTime, parseDecimal } from './format';
import { NOTES_HEADER } from './playerNotes';
import { BAD_BEAT_TAG, BAD_PLAY_TAG, COOLER_TAG, FLIP_TAG, playingDay, STUDY_TAG, WELL_PLAYED_TAG } from './stats';
import type { Hand, Settings } from './types';

/** Encabezado del bloque de etiquetas que se le pide a la IA; le sigue el día (AAAA-MM-DD). */
export const TAGS_HEADER = 'ETIQUETAS DE MANOS';

/** Las que decide la IA. «estudiar» no está: esa marca es mía y la IA solo puede añadirla. */
const JUDGED_TAGS = [COOLER_TAG, FLIP_TAG, BAD_BEAT_TAG, WELL_PLAYED_TAG, BAD_PLAY_TAG];
const ALLOWED = new Set([...JUDGED_TAGS, STUDY_TAG]);

export interface ParsedTags { num: number; time?: string; score?: number; tags: string[]; unknown: string[] }

/**
 * Saca las etiquetas de la respuesta de la IA, entera o solo el bloque (o varios seguidos):
 *   ETIQUETAS DE MANOS 2026-12-18
 *   #120 21:15 | 10 | cooler, bien jugada
 *   #121 21:20 | 7,5 | ninguna
 * La puntuación puede faltar (respuestas de antes de pedirla).
 */
export function parseHandTags(text: string): { found: boolean; rows: ParsedTags[] } {
  let found = false;
  let inside = false;
  const rows = new Map<number, ParsedTags>();
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.includes('|')) {
      const upper = raw.toUpperCase();
      if (upper.includes(TAGS_HEADER)) found = inside = true;
      else if (upper.includes(NOTES_HEADER)) inside = false;
      continue;
    }
    const m = inside && /^\s*(?:[-*•]\s+)?#(\d+)(?:\s+(\d{1,2}:\d{2}))?\s*\|\s*(.+?)\s*$/.exec(raw);
    if (!m) continue;
    const scored = /^(\d+(?:[.,]\d+)?)(?:\s*\/\s*10)?\s*\|\s*(.+)$/.exec(m[3]);
    const score = scored ? parseDecimal(scored[1]) ?? undefined : undefined;
    const words = (scored?.[2] ?? m[3]).split(',').map((t) => t.trim().toLowerCase().replace(/\.$/, '')).filter((t) => t && t !== 'ninguna');
    const num = Number(m[1]);
    rows.set(num, {
      num, time: m[2]?.padStart(5, '0'), ...(score === undefined ? {} : { score }),
      tags: [...new Set(words.filter((t) => ALLOWED.has(t)))],
      unknown: words.filter((t) => !ALLOWED.has(t)),
    });
  }
  return { found, rows: [...rows.values()] };
}

export interface TagChange { hand: Hand; tags: string[]; score?: number }
/** Calificación que le queda a un día por sus manos puntuadas (`scored` de las `total` guardadas). */
export interface DayScore { id: string; rating: number; scored: number; total: number }
export interface TagPlan { changes: TagChange[]; same: number; problems: string[]; ratings: DayScore[] }

/** Qué cambiaría en las manos guardadas. Ante la duda (no existe, no cuadra la hora, línea contradictoria) la mano no se toca. */
export function planHandTags(rows: ParsedTags[], hands: Hand[], settings: Pick<Settings, 'dayCutoffHour' | 'stakes'>): TagPlan {
  const cutoffHour = settings.dayCutoffHour;
  const byNum = new Map(hands.map((h) => [h.num, h]));
  const plan: TagPlan = { changes: [], same: 0, problems: [], ratings: [] };
  const scores = new Map(hands.map((h) => [h.id, h.score]));
  const days = new Set<string>();
  for (const r of rows) {
    const hand = byNum.get(r.num);
    if (!hand) plan.problems.push(`No tengo la mano #${r.num}.`);
    else if (r.time && r.time !== fmtTime(hand.playedAt)) plan.problems.push(`La hora de la mano #${r.num} no cuadra (${r.time}; la guardada es de las ${fmtTime(hand.playedAt)}).`);
    else if (r.unknown.length) plan.problems.push(`En la mano #${r.num} no conozco la etiqueta «${r.unknown.join(', ')}».`);
    else if (r.tags.includes(WELL_PLAYED_TAG) && r.tags.includes(BAD_PLAY_TAG)) plan.problems.push(`La mano #${r.num} viene como bien y mal jugada a la vez.`);
    else if (r.score !== undefined && (r.score < 1 || r.score > 10)) plan.problems.push(`La puntuación de la mano #${r.num} no va del 1 al 10.`);
    else {
      if (r.score !== undefined) {
        scores.set(hand.id, r.score);
        days.add(playingDay(hand.playedAt, cutoffHour));
      }
      const kept = hand.tags.filter((t) => !JUDGED_TAGS.includes(t));
      const tags = [...new Set([...kept, ...r.tags])];
      const sameScore = r.score === undefined || r.score === hand.score;
      if (sameScore && tags.length === hand.tags.length && tags.every((t) => hand.tags.includes(t))) plan.same++;
      else plan.changes.push({ hand, tags, score: r.score });
    }
  }
  // Cuentan también las manos puntuadas antes: así, al pegar una tanda tras otra, la nota acaba siendo la de todo el día.
  for (const day of days) {
    const ofDay = hands.filter((h) => playingDay(h.playedAt, cutoffHour) === day).map((h): Hand => ({ ...h, score: scores.get(h.id) }));
    const rating = scoreHands(ofDay, settings.stakes);
    if (rating !== null) plan.ratings.push({ id: day, rating, scored: ofDay.filter((h) => h.score !== undefined).length, total: ofDay.length });
  }
  return plan;
}

/** Pide la puntuación y las etiquetas de las manos en un bloque que la app sabe leer (`parseHandTags`). `examples`: manos de la tanda, para enseñar el formato. */
export function handTagsRequest(day: string, examples: Hand[]): string[] {
  const line = (h: Hand, tags: string) => `#${h.num} ${fmtTime(h.playedAt)} | ${tags}`;
  return [
    'Etiquetas de las manos: decide tú qué etiquetas lleva cada mano que analizaste y pásamelas para guardarlas en mi app. Las que ya traiga la lista son provisionales: corrígelas si no tocan.',
    `- ${COOLER_TAG}: choque de manos muy fuertes en el que perder era casi inevitable.`,
    `- ${FLIP_TAG}: all-in parejo, sin nadie muy por detrás (por ejemplo, AK contra QQ).`,
    `- ${BAD_BEAT_TAG}: el rival metió el dinero muy por detrás, con una mano que no debía, y la suerte lo salvó.`,
    `- ${WELL_PLAYED_TAG}: la volvería a jugar igual, sin errores que corregir, gane o pierda.`,
    `- ${BAD_PLAY_TAG}: tuve un error claro en una decisión importante.`,
    `- ${STUDY_TAG}: merece que la repase a fondo.`,
    `Una mano puede llevar varias, separadas por comas, o "ninguna"; nunca ${WELL_PLAYED_TAG} y ${BAD_PLAY_TAG} a la vez. Usa solo esas etiquetas y que no contradigan tu puntuación.`,
    'Escríbelas en este bloque de código, una línea por cada mano analizada, con su número y su hora tal como salen en la lista, su puntuación del 1 al 10 (la misma de la tabla) y sus etiquetas. La app calcula con ellas la calificación del día:',
    '```',
    `${TAGS_HEADER} ${day}`,
    ...examples.slice(0, 2).map((h, i) => line(h, i ? '7 | ninguna' : `10 | ${COOLER_TAG}, ${WELL_PLAYED_TAG}`)),
    '```',
  ];
}
