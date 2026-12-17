import { describe, expect, it } from 'vitest';
import { handAnalysisPrompt } from './handPrompt';
import { DEFAULT_SETTINGS, type Hand } from './types';

const HAND: Hand = {
  id: 'h', handId: '1323539300829384704', playedAt: 0, heroPosition: 'BTN',
  heroCards: [{ rank: 'A', suit: 's' }, { rank: 'K', suit: 's' }],
  board: [{ rank: 'Q', suit: 'h' }, { rank: 'T', suit: 'd' }, { rank: '2', suit: 'c' }],
  heroResultCny: -200, kind: 'allin', allin: { street: 'flop', heroEquity: 0.45, potContested: 400, heroInvested: 200 },
  tags: ['flip', 'bien jugada', 'revisar'], note: 'pagué el shove del BB', createdAt: 0,
};

describe('handAnalysisPrompt', () => {
  it('incluye la mano, el resultado en bb, el all-in, las marcas y la nota', () => {
    const text = handAnalysisPrompt(HAND, DEFAULT_SETTINGS);
    expect(text).toContain('ciegas ¥1/¥2 con straddle de ¥4');
    expect(text).toContain('"RacsoSM"');
    expect(text).toContain('A♠ K♠ en BTN');
    expect(text).toContain('Tablero: Q♥ 10♦ 2♣');
    expect(text).toContain('Resultado: -¥200.00, -100 bb, llegó a showdown');
    expect(text).toContain('All-in en flop con 45% de equity');
    expect(text).toContain('EV -¥20.00');
    expect(text).toContain('Cómo la clasifiqué: flip, la volvería a jugar igual.');
    expect(text).toContain('Etiquetas: revisar.');
    expect(text).toContain('Mi nota: pagué el shove del BB');
  });

  it('en USD añade el equivalente en dólares; sin flop lo dice', () => {
    const text = handAnalysisPrompt(
      { ...HAND, board: [], kind: 'study', allin: undefined, tags: [], note: undefined, heroResultCny: 66.9 },
      { ...DEFAULT_SETTINGS, displayCurrency: 'USD', cnyPerUsd: 6.69 },
    );
    expect(text).toContain('Resultado: +¥66.90 (+$10.00), +33.45 bb.');
    expect(text).toContain('no se vio');
    expect(text).not.toContain('All-in');
    expect(text).not.toContain('Cómo la clasifiqué');
  });
});
