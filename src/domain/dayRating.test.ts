import { describe, expect, it } from 'vitest';
import { handPot, ratingsByDay, resolveRating, scoreHands } from './dayRating';
import { DEFAULT_SETTINGS, type Hand } from './types';

const { stakes } = DEFAULT_SETTINGS;
let n = 0;
/** `resultBb`: lo que gané o perdí, en ciegas grandes. */
const hand = (resultBb: number, score?: number, extra: Partial<Hand> = {}): Hand => ({
  id: `h${++n}`, handId: `h${n}`, playedAt: new Date(2026, 11, 30, 21).getTime(), heroPosition: 'BTN',
  heroCards: [{ rank: 'A', suit: 's' }, { rank: 'K', suit: 's' }], board: [], heroResultCny: resultBb * stakes.bb, kind: 'study', tags: [], createdAt: 0,
  ...(score === undefined ? {} : { score }), ...extra,
});
const DAY = '2026-12-30';

describe('bote de una mano', () => {
  it('es el doble de lo ganado o perdido, y nunca menos que las ciegas', () => {
    expect(handPot(hand(-100), stakes)).toBe(400);
    expect(handPot(hand(20), stakes)).toBe(80);
    expect(handPot(hand(0), stakes)).toBe(7);
  });

  it('en un all-in es el guardado, aunque el bote se repartiera', () => {
    const allin = { street: 'preflop', heroEquity: 0.5, potContested: 399, heroInvested: 198 } as const;
    expect(handPot(hand(1.75, 10, { kind: 'allin', allin }), stakes)).toBe(399);
  });
});

describe('calificación del día', () => {
  it('un error en un bote grande no lo tapan nueve aciertos en botes pequeños', () => {
    const hands = [...Array.from({ length: 9 }, () => hand(2.5, 10)), hand(-100, 5)];
    expect(scoreHands(hands, stakes)).toBe(5.9);
  });

  it('una mano grande bien jugada sube la nota aunque se pierda', () => {
    expect(scoreHands([hand(5, 7), hand(-95, 10)], stakes)).toBe(9.9);
  });

  it('sin manos puntuadas no hay nota', () => {
    expect(scoreHands([hand(5), hand(-95)], stakes)).toBeNull();
  });

  it('recalcula la guardada como media simple y respeta la escrita a mano', () => {
    const hands = [hand(5, 10), hand(-95, 5), hand(-200)];
    expect(resolveRating({ id: DAY, rating: 7.5 }, hands, stakes)).toEqual({ rating: 5.3, manual: false, fromHands: 5.3 });
    expect(resolveRating({ id: DAY, rating: 9 }, hands, stakes)).toEqual({ rating: 9, manual: true, fromHands: 5.3 });
    expect(resolveRating({ id: DAY, rating: 7.5, manual: true }, hands, stakes)).toEqual({ rating: 7.5, manual: true, fromHands: 5.3 });
    expect(resolveRating(undefined, hands, stakes)).toEqual({ rating: 5.3, manual: false, fromHands: 5.3 });
  });

  it('reconoce la media simple antigua también cuando se redondeó', () => {
    const hands = [hand(5, 10), hand(5, 10), hand(-95, 5)];
    expect(resolveRating({ id: DAY, rating: 8.3 }, hands, stakes).manual).toBe(false);
    expect(resolveRating({ id: DAY, rating: 8.5 }, hands, stakes).manual).toBe(true);
  });

  it('junta por día las guardadas y las de las manos, según la hora de corte', () => {
    const late = hand(-10, 6, { playedAt: new Date(2026, 11, 31, 3).getTime() });
    const map = ratingsByDay([{ id: '2026-10-02', rating: 8 }], [late, hand(5)], DEFAULT_SETTINGS);
    expect([...map]).toEqual([['2026-10-02', 8], [DAY, 6]]);
  });
});
