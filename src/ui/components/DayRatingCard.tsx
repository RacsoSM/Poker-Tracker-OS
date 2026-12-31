import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { useDb } from '../../db/context';
import { setDayRating } from '../../db/repo';
import { resolveRating } from '../../domain/dayRating';
import { parseDecimal } from '../../domain/format';
import { LOW_SCORE, type Aggregate } from '../../domain/stats';
import type { Hand, Stakes } from '../../domain/types';
import { fmtLowScored } from '../format';

/** Lo escrito como calificación: `null` si está vacío, `undefined` si no es un número del 1 al 10. */
function parseRating(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const n = parseDecimal(text);
  return n !== null && n >= 1 && n <= 10 ? n : undefined;
}

/** Tarjeta de la calificación del día: la que sale de sus manos (`hands`) o la que se escriba, que se guarda sola. Debajo, cuánto costaron las manos con peor puntuación. */
export function DayRatingCard({ day, hands, stats, stakes }: { day: string; hands: Hand[]; stats: Aggregate; stakes: Stakes }) {
  const db = useDb();
  const saved = useLiveQuery(async () => (await db.dayRatings.get(day)) ?? null, [db, day]);
  const { rating: shown, manual, fromHands } = resolveRating(saved ?? undefined, hands, stakes);
  // Lo que se está escribiendo; `null` cuando se enseña lo guardado.
  const [draft, setDraft] = useState<string | null>(null);
  // La escrita a mano que había antes (`null` si era la de las manos): si lo escrito no vale (un "11" pasa por "1"), se queda eso.
  const before = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const invalid = draft !== null && parseRating(draft) === undefined;
  const change = (text: string) => {
    if (draft === null) before.current = manual ? shown : null;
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
          value={draft ?? (saved === undefined ? '' : shown ?? '')}
          onChange={(e) => change(e.target.value)}
          onBlur={() => { if (!invalid && !error) setDraft(null); }}
        />
        <span className="muted small">/ 10</span>
      </div>
      {draft === null && manual && fromHands !== null && <div className="muted small">Puesta a mano. Por tus manos: {fromHands}. Bórrala para usar esa.</div>}
      {stats.scored > 0 && <div className="small">Manos de {LOW_SCORE} o menos: <strong>{fmtLowScored(stats, stakes.bb)}</strong></div>}
      {invalid && <div className="small" role="alert">Pon un número del 1 al 10.</div>}
      {error && <div className="small" role="alert">{error}</div>}
    </div>
  );
}
