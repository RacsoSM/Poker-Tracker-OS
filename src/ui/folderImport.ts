import { useSyncExternalStore } from 'react';
import type { PtDb } from '../db/db';
import { getSettings, loadTemplates } from '../db/repo';
import { decodeImageFile } from '../import/decodeImage';
import { analyzeFile, analyzeScreen, type IncomingFile } from '../import/pipeline';
import { fileKey, importFolder, isHandFile, isScreenFile, isStatsFile, readFolderFile, type FileState, type FolderFile, type FolderResult, type Ledger } from '../import/watchFolder';
import { getBrowserEngine } from '../ocr/loader';
import { firstSync } from '../sync/runner';
import { autoHandValues, REVIEW_TAG } from './components/handValidation';
import { canPickFolder, withStore } from './saveToFolder';

/** Lo que se usa de FileSystemDirectoryHandle (Chrome y Edge en el ordenador). */
export interface WatchedDir {
  name: string;
  values(): AsyncIterable<{ kind: 'file' | 'directory'; name: string; getFile?(): Promise<File> }>;
  queryPermission(opts: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(opts: { mode: 'read' }): Promise<PermissionState>;
}

export interface FolderState {
  folder: string | null;
  /** El navegador pide que se vuelva a permitir la carpeta con un toque. */
  needsPermission: boolean;
  progress: { done: number; total: number } | null;
  last: FolderResult | null;
  /** Manos a las que les falta un dato. */
  pending: number;
  /** Capturas de «My stats» sin confirmar. */
  sessions: number;
  error: string | null;
}

const INITIAL: FolderState = { folder: null, needsPermission: false, progress: null, last: null, pending: 0, sessions: 0, error: null };
let state = INITIAL;
const listeners = new Set<() => void>();
function set(patch: Partial<FolderState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useFolderImport(): FolderState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

const HANDLE_KEY = 'handsFolder';
// Qué archivos ya se miraron. Va por navegador, como el permiso de la carpeta.
const LEDGER_KEY = 'hands-folder-files';

function loadLedger(): Ledger {
  try {
    return JSON.parse(localStorage.getItem(LEDGER_KEY) ?? '{}') as Ledger;
  } catch {
    return {};
  }
}
function saveLedger(l: Ledger) {
  try {
    localStorage.setItem(LEDGER_KEY, JSON.stringify(l));
  } catch {
    // sin sitio: la huella de cada captura sigue evitando las repetidas
  }
}

/** Cambia solo esos archivos en la lista guardada, que puede haber cambiado desde que se leyó (leer las manos tarda minutos). */
function markFiles(keys: string[], value: FileState): Ledger {
  const ledger = loadLedger();
  for (const k of keys) ledger[k] = value;
  saveLedger(ledger);
  return ledger;
}

let attached: PtDb | null = null;
let dir: WatchedDir | null = null;
let running: Promise<void> | null = null;
let synced = false;

async function listFiles(d: WatchedDir): Promise<FolderFile[]> {
  const out: FolderFile[] = [];
  for await (const e of d.values()) {
    if (e.kind !== 'file') continue;
    if (isHandFile(e.name)) out.push({ name: e.name, getFile: () => e.getFile!() });
    // Las de «My stats» y las de pantalla pueden repetir nombre: se distinguen también por la fecha.
    else if (isStatsFile(e.name) || isScreenFile(e.name)) out.push({ name: e.name, key: `${e.name}|${(await e.getFile!()).lastModified}`, getFile: () => e.getFile!() });
  }
  return out;
}

export type PendingKind = 'hands' | 'sessions';
/** De qué hay que pedir confirmación, o null si el archivo no espera nada. */
const waiting = (name: string, state: FileState | undefined): PendingKind | null => {
  if (state === 'session' || (state === 'pending' && isStatsFile(name))) return 'sessions';
  return state === 'pending' ? 'hands' : null;
};
const pendingFiles = (files: FolderFile[], ledger: Ledger, kind: PendingKind) => files.filter((f) => waiting(f.name, ledger[fileKey(f)]) === kind);
const countPending = (files: FolderFile[], ledger: Ledger) =>
  ({ pending: pendingFiles(files, ledger, 'hands').length, sessions: pendingFiles(files, ledger, 'sessions').length });

async function scan(db: PtDb, d: WatchedDir): Promise<void> {
  if ((await d.queryPermission({ mode: 'read' })) !== 'granted') {
    set({ needsPermission: true });
    return;
  }
  set({ needsPermission: false, error: null });
  // En un dispositivo nuevo, sin esperar a que bajen las manos de la nube se guardarían repetidas.
  if (!synced) {
    if (!(await firstSync()) && (await db.hands.count()) === 0) {
      set({ error: 'Espero a sincronizar tus manos antes de leer la carpeta, para no repetirlas.' });
      return;
    }
    synced = true;
  }
  const files = await listFiles(d);
  const ledger = loadLedger();
  const readDeps = async () => {
    const { heroName, stakes } = await getSettings(db);
    return { engine: await getBrowserEngine(), decode: decodeImageFile, templates: await loadTemplates(db), heroName, stakes };
  };
  try {
    const result = await importFolder(db, files, ledger, {
      prepare: getBrowserEngine,
      analyze: async (f) => analyzeFile(f, await readDeps()),
      analyzeScreen: async (f) => analyzeScreen(f, await readDeps()),
      toValues: autoHandValues,
      isReview: (v) => v.tags.includes(REVIEW_TAG),
      onMark: (key, value) => set(countPending(files, markFiles([key], value))),
      onProgress: (done, total) => set({ progress: { done, total } }),
    });
    if (result.saved) set({ last: result });
  } finally {
    set({ progress: null, ...countPending(files, loadLedger()) });
  }
}

/** Mira la carpeta y guarda las manos nuevas. Con dos pestañas abiertas solo lo hace una. */
export function scanFolder(): Promise<void> {
  if (!attached || !dir) return Promise.resolve();
  if (running) return running;
  const db = attached;
  const d = dir;
  const work = async () => {
    try {
      await scan(db, d);
    } catch (e) {
      const missing = e instanceof DOMException && e.name === 'NotFoundError';
      set({ error: missing ? `No encuentro la carpeta «${d.name}». Vuelve a elegirla en Ajustes.` : e instanceof Error ? e.message : String(e) });
    }
  };
  running = (navigator.locks ? navigator.locks.request('hands-folder', { ifAvailable: true }, async (lock) => { if (lock) await work(); }) : work())
    .finally(() => { running = null; });
  return running;
}

/** Al abrir la app y cada vez que se vuelve a ella. Devuelve la función que lo desconecta. */
export function attachFolderImport(db: PtDb): () => void {
  if (!canPickFolder()) return () => {};
  attached = db;
  void withStore('readonly', (s) => s.get(HANDLE_KEY)).then((h) => {
    if (!h || attached !== db) return;
    dir = h as WatchedDir;
    set({ folder: dir.name });
    return scanFolder();
  }).catch((e: unknown) => console.error('No se pudo abrir la carpeta de manos', e));
  const onVisible = () => { if (document.visibilityState === 'visible') void scanFolder(); };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', onVisible);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', onVisible);
    attached = null;
  };
}

