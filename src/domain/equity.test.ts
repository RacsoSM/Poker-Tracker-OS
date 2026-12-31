import { describe, expect, it } from 'vitest';
import type { Card, Rank, Suit } from './types';
import { exactEquity } from './equity';

const cards = (t: string): Card[] => (t.match(/../g) ?? []).map((c) => ({ rank: c[0] as Rank, suit: c[1] as Suit }));
const eq = (hero: string, villains: string[], board = '') => exactEquity(cards(hero), villains.map(cards), cards(board));

describe('exactEquity', () => {
  it('AA contra 76 con trío en el turn: solo valen los dos ases (mano #837)', () => {
    expect(eq('AsAd', ['7d6d'], '6h3s6cTh')).toBeCloseTo(2 / 44, 6);
  });
  it('99 contra AT con proyecto de color en el turn: al rival le valen 8 tréboles y 3 ases (mano #839)', () => {
    expect(eq('9s9h', ['AcTc'], '7cJh8hJc')).toBeCloseTo(33 / 44, 6);
  });
  it('AA contra KK preflop sin palos en común', () => {
    expect(eq('AsAh', ['KdKc'])).toBeCloseTo(0.8126, 3);
  });
  it('los empates cuentan como su parte del bote', () => {
    expect(eq('AsKs', ['AhKh'], '2c3d4c9d')).toBeCloseTo(0.5, 6);
    expect(eq('2s3s', ['2h3h', '2d3d'], 'AcKcQcJcTc')).toBeCloseTo(1 / 3, 6);
  });
  it('distingue todas las jugadas en el river', () => {
    // De mejor a peor sobre tableros sin nada más: cada una gana a la siguiente.
    expect(eq('9h8h', ['AhKh'], 'ThJhQh2c2d')).toBe(0); // real contra escalera de color
    expect(eq('2s2h', ['AhAd'], '2c2dAc5s6s')).toBe(1); // póker contra full
    expect(eq('AsTs', ['5h4h'], '2s3s9s6cKd')).toBe(1); // color contra escalera
    expect(eq('5h4c', ['AcKh'], 'Ad2s3hKs9c')).toBe(1); // A-5 contra dobles
    expect(eq('9s9h', ['AcKh'], 'Ad2s9dKs7c')).toBe(1); // trío contra dobles
    expect(eq('AcQh', ['AdJh'], 'As2s9d7cKs')).toBe(1); // gana la carta alta que acompaña
  });
  it('no calcula con cartas repetidas o incompletas', () => {
    expect(eq('AsAh', ['AsKd'])).toBeNull();
    expect(eq('AsAh', ['Kd'])).toBeNull();
    expect(eq('AsAh', [])).toBeNull();
  });
});
