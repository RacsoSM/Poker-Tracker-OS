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

  it('un apodo con "fold" dentro no es una retirada ni una acción del river', () => {
    const ocr = fixtureJson<HandOcr>('showdown-05.ocr.json');
    const layout = buildHandLayout(decodePng(fixtureBytes('showdown-05.png')), ocr.full, loadSeedTemplates())!;
    const before = parseHand(ocr, layout, 'RacsoSM');
    // El apodo sale arriba de una fila de pre-flop y de la última fila de resultado.
    for (const col of ['preflop', 'river'] as const) {
      const { rect, rows } = layout.columns[col];
      const row = rows[rows.length - 1];
      const word = { text: 'fold', conf: 90, x0: rect.x + 40, x1: rect.x + 90, y0: row.y0 + 12, y1: row.y0 + 32 };
      ocr.full.push(word);
      ocr.columns[col].push(word);
    }
    const after = parseHand(ocr, layout, 'RacsoSM');
    expect(after.showdown).toBe(true);
    expect(after.heroResultCny).toBe(before.heroResultCny);
  });

  it('si la mano acaba antes del river no hay showdown, aunque no se lea algún "Fold"', () => {
    const ocr = fixtureJson<HandOcr>('showdown-05.ocr.json');
    const layout = buildHandLayout(decodePng(fixtureBytes('showdown-05.png')), ocr.full, loadSeedTemplates())!;
    layout.columns.turn = layout.columns.river;
    layout.columns.river = { ...layout.columns.river, rows: [] };
    ocr.columns.turn = ocr.columns.river;
    expect(parseHand(ocr, { ...layout, resultColumn: 'turn' }, 'RacsoSM').showdown).toBe(false);
  });
});
