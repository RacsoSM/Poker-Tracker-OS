export function signClass(n: number | null): '' | 'pos' | 'neg' {
  if (n === null || n === 0) return '';
  return n > 0 ? 'pos' : 'neg';
}

/** Calificación con un decimal como mucho; raya si no hay. */
export const fmtRating = (rating: number | undefined) => (rating === undefined ? '—' : String(Math.round(rating * 10) / 10));

/** Manos con mala puntuación y lo que se perdió en ellas: "3 (-120.5 bb)". */
export function fmtLowScored(s: { lowScored: number; lowScoredLossCny: number }, bb: number): string {
  return s.lowScored ? `${s.lowScored} (${Math.round((s.lowScoredLossCny / bb) * 10) / 10} bb)` : '0';
}
