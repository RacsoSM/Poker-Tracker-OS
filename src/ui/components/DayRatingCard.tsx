import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { useDb } from '../../db/context';
import { setDayRating } from '../../db/repo';
import { parseDecimal } from '../../domain/format';

/** Lo escrito como calificación: `null` si está vacío, `undefined` si no es un número del 1 al 10. */
function parseRating(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const n = parseDecimal(text);
  return n !== null && n >= 1 && n <= 10 ? n : undefined;
}

/** Tarjeta para poner la calificación general de la sesión del día. Se guarda sola mientras se escribe. */
export function DayRatingCard({ day }: { day: string }) {
  const db = useDb();
  const saved = useLiveQuery(async () => (await db.dayRatings.get(day))?.rating ?? null, [db, day]);
  // Lo que se está escribiendo; `null` cuando se enseña lo guardado.
  const [draft, setDraft] = useState<string | null>(null);
  // Lo que había antes de escribir: si lo escrito no vale (un "11" pasa por "1"), se queda eso.
  const before = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const invalid = draft !== null && parseRating(draft) === undefined;
  const change = (text: string) => {
    if (draft === null) before.current = saved ?? null;
    setDraft(text);
    const rating = parseRating(text);
    setDayRating(db, day, rating === undefined ? before.current : rating).then(
      () => setError(null),
      (e: unknown) => setError(`No se pudo guardar: ${e instanceof Error ? e.message : String(e)}`),
    );
  };
  return (
    <div className="stat-card">
      <label className="label" htmlFor="day-rating">Calificación</label>
      <div className="value rating-input">
        <input
          id="day-rating"
          inputMode="decimal"
          autoComplete="off"
          placeholder="—"
          disabled={saved === undefined}
          aria-invalid={invalid}
          value={draft ?? saved ?? ''}
          onChange={(e) => change(e.target.value)}
          onBlur={() => { if (!invalid && !error) setDraft(null); }}
        />
        <span className="muted small">/ 10</span>
      </div>
      {invalid && <div className="small" role="alert">Pon un número del 1 al 10.</div>}
      {error && <div className="small" role="alert">{error}</div>}
    </div>
  );
}
