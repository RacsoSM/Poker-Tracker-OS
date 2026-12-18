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
    const r = reanalyzedHand(saved, draft({ kind: 'allin', allin: { street: 'turn', heroEquity: 0.24, potContested: 437.4, heroInvested: 215.2 }, showdown: true }))!;
    expect(r.hand.allin).toEqual({ street: 'turn', heroEquity: 0.23, potContested: 437.4, heroInvested: 215.2 });
    expect(r.hand.heroResultCny).toBe(222.2);
    expect(r.hand.tags).toEqual(['cooler']);
    expect(r.change.ev).toEqual({ before: -47.61, after: -114.6 });
  });

  it('corrige el showdown de una mano sin all-in', () => {
    const h: Hand = { ...saved, kind: 'study', allin: undefined, showdown: true };
    const r = reanalyzedHand(h, draft({ showdown: false }))!;
    expect(r.hand.showdown).toBe(false);
    expect(r.change.showdown).toEqual({ before: true, after: false });
  });

  it('no toca nada si no se pudo leer o no cambia', () => {
    expect(reanalyzedHand({ ...saved, kind: 'study', allin: undefined }, draft({ showdown: null }))).toBeNull();
    expect(reanalyzedHand(saved, draft({ kind: 'allin', allin: { street: 'turn', heroEquity: 0.23, potContested: 350.4, heroInvested: 128.2 } }))).toBeNull();
  });

  it('si el bote nuevo queda en duda, marca la mano para revisar', () => {
    const r = reanalyzedHand(saved, draft({ kind: 'allin', allin: { street: 'turn', heroEquity: 0.23, potContested: 440, heroInvested: 215.2 }, uncertain: ['allin'] }))!;
    expect(r.hand.tags).toEqual(['cooler', 'revisar']);
  });
});
