import { mergeNotes, playerKey, type NoteInput } from '../domain/playerNotes';
import { DEFAULT_SETTINGS, type Hand, type HandValues, type PlayerNote, type SessionChunk, type Settings, type StoredImage } from '../domain/types';
import { GLYPH_VERSION, glyphFromString, type RankTemplate } from '../vision/glyph';
import { loadSeedTemplates } from '../vision/seeds';
import type { PtDb, StoredTemplate } from './db';

export type ChunkInput = Omit<SessionChunk, 'id' | 'createdAt' | 'imageId'>;
export type ImageInput = Omit<StoredImage, 'id'>;

export class DuplicateHandError extends Error {
  existingId: string;
  constructor(existingId: string) {
    super('Esta mano ya está guardada');
    this.existingId = existingId;
  }
}

const newId = () => crypto.randomUUID();

export async function getSettings(db: PtDb): Promise<Settings> {
  const row = await db.settings.get('main');
  if (!row) return DEFAULT_SETTINGS;
  return {
    heroName: row.heroName, stakes: row.stakes, currency: row.currency,
    // Ajustes guardados antes de poder ver en USD.
    displayCurrency: row.displayCurrency ?? DEFAULT_SETTINGS.displayCurrency,
    cnyPerUsd: row.cnyPerUsd ?? DEFAULT_SETTINGS.cnyPerUsd,
    dayCutoffHour: row.dayCutoffHour, lastBackupAt: row.lastBackupAt,
    // Ajustes guardados antes de existir la meta semanal.
    weeklyGoalHours: row.weeklyGoalHours ?? DEFAULT_SETTINGS.weeklyGoalHours,
  };
}

export async function saveSettings(db: PtDb, s: Settings): Promise<void> {
  await db.settings.put({ ...s, key: 'main' });
}

/** Sin `image` se guarda un tramo manual, sin captura. */
export async function addChunk(db: PtDb, chunk: ChunkInput, image?: ImageInput): Promise<SessionChunk> {
  const imageId = image ? newId() : undefined;
  const saved: SessionChunk = { ...chunk, id: newId(), ...(imageId ? { imageId } : {}), createdAt: Date.now() };
  await db.transaction('rw', db.chunks, db.images, async () => {
    if (image && imageId) await db.images.add({ ...image, id: imageId });
    await db.chunks.add(saved);
  });
  return saved;
}

/** ¿Hay ya una sesión guardada con esta misma imagen? */
export async function isSavedChunkImage(db: PtDb, bytes: Uint8Array): Promise<boolean> {
  const ids = (await db.chunks.toArray()).flatMap((c) => c.imageId ?? []);
  const images = await db.images.bulkGet(ids);
  return images.some((i) => i && i.bytes.length === bytes.length && i.bytes.every((b, n) => b === bytes[n]));
}

export async function updateChunk(db: PtDb, id: string, patch: Partial<ChunkInput>): Promise<void> {
  await db.chunks.update(id, patch);
}

export async function deleteChunk(db: PtDb, id: string): Promise<void> {
  await db.transaction('rw', db.chunks, db.images, async () => {
    const c = await db.chunks.get(id);
    if (!c) return;
    await db.chunks.delete(id);
    if (c.imageId) await db.images.delete(c.imageId);
  });
}

export async function findSimilarChunk(
  db: PtDb,
  c: Pick<SessionChunk, 'resultCny' | 'hands' | 'durationSec'>,
): Promise<SessionChunk | undefined> {
  // Sin mirar el día: la fecha sale del archivo, y la misma sesión capturada dos veces puede caer en otro.
  const all = await db.chunks.toArray();
  return all.find(
    (x) => x.resultCny === c.resultCny && x.hands === c.hands && x.durationSec === c.durationSec,
  );
}

export async function findHandByHandId(db: PtDb, handId: string): Promise<Hand | undefined> {
  return db.hands.where('handId').equals(handId).first();
}

/** Sin `image` se guarda una mano manual, sin captura. */
export async function addHand(db: PtDb, values: HandValues, image?: ImageInput): Promise<Hand> {
  const imageId = image ? newId() : undefined;
  const saved: Hand = { ...values, id: newId(), ...(imageId ? { imageId } : {}), createdAt: Date.now() };
  await db.transaction('rw', db.hands, db.images, async () => {
    const existing = await findHandByHandId(db, values.handId);
    if (existing) throw new DuplicateHandError(existing.id);
    if (image && imageId) await db.images.add({ ...image, id: imageId });
    await db.hands.add(saved);
  });
  return saved;
}

