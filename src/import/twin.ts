import type { PtDb } from '../db/db';
import { ESTIMATED_TAG } from '../domain/stats';
import type { Hand, HandValues } from '../domain/types';
import type { HandDraft } from '../parsers/hand';

const MINUTE = 60_000;
// La captura de pantalla se hace durante la mano; la de WPT se descarga después, a veces al acabar la sesión.
const BEFORE = 10 * MINUTE;
const AFTER = 6 * 60 * MINUTE;

const key = (c: { rank: string | null; suit: string | null }) => `${c.rank}${c.suit}`;

/**
 * La mano ya guardada que es la misma que la de una captura a media mano: mis mismas cartas, desde el
 * mismo puesto, y un tablero que contiene el que se veía entonces. Las cartas que no se leyeron no cuentan.
 */
export async function findTwin(db: PtDb, d: HandDraft): Promise<Hand | undefined> {
  if (d.playedAt === null || d.heroCards.some((c) => !c.rank || !c.suit)) return undefined;
  const mine = d.heroCards.map(key);
  const seen = d.board.filter((c) => c.rank && c.suit).map(key);
  const near = await db.hands.where('playedAt').between(d.playedAt - BEFORE, d.playedAt + AFTER).toArray();
  return near.find((h) => {
    const board = h.board.map(key);
    return h.heroCards.every((c) => mine.includes(key(c)))
      && (!d.heroPosition || h.heroPosition === d.heroPosition)
      && board.length >= d.board.length
      && seen.every((c) => board.includes(c));
  });
}

/**
 * Las manos estimadas que son la misma que acaba de llegar de WPT, que trae la acción completa y el
 * resultado real. No cuentan las que ya tienen puntuación o nota: esas las reviso yo.
 */
export async function findEstimates(db: PtDb, v: HandValues): Promise<Hand[]> {
  const cards = v.heroCards.map(key);
  const board = v.board.map(key);
  const near = await db.hands.where('playedAt').between(v.playedAt - AFTER, v.playedAt + BEFORE).toArray();
  return near.filter((h) => h.tags.includes(ESTIMATED_TAG) && h.score === undefined && !h.note
    && h.heroPosition === v.heroPosition
    && h.heroCards.every((c) => cards.includes(key(c)))
    && h.board.every((c) => board.includes(key(c))));
}
