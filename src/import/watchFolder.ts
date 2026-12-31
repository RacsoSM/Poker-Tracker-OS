import type { PtDb } from '../db/db';
import { addHand, DuplicateHandError, findHandByHandId } from '../db/repo';
import type { HandValues } from '../domain/types';
import type { HandDraft } from '../parsers/hand';
import type { Analysis, IncomingFile } from './pipeline';
import { syntheticHandId } from './syntheticId';

// Lee las manos nuevas de la carpeta donde se juntan las capturas que descarga WPT (ID_<número>.png).
// Aquí está la lógica, sin navegador: el permiso de la carpeta y la interfaz van en `ui/folderImport.ts`.

export interface FolderFile { name: string; getFile(): Promise<File> }

/** Qué se sabe de cada archivo: `done`, ya no se mira más (aunque luego se borre la mano); `pending`, hay que completarlo a mano. */
export type Ledger = Record<string, 'done' | 'pending'>;

export interface FolderResult { saved: number; review: number }

export const isHandFile = (name: string) => /^ID_\d+.*\.(png|jpe?g|webp)$/i.test(name);

export async function readFolderFile(f: FolderFile): Promise<IncomingFile> {
  const file = await f.getFile();
  return {
    bytes: new Uint8Array(await file.arrayBuffer()),
    mime: file.type || 'image/png',
    lastModified: file.lastModified,
    name: f.name,
    playedAt: file.lastModified,
  };
}

export interface ImportDeps {
  analyze: (f: IncomingFile) => Promise<Analysis>;
  toValues: (d: HandDraft) => HandValues | null;
  /** Si el lector falta (sin internet la primera vez), lanza y no se marca ningún archivo. */
  prepare?: () => Promise<unknown>;
  isReview?: (v: HandValues) => boolean;
  onLedger?: (l: Ledger) => void;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

/** Guarda las manos que falten y devuelve cuántas entraron. Las que el lector no pudo completar quedan `pending`. */
export async function importFolder(db: PtDb, files: FolderFile[], ledger: Ledger, deps: ImportDeps): Promise<FolderResult> {
  const mark = (name: string, state: 'done' | 'pending') => {
    if (ledger[name] === state) return;
    ledger[name] = state;
    deps.onLedger?.(ledger);
  };
  // Primero se descartan las que ya están guardadas: es rápido, leer una captura tarda segundos.
  const fresh: FolderFile[] = [];
  const times = new Map<string, number>();
  for (const f of files) {
    if (!isHandFile(f.name) || ledger[f.name] === 'done') continue;
    const file = await readFolderFile(f);
    if (await findHandByHandId(db, syntheticHandId(file.bytes))) mark(f.name, 'done');
    else if (ledger[f.name] !== 'pending') {
      fresh.push(f);
      times.set(f.name, file.lastModified);
    }
  }
  const result: FolderResult = { saved: 0, review: 0 };
  if (!fresh.length) return result;
  fresh.sort((a, b) => times.get(a.name)! - times.get(b.name)!);
  await deps.prepare?.();
  for (const [i, f] of fresh.entries()) {
    if (deps.signal?.aborted) break;
    deps.onProgress?.(i, fresh.length);
    const file = await readFolderFile(f);
    let values: HandValues | null = null;
    let analysis: Analysis | null = null;
    try {
      analysis = await deps.analyze(file);
      if (analysis.kind === 'hand') values = deps.toValues(analysis.draft);
    } catch (e) {
      console.error(`No se pudo leer ${f.name}`, e);
    }
    if (!values || !analysis) {
      mark(f.name, 'pending');
      continue;
    }
    try {
      await addHand(db, values, { bytes: file.bytes, mime: file.mime, width: analysis.image.width, height: analysis.image.height });
      result.saved++;
      if (deps.isReview?.(values)) result.review++;
    } catch (e) {
      if (!(e instanceof DuplicateHandError)) throw e;
    }
    mark(f.name, 'done');
  }
  return result;
}
