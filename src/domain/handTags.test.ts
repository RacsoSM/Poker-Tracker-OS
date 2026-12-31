import { describe, expect, it } from 'vitest';
import { dayAnalysisPrompt } from './handPrompt';
import { parseHandTags, planHandTags } from './handTags';
import { parseNotes } from './playerNotes';
import { DEFAULT_SETTINGS, type Hand } from './types';

const hand = (num: number, tags: string[] = []): Hand => ({
  id: `h${num}`, num, handId: `h${num}`, playedAt: new Date(2026, 11, 18, 21, num % 60).getTime(), heroPosition: 'BTN',
  heroCards: [{ rank: 'A', suit: 's' }, { rank: 'K', suit: 's' }], board: [], heroResultCny: 0, kind: 'study', tags, imageId: 'i', createdAt: 0,
});

describe('etiquetas de la respuesta de la IA', () => {
  it('lee el formato que pide el propio prompt, y convive con el bloque de notas', () => {
    const hs = [hand(120), hand(121)];
    const text = dayAnalysisPrompt('2026-12-18', [], hs, { hands: hs, index: 0, total: 1 }, DEFAULT_SETTINGS);
    const { found, rows } = parseHandTags(text);
    expect(found).toBe(true);
    expect(rows).toEqual([
      { num: 120, time: '21:00', score: 10, tags: ['cooler', 'bien jugada'], unknown: [] },
      { num: 121, time: '21:01', score: 7, tags: [], unknown: [] },
    ]);
    expect(parseNotes(text).notes).toHaveLength(1);
  });

  it('sin el encabezado no toma nada por etiquetas', () => {
    expect(parseHandTags('#120 21:00 | cooler')).toEqual({ found: false, rows: [] });
  });

  it('sustituye las marcas que juzga la IA y conserva «estudiar» y las etiquetas propias', () => {
    const { rows } = parseHandTags('ETIQUETAS DE MANOS\n#120 21:00 | Bad beat, bien jugada\n- #121 | ninguna\n#122 | flip');
    const plan = planHandTags(rows, [hand(120, ['cooler', 'estudiar', 'mesa 3']), hand(121, ['flip']), hand(122, ['flip'])], DEFAULT_SETTINGS);
    expect(plan.changes.map((c) => [c.hand.num, c.tags])).toEqual([[120, ['estudiar', 'mesa 3', 'bad beat', 'bien jugada']], [121, []]]);
    expect(plan.same).toBe(1);
  });

  it('ante la duda no toca la mano y dice por qué', () => {
    const { rows } = parseHandTags('ETIQUETAS DE MANOS\n#999 | flip\n#120 09:00 | flip\n#121 | setup\n#122 | bien jugada, mal jugada');
    const plan = planHandTags(rows, [hand(120), hand(121), hand(122)], DEFAULT_SETTINGS);
    expect(plan.changes).toEqual([]);
    expect(plan.problems).toHaveLength(4);
  });

  it('la calificación del día sale de todas sus manos puntuadas, aunque lleguen en varias tandas', () => {
    const first = planHandTags(parseHandTags('ETIQUETAS DE MANOS\n#120 | 10 | flip\n#121 | 7,5/10 | ninguna').rows, [hand(120), hand(121), hand(122)], DEFAULT_SETTINGS);
    expect(first.ratings).toEqual([{ id: '2026-12-18', rating: 8.8, scored: 2, total: 3 }]);
    const saved = [{ ...hand(120, ['flip']), score: 10 }, { ...hand(121), score: 7.5 }, hand(122)];
    const second = planHandTags(parseHandTags('ETIQUETAS DE MANOS\n#122 | 4 | mal jugada').rows, saved, DEFAULT_SETTINGS);
    expect(second.ratings).toEqual([{ id: '2026-12-18', rating: 7.2, scored: 3, total: 3 }]);
    expect(planHandTags(parseHandTags('ETIQUETAS DE MANOS\n#120 | cooler').rows, saved, DEFAULT_SETTINGS).ratings).toEqual([]);
    expect(planHandTags(parseHandTags('ETIQUETAS DE MANOS\n#120 | 11 | flip').rows, saved, DEFAULT_SETTINGS)).toMatchObject({ changes: [], ratings: [], problems: [expect.any(String)] });
  });

  it('en la calificación pesa más la mano de bote grande', () => {
    const { rows } = parseHandTags('ETIQUETAS DE MANOS\n#120 | 10 | bien jugada\n#121 | 5 | mal jugada');
    const plan = planHandTags(rows, [{ ...hand(120), heroResultCny: 10 }, { ...hand(121), heroResultCny: -190 }], DEFAULT_SETTINGS);
    expect(plan.ratings).toEqual([{ id: '2026-12-18', rating: 5.3, scored: 2, total: 2 }]);
  });
});
