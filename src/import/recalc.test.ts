import { describe, expect, it } from 'vitest';
import type { Hand } from '../domain/types';
import { emptyHandDraft, type HandDraft } from '../parsers/hand';
import { reanalyzedHand } from './recalc';

const saved: Hand = {
  id: 'h11', handId: '1354043128291176448', playedAt: 1, heroPosition: 'CO',
  heroCards: [{ rank: 'A', suit: 'c' }, { rank: '9', suit: 'c' }], board: [], heroResultCny: 222.2, kind: 'allin',
  // Lo que guardaba la versión anterior: inversión = pérdida del rival tras cobrar el seguro.
  allin: { street: 'turn', heroEquity: 0.23, potContested: 350.4, heroInvested: 128.2 },
  showdown: true, tags: ['cooler'], createdAt: 0,
};
const draft = (p: Partial<HandDraft>): HandDraft => ({ ...emptyHandDraft(), uncertain: [], ...p });

describe('reanalyzedHand', () => {
  it('rehace el bote y la inversión del all-in; respeta equity, resultado y etiquetas', () => {
    const r = reanalyzedHand(saved, draft({ kind: 'allin', heroResultCny: 222.2, allin: { street: 'turn', heroEquity: 0.24, potContested: 437.4, heroInvested: 215.2 }, showdown: true }), 2)!;
    expect(r.hand.allin).toEqual({ street: 'turn', heroEquity: 0.23, potContested: 437.4, heroInvested: 215.2 });
    expect(r.hand.heroResultCny).toBe(222.2);
    expect(r.hand.tags).toEqual(['cooler']);
    expect(r.change.ev).toEqual({ before: -47.61, after: -114.6 });
  });

  it('corrige el showdown de una mano sin all-in', () => {
    const h: Hand = { ...saved, kind: 'study', allin: undefined, showdown: true };
    const r = reanalyzedHand(h, draft({ showdown: false }), 2)!;
    expect(r.hand.showdown).toBe(false);
    expect(r.change.showdown).toEqual({ before: true, after: false });
  });

  it('no toca nada si no se pudo leer o no cambia', () => {
    expect(reanalyzedHand({ ...saved, kind: 'study', allin: undefined }, draft({ showdown: null }), 2)).toBeNull();
    expect(reanalyzedHand(saved, draft({ kind: 'allin', heroResultCny: 222.2, allin: { street: 'turn', heroEquity: 0.23, potContested: 350.4, heroInvested: 128.2 } }), 2)).toBeNull();
  });

  it('si el bote nuevo queda en duda, deja el guardado', () => {
    expect(reanalyzedHand(saved, draft({ kind: 'allin', heroResultCny: 222.2, allin: { street: 'turn', heroEquity: 0.23, potContested: 440, heroInvested: 215.2 }, uncertain: ['allin'] }), 2)).toBeNull();
  });

  it('captura en BB: pasa a yuanes el resultado guardado en BB, y no toca uno ya corregido (mano #887)', () => {
    const h: Hand = { ...saved, kind: 'study', allin: undefined, heroResultCny: 15.5, num: 887 };
    const d = draft({ unit: 'BB', heroResultCny: 31, showdown: true });
    const r = reanalyzedHand(h, d, 2)!;
    expect(r.hand.heroResultCny).toBe(31);
    expect(r.change).toMatchObject({ num: 887, result: { before: 15.5, after: 31 } });
    expect(reanalyzedHand({ ...h, heroResultCny: 31 }, d, 2)).toBeNull();
    // Si los resultados no suman cero (seguro, fila sin leer), se respeta el guardado.
    expect(reanalyzedHand(h, draft({ heroResultCny: 31, showdown: true }), 2)).toBeNull();
  });

  it('corrige un resultado mal leído si los de todos los jugadores suman cero (mano #913)', () => {
    const h: Hand = { ...saved, kind: 'study', allin: undefined, heroResultCny: 8, tags: ['revisar'] };
    const r = reanalyzedHand(h, draft({ heroResultCny: 258.95, resultProven: true, showdown: true }), 2)!;
    expect(r.hand).toMatchObject({ heroResultCny: 258.95, tags: [] });
    expect(r.change.result).toEqual({ before: 8, after: 258.95 });
  });

  it('cuenta un all-in que se había guardado sin equity (mano #839)', () => {
    const h: Hand = { ...saved, kind: 'study', allin: undefined, heroResultCny: 257 };
    const allin = { street: 'turn' as const, heroEquity: 0.75, potContested: 509, heroInvested: 252 };
    const r = reanalyzedHand(h, draft({ kind: 'allin', heroResultCny: 257, allin }), 2)!;
    expect(r.hand).toMatchObject({ kind: 'allin', allin, showdown: true });
    expect(r.change.ev).toEqual({ before: null, after: 129.75 });
    // Si el resultado se corrigió a mano, el bote leído no corresponde.
    expect(reanalyzedHand({ ...h, heroResultCny: 100 }, draft({ kind: 'allin', heroResultCny: 257, allin, showdown: true }), 2)).toBeNull();
  });

  it('corrige una equity mal leída, pero respeta la guardada si solo difiere en el redondeo', () => {
    const allin = { street: 'turn' as const, heroEquity: 0.44, potContested: 350.4, heroInvested: 128.2 };
    expect(reanalyzedHand(saved, draft({ kind: 'allin', heroResultCny: 222.2, allin }), 2)!.hand.allin!.heroEquity).toBe(0.44);
    expect(reanalyzedHand(saved, draft({ kind: 'allin', heroResultCny: 222.2, allin: { ...allin, heroEquity: 0.25 } }), 2)).toBeNull();
  });

  it('quita "revisar" solo cuando no queda ninguna duda', () => {
    const h: Hand = { ...saved, tags: ['revisar', 'cooler'] };
    const d = draft({ kind: 'allin', heroResultCny: 222.2, allin: { ...saved.allin! } });
    expect(reanalyzedHand(h, d, 2)).toMatchObject({ hand: { tags: ['cooler'] }, change: { reviewed: true } });
    expect(reanalyzedHand(h, { ...d, uncertain: ['heroPosition'] }, 2)).toBeNull();
  });
});
