import { useRef, useState } from 'react';
import { exportBackup } from '../../db/backup';
import { useDb } from '../../db/context';
import { loadTemplates, saveSettings } from '../../db/repo';
import { dayKey } from '../../domain/stats';
import type { Settings } from '../../domain/types';
import { decodeImageFile } from '../../import/decodeImage';
import { recalcSavedHands, type RecalcChange } from '../../import/recalc';
import { getBrowserEngine } from '../../ocr/loader';
import { saveFile } from '../download';

// Lo hecho se guarda en el navegador: si se cierra la app a medias, se sigue donde se quedó.
const DONE_KEY = 'recalc-ev-showdown-v2-done';
const CHANGES_KEY = 'recalc-ev-showdown-v2-changes';

const load = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};

const bb = (cny: number, s: Settings) => `${cny / s.stakes.bb >= 0 ? '+' : ''}${(cny / s.stakes.bb).toFixed(2)} bb`;

/** Vuelve a leer las capturas de las manos guardadas para corregir lo que la app leía mal. */
export function RecalcSection({ settings }: { settings: Settings }) {
  const db = useDb();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [changes, setChanges] = useState<RecalcChange[]>(() => load(CHANGES_KEY, []));
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const doneIds = load<string[]>(DONE_KEY, []);

  async function run() {
    setError(null);
    setRunning(true);
    try {
      // Antes de tocar nada, una copia de todo.
      const bytes = await exportBackup(db);
      saveFile(bytes, `poker-tracker-os-backup-${dayKey(new Date())}-antes-de-recalcular.zip`, 'application/zip');
      await saveSettings(db, { ...settings, lastBackupAt: Date.now() });
      const engine = await getBrowserEngine();
      const templates = await loadTemplates(db);
      const done = new Set(load<string[]>(DONE_KEY, []));
      const previous = load<RecalcChange[]>(CHANGES_KEY, []);
      abort.current = new AbortController();
      await recalcSavedHands(db, { engine, decode: decodeImageFile, templates, heroName: settings.heroName, stakes: settings.stakes }, {
        skip: done,
        signal: abort.current.signal,
        onProgress: (p, id) => {
          done.add(id);
          const all = [...previous.filter((c) => !p.changes.some((n) => n.id === c.id)), ...p.changes];
          localStorage.setItem(DONE_KEY, JSON.stringify([...done]));
          localStorage.setItem(CHANGES_KEY, JSON.stringify(all));
          setProgress({ done: p.done, total: p.total });
          setChanges(all);
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error inesperado al recalcular.');
    } finally {
      setRunning(false);
    }
  }

  const sorted = [...changes].sort((a, b) => b.playedAt - a.playedAt);
  return (
    <>
      <h2>Recalcular manos guardadas</h2>
      <p className="muted">
        Vuelve a leer la captura de cada mano, empezando por las más recientes, y corrige lo que la app leía
        mal: el EV de los all-ins, los all-ins que no contaban porque la captura no enseña los porcentajes, los
        resultados guardados en BB en vez de en yuanes y si hubo showdown. Quita la etiqueta "revisar" cuando ya
        no queda ninguna duda. No toca tus cartas, notas ni las demás etiquetas. Antes descarga una copia de
        seguridad. Tarda unos segundos por mano y puedes detenerlo y seguir después.
      </p>
      {doneIds.length > 0 && !running && <p className="muted small">Ya revisadas: {doneIds.length} manos. Si vuelves a pulsar, sigue con las que faltan.</p>}
      {running ? (
        <button type="button" className="btn" onClick={() => abort.current?.abort()}>Detener</button>
      ) : (
        <button type="button" className="btn primary" onClick={() => void run()}>Copiar datos y recalcular</button>
      )}
      {progress && <p role="status">{progress.done} de {progress.total} manos revisadas{running ? '…' : '.'}</p>}
      {error && <p className="warning">{error}</p>}
      {sorted.length > 0 && (
        <details>
          <summary>{sorted.length} manos cambiaron</summary>
          <ul className="small">
            {sorted.map((c) => (
              <li key={c.id}>
                {c.num && `#${c.num} · `}{new Date(c.playedAt).toLocaleString('es-MX')} · resultado {c.result && `${bb(c.result.before, settings)} → `}{bb(c.heroResultCny, settings)}
                {c.ev && ` · EV ${c.ev.before === null ? 'sin contar' : bb(c.ev.before, settings)} → ${bb(c.ev.after, settings)}`}
                {c.showdown && ` · showdown ${c.showdown.before ? 'sí' : 'no'} → ${c.showdown.after ? 'sí' : 'no'}`}
                {c.reviewed && ' · ya no hace falta revisarla'}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
