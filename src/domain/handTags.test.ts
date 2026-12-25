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
      { num: 120, time: '21:00', tags: ['cooler', 'bien jugada'], unknown: [] },
      { num: 121, time: '21:01', tags: [], unknown: [] },
    ]);
    expect(parseNotes(text).notes).toHaveLength(1);
  });

  it('sin el encabezado no toma nada por etiquetas', () => {
    expect(parseHandTags('#120 21:00 | cooler')).toEqual({ found: false, rows: [] });
  });

  it('sustituye las marcas que juzga la IA y conserva «estudiar» y las etiquetas propias', () => {
    const { rows } = parseHandTags('ETIQUETAS DE MANOS\n#120 21:00 | Bad beat, bien jugada\n- #121 | ninguna\n#122 | flip');
    const plan = planHandTags(rows, [hand(120, ['cooler', 'estudiar', 'mesa 3']), hand(121, ['flip']), hand(122, ['flip'])]);
    expect(plan.changes.map((c) => [c.hand.num, c.tags])).toEqual([[120, ['estudiar', 'mesa 3', 'bad beat', 'bien jugada']], [121, []]]);
    expect(plan.same).toBe(1);
  });

  it('ante la duda no toca la mano y dice por qué', () => {
    const { rows } = parseHandTags('ETIQUETAS DE MANOS\n#999 | flip\n#120 09:00 | flip\n#121 | setup\n#122 | bien jugada, mal jugada');
    const plan = planHandTags(rows, [hand(120), hand(121), hand(122)]);
    expect(plan.changes).toEqual([]);
    expect(plan.problems).toHaveLength(4);
  });
});
