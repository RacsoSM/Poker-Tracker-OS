import { describe, expect, it } from 'vitest';
import { dayAnalysisPrompt } from './handPrompt';
import { findNoteHand, groupNotes, mergeNotes, parseNotes, searchPlayers } from './playerNotes';
import { DEFAULT_SETTINGS, type Hand, type PlayerNote } from './types';

const note = (p: Partial<PlayerNote>): PlayerNote => ({ id: crypto.randomUUID(), player: 'Ana', text: 'x', source: 'manual', createdAt: 0, ...p });
const at = (h: number, m: number, s = 0) => new Date(2026, 11, 18, h, m, s).getTime();
const hand = (id: string, playedAt: number, num?: number): Hand => ({
  id, num, handId: id, playedAt, heroPosition: 'BTN', heroCards: [{ rank: 'A', suit: 's' }, { rank: 'K', suit: 's' }], board: [],
  heroResultCny: 0, kind: 'study', tags: [], imageId: 'i', createdAt: 0,
});

describe('groupNotes y searchPlayers', () => {
  const groups = groupNotes([
    note({ player: 'José88', text: 'vieja', day: '2026-12-01' }), note({ player: 'jOSÉ88 ', text: 'nueva', day: '2026-12-18' }),
    note({ player: 'elJose' }), note({ player: 'Ana' }),
  ]);
  it('junta al mismo jugador sin mirar mayúsculas, con lo más reciente primero, y ordena por número de notas', () => {
    expect(groups.map((g) => g.notes.length)).toEqual([2, 1, 1]);
    expect(groups[0].notes.map((n) => n.text)).toEqual(['nueva', 'vieja']);
  });
  it('busca sin acentos ni mayúsculas y pone antes los que empiezan así', () => {
    expect(searchPlayers(groups, 'JOSE').map((g) => g.key)).toEqual(['josé88', 'eljose']);
    expect(searchPlayers(groups, 'zzz')).toEqual([]);
    expect(searchPlayers(groups, ' ')).toHaveLength(3);
  });
});

describe('color del jugador', () => {
  const color = (...notes: Partial<PlayerNote>[]) => groupNotes(notes.map((n) => note(n)))[0].color;
  it('gana el que más se repite y, si empatan, el más reciente', () => {
    expect(color({ color: 'verde', day: '2026-12-01' }, { color: 'verde', day: '2026-12-02' }, { color: 'azul', day: '2026-12-18' })).toBe('verde');
    expect(color({ color: 'verde', day: '2026-12-01' }, { color: 'azul', day: '2026-12-18' })).toBe('azul');
    expect(color({})).toBeUndefined();
  });
  it('manda el que elegí yo, también el gris', () => {
    expect(color({ color: 'verde' }, { ownColor: 'rojo' })).toBe('rojo');
    expect(color({ color: 'verde', ownColor: 'gris' })).toBeUndefined();
  });
  it('al pegar una nota ya guardada solo le pone el color', () => {
    const saved = note({ id: 'a', player: 'Ana', text: 'x', day: '2026-12-18' });
    const pasted = { player: 'ana', text: 'x', day: '2026-12-18', source: 'ia' as const };
    expect(mergeNotes([saved], [{ ...pasted, color: 'rojo' }])).toEqual({ fresh: [], recolored: [{ id: 'a', color: 'rojo' }], repeated: 1 });
    expect(mergeNotes([{ ...saved, color: 'rojo' }], [pasted]).recolored).toEqual([]);
  });
});

describe('parseNotes', () => {
  it('lee el color si viene; el gris es no tener color', () => {
    const { notes } = parseNotes('NOTAS DE JUGADORES 2026-12-18\nA | #1 20:00 | Rojo | Sube bien\nB | #2 20:01 | gris | Paga\nC | #3 20:02 | verde y pasivo');
    expect(notes.map((n) => [n.color, n.text])).toEqual([['rojo', 'Sube bien'], [undefined, 'Paga'], [undefined, 'verde y pasivo']]);
  });
  it('saca las notas de una respuesta entera sin confundirse con la tabla de puntuaciones', () => {
    const { notes } = parseNotes([
      '| # | Resultado | Nota |', '| #2 | -12 bb | 7 |', 'Villano | #9 | esto va antes del bloque', '```', 'NOTAS DE JUGADORES 2026-12-18',
      'Pez_Gordo | #3 21:15 | Pagó 80 bb con par bajo: apuesta grande por valor.', '- **a|b** | #4 9:02 | Farol | river', '```',
      '## Notas de jugadores: 2026-12-19', 'Otro | #1 20:00 | Limp con AA.',
    ].join('\r\n'));
    expect(notes).toEqual([
      { player: 'Pez_Gordo', text: 'Pagó 80 bb con par bajo: apuesta grande por valor.', day: '2026-12-18', number: 3, time: '21:15' },
      { player: 'a|b', text: 'Farol | river', day: '2026-12-18', number: 4, time: '09:02' },
      { player: 'Otro', text: 'Limp con AA.', day: '2026-12-19', number: 1, time: '20:00' },
    ]);
  });
  it('distingue «ninguna» de un texto sin bloque', () => {
    expect(parseNotes('NOTAS DE JUGADORES 2026-12-18\nninguna')).toEqual({ found: true, notes: [] });
    expect(parseNotes('hola')).toEqual({ found: false, notes: [] });
  });
  it('lee el formato que pide el propio prompt', () => {
    const hs = [hand('a', at(20, 5), 120), hand('b', at(21, 15), 121)];
    const text = dayAnalysisPrompt('2026-12-18', [], hs, { hands: [hs[1]], index: 0, total: 1 }, DEFAULT_SETTINGS);
    const { notes } = parseNotes(text);
    expect(notes).toMatchObject([{ player: 'NombreDelJugador', day: '2026-12-18', number: 121, time: '21:15', color: 'verde', text: 'su tendencia y qué hacer contra él' }]);
    expect(findNoteHand(notes[0], hs, 6)?.id).toBe('b');
  });
  it('sin capturas no se piden notas: no se ven los nombres', () => {
    const text = dayAnalysisPrompt('2026-12-18', [], [hand('a', at(20, 5))], { hands: [], index: 0, total: 1 }, DEFAULT_SETTINGS);
    expect(text).not.toContain('NOTAS DE JUGADORES');
  });
});

describe('findNoteHand', () => {
  const n = { player: 'x', text: 'y', day: '2026-12-18', number: 2, time: '21:15' };
  it('manda la hora sobre el número; el número desempata en el mismo minuto', () => {
    expect(findNoteHand(n, [hand('a', at(20, 0)), hand('b', at(20, 30)), hand('c', at(21, 15))], 6)?.id).toBe('c');
    expect(findNoteHand(n, [hand('a', at(21, 15, 5)), hand('b', at(21, 15, 50))], 6)?.id).toBe('b');
    expect(findNoteHand(n, [hand('a', at(20, 0)), hand('b', at(20, 30))], 6)).toBeUndefined();
  });
});
