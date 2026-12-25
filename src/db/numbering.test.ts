import { describe, expect, it } from 'vitest';
import { syncOnce } from '../sync/engine';
import { memoryRemote } from '../test/memoryRemote';
import type { HandValues } from '../domain/types';
import { exportBackup, importBackup } from './backup';
import { PtDb } from './db';
import { countUnnumbered, numberHands } from './numbering';
import { addHand, deleteHand, updateHand } from './repo';

const newDb = () => new PtDb(`test-${crypto.randomUUID()}`);
const values = (n: number): HandValues => ({
  handId: `m${n}`, playedAt: new Date(2026, 11, 1 + n, 12).getTime(), heroPosition: 'HJ',
  heroCards: [{ rank: 'A', suit: 'd' }, { rank: '8', suit: 'c' }], board: [], heroResultCny: -28, kind: 'study', tags: [],
});
const nums = async (db: PtDb) => Object.fromEntries((await db.hands.toArray()).map((h) => [h.handId, h.num]));

describe('número de las manos', () => {
  it('numera las guardadas por fecha, sigue la cuenta entre días y no cambia ni reutiliza números', async () => {
    const db = newDb();
    await addHand(db, values(5));
    const first = await addHand(db, values(2));
    expect(await countUnnumbered(db)).toBe(2);
    await numberHands(db);
    expect(await nums(db)).toEqual({ m2: 1, m5: 2 });

    await addHand(db, values(1)); // de un día anterior: no mueve a las demás
    const last = await addHand(db, values(9));
    await numberHands(db);
    expect(await nums(db)).toEqual({ m2: 1, m5: 2, m1: 3, m9: 4 });

    await updateHand(db, first.id, { ...values(2), note: 'x' });
    await deleteHand(db, last.id);
    await addHand(db, values(10));
    await numberHands(db);
    expect(await nums(db)).toEqual({ m2: 1, m5: 2, m1: 3, m10: 5 });
  });

  it('dos dispositivos comparten la cuenta, también tras borrar la última', async () => {
    const remote = memoryRemote();
    const phone = newDb();
    const pc = newDb();
    await addHand(phone, values(1));
    const second = await addHand(phone, values(2));
    await syncOnce(phone, remote, 'u');
    await deleteHand(phone, second.id);
    await syncOnce(phone, remote, 'u');
    await addHand(pc, values(3));
    await syncOnce(pc, remote, 'u');
    expect(await nums(pc)).toEqual({ m1: 1, m3: 3 });
  });

  it('si dos dispositivos dieron el mismo número a manos distintas, acaban de acuerdo y sin repetir', async () => {
    const remote = memoryRemote();
    const phone = newDb();
    const pc = newDb();
    await addHand(phone, values(1));
    await numberHands(phone);
    await new Promise((r) => setTimeout(r, 5));
    await addHand(pc, values(2));
    await numberHands(pc);
    for (const db of [pc, phone, pc, phone]) await syncOnce(db, remote, 'u');
    expect(await nums(phone)).toEqual({ m1: 1, m2: 2 });
    expect(await nums(pc)).toEqual(await nums(phone));
    expect(await phone.outbox.count()).toBe(0);
  });

  it('un dispositivo atrasado que numeró por su cuenta adopta los números de la nube', async () => {
    const remote = memoryRemote();
    const phone = newDb();
    const pc = newDb();
    const shared = await addHand(phone, values(5));
    await addHand(phone, values(1));
    await syncOnce(phone, remote, 'u');
    // La PC tiene la mano de antes de haber números y le falta la otra: sin conexión le da el #1.
    await pc.applyRemote([pc.hands], () => pc.hands.put(shared));
    await numberHands(pc);
    expect(await nums(pc)).toEqual({ m5: 1 });
    await syncOnce(pc, remote, 'u');
    await syncOnce(phone, remote, 'u');
    expect(await nums(phone)).toEqual({ m1: 1, m5: 2 });
    expect(await nums(pc)).toEqual({ m1: 1, m5: 2 });
  });

  it('una edición desde una versión sin números no se los quita a la mano', async () => {
    const remote = memoryRemote();
    const phone = newDb();
    const h = await addHand(phone, values(1));
    await syncOnce(phone, remote, 'u');
    const { num: _num, ...old } = (await phone.hands.get(h.id))!;
    await remote.putRecords([{ kind: 'hand', id: h.id, json: JSON.stringify({ ...old, note: 'vieja' }), deleted: false }]);
    await syncOnce(phone, remote, 'u');
    await syncOnce(phone, remote, 'u');
    expect(await phone.hands.get(h.id)).toMatchObject({ num: 1, note: 'vieja' });
    expect(JSON.parse(remote.records.find((r) => r.id === h.id)!.json).num).toBe(1);
  });

  it('la copia de seguridad guarda los números y al combinar no quita el suyo a una mano de aquí', async () => {
    const a = newDb();
    await addHand(a, values(1));
    await numberHands(a);
    const zip = await exportBackup(a);
    const b = newDb();
    await importBackup(b, zip, 'replace');
    expect(await nums(b)).toEqual({ m1: 1 });
    const c = newDb();
    await addHand(c, values(2));
    await numberHands(c);
    await importBackup(c, zip, 'merge');
    await numberHands(c);
    expect(await nums(c)).toEqual({ m2: 1, m1: 2 });
  });
});
