import { Link } from 'react-router-dom';
import { fmtDay, fmtDuration, fmtNum, round2 } from '../../domain/format';
import type { Aggregate, DayStats } from '../../domain/stats';
import { signClass } from '../format';
import { useMoney } from '../money';

function StatCells({ s }: { s: Aggregate }) {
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

export function DaysTable({ days, total }: { days: DayStats[]; total: Aggregate }) {
  const { symbol } = useMoney();
  return (
    <div className="table-wrap">
      <table className="days-table">
        <thead>
          <tr>
            <th className="sticky">Fecha</th><th>Tramos</th><th>Manos</th><th>Tiempo</th><th>Resultado</th>
            <th>Coolers</th><th>Flips</th><th>Bad beats</th><th>Mal jugadas</th><th>Sin coolers</th><th>Sin coolers ni flips</th><th>Sin coolers, flips ni bad beats</th>
            <th>{symbol}/h</th><th>bb/100</th><th>All-ins</th><th>Real − EV</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td className="sticky"><Link to={`/dias/${d.day}`}>{fmtDay(d.day)}</Link></td>
              <StatCells s={d} />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="sticky">Total</td>
            <StatCells s={total} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
