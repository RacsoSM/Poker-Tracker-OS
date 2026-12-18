import { RANKS } from './cards';
import { round2 } from './format';
import type { Hand } from './types';

/** Mano inicial sin palos: "AA", "AKs" (mismo palo) o "AKo" (distinto palo). La carta alta va primero. */
export type StartingHand = string;

const rankIndex = (r: string) => RANKS.indexOf(r as (typeof RANKS)[number]);

export function startingHandOf(h: Pick<Hand, 'heroCards'>): StartingHand {
  const [a, b] = h.heroCards;
  const [hi, lo] = rankIndex(a.rank) <= rankIndex(b.rank) ? [a, b] : [b, a];
  if (hi.rank === lo.rank) return hi.rank + lo.rank;
  return hi.rank + lo.rank + (hi.suit === lo.suit ? 's' : 'o');
}

/**
 * Las 169 manos en la cuadrícula clásica de 13×13: las parejas en la diagonal,
 * las del mismo palo arriba a la derecha y las de distinto palo abajo a la izquierda.
 */
export function startingHandGrid(): StartingHand[][] {
  return RANKS.map((r1, i) =>
    RANKS.map((r2, j) => (i === j ? r1 + r2 : i < j ? `${r1}${r2}s` : `${r2}${r1}o`)),
  );
}

export interface StartingHandStats {
  hand: StartingHand;
  /** Manos subidas con esta mano inicial. */
  count: number;
  /** Suma del resultado en ciegas grandes. */
  bb: number;
  /** Media por mano, en ciegas grandes. */
  bbPerHand: number;
  wins: number;
  losses: number;
}

/** Ganado o perdido en bb con cada mano inicial. Solo aparecen las manos iniciales que tienen alguna mano subida. */
export function statsByStartingHand(hands: Hand[], bbCny: number): Map<StartingHand, StartingHandStats> {
  const out = new Map<StartingHand, StartingHandStats>();
  for (const h of hands) {
    const key = startingHandOf(h);
    let s = out.get(key);
    if (!s) out.set(key, (s = { hand: key, count: 0, bb: 0, bbPerHand: 0, wins: 0, losses: 0 }));
    const bb = h.heroResultCny / bbCny;
    s.count += 1;
    s.bb += bb;
    if (bb > 0) s.wins += 1;
    else if (bb < 0) s.losses += 1;
  }
  for (const s of out.values()) {
    s.bb = round2(s.bb);
    s.bbPerHand = round2(s.bb / s.count);
  }
  return out;
}
