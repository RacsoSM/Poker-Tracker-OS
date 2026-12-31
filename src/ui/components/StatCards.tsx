import type { ReactNode } from 'react';
import { fmtDuration, fmtNum } from '../../domain/format';
import type { Aggregate } from '../../domain/stats';
import { signClass } from '../format';
import { useMoney } from '../money';

/** Una fila por etiqueta: cuántas manos la llevan y lo que se ganó o perdió en todas ellas. */
function TagPanel({ title, rows }: { title: string; rows: { icon: string; kind: string; label: string; count: number; cny: number }[] }) {
  const { fmt } = useMoney();
  return (
    <div className="tag-panel" role="group" aria-label={title}>
      <h2>{title}</h2>
      {rows.map((r) => (
        <div key={r.label} className="tag-row">
          <span className={`kind ${r.kind}`} aria-hidden="true">{r.icon}</span>
          <span className="tag-name">
            <span>{r.label}</span>
            <span className="muted small">{r.count === 1 ? '1 mano' : `${r.count} manos`}</span>
          </span>
          <span className={`value ${r.count ? signClass(r.cny) : ''}`}>{r.count ? fmt(r.cny) : '—'}</span>
        </div>
      ))}
    </div>
  );
}

/** `rating`: tarjeta de la calificación del día. Con ella, tiempo, manos y resultado van primero y la calificación justo después. */
export function StatCards({ stats, rating }: { stats: Aggregate; rating?: ReactNode }) {
  const { fmt, symbol } = useMoney();
  const result = { label: 'Resultado', value: fmt(stats.resultCny), cls: signClass(stats.resultCny) };
  const hands = { label: 'Manos', value: String(stats.hands), cls: '' };
  const time = { label: 'Tiempo', value: fmtDuration(stats.durationSec), cls: '' };
  const rates = [
    { label: `${symbol}/h`, value: stats.cnyPerHour === null ? '—' : fmt(stats.cnyPerHour), cls: signClass(stats.cnyPerHour) },
    { label: 'bb/100', value: fmtNum(stats.bbPer100, 2), cls: signClass(stats.bbPer100) },
  ];
  const show = (c: { label: string; value: string; cls: string }) => (
    <div key={c.label} className="stat-card">
      <div className="label">{c.label}</div>
      <div className={`value ${c.cls}`}>{c.value}</div>
    </div>
  );
  return (
    <>
      <div className={rating ? 'stat-cards' : 'stat-cards lead'}>
        {(rating ? [time, hands, result] : [result, hands, time]).map(show)}
        {rating}
        {rates.map(show)}
      </div>
      <div className="tag-panels">
        <TagPanel
          title="Según cómo jugaste"
          rows={[
            { icon: '✓', kind: 'well-played', label: 'Bien jugadas', count: stats.wellPlayed, cny: stats.wellPlayedCny },
            { icon: '✗', kind: 'bad-play', label: 'Mal jugadas', count: stats.badPlays, cny: stats.badPlayCny },
          ]}
        />
        <TagPanel
          title="Según las cartas"
          rows={[
            { icon: '◐', kind: 'flip', label: 'Flips', count: stats.flips, cny: stats.flipCny },
            { icon: '❄', kind: 'cooler', label: 'Coolers', count: stats.coolers, cny: stats.coolerCny },
            { icon: '⚡', kind: 'bad-beat', label: 'Bad beats', count: stats.badBeats, cny: stats.badBeatCny },
          ]}
        />
      </div>
      <p className="muted small tag-help">Lo que ganaste o perdiste en total en las manos con cada etiqueta. Una mano puede tener varias.</p>
    </>
  );
}
