import { describe, expect, it } from 'vitest';
import { decodePng } from '../image/rgba';
import { fixtureBytes, fixtureJson } from '../test/fixtures';
import { loadSeedTemplates } from '../vision/seeds';
import { parseHand, type HandOcr } from './hand';
import { buildHandLayout } from './handLayout';

const parse = (name: string) => {
  const ocr = fixtureJson<HandOcr>(`${name}.ocr.json`);
  const layout = buildHandLayout(decodePng(fixtureBytes(`${name}.png`)), ocr.full, loadSeedTemplates())!;
  return parseHand(ocr, layout, 'RacsoSM');
};

// Antes bastaba con ver las 5 cartas del board para marcar showdown, y el board sale completo
// aunque el héroe se retire o se lleve el bote sin enseñar. Capturas reales del usuario.
describe('showdown', () => {
  it('el héroe sube en el river y el rival se retira: no hay showdown', () => {
    const d = parse('showdown-01');
    expect(d.board).toHaveLength(5);
    expect(d.showdown).toBe(false);
  });

  it('el héroe se retira en el river ante un all-in: no hay showdown aunque se vean las cartas', () => {
    expect(parse('showdown-02').showdown).toBe(false);
  });

  it('el héroe apuesta y le pagan: showdown, aunque el OCR lea un "Bet" en una fila de resultado', () => {
    const d = parse('showdown-03');
    expect(d.showdown).toBe(true);
    expect(d.heroResultCny).toBe(47);
    expect(d.heroPosition).toBe('MP');
  });

  it('móvil con filas fundidas: el "No ir" de otro jugador no cuenta como retirada del héroe', () => {
    expect(parse('showdown-04').showdown).toBe(true);
  });

  it('el héroe paga la apuesta del river y pierde: showdown', () => {
    expect(parse('showdown-05').showdown).toBe(true);
  });
});
