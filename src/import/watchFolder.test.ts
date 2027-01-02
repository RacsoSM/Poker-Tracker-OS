import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { PtDb } from '../db/db';
import { addChunk, deleteHand } from '../db/repo';
import type { HandValues } from '../domain/types';
import type { Analysis, IncomingFile } from './pipeline';
import { syntheticHandId } from './syntheticId';
import { importFolder, isScreenFile, isStatsFile, type FolderFile, type Ledger } from './watchFolder';

const newDb = () => new PtDb(`t-${crypto.randomUUID()}`);
const file = (n: number, at: number, name = `ID_${n}.png`): FolderFile => ({
  name, getFile: async () => new File([new Uint8Array([137, 80, n])], name, { type: 'image/png', lastModified: at }),
});
const values = (f: IncomingFile): HandValues => ({
  handId: syntheticHandId(f.bytes), playedAt: f.playedAt!, heroPosition: 'BTN',
  heroCards: [{ rank: 'A', suit: 's' }, { rank: 'K', suit: 's' }], board: [], heroResultCny: 1, kind: 'study', tags: [],
});
const deps = (bad: string[] = []) => {
  const analyze = vi.fn(async (f: IncomingFile) => ({ kind: 'hand', draft: bad.includes(f.name) ? null : values(f), image: { width: 1, height: 1, data: new Uint8Array(4) } }) as unknown as Analysis);
  return { analyze, analyzeScreen: analyze, toValues: (d: unknown) => d as HandValues | null };
};

