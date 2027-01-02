import { expect, it } from 'vitest';
import { parseAmount } from './tableShot';

it.each([
  ['Wt 2 BB', 2], ['Total pot: 53.5BB', 53.5], ['6 B8', 6],
  // Con «BB» juntado en una letra, como sale en capturas reales.
  ['3 208', 20], ['34 20B', 20], ['x 0.58', 0.5], ['34 78', 7], ['Wt 12.58', 12.5],
  ['34', undefined], ['', undefined],
])('lee «%s» como %s', (line, amount) => expect(parseAmount(line)).toBe(amount));
