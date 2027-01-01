import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../domain/types';
import type { RGBA } from '../image/rgba';
import { cropTable, findTable, measureTable, seatPosition, type TableShot } from '../vision/tableShot';
import { investedBb, tableDraft } from './tableShot';

const { stakes } = DEFAULT_SETTINGS;

describe('lo que llevaba puesto', () => {
  it('preflop es lo que tengo delante', () => {
    expect(investedBb({ hero: 6, bottomLeft: 16.5, left: 0.5, topLeft: 16.5, top: 2, total: 41.5 }, ['bottomLeft', 'topLeft'], 'bottomLeft', false, stakes)).toBe(6);
  });
  it('en el flop, contra uno, reparte el centro sin la ciega del que se fue', () => {
    // Yo en la ciega pequeña contra el straddle: 19 bb en el centro, 1 de la ciega grande.
    expect(investedBb({ left: 9.5, total: 28.5, center: 19 }, ['left'], 'bottomRight', true, stakes)).toBe(9);
  });
  it('en el turn quita las tres ciegas', () => {
    expect(investedBb({ bottomLeft: 21, total: 62.5, center: 41.5 }, ['bottomLeft'], 'topLeft', true, stakes)).toBe(19);
  });
  it('entre tres, suma lo apostado en la calle', () => {
    expect(investedBb({ hero: 10.5, top: 24.5, total: 56, center: 21 }, ['top', 'topRight'], 'top', true, stakes)).toBe(16.5);
  });
  it('sin el bote leído no se inventa nada', () => {
    expect(investedBb({ hero: 10 }, ['top'], 'top', true, stakes)).toBeNull();
    expect(investedBb({}, ['top'], 'top', false, stakes)).toBeNull();
  });
});

describe('posición', () => {
  it('sale del botón del crupier', () => {
    expect(seatPosition('hero', 'hero')).toBe('BTN');
    expect(seatPosition('hero', 'bottomLeft')).toBe('CO');
    expect(seatPosition('hero', 'bottomRight')).toBe('SB');
    expect(seatPosition('hero', 'topRight')).toBe('UTG');
  });
});

describe('tableDraft', () => {
  const shot = (over: Partial<TableShot> = {}): TableShot => ({
    table: { width: 1, height: 1, data: new Uint8Array(4) }, heroCards: [], board: [], live: ['left'], dealer: 'hero', deciding: true, ...over,
  });
  it('supone fold y pasa el resultado a yuanes', () => {
    const d = tableDraft(shot(), [{ hero: 13.5, left: 96, right: 6.5, total: 116 }], [], stakes);
    expect(d).toMatchObject({ heroResultCny: -27, showdown: false, estimated: true, heroPosition: 'BTN' });
    expect(d.uncertain).not.toContain('heroResultCny');
  });
  it('prefiere la lectura que cuadra con el bote y duda si no cuadra ninguna', () => {
    const bad = { hero: 73.5, left: 30, total: 43.5 };
    const good = { hero: 13.5, left: 30, total: 43.5 };
    expect(tableDraft(shot(), [bad, good], [], stakes).heroResultCny).toBe(-27);
    expect(tableDraft(shot(), [bad], [], stakes).uncertain).toContain('heroResultCny');
  });
  it('si la mano ya había acabado, deja el resultado por completar', () => {
    const d = tableDraft(shot({ deciding: false }), [{ total: 28.5 }], [], stakes);
    expect(d.heroResultCny).toBeNull();
    expect(d.estimated).toBeUndefined();
  });
});

// Pantalla dibujada con las medidas de la ventana de WPT: la barra de título, la mesa y el borde.
function screen(width: number, height: number, win: { x: number; y: number; k: number }, paint: [number, number, number, number, number[]][] = []): RGBA {
  const data = new Uint8Array(width * height * 4);
  const rect = (x0: number, y0: number, w: number, h: number, c: number[]) => {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(height, Math.round(y0 + h)); y++) {
      for (let x = Math.max(0, Math.round(x0)); x < Math.min(width, Math.round(x0 + w)); x++) data.set([...c, 255], (y * width + x) * 4);
    }
  };
  rect(0, 0, width, height, [20, 60, 140]);
  const { x, y, k } = win;
  rect(x, y, 985 * k, 39, [9, 10, 13]);
  rect(x, y + 39, 985 * k, 630 * k, [60, 40, 25]);
  for (const [px, py, pw, ph, c] of paint) rect(x + px * k, y + 39 + py * k, pw * k, ph * k, c);
  return { width, height, data };
}
const DECIDING: [number, number, number, number, number[]][] = [
  [437, 461, 42, 70, [0, 120, 40]], [481, 461, 72, 70, [140, 25, 25]], // mis cartas
  [605, 568, 115, 46, [175, 45, 45]], // Fold
  [125, 87, 45, 45, [190, 50, 50]], // dorsos del rival de arriba a la izquierda
  [293, 371, 18, 18, [205, 215, 200]], // botón del crupier
];

describe('encontrar la mesa', () => {
  it('a pantalla dividida, también si se sale por la izquierda o tiene otro tamaño', () => {
    for (const [win, w] of [[{ x: -17, y: 157, k: 1 }, 985], [{ x: 300, y: 40, k: 1.2 }, 1182], [{ x: 0, y: 151, k: 0.8 }, 788]] as const) {
      const img = screen(1920, 1080, win, DECIDING);
      const r = findTable(img)!;
      expect(Math.abs(r.x - win.x)).toBeLessThanOrEqual(2);
      expect(r.y).toBe(win.y + 39);
      expect(Math.abs(r.w - w)).toBeLessThanOrEqual(2);
      const shot = measureTable(cropTable(img, r))!;
      expect(shot.heroCards.map((c) => c.suit)).toEqual(['c', 'h']);
      expect(shot).toMatchObject({ dealer: 'bottomLeft', live: ['topLeft'], deciding: true, board: [] });
    }
  });
  it('no ve mesa en otra pantalla, ni mano en una mesa sin mis cartas', () => {
    expect(findTable({ width: 1920, height: 1080, data: new Uint8Array(1920 * 1080 * 4).fill(25) })).toBeNull();
    const empty = screen(1920, 1080, { x: 100, y: 100, k: 1 });
    expect(measureTable(cropTable(empty, findTable(empty)!))).toBeNull();
  });
});
