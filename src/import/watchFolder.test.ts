import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { PtDb } from '../db/db';
import { addChunk, deleteHand } from '../db/repo';
import type { HandValues } from '../domain/types';
import type { Analysis, IncomingFile } from './pipeline';
import { syntheticHandId } from './syntheticId';
import { importFolder, isStatsFile, type FolderFile, type Ledger } from './watchFolder';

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
  return { analyze, toValues: (d: unknown) => d as HandValues | null };
};

describe('carpeta de manos', () => {
  it('guarda las nuevas por orden, con la hora del archivo, y no las vuelve a leer', async () => {
    const db = newDb();
    const ledger: Ledger = {};
    const d = deps();
    const files = [file(2, 2000), file(1, 1000), file(3, 3000, 'foto.png')];
    expect(await importFolder(db, files, ledger, d)).toEqual({ saved: 2, review: 0 });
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
    expect(await importFolder(db, [file(1, 1000)], ledger, d)).toEqual({ saved: 0, review: 0 });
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

  it('reconoce los nombres de My stats que pone Windows', () => {
    expect(['stats.png', 'Stats (1).png', 'stats-12.jpg'].every(isStatsFile)).toBe(true);
    expect(['statistics.png', 'stats.pdf', 'ID_1.png'].some(isStatsFile)).toBe(false);
  });
});
