import { describe, expect, it } from 'vitest';
import { parseCard } from './cards';
import { startingHandGrid, startingHandOf, statsByStartingHand } from './startingHands';
import type { Hand } from './types';

function hand(cards: string, heroResultCny: number): Hand {
  const [a, b] = cards.split(' ').map(parseCard);
  return {
    id: crypto.randomUUID(), handId: crypto.randomUUID(), playedAt: 0, heroPosition: 'BTN',
    heroCards: [a, b], board: [], heroResultCny, kind: 'study', tags: [], createdAt: 0,
  };
}

describe('startingHandOf', () => {
  it('pone la carta alta primero y distingue mismo palo de distinto palo', () => {
    expect(startingHandOf(hand('Ks As', 0))).toBe('AKs');
    expect(startingHandOf(hand('Ah Kd', 0))).toBe('AKo');
    expect(startingHandOf(hand('2c Tc', 0))).toBe('T2s');
    expect(startingHandOf(hand('7d 7s', 0))).toBe('77');
  });
});

describe('startingHandGrid', () => {
  it('tiene las 169 manos, cada una una vez', () => {
    const all = startingHandGrid().flat();
    expect(all).toHaveLength(169);
    expect(new Set(all).size).toBe(169);
    expect(startingHandGrid()[0][1]).toBe('AKs');
    expect(startingHandGrid()[1][0]).toBe('AKo');
    expect(startingHandGrid()[12][12]).toBe('22');
  });
});

describe('statsByStartingHand', () => {
  it('suma el resultado en bb por mano inicial', () => {
    const s = statsByStartingHand([hand('As Kd', 20), hand('Kh Ac', -7), hand('Qs Qd', -100), hand('Ah Kh', 0)], 2);
    expect(s.get('AKo')).toEqual({ hand: 'AKo', count: 2, bb: 6.5, bbPerHand: 3.25, wins: 1, losses: 1 });
    expect(s.get('QQ')?.bb).toBe(-50);
    expect(s.get('AKs')).toMatchObject({ count: 1, bb: 0, wins: 0, losses: 0 });
    expect(s.has('22')).toBe(false);
  });
});
