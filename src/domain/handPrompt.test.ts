import { describe, expect, it } from 'vitest';
import { dayAnalysisPrompt, dayBatches, handAnalysisPrompt, rankInterestingHands } from './handPrompt';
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
    expect(text).not.toContain('Etiquetas: revisar');
    expect(text).toContain('la app leyó la captura automáticamente y no estaba segura de algún dato');
    expect(text).toContain('Mi razonamiento: pagué el shove del BB');
    expect(text).toContain('Puntuación del 1 al 10');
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

describe('rankInterestingHands', () => {
  it('prefiere las marcadas para estudiar, botes grandes y manos mal jugadas o con nota; los flips preflop y «revisar» no suben; sin captura no entra', () => {
    const study = hand({ id: 'study', heroResultCny: 2, tags: ['estudiar'] });
    const review = hand({ id: 'review', heroResultCny: -4, tags: ['revisar'] });
    const big = hand({ id: 'big', heroResultCny: -400 });
    const bad = hand({ id: 'bad', heroResultCny: -20, tags: ['mal jugada'] });
    const noted = hand({ id: 'noted', heroResultCny: 10, note: '¿fold?' });
    const flip = hand({ id: 'flip', heroResultCny: -600, kind: 'allin', allin: { street: 'preflop', heroEquity: 0.45, potContested: 1200, heroInvested: 600 }, tags: ['flip'] });
    const small = hand({ id: 'small', heroResultCny: -6 });
    const noImage = hand({ id: 'noimg', heroResultCny: -900, imageId: undefined });
    const ranked = rankInterestingHands([small, review, flip, noted, bad, study, big, noImage], DEFAULT_SETTINGS).map((h) => h.id);
    expect(ranked).toEqual(['study', 'big', 'bad', 'flip', 'noted', 'small', 'review']);
  });
});

describe('dayBatches', () => {
  it('reparte las manos con captura en tandas: la primera con las más interesantes, cada una ordenada por hora', () => {
    const hands = Array.from({ length: 23 }, (_, i) => hand({ id: `h${i}`, playedAt: at(20, i), heroResultCny: -(i + 1) * 10 }));
    const batches = dayBatches([...hands, hand({ id: 'sin', imageId: undefined, heroResultCny: -999 })], DEFAULT_SETTINGS);
    expect(batches.map((b) => b.length)).toEqual([9, 9, 5]);
    expect(batches[0].map((h) => h.id)).toEqual(['h14', 'h15', 'h16', 'h17', 'h18', 'h19', 'h20', 'h21', 'h22']);
    expect(batches[2].map((h) => h.id)).toEqual(['h0', 'h1', 'h2', 'h3', 'h4']);
    expect(dayBatches([hand({ imageId: undefined })], DEFAULT_SETTINGS)).toEqual([]);
  });
});

describe('dayAnalysisPrompt', () => {
  it('resume el día, numera las manos por hora y dice qué captura es de cuál', () => {
    const chunk: SessionChunk = { id: 'c', startedAt: at(20), resultCny: -300, hands: 200, durationSec: 3600, stakes: DEFAULT_SETTINGS.stakes, createdAt: 0 };
    const late = hand({ id: 'late', num: 121, playedAt: at(22, 5), heroResultCny: -250, tags: ['mal jugada'], note: 'overbet river' });
    const early = hand({ id: 'early', num: 120, playedAt: at(20, 30), heroResultCny: 40, imageId: undefined });
    const text = dayAnalysisPrompt('2026-12-17', [chunk], [late, early], { hands: [late], index: 0, total: 1 }, DEFAULT_SETTINGS);
    expect(text).toContain('sesión de póker del 17/12/2026');
    expect(text).toContain('Resultado del día: -150 bb (-¥300.00) en 200 manos jugadas, 01:00:00 de juego, -75.00 bb/100.');
    expect(text).toContain('Mis marcas: mal jugadas 1 (-125 bb).');
    expect(text).toContain('#120 20:30 · BTN · A♠K♠');
    expect(text).toContain('#121 22:05 · BTN · A♠K♠ · tablero Q♥ 10♦ 2♣ · -125 bb · mal jugada · mi razonamiento: overbet river · captura: mano-121');
    expect(text).toContain('Desglosa las manos una por una');
    expect(text).toContain('6. Puntuación del 1 al 10 de mis decisiones, no del resultado. Empieza en 10');
    expect(text).toContain('Descuento: [calle], hice [acción], mejor [acción], porque [motivo]');
    expect(text).toContain('nunca bb ganadas frente a bb que pude ganar');
    expect(text).toContain('El tablero y la acción calle por calle: empieza cada calle con sus cartas');
    expect(text).toContain('como acciones (fold, check, call, bet o raise');
    expect(text).toContain('Si no puedes completar esa frase, la nota es 10.');
    expect(text).toContain('el rango del rival, no sus cartas reveladas');
    expect(text).toContain('Una alternativa no baja puntos.');
    expect(text).toContain('Si una mano trae mi razonamiento, evalúalo');
    expect(text).toContain('revisa que cada nota coincida con los puntos 3 y 4');
    expect(text).toContain('su puntuación y una columna "Motivo del descuento" (en las manos con 10, pon "—")');
    expect(text).not.toMatch(/#120 .*captura/);
    expect(text).toContain('Adjunto la captura de la mano #121; cada archivo se llama como el número de la lista (mano-121 es la #121).');
    expect(text).toContain('Analiza esa mano a fondo.');
    expect(text).not.toContain('tanda');
    expect(text).toContain('patrones o errores repetidos ves en el día');
  });

  it('en una tanda de varias, dice cuál es, qué manos analizar todas y que las demás son contexto', () => {
    const hs = [1, 2, 3, 4].map((i) => hand({ id: `h${i}`, num: i, playedAt: at(20, i) }));
    const text = dayAnalysisPrompt('2026-12-17', [], hs, { hands: [hs[3], hs[1]], index: 1, total: 2 }, DEFAULT_SETTINGS);
    expect(text).toContain('Esta es la tanda 2 de 2. Adjunto las capturas de 2 manos #2, #4; cada archivo se llama como el número de la lista (mano-02 es la #2).');
    expect(text).toContain('Analiza todas esas manos, una por una y en orden, sin saltarte ninguna.');
    expect(text).toContain('aquí úsalas solo como contexto');
    expect(text).toContain('patrones o errores repetidos ves en estas manos');
    expect(text).not.toContain('quiero estudiarla');
    expect(text).not.toContain('lectura dudosa');
  });

  it('explica las marcas «quiero estudiarla» y «lectura dudosa»', () => {
    const hs = [hand({ id: 'a', num: 1, playedAt: at(20, 1), tags: ['estudiar'] }), hand({ id: 'b', num: 2, playedAt: at(20, 2), tags: ['revisar'] })];
    const text = dayAnalysisPrompt('2026-12-17', [], hs, { hands: hs, index: 0, total: 1 }, DEFAULT_SETTINGS);
    expect(text).toMatch(/#1 [^\n]*· quiero estudiarla · captura/);
    expect(text).toMatch(/#2 [^\n]*· lectura dudosa · captura/);
    expect(text).toContain('Las marcadas «quiero estudiarla» son las que más me interesan');
    expect(text).toContain('fíate de la captura');
  });
});
