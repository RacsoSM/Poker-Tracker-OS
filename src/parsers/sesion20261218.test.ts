import { describe, expect, it } from 'vitest';
import { aggregate, allinEv, handLuck } from '../domain/stats';
import { DEFAULT_SETTINGS, type Hand } from '../domain/types';
import { decodePng } from '../image/rgba';
import { fixtureBytes, fixtureJson } from '../test/fixtures';
import { loadSeedTemplates } from '../vision/seeds';
import { parseHand, type HandOcr } from './hand';
import { buildHandLayout } from './handLayout';

// Capturas reales de la sesión del 18/12/2026 (ciegas ¥1/¥2, 1 bb = ¥2), por su HAND ID.
const DIR = 'sesion-2026-12-18';
const parse = (id: string) => {
  const ocr = fixtureJson<HandOcr>(`${DIR}/ID_${id}.ocr.json`);
  const layout = buildHandLayout(decodePng(fixtureBytes(`${DIR}/ID_${id}.png`)), ocr.full, loadSeedTemplates())!;
  return parseHand(ocr, layout, 'RacsoSM');
};
const BB = 2;

// Sin showdown: alguien apuesta y los demás se retiran (o se retira el héroe), aunque se vean cartas.
// La #8 (hero apuesta 39 en el river y TTwoke se retira) y la #17 (se ven todas las cartas) son de las que fallaban.
const NO_SHOWDOWN = [
  '1354018241319829504', // #8
  '1354038263248674816', // #17
  '1354008355848110080', '1354009288739565568', '1354019311352188928', '1354038467609346048',
  '1354040658891169792', '1354042571304095744', '1354043889966149632',
];
const SHOWDOWN = [
  '1354043128291176448', // #11 (all-in)
  '1354042168622338048', // #13 (all-in)
  '1354006601047027712', '1354006986860662784', '1354008070732476416', '1354018455713873920',
  '1354022603304869888', '1354035340628209664', '1354040235883728896', '1354041910385356800',
];

describe('sesión del 18/12/2026: showdown según los Fold', () => {
  it.each(NO_SHOWDOWN)('%s: sin showdown', (id) => {
    expect(parse(id).showdown).toBe(false);
  });
  it.each(SHOWDOWN)('%s: con showdown', (id) => {
    expect(parse(id).showdown).toBe(true);
  });
});

describe('sesión del 18/12/2026: EV de los all-ins', () => {
  it('#11 (1354043128291176448): equity 0.23, bote 437.40, invertido 215.20 → EV -57.30 bb, suerte +168.40 bb', () => {
    const d = parse('1354043128291176448');
    expect(d.heroResultCny).toBe(222.2);
    expect(d.allin).toEqual({ street: 'turn', heroEquity: 0.23, potContested: 437.4, heroInvested: 215.2 });
    expect(d.uncertain).not.toContain('allin');
    const ev = allinEv({ ...d.allin!, street: 'turn', heroEquity: 0.23, potContested: 437.4, heroInvested: 215.2 });
    expect(ev / BB).toBe(-57.3);
  });

  it('#13 (1354042168622338048): bote dividido, equity 0.50, bote 250.50, invertido 118.75 → EV +3.25 bb, suerte 0', () => {
    const d = parse('1354042168622338048');
    expect(d.heroResultCny).toBe(6.5);
    expect(d.allin).toEqual({ street: 'preflop', heroEquity: 0.5, potContested: 250.5, heroInvested: 118.75 });
    expect(d.uncertain).not.toContain('allin');
    expect(allinEv({ street: 'preflop', heroEquity: 0.5, potContested: 250.5, heroInvested: 118.75 }) / BB).toBe(3.25);
  });

  it('suerte de la sesión +168.40 bb; resultado ajustado a EV 262.49 − 168.40 = +94.09 bb', () => {
    const hands: Hand[] = [...NO_SHOWDOWN, ...SHOWDOWN].map((id) => {
      const d = parse(id);
      return {
        id, handId: id, playedAt: 0, heroPosition: d.heroPosition ?? 'BTN', heroCards: [{ rank: 'A', suit: 's' }, { rank: 'K', suit: 's' }],
        board: [], heroResultCny: d.heroResultCny ?? 0, kind: d.kind, allin: d.allin ? { ...d.allin, street: d.allin.street!, heroEquity: d.allin.heroEquity!, potContested: d.allin.potContested!, heroInvested: d.allin.heroInvested! } : undefined,
        showdown: d.showdown ?? undefined, tags: [], createdAt: 0,
      };
    });
    expect(hands.filter((h) => h.kind === 'allin').map((h) => handLuck(h) / BB)).toEqual([168.4, 0]);
    // Resultado de la sesión según los resúmenes: +262.49 bb.
    const a = aggregate([{ id: 's', startedAt: 0, resultCny: 524.98, hands: 100, durationSec: 3600, stakes: DEFAULT_SETTINGS.stakes, createdAt: 0 }], hands);
    expect(a.luckCny / BB).toBe(168.4);
    expect(Math.round(((a.resultCny - a.luckCny) / BB) * 100) / 100).toBe(94.09);
  });
});
