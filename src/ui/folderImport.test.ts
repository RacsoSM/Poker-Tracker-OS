// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { PtDb } from '../db/db';
import type { Analysis } from '../import/pipeline';

let release: () => void = () => {};
const analyzeScreen = vi.fn(async () => ({ kind: 'summary', draft: { resultCny: 1, hands: 1, durationSec: 1, uncertain: [] }, image: { width: 1, height: 1, data: new Uint8Array(4) } }));
const analyzeFile = vi.fn(() => new Promise<Analysis>((r) => { release = () => r({ kind: 'unknown' } as Analysis); }));
vi.mock('../import/pipeline', () => ({ analyzeFile: () => analyzeFile(), analyzeScreen: () => analyzeScreen() }));
vi.mock('../ocr/loader', () => ({ getBrowserEngine: async () => ({}) }));
vi.mock('../sync/runner', () => ({ firstSync: async () => true }));
vi.mock('./saveToFolder', () => ({ canPickFolder: () => true, withStore: async () => undefined }));

import { attachFolderImport, connectFolder, dismissPending, readPending, scanFolder, settlePending, useFolderImport } from './folderImport';

const entry = (name: string, n: number) => ({ kind: 'file' as const, name, getFile: async () => new File([new Uint8Array([n])], name, { type: 'image/png', lastModified: n }) });
const folder = { name: 'WPT', async *values() { yield entry('stats-1.png', 1); yield entry('ID_2.png', 2); }, queryPermission: async () => 'granted' };

afterEach(() => localStorage.clear());

// Las manos tardan minutos en leerse y la sesión se confirma mientras tanto.
it.each([
  ['guardarla o descartarla en el formulario', async () => { for (const f of await readPending('sessions')) settlePending(f.folderKey!); }],
  ['descartarla en el aviso', async () => dismissPending('sessions')],
])('la sesión no se vuelve a pedir tras %s con manos a medio leer', async (_, settle) => {
  const detach = attachFolderImport(new PtDb(`t-${crypto.randomUUID()}`));
  Object.assign(window, { showDirectoryPicker: async () => folder });
  const { result } = renderHook(() => useFolderImport());
  analyzeFile.mockClear();
  let done: Promise<void>;
  await act(async () => { done = connectFolder(); await vi.waitFor(() => expect(analyzeFile).toHaveBeenCalled()); });
  expect(result.current.sessions).toBe(1);
  await act(settle);
  expect(result.current.sessions).toBe(0);
  await act(async () => { release(); await done; });
  expect(result.current).toMatchObject({ sessions: 0, pending: 1 });
  await act(() => scanFolder());
  expect(result.current.sessions).toBe(0);
  detach();
});

it('una captura de pantalla con My stats se pide con las sesiones, no con las manos', async () => {
  const detach = attachFolderImport(new PtDb(`t-${crypto.randomUUID()}`));
  const dir = { name: 'WPT', async *values() { yield entry('Screenshot (36).png', 3); }, queryPermission: async () => 'granted' };
  Object.assign(window, { showDirectoryPicker: async () => dir });
  const { result } = renderHook(() => useFolderImport());
  await act(() => connectFolder());
  expect(result.current).toMatchObject({ sessions: 1, pending: 0 });
  const [f] = await readPending('sessions');
  await act(async () => settlePending(f!.folderKey!));
  expect(result.current).toMatchObject({ sessions: 0, pending: 0 });
  await act(() => scanFolder());
  expect(result.current.sessions).toBe(0);
  expect(analyzeScreen).toHaveBeenCalledTimes(1);
  detach();
});
