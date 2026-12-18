import { describe, expect, it } from 'vitest';
import { dayAnalysisPrompt, handAnalysisPrompt, pickInterestingHands } from './handPrompt';
import { DEFAULT_SETTINGS, type Hand, type SessionChunk } from './types';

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
    expect(text).toContain('Resultado: -100 bb (-¥200.00), llegó a showdown');
    expect(text).toContain('All-in en flop con 45% de equity');
    expect(text).toContain('bote 200 bb, puse 100 bb, EV -10 bb, suerte -90 bb.');
    expect(text).toContain('Cómo la clasifiqué: flip, la volvería a jugar igual.');
    expect(text).toContain('Etiquetas: revisar.');
    expect(text).toContain('Mi nota: pagué el shove del BB');
  });

  it('pide hablar en bb y desglosar cada mano: rival, acción, decisión clave, qué debía hacer', () => {
    const text = handAnalysisPrompt(HAND, DEFAULT_SETTINGS);
    expect(text).toContain('Háblame siempre en big blinds (bb)');
    expect(text).toContain('1 bb = ¥2; el straddle es de 2 bb');
    expect(text).toContain('Qué tenía el rival');
    expect(text).toContain('la decisión clave de la mano');
    expect(text).toContain('Qué hice y qué debía haber hecho');
  });

  it('en USD añade el equivalente en dólares; sin flop lo dice', () => {
    const text = handAnalysisPrompt(
      { ...HAND, board: [], kind: 'study', allin: undefined, tags: [], note: undefined, heroResultCny: 66.9 },
      { ...DEFAULT_SETTINGS, displayCurrency: 'USD', cnyPerUsd: 6.69 },
    );
    expect(text).toContain('Resultado: +33.45 bb (+¥66.90, +$10.00).');
    expect(text).toContain('no se vio');
    expect(text).not.toContain('All-in');
    expect(text).not.toContain('Cómo la clasifiqué');
  });
});

const at = (h: number, m = 0) => new Date(2026, 11, 17, h, m).getTime();
const hand = (p: Partial<Hand>): Hand => ({ ...HAND, kind: 'study', allin: undefined, tags: [], note: undefined, imageId: 'img', ...p });

describe('pickInterestingHands', () => {
  it('prefiere botes grandes y manos mal jugadas o con nota; los flips preflop cuentan poco; sin captura no entra', () => {
    const big = hand({ id: 'big', heroResultCny: -400 });
    const bad = hand({ id: 'bad', heroResultCny: -20, tags: ['mal jugada'] });
    const noted = hand({ id: 'noted', heroResultCny: 10, note: '¿fold?' });
    const flip = hand({ id: 'flip', heroResultCny: -600, kind: 'allin', allin: { street: 'preflop', heroEquity: 0.45, potContested: 1200, heroInvested: 600 }, tags: ['flip'] });
    const small = hand({ id: 'small', heroResultCny: -6 });
    const noImage = hand({ id: 'noimg', heroResultCny: -900, imageId: undefined });
    const picked = pickInterestingHands([small, flip, noted, bad, big, noImage], DEFAULT_SETTINGS, 4).map((h) => h.id);
    expect(picked).toEqual(['big', 'bad', 'flip', 'noted']);
  });
});

describe('dayAnalysisPrompt', () => {
  it('resume el día, numera las manos por hora y dice qué captura es de cuál', () => {
    const chunk: SessionChunk = { id: 'c', startedAt: at(20), resultCny: -300, hands: 200, durationSec: 3600, stakes: DEFAULT_SETTINGS.stakes, createdAt: 0 };
    const late = hand({ id: 'late', playedAt: at(22, 5), heroResultCny: -250, tags: ['mal jugada'], note: 'overbet river' });
    const early = hand({ id: 'early', playedAt: at(20, 30), heroResultCny: 40, imageId: undefined });
    const text = dayAnalysisPrompt('2026-12-17', [chunk], [late, early], [late], DEFAULT_SETTINGS);
    expect(text).toContain('sesión de póker del 17/12/2026');
    expect(text).toContain('Resultado del día: -150 bb (-¥300.00) en 200 manos jugadas, 01:00:00 de juego, -75.00 bb/100.');
    expect(text).toContain('Mis marcas: mal jugadas 1 (-125 bb).');
    expect(text).toContain('#1 20:30 · BTN · A♠K♠');
    expect(text).toContain('#2 22:05 · BTN · A♠K♠ · tablero Q♥ 10♦ 2♣ · -125 bb · mal jugada · nota: overbet river · captura: mano-02');
    expect(text).toContain('Desglosa las manos una por una');
    expect(text).not.toMatch(/#1 .*captura/);
    expect(text).toContain('Adjunto la captura de 1 mano;');
  });
});
