import type { ReactNode } from 'react';
import { fmtDuration, fmtNum } from '../../domain/format';
import type { Aggregate } from '../../domain/stats';
import { signClass } from '../format';
import { useMoney } from '../money';
import { Icon, type IconName } from './Icon';

/** Una fila por etiqueta: cuántas manos la llevan y lo que se ganó o perdió en todas ellas. */
export function TagPanel({ stats }: { stats: Aggregate }) {
  const { fmt } = useMoney();
  const rows: { kind: IconName; label: string; count: number; cny: number }[] = [
    { kind: 'well-played', label: 'Bien jugadas', count: stats.wellPlayed, cny: stats.wellPlayedCny },
    { kind: 'bad-play', label: 'Mal jugadas', count: stats.badPlays, cny: stats.badPlayCny },
    { kind: 'flip', label: 'Flips', count: stats.flips, cny: stats.flipCny },
    { kind: 'cooler', label: 'Coolers', count: stats.coolers, cny: stats.coolerCny },
    { kind: 'bad-beat', label: 'Bad beats', count: stats.badBeats, cny: stats.badBeatCny },
  ];
  return (
    <section className="panel tag-panel">
      <h2>Resultado por etiqueta</h2>
      <div>
        {rows.map((r) => (
          <div key={r.label} className="tag-row">
            <span className={`tag-icon ${r.kind}`}><Icon name={r.kind} /></span>
            <span className="tag-name">{r.label}</span>
            <span className="muted small">{r.count === 1 ? '1 mano' : `${r.count} manos`}</span>
            <span className={`value ${r.count ? signClass(r.cny) : ''}`}>{r.count ? fmt(r.cny) : '—'}</span>
          </div>
        ))}
      </div>
      <p className="muted small tag-help">Lo ganado o perdido en las manos con cada etiqueta. Una mano puede tener varias.</p>
    </section>
  );
}

/** Franja con las cifras principales. `rating`: calificación del día; va justo después de resultado, manos y tiempo. */
export function StatStrip({ stats, rating }: { stats: Aggregate; rating?: ReactNode }) {
  const { fmt, symbol } = useMoney();
  const cards = [
    { label: 'Resultado', value: fmt(stats.resultCny), cls: signClass(stats.resultCny) },
    { label: 'Manos', value: String(stats.hands), cls: '' },
    { label: 'Tiempo', value: fmtDuration(stats.durationSec), cls: '' },
    { label: `${symbol}/h`, value: stats.cnyPerHour === null ? '—' : fmt(stats.cnyPerHour), cls: signClass(stats.cnyPerHour) },
    { label: 'bb/100', value: fmtNum(stats.bbPer100, 2), cls: signClass(stats.bbPer100) },
  ];
  const show = (c: (typeof cards)[number]) => (
    <div key={c.label} className="stat-card">
      <div className="label">{c.label}</div>
      <div className={`value ${c.cls}`}>{c.value}</div>
    </div>
  );
  return (
    <div className="stat-strip">
      {cards.slice(0, 3).map(show)}
      {rating}
      {cards.slice(3).map(show)}
    </div>
  );
}
