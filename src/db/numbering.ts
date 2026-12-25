import type { Hand } from '../domain/types';
import type { PtDb } from './db';

/** El número más alto que se ha usado: así no se repite el de una mano borrada. */
const LAST_KEY = 'lastHandNum';

const lastUsed = async (db: PtDb) => Number((await db.syncMeta.get(LAST_KEY))?.value ?? 0);

/** Anota que un número ya se usó, aunque la mano no esté (o ya no esté) en este dispositivo. */
export async function reserveHandNum(db: PtDb, num: number): Promise<void> {
  await db.transaction('rw', db.syncMeta, async () => {
    if (num > (await lastUsed(db))) await db.syncMeta.put({ key: LAST_KEY, value: String(num) });
  });
}

const older = (a: Hand, b: Hand) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);

/**
 * Da número a las manos que no lo tienen, por hora de la mano. Un número dado no cambia, salvo que dos dispositivos
 * dieran el mismo a manos distintas antes de sincronizarse: lo conserva la que se guardó primero (la misma en todos los dispositivos).
 */
export async function numberHands(db: PtDb): Promise<void> {
  await db.transaction('rw', db.hands, db.syncMeta, async () => {
    const hands = await db.hands.toArray();
    const owner = new Map<number, Hand>();
    for (const h of [...hands].sort(older)) if (h.num !== undefined && !owner.has(h.num)) owner.set(h.num, h);
    const pending = hands.filter((h) => h.num === undefined || owner.get(h.num) !== h).sort((a, b) => a.playedAt - b.playedAt || older(a, b));
    let last = [...owner.keys()].reduce((max, n) => Math.max(max, n), await lastUsed(db));
    for (const h of pending) await db.hands.update(h.id, { num: ++last });
    await reserveHandNum(db, last);
  });
}

export async function countUnnumbered(db: PtDb): Promise<number> {
  return (await db.hands.count()) - (await db.hands.where('num').above(0).count());
}
