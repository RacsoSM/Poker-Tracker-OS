import { Link } from 'react-router-dom';
import { fmtDay, fmtDuration, fmtNum, round2 } from '../../domain/format';
import { LOW_SCORE, type Aggregate, type DayStats } from '../../domain/stats';
import { DEFAULT_SETTINGS } from '../../domain/types';
import { fmtLowScored, signClass } from '../format';
import { useMoney } from '../money';

const fmtRating = (rating: number | undefined) => (rating === undefined ? '—' : String(Math.round(rating * 10) / 10));

function StatCells({ s, rating, bb }: { s: Aggregate; rating: number | undefined; bb: number }) {
  const { fmt } = useMoney();
  const withoutCoolers = s.coolers ? round2(s.resultCny - s.coolerCny) : null;
  const withoutBoth = s.coolers + s.flips ? round2(s.resultCny - s.coolerOrFlipCny) : null;
  const withoutAll = s.coolers + s.flips + s.badBeats ? round2(s.resultCny - s.coolerFlipOrBadBeatCny) : null;
  return (
    <>
      <td>{s.chunks}</td>
      <td>{s.hands}</td>
      <td>{fmtDuration(s.durationSec)}</td>
      <td className={signClass(s.resultCny)}>{fmt(s.resultCny)}</td>
      <td>{fmtRating(rating)}</td>
      <td className={signClass(s.lowScored ? s.lowScoredLossCny : null)}>{s.scored ? fmtLowScored(s, bb) : '—'}</td>
      <td className={signClass(s.coolers ? s.coolerCny : null)}>{s.coolers ? fmt(s.coolerCny) : '—'}</td>
      <td className={signClass(s.flips ? s.flipCny : null)}>{s.flips ? fmt(s.flipCny) : '—'}</td>
      <td className={signClass(s.badBeats ? s.badBeatCny : null)}>{s.badBeats ? fmt(s.badBeatCny) : '—'}</td>
      <td className={signClass(s.badPlays ? s.badPlayCny : null)}>{s.badPlays ? fmt(s.badPlayCny) : '—'}</td>
      <td className={signClass(withoutCoolers)}>{withoutCoolers === null ? '—' : fmt(withoutCoolers)}</td>
      <td className={signClass(withoutBoth)}>{withoutBoth === null ? '—' : fmt(withoutBoth)}</td>
      <td className={signClass(withoutAll)}>{withoutAll === null ? '—' : fmt(withoutAll)}</td>
      <td className={signClass(s.cnyPerHour)}>{s.cnyPerHour === null ? '—' : fmt(s.cnyPerHour)}</td>
      <td className={signClass(s.bbPer100)}>{fmtNum(s.bbPer100, 2)}</td>
      <td>{s.allins}</td>
      <td className={signClass(s.allins ? s.luckCny : null)}>{s.allins ? fmt(s.luckCny) : '—'}</td>
    </>
  );
}

/** `ratings`: calificación general de cada día (AAAA-MM-DD); en la fila Total va la media de los días que la tienen. */
export function DaysTable({ days, total, ratings, bb = DEFAULT_SETTINGS.stakes.bb }: { days: DayStats[]; total: Aggregate; ratings?: ReadonlyMap<string, number>; bb?: number }) {
  const { symbol } = useMoney();
  const rated = days.flatMap((d) => ratings?.get(d.day) ?? []);
  const average = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : undefined;
  return (
    <div className="table-wrap">
      <table className="days-table">
        <thead>
          <tr>
            <th className="sticky">Fecha</th><th>Tramos</th><th>Manos</th><th>Tiempo</th><th>Resultado</th><th>Calificación</th><th>Manos de {LOW_SCORE} o menos</th>
            <th>Coolers</th><th>Flips</th><th>Bad beats</th><th>Mal jugadas</th><th>Sin coolers</th><th>Sin coolers ni flips</th><th>Sin coolers, flips ni bad beats</th>
            <th>{symbol}/h</th><th>bb/100</th><th>All-ins</th><th>Real − EV</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td className="sticky"><Link to={`/dias/${d.day}`}>{fmtDay(d.day)}</Link></td>
              <StatCells s={d} rating={ratings?.get(d.day)} bb={bb} />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="sticky">Total</td>
            <StatCells s={total} rating={average} bb={bb} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
