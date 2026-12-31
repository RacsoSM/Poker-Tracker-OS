import { strToU8, zipSync } from 'fflate';
import { toBlob } from '../image/blob';
import { saveFile } from './download';
import type { NamedImage } from './shareHand';

/** Lo que va en una subcarpeta: el texto del análisis y las capturas. */
export interface FolderBatch { folder: string; text: string; images: NamedImage[] }

export type SaveOutcome = { kind: 'folder'; root: string; folders: string[] } | { kind: 'zip'; name: string } | { kind: 'cancelled' };

// Tipos mínimos de la File System Access API (Chrome y Edge en el ordenador), que aún no vienen en lib.dom.
interface WritableLike { write(data: Blob | string): Promise<void>; close(): Promise<void> }
interface FileHandleLike { createWritable(): Promise<WritableLike> }
export interface DirHandleLike {
  name: string;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandleLike>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandleLike>;
  removeEntry?(name: string, opts?: { recursive?: boolean }): Promise<void>;
  queryPermission?(opts: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(opts: { mode: 'readwrite' }): Promise<PermissionState>;
}
type PickerWindow = { showDirectoryPicker?: (opts?: { id?: string; mode?: 'readwrite'; startIn?: string }) => Promise<DirHandleLike> };

export const canPickFolder = (w: object = window): boolean => typeof (w as PickerWindow).showDirectoryPicker === 'function';

// La carpeta elegida se recuerda en una base aparte: la principal se sincroniza y un acceso a carpeta no se puede subir.
const DB_NAME = 'poker-tracker-local';
const STORE = 'handles';
// La clave cambió al pasar de Descargas\tandas a Escritorio\tandas: así la carpeta vieja se olvida y se vuelve a preguntar.
const KEY = 'batchFolderDesktop';

function openLocal(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openLocal();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function getSavedFolder(): Promise<DirHandleLike | undefined> {
  try {
    return (await withStore('readonly', (s) => s.get(KEY))) as DirHandleLike | undefined;
  } catch {
    return undefined;
  }
}

export async function rememberFolder(dir: DirHandleLike): Promise<void> {
  await withStore('readwrite', (s) => s.put(dir, KEY));
}

export async function forgetFolder(): Promise<void> {
  await withStore('readwrite', (s) => s.delete(KEY));
}

/** Pide al usuario la carpeta donde dejar las tandas (Escritorio\tandas): el selector se abre en el Escritorio y la recuerda. */
export async function pickFolder(w: object = window): Promise<DirHandleLike | undefined> {
  try {
    const dir = await (w as PickerWindow).showDirectoryPicker!({ id: 'tandas-escritorio', mode: 'readwrite', startIn: 'desktop' });
    await rememberFolder(dir);
    return dir;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return undefined;
    throw e;
  }
}

async function hasWriteAccess(dir: DirHandleLike): Promise<boolean> {
  const opts = { mode: 'readwrite' } as const;
  if (!dir.queryPermission) return true;
  if ((await dir.queryPermission(opts)) === 'granted') return true;
  return (await dir.requestPermission?.(opts)) === 'granted';
}

const extOf = (mime: string) => mime.split('/')[1] ?? 'png';

/** Escribe cada tanda en su subcarpeta: analisis.txt y mano-NN.png. Si la subcarpeta ya existía, se vacía antes. */
export async function writeBatches(root: DirHandleLike, batches: FolderBatch[]): Promise<string[]> {
  const written: string[] = [];
  for (const b of batches) {
    try {
      await root.removeEntry?.(b.folder, { recursive: true });
    } catch {
      // no existía
    }
    const dir = await root.getDirectoryHandle(b.folder, { create: true });
    const files: [string, Blob | string][] = [
      ['analisis.txt', b.text],
      ...b.images.map(({ image, name }) => [`${name}.${extOf(image.mime)}`, toBlob(image.bytes, image.mime)] as [string, Blob]),
    ];
    for (const [name, data] of files) {
      const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await w.write(data);
      await w.close();
    }
    written.push(b.folder);
  }
  return written;
}

/** Sin acceso a carpetas (Firefox, móvil): un zip con una subcarpeta por tanda, que cae en Descargas. */
export function zipBatches(batches: FolderBatch[]): Uint8Array {
  const tree: Record<string, Record<string, Uint8Array>> = {};
  for (const b of batches) {
    tree[b.folder] = {
      'analisis.txt': strToU8(b.text),
      ...Object.fromEntries(b.images.map(({ image, name }) => [`${name}.${extOf(image.mime)}`, image.bytes])),
    };
  }
  return zipSync(tree, { level: 0 });
}

/**
 * Guarda las tandas en la carpeta recordada (la pide la primera vez o si se pide cambiarla).
 * Debe llamarse justo al tocar un botón: el navegador solo abre el selector o pide permiso en respuesta a un toque.
 */
export async function saveBatchesToFolder(batches: FolderBatch[], opts: { zipName: string; chooseAgain?: boolean }, w: object = window): Promise<SaveOutcome> {
  if (!canPickFolder(w)) {
    saveFile(zipBatches(batches), opts.zipName, 'application/zip');
    return { kind: 'zip', name: opts.zipName };
  }
  let dir = opts.chooseAgain ? undefined : await getSavedFolder();
  if (dir && !(await hasWriteAccess(dir))) dir = undefined;
  dir ??= await pickFolder(w);
  if (!dir) return { kind: 'cancelled' };
  const folders = await writeBatches(dir, batches);
  return { kind: 'folder', root: dir.name, folders };
}
