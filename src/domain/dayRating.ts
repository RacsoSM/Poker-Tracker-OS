import { round2 } from './format';
import { playingDay } from './stats';
import type { DayRating, Hand, Settings, Stakes } from './types';

/**
 * Bote que disputé en una mano, en yuanes: lo que pesa en la calificación del día.
 * El de los all-ins está guardado. El de las demás sale de lo que gané o perdí, porque lo normal es
 * que el rival pusiera lo mismo que yo. Nunca baja de las ciegas, que están en juego en todas las manos.
 * Se queda corto cuando pago junto a varios rivales y pierdo, y en los botes repartidos sin all-in.
 */
export function handPot(h: Hand, stakes: Stakes): number {
  const blinds = stakes.sb + stakes.bb + stakes.straddle;
  const pot = h.kind === 'allin' && h.allin ? h.allin.potContested : 2 * Math.abs(h.heroResultCny);
  return round2(Math.max(blinds, pot));
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Calificación que sale de las manos puntuadas: su media, cada una con el peso de su bote. null si no hay ninguna. */
export function scoreHands(hands: Hand[], stakes: Stakes): number | null {
  let weight = 0;
  let points = 0;
  for (const h of hands) {
    if (h.score === undefined) continue;
    const pot = handPot(h, stakes);
    weight += pot;
    points += pot * h.score;
  }
  return weight > 0 ? round1(points / weight) : null;
}

/** `manual`: la escribí yo. `fromHands`: la que sale de las manos, aunque mande la mía. */
export interface ResolvedRating { rating: number | null; manual: boolean; fromHands: number | null }

// Antes la calificación pegada se guardaba como la media simple de las manos, igual que las escritas
// a mano. Una guardada que coincide con esa media salió de las manos, y ahora se calcula con los botes.
function isOldMean(saved: DayRating, hands: Hand[]): boolean {
  const scores = hands.flatMap((h) => h.score ?? []);
  if (saved.manual || !scores.length) return false;
  return Math.abs(saved.rating - scores.reduce((a, b) => a + b, 0) / scores.length) <= 0.05 + 1e-9;
}

/** Calificación de un día: la que escribí a mano o, si no hay, la de sus manos (`hands`, solo las de ese día). */
export function resolveRating(saved: DayRating | undefined, hands: Hand[], stakes: Stakes): ResolvedRating {
  const fromHands = scoreHands(hands, stakes);
  if (saved && !isOldMean(saved, hands)) return { rating: saved.rating, manual: true, fromHands };
  return { rating: fromHands, manual: false, fromHands };
}

/** Calificación de cada día (AAAA-MM-DD) que la tiene. */
export function ratingsByDay(saved: DayRating[], hands: Hand[], settings: Pick<Settings, 'dayCutoffHour' | 'stakes'>): Map<string, number> {
  const byDay = new Map<string, Hand[]>(saved.map((r) => [r.id, []]));
  for (const h of hands) {
    const day = playingDay(h.playedAt, settings.dayCutoffHour);
    const ofDay = byDay.get(day);
    if (ofDay) ofDay.push(h);
    else byDay.set(day, [h]);
  }
  const savedById = new Map(saved.map((r) => [r.id, r]));
  const out = new Map<string, number>();
  for (const [day, ofDay] of byDay) {
    const { rating } = resolveRating(savedById.get(day), ofDay, settings.stakes);
    if (rating !== null) out.set(day, rating);
  }
  return out;
}