/** Elegir la carpeta. Solo en respuesta a un toque. */
export async function connectFolder(): Promise<void> {
  const pick = (window as unknown as { showDirectoryPicker(o: object): Promise<WatchedDir> }).showDirectoryPicker;
  let picked: WatchedDir;
  try {
    picked = await pick.call(window, { id: 'manos-wpt', mode: 'read', startIn: 'downloads' });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return;
    throw e;
  }
  await running;
  dir = picked;
  await withStore('readwrite', (s) => s.put(picked, HANDLE_KEY));
  set({ ...INITIAL, folder: picked.name });
  await scanFolder();
}

/** Volver a dar permiso. Solo en respuesta a un toque. */
export async function allowFolder(): Promise<void> {
  if (dir && (await dir.requestPermission({ mode: 'read' })) === 'granted') await scanFolder();
}

export async function disconnectFolder(): Promise<void> {
  dir = null;
  await withStore('readwrite', (s) => s.delete(HANDLE_KEY));
  set(INITIAL);
}

/** Las que hay que completar o confirmar, para el formulario de Subir. */
export async function readPending(kind: PendingKind): Promise<IncomingFile[]> {
  if (!dir) return [];
  return Promise.all(pendingFiles(await listFiles(dir), loadLedger(), kind).map(readFolderFile));
}

const nameOf = (key: string) => key.split('|')[0]!;
const pendingKeys = (ledger: Ledger, kind: PendingKind) => Object.keys(ledger).filter((k) => waiting(nameOf(k), ledger[k]) === kind);

/** Una que se guardó o se descartó en el formulario de Subir: no se vuelve a pedir, aunque aún se estén leyendo manos. */
export function settlePending(key: string): void {
  const ledger = markFiles([key], 'done');
  set({ pending: pendingKeys(ledger, 'hands').length, sessions: pendingKeys(ledger, 'sessions').length });
}

export function dismissPending(kind: PendingKind): void {
  markFiles(pendingKeys(loadLedger(), kind), 'done');
  set(kind === 'hands' ? { pending: 0 } : { sessions: 0 });
}

export const clearLast = () => set({ last: null });
