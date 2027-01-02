import type { PtDb } from '../db/db';
import { addHand, deleteHand, DuplicateHandError, findHandByHandId, findSimilarChunk, isSavedChunkImage } from '../db/repo';
import type { HandValues } from '../domain/types';
import type { HandDraft } from '../parsers/hand';
import type { Analysis, IncomingFile } from './pipeline';
import { syntheticHandId } from './syntheticId';
import { findEstimates, findTwin } from './twin';

// Lee las manos nuevas de la carpeta donde se juntan las capturas que descarga WPT (ID_<número>.png)
// y las de pantalla completa que hice a media mano con Windows + Impr Pant.
// Aquí está la lógica, sin navegador: el permiso de la carpeta y la interfaz van en `ui/folderImport.ts`.

/** `key`: con qué nombre se apunta en la lista de vistos; el del archivo si no se dice otro. */
export interface FolderFile { name: string; key?: string; getFile(): Promise<File> }

/** Qué se sabe de cada archivo: `done`, ya no se mira más (aunque luego se borre la mano); `pending`, hay que completarlo o confirmarlo a mano;
 *  `session`, lo mismo para una captura de pantalla con «My stats», que por el nombre no se distingue de una mano. */
export type FileState = 'done' | 'pending' | 'session';
export type Ledger = Record<string, FileState>;

/** `estimated`: cuántas de las guardadas salen de una captura a media mano. */
export interface FolderResult { saved: number; review: number; estimated: number }

export const isHandFile = (name: string) => /^ID_\d+.*\.(png|jpe?g|webp)$/i.test(name);
/** Captura de «My stats», guardada con el nombre `stats` (stats.png, stats (1).png, stats-2.png…). */
export const isStatsFile = (name: string) => /^stats[\s\-_()\d]*\.(png|jpe?g|webp)$/i.test(name);

/** Las de Windows + Impr Pant: «Screenshot (3).png» o «Captura de pantalla (3).png». Las de la herramienta Recortes llevan fecha en el nombre. */
export const isScreenFile = (name: string) => /^(screenshot|captura de pantalla) \(\d+\)\.png$/i.test(name);

export const fileKey = (f: FolderFile) => f.key ?? f.name;

export async function readFolderFile(f: FolderFile): Promise<IncomingFile> {
  const file = await f.getFile();
  return {
    bytes: new Uint8Array(await file.arrayBuffer()),
    mime: file.type || 'image/png',
    lastModified: file.lastModified,
    name: f.name,
    playedAt: file.lastModified,
    folderKey: fileKey(f),
  };
}

export interface ImportDeps {
  analyze: (f: IncomingFile) => Promise<Analysis>;
  analyzeScreen: (f: IncomingFile) => Promise<Analysis>;
  toValues: (d: HandDraft) => HandValues | null;
  /** Si el lector falta (sin internet la primera vez), lanza y no se marca ningún archivo. */
  prepare?: () => Promise<unknown>;
  isReview?: (v: HandValues) => boolean;
  /** Apunta un archivo. Solo ese: mientras se leen las manos, los demás se pueden confirmar o descartar en la app. */
  onMark?: (key: string, state: FileState) => void;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

/** La sesión de una captura ya está guardada: la misma imagen, u otra del mismo «My stats» leída sin dudas. */
export async function isSavedSession(db: PtDb, a: Analysis & { kind: 'summary' }): Promise<boolean> {
  if (a.bytes && (await isSavedChunkImage(db, a.bytes))) return true;
  const { resultCny, hands, durationSec, uncertain } = a.draft;
  if (uncertain.length || resultCny === null || hands === null || durationSec === null) return false;
  return (await findSimilarChunk(db, { resultCny, hands, durationSec })) !== undefined;
}

/** Guarda las manos que falten y devuelve cuántas entraron. Las que el lector no pudo completar quedan `pending`. */
export async function importFolder(db: PtDb, files: FolderFile[], ledger: Ledger, deps: ImportDeps): Promise<FolderResult> {
  const mark = (name: string, state: FileState) => {
    if (ledger[name] === state) return;
    ledger[name] = state;
    deps.onMark?.(name, state);
  };
  // Primero se descartan las que ya están guardadas: es rápido, leer una captura tarda segundos.
  const fresh: FolderFile[] = [];
  const times = new Map<string, number>();
  for (const f of files) {
    const key = fileKey(f);
    if (ledger[key] === 'done' || ledger[key] === 'session') continue;
    if (isStatsFile(f.name)) {
      // De las sesiones salen las ganancias totales: nunca se guardan sin que se confirmen los datos.
      mark(key, (await isSavedChunkImage(db, (await readFolderFile(f)).bytes)) ? 'done' : 'pending');
      continue;
    }
    if (!isHandFile(f.name) && !isScreenFile(f.name)) continue;
    const file = await readFolderFile(f);
    if (await findHandByHandId(db, syntheticHandId(file.bytes))) mark(key, 'done');
    else if (ledger[key] !== 'pending') {
      fresh.push(f);
      times.set(f.name, file.lastModified);
    }
  }
  const result: FolderResult = { saved: 0, review: 0, estimated: 0 };
  if (!fresh.length) return result;
  // Las capturas de pantalla van al final, para saltarse las de manos que WPT sí dejó guardar, y de la
  // última a la primera: si hay dos de la misma mano, se queda la más avanzada.
  const time = (f: FolderFile) => (isScreenFile(f.name) ? 1e15 - times.get(f.name)! : times.get(f.name)!);
  fresh.sort((a, b) => time(a) - time(b));
  await deps.prepare?.();
  for (const [i, f] of fresh.entries()) {
    if (deps.signal?.aborted) break;
    deps.onProgress?.(i, fresh.length);
    const key = fileKey(f);
    const screen = isScreenFile(f.name);
    const file = await readFolderFile(f);
    let values: HandValues | null = null;
    let analysis: Analysis | null = null;
    try {
      analysis = await (screen ? deps.analyzeScreen : deps.analyze)(file);
      if (analysis.kind === 'hand') values = deps.toValues(analysis.draft);
    } catch (e) {
      console.error(`No se pudo leer ${f.name}`, e);
    }
    // Las sesiones no se guardan sin confirmarlas, tampoco estas; y si ya está guardada, no se pregunta.
    if (screen && analysis?.kind === 'summary') {
      mark(key, (await isSavedSession(db, analysis)) ? 'done' : 'session');
      continue;
    }
    // Una captura de pantalla sin mesa es de otra cosa. Y si la mano ya está guardada, no hace falta.
    if (screen && analysis && (analysis.kind !== 'hand' || (await findTwin(db, analysis.draft)))) {
      mark(key, 'done');
      continue;
    }
    if (!values || analysis?.kind !== 'hand') {
      mark(key, 'pending');
      continue;
    }
    try {
      await addHand(db, values, { bytes: analysis.bytes ?? file.bytes, mime: file.mime, width: analysis.image.width, height: analysis.image.height });
      if (!screen) for (const h of await findEstimates(db, values)) await deleteHand(db, h.id);
      result.saved++;
      if (deps.isReview?.(values)) result.review++;
      if (analysis.draft.estimated) result.estimated++;
    } catch (e) {
      if (!(e instanceof DuplicateHandError)) throw e;
    }
    mark(key, 'done');
  }
  return result;
}
