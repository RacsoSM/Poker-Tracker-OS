import type { ReactNode } from 'react';
import { fmtDuration, fmtNum } from '../../domain/format';
import { BAD_BEAT_TAG, BAD_PLAY_TAG, COOLER_TAG, FLIP_TAG, WELL_PLAYED_TAG, type Aggregate } from '../../domain/stats';
import { signClass } from '../format';
import { useMoney } from '../money';
import { Icon, type IconName } from './Icon';

/** Nombre en plural de cada etiqueta con resultado propio. */
export const TAG_LABELS: Record<string, string> = {
  [WELL_PLAYED_TAG]: 'Bien jugadas',
  [BAD_PLAY_TAG]: 'Mal jugadas',
  [FLIP_TAG]: 'Flips',
  [COOLER_TAG]: 'Coolers',
  [BAD_BEAT_TAG]: 'Bad beats',
};

/**
 * Una fila por etiqueta: cuántas manos la llevan y lo que se ganó o perdió en todas ellas.
 * Con `onSelect`, cada fila es un botón que elige su etiqueta (`selected`), o la quita si ya estaba elegida.
 */
export function TagPanel({ stats, selected, onSelect }: { stats: Aggregate; selected?: string; onSelect?: (tag: string | undefined) => void }) {
  const { fmt } = useMoney();
  const rows: { kind: IconName; tag: string; count: number; cny: number }[] = [
    { kind: 'well-played', tag: WELL_PLAYED_TAG, count: stats.wellPlayed, cny: stats.wellPlayedCny },
    { kind: 'bad-play', tag: BAD_PLAY_TAG, count: stats.badPlays, cny: stats.badPlayCny },
    { kind: 'flip', tag: FLIP_TAG, count: stats.flips, cny: stats.flipCny },
    { kind: 'cooler', tag: COOLER_TAG, count: stats.coolers, cny: stats.coolerCny },
    { kind: 'bad-beat', tag: BAD_BEAT_TAG, count: stats.badBeats, cny: stats.badBeatCny },
  ];
  return (
    <section className="panel tag-panel">
      <h2>Resultado por etiqueta</h2>
      <div>
        {rows.map((r) => {
          const content = (
            <>
              <span className={`tag-icon ${r.kind}`}><Icon name={r.kind} /></span>
              <span className="tag-name">{TAG_LABELS[r.tag]}</span>
              <span className="muted small">{r.count === 1 ? '1 mano' : `${r.count} manos`}</span>
              <span className={`value ${r.count ? signClass(r.cny) : ''}`}>{r.count ? fmt(r.cny) : '—'}</span>
            </>
          );
          if (!onSelect) return <div key={r.tag} className="tag-row">{content}</div>;
          const active = selected === r.tag;
          return (
            <button key={r.tag} type="button" className="tag-row" aria-pressed={active} disabled={!r.count && !active} onClick={() => onSelect(active ? undefined : r.tag)}>
              {content}
            </button>
          );
        })}
      </div>
      <p className="muted small tag-help">Lo ganado o perdido en las manos con cada etiqueta. Una mano puede tener varias.{onSelect && ' Toca una para ver solo sus manos.'}</p>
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