export async function updateHand(db: PtDb, id: string, values: HandValues): Promise<void> {
  await db.transaction('rw', db.hands, async () => {
    const current = await db.hands.get(id);
    if (!current) return;
    const clash = await findHandByHandId(db, values.handId);
    if (clash && clash.id !== id) throw new DuplicateHandError(clash.id);
    await db.hands.put({ ...current, ...values, allin: values.allin });
  });
}

/** Pone o quita una etiqueta (p. ej. "cooler") sin tocar el resto de los datos de la mano. */
/** `opposite`: etiqueta que no puede convivir con esta (p. ej. "bien jugada" y "mal jugada"); al poner una se quita la otra. */
export async function setHandTag(db: PtDb, id: string, tag: string, on: boolean, opposite?: string): Promise<void> {
  await db.transaction('rw', db.hands, async () => {
    const current = await db.hands.get(id);
    if (!current) return;
    const tags = current.tags.filter((t) => t !== tag && !(on && t === opposite));
    await db.hands.put({ ...current, tags: on ? [...tags, tag] : tags });
  });
}

/** Pone a cada mano las etiquetas (sustituyen a las que tuviera) y la puntuación, si viene. En `ratedDays` pasa a mandar la calificación que sale de las manos: se quita la escrita a mano. */
export async function applyReview(db: PtDb, changes: { id: string; tags: string[]; score?: number }[], ratedDays: string[]): Promise<void> {
  await db.transaction('rw', db.hands, db.dayRatings, async () => {
    for (const { id, tags, score } of changes) await db.hands.update(id, { tags, ...(score === undefined ? {} : { score }) });
    await db.dayRatings.bulkDelete(ratedDays);
  });
}

export async function deleteHand(db: PtDb, id: string): Promise<void> {
  await db.transaction('rw', db.hands, db.images, async () => {
    const h = await db.hands.get(id);
    if (!h) return;
    await db.hands.delete(id);
    if (h.imageId) await db.images.delete(h.imageId);
  });
}

/** Guarda las notas que no estén ya (así se puede pegar dos veces la misma respuesta) y, a las que ya estaban, les pone el color que traigan. Devuelve cuántas entraron. */
export async function addPlayerNotes(db: PtDb, notes: NoteInput[]): Promise<number> {
  return db.transaction('rw', db.playerNotes, async () => {
    const known = await db.playerNotes.toArray();
    const { fresh, recolored } = mergeNotes(known, notes);
    // El color que elegí para un jugador vale también para sus notas nuevas.
    const own = new Map(known.filter((n) => n.ownColor).map((n) => [playerKey(n.player), n.ownColor]));
    await db.playerNotes.bulkAdd(fresh.map((n) => {
      const ownColor = own.get(playerKey(n.player));
      return { ...n, ...(ownColor ? { ownColor } : {}), id: newId(), createdAt: Date.now() };
    }));
    for (const { id, color } of recolored) await db.playerNotes.update(id, { color });
    return fresh.length;
  });
}

export async function updatePlayerNote(db: PtDb, id: string, patch: Pick<NoteInput, 'player' | 'text'>): Promise<void> {
  await db.playerNotes.update(id, patch);
}

/** Elige a mano el color de un jugador; sin `color` vuelve a mandar el de la IA. */
export async function setPlayerColor(db: PtDb, player: string, color: PlayerNote['ownColor']): Promise<void> {
  await db.transaction('rw', db.playerNotes, async () => {
    const notes = (await db.playerNotes.toArray()).filter((n) => playerKey(n.player) === playerKey(player));
    for (const n of notes) await db.playerNotes.update(n.id, { ownColor: color });
  });
}

export async function deletePlayerNote(db: PtDb, id: string): Promise<void> {
  await db.playerNotes.delete(id);
}

/** Pone a mano la calificación de un día; `null` la quita y vuelve a mandar la de sus manos. */
export async function setDayRating(db: PtDb, day: string, rating: number | null): Promise<void> {
  if (rating === null) await db.dayRatings.delete(day);
  else await db.dayRatings.put({ id: day, rating, manual: true });
}

export async function addTemplates(db: PtDb, ts: Omit<StoredTemplate, 'id'>[]): Promise<void> {
  if (ts.length) await db.rankTemplates.bulkAdd(ts.map((t) => ({ ...t, id: newId() })));
}

export async function loadTemplates(db: PtDb): Promise<RankTemplate[]> {
  const stored = await db.rankTemplates.toArray();
  // Las cartas de asiento se recortan distinto desde la versión 2: las aprendidas antes ya no se
  // parecen a lo que se extrae ahora y solo meterían ruido. Las comunitarias no cambiaron.
  const current = stored.filter((t) => t.sizeClass === 'board' || t.v === GLYPH_VERSION);
  return [...loadSeedTemplates(), ...current.map((t) => ({ rank: t.rank, sizeClass: t.sizeClass, glyph: glyphFromString(t.glyph) }))];
}
