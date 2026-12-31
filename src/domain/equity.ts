import type { Card, Rank, Suit } from './types';

const RANKS: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const SUITS: Suit[] = ['s', 'h', 'd', 'c'];

const highest = (m: number) => (m ? 1 << (31 - Math.clz32(m)) : 0);

function popcount(m: number): number {
  let n = 0;
  for (let x = m; x; x &= x - 1) n++;
  return n;
}

/** Los `n` bits más altos de la máscara. */
function top(m: number, n: number): number {
  let out = 0;
  for (let i = 0, rest = m; i < n && rest; i++) {
    const h = highest(rest);
    out |= h;
    rest ^= h;
  }
  return out;
}

// Bit de la carta más alta de la escalera (el as también vale por debajo del 2), o 0.
function straight(m: number): number {
  const x = (m << 1) | (m >> 12);
  return highest(x & (x << 1) & (x << 2) & (x << 3) & (x << 4));
}

const score = (category: number, a: number, b = 0) => category * 2 ** 27 + a * 2 ** 13 + b;

/** Valor de la mejor mano de 5 entre todas las cartas, dadas como una máscara de rangos por palo. */
function evaluate(s: number, h: number, d: number, c: number): number {
  const any = s | h | d | c;
  for (const suit of [s, h, d, c]) {
    if (popcount(suit) < 5) continue;
    // Con 7 cartas, un color deja fuera el póker y el full.
    const sf = straight(suit);
    return sf ? score(8, sf) : score(5, top(suit, 5));
  }
  const quads = s & h & d & c;
  if (quads) return score(7, quads, highest(any & ~quads));
  const pairs = (s & h) | (s & d) | (s & c) | (h & d) | (h & c) | (d & c);
  const trips = highest((s & h & d) | (s & h & c) | (s & d & c) | (h & d & c));
  if (trips && pairs & ~trips) return score(6, trips, highest(pairs & ~trips));
  const st = straight(any);
  if (st) return score(4, st);
  if (trips) return score(3, trips, top(any & ~trips, 2));
  if (pairs) {
    const two = top(pairs, 2);
    return two & (two - 1) ? score(2, two, highest(any & ~two)) : score(1, two, top(any & ~two, 3));
  }
  return score(0, top(any, 5));
}

const index = (c: Card) => SUITS.indexOf(c.suit) * 13 + RANKS.indexOf(c.rank);

/**
 * Equity del héroe contra las cartas conocidas de sus rivales, recorriendo todas las cartas que
 * pueden faltar en el tablero. Un empate cuenta como la parte del bote que le toca.
 * null si falta o se repite alguna carta (señal de que alguna se leyó mal).
 */
export function exactEquity(hero: Card[], villains: Card[][], board: Card[]): number | null {
  const known = [...hero, ...villains.flat(), ...board].map(index);
  if (hero.length !== 2 || !villains.length || villains.some((v) => v.length !== 2) || board.length > 5) return null;
  if (new Set(known).size !== known.length) return null;
  const deck = Array.from({ length: 52 }, (_, i) => i).filter((i) => !known.includes(i));
  const players = [hero, ...villains].map((cards) => {
    const m = [0, 0, 0, 0];
    for (const c of [...cards, ...board].map(index)) m[Math.floor(c / 13)] |= 1 << c % 13;
    return m;
  });
  const extra = [0, 0, 0, 0];
  let boards = 0;
  let won = 0;
  const run = (from: number, missing: number) => {
    if (missing === 0) {
      boards++;
      let mine = 0;
      let ties = 1;
      for (let p = 0; p < players.length; p++) {
        const m = players[p];
        const v = evaluate(m[0] | extra[0], m[1] | extra[1], m[2] | extra[2], m[3] | extra[3]);
        if (p === 0) mine = v;
        else if (v > mine) return;
        else if (v === mine) ties++;
      }
      won += 1 / ties;
      return;
    }
    for (let i = from; i <= deck.length - missing; i++) {
      const suit = Math.floor(deck[i] / 13);
      const bit = 1 << deck[i] % 13;
      extra[suit] |= bit;
      run(i + 1, missing - 1);
      extra[suit] ^= bit;
    }
  };
  run(0, 5 - board.length);
  return won / boards;
}