describe('carpeta de manos', () => {
  it('guarda las nuevas por orden, con la hora del archivo, y no las vuelve a leer', async () => {
    const db = newDb();
    const ledger: Ledger = {};
    const d = deps();
    const files = [file(2, 2000), file(1, 1000), file(3, 3000, 'foto.png')];
    expect(await importFolder(db, files, ledger, d)).toEqual({ saved: 2, review: 0, estimated: 0 });
    expect(d.analyze.mock.calls.map(([f]) => f.name)).toEqual(['ID_1.png', 'ID_2.png']);
    expect((await db.hands.orderBy('playedAt').toArray()).map((h) => h.playedAt)).toEqual([1000, 2000]);
    await importFolder(db, files, ledger, d);
    expect(d.analyze).toHaveBeenCalledTimes(2);
  });

  it('se salta sin leerlas las que ya se subieron a mano', async () => {
    const db = newDb();
    await importFolder(db, [file(1, 1000)], {}, deps());
    const d = deps();
    const ledger: Ledger = {};
    expect(await importFolder(db, [file(1, 1000)], ledger, d)).toEqual({ saved: 0, review: 0, estimated: 0 });
    expect(d.analyze).not.toHaveBeenCalled();
    expect(ledger).toEqual({ 'ID_1.png': 'done' });
  });

  it('no resucita una mano borrada', async () => {
    const db = newDb();
    const ledger: Ledger = {};
    await importFolder(db, [file(1, 1000)], ledger, deps());
    await deleteHand(db, (await db.hands.toArray())[0]!.id);
    await importFolder(db, [file(1, 1000)], ledger, deps());
    expect(await db.hands.count()).toBe(0);
  });

  it('deja pendiente la que no se pudo completar y sigue con las demás', async () => {
    const db = newDb();
    const ledger: Ledger = {};
    const d = deps(['ID_1.png']);
    expect((await importFolder(db, [file(1, 1), file(2, 2)], ledger, d)).saved).toBe(1);
    expect(ledger).toEqual({ 'ID_1.png': 'pending', 'ID_2.png': 'done' });
    await importFolder(db, [file(1, 1)], ledger, d);
    expect(d.analyze).toHaveBeenCalledTimes(2);
  });

  it('si el lector no está disponible no marca nada', async () => {
    const ledger: Ledger = {};
    await expect(importFolder(newDb(), [file(1, 1)], ledger, { ...deps(), prepare: async () => { throw new Error('sin lector'); } })).rejects.toThrow('sin lector');
    expect(ledger).toEqual({});
  });

  it('las capturas de My stats esperan a que se confirmen y no se leen como manos', async () => {
    const db = newDb();
    const ledger: Ledger = {};
    const d = deps();
    const stats = { ...file(9, 5000, 'stats-1.png'), key: 'stats-1.png|5000' };
    await importFolder(db, [stats], ledger, d);
    expect(ledger).toEqual({ 'stats-1.png|5000': 'pending' });
    expect(d.analyze).not.toHaveBeenCalled();
    await addChunk(db, { startedAt: 5000, resultCny: 1, hands: 1, durationSec: 60, stakes: { sb: 1, bb: 2, straddle: 4, gameType: 'fast' } }, { bytes: new Uint8Array([137, 80, 9]), mime: 'image/png', width: 1, height: 1 });
    await importFolder(db, [stats], ledger, d);
    expect(ledger).toEqual({ 'stats-1.png|5000': 'done' });
  });

  describe('capturas de pantalla a media mano', () => {
    const shot = (n: number, at: number) => ({ ...file(n, at, `Screenshot (${n}).png`), key: `Screenshot (${n}).png|${at}` });
    const draft = (f: IncomingFile, over: object = {}) => ({ ...values(f), playedAt: f.lastModified, estimated: true, ...over });
    const screen = (over: (f: IncomingFile) => object | null) => ({
      ...deps(),
      analyzeScreen: vi.fn(async (f: IncomingFile) => {
        const o = over(f);
        const image = { width: 1, height: 1, data: new Uint8Array(4) };
        return (o ? { kind: 'hand', draft: draft(f, o), image, bytes: new Uint8Array([7]) } : { kind: 'unknown', image }) as unknown as Analysis;
      }),
    });
    const other = { heroCards: [{ rank: '2', suit: 's' }, { rank: '3', suit: 's' }] };

    it('guarda solo el recorte de la mesa y descarta las que no son de póker', async () => {
      const db = newDb();
      const ledger: Ledger = {};
      const d = screen((f) => (f.name.includes('(1)') ? null : {}));
      expect(await importFolder(db, [shot(1, 1000), shot(2, 2000)], ledger, d)).toEqual({ saved: 1, review: 0, estimated: 1 });
      expect(Object.values(ledger)).toEqual(['done', 'done']);
      expect(d.analyze).not.toHaveBeenCalled();
      expect((await db.images.toArray()).map((i) => [...i.bytes])).toEqual([[7]]);
    });

    it('la que enseña My stats espera a que se confirme, y no se pregunta por una sesión ya guardada', async () => {
      const db = newDb();
      const summary = (uncertain: string[] = []) => ({
        ...deps(),
        analyzeScreen: vi.fn(async () => ({ kind: 'summary', draft: { resultCny: 150.06, hands: 17, durationSec: 198, uncertain }, image: { width: 1, height: 1, data: new Uint8Array(4) }, bytes: new Uint8Array([7]) }) as unknown as Analysis),
      });
      const ledger: Ledger = {};
      const d = summary();
      expect((await importFolder(db, [shot(36, 1000)], ledger, d)).saved).toBe(0);
      await importFolder(db, [shot(36, 1000)], ledger, d);
      expect(ledger).toEqual({ 'Screenshot (36).png|1000': 'session' });
      expect(d.analyzeScreen).toHaveBeenCalledTimes(1);
      // La misma sesión guardada desde otro archivo, como `stats`.
      await addChunk(db, { startedAt: 5000, resultCny: 150.06, hands: 17, durationSec: 198, stakes: { sb: 1, bb: 2, straddle: 4, gameType: 'fast' } });
      const again: Ledger = {};
      await importFolder(db, [shot(36, 1000)], again, d);
      expect(Object.values(again)).toEqual(['done']);
      // Con una lectura dudosa se pregunta.
      const unsure: Ledger = {};
      await importFolder(db, [shot(36, 1000)], unsure, summary(['hands']));
      expect(Object.values(unsure)).toEqual(['session']);
    });

    it('se salta la mano que WPT sí dejó guardar, aunque su archivo sea posterior', async () => {
      const db = newDb();
      const r = await importFolder(db, [shot(5, 60_000), file(1, 400_000)], {}, screen(() => ({})));
      expect(r).toEqual({ saved: 1, review: 0, estimated: 0 });
      expect((await db.hands.toArray()).map((h) => h.playedAt)).toEqual([400_000]);
    });

    it('si la de WPT llega otro día de importar, sustituye a la estimada', async () => {
      const db = newDb();
      const d = { ...screen(() => ({ tags: ['estimada'] })) };
      await importFolder(db, [shot(5, 60_000)], {}, d);
      await importFolder(db, [file(1, 400_000)], {}, d);
      expect((await db.hands.toArray()).map((h) => [h.playedAt, h.tags])).toEqual([[400_000, []]]);
      expect(await db.images.count()).toBe(1);
    });

    it('de dos capturas de la misma mano se queda la más avanzada', async () => {
      const db = newDb();
      const flop = ['4', '5', '6'].map((rank) => ({ rank, suit: 'd' }));
      const d = screen((f) => ({ board: f.name.includes('(1)') ? [] : flop }));
      expect((await importFolder(db, [shot(1, 1000), shot(2, 9000)], {}, d)).saved).toBe(1);
      expect((await db.hands.toArray())[0]!.board).toHaveLength(3);
    });

    it('no confunde manos con otras cartas, otro puesto u otro tablero', async () => {
      const db = newDb();
      await importFolder(db, [file(1, 1000)], {}, deps());
      const over = [other, { heroPosition: 'SB' }, { board: [{ rank: '4', suit: 'd' }] }];
      const d = screen((f) => over[Number(/\((\d)\)/.exec(f.name)![1]) - 2]!);
      expect((await importFolder(db, [shot(2, 1000), shot(3, 1000), shot(4, 1000)], {}, d)).saved).toBe(3);
    });

    it('reconoce los nombres que pone Windows, no los de Recortes', () => {
      expect(['Screenshot (3).png', 'Captura de pantalla (12).png'].every(isScreenFile)).toBe(true);
      expect(['Screenshot 2027-01-01 150716.png', 'Captura de pantalla 2026-10-01 123358.png', 'ID_1.png'].some(isScreenFile)).toBe(false);
    });
  });

  it('reconoce los nombres de My stats que pone Windows', () => {
    expect(['stats.png', 'Stats (1).png', 'stats-12.jpg'].every(isStatsFile)).toBe(true);
    expect(['statistics.png', 'stats.pdf', 'ID_1.png'].some(isStatsFile)).toBe(false);
  });
});
