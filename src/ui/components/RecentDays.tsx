import { Link } from 'react-router-dom';
import { fmtDay, fmtDuration } from '../../domain/format';
import type { DayStats } from '../../domain/stats';
import { fmtRating, signClass } from '../format';
import { useMoney } from '../money';

const SHOWN = 8;

/** Los últimos días del periodo, con lo principal; la tabla completa está en Días. */
export function RecentDays({ days, ratings }: { days: DayStats[]; ratings?: ReadonlyMap<string, number> }) {
  const { fmt } = useMoney();
  return (
    <section className="panel recent-days">
      <div className="panel-head">
        <h2>Últimos días</h2>
        <Link to="/dias">Ver todos</Link>
      </div>
      {days.length === 0 ? (
        <p className="muted">Sin días en este periodo.</p>
      ) : (
        <div className="table-wrap">
          <table className="days-table">
            <thead><tr><th>Día</th><th>Manos</th><th>Tiempo</th><th>Resultado</th><th>Nota</th></tr></thead>
            <tbody>
              {days.slice(0, SHOWN).map((d) => (
                <tr key={d.day}>
                  <td><Link to={`/dias/${d.day}`}>{fmtDay(d.day).slice(0, 5)}</Link></td>
                  <td>{d.hands}</td>
                  <td>{fmtDuration(d.durationSec)}</td>
                  <td className={signClass(d.resultCny)}>{fmt(d.resultCny)}</td>
                  <td>{fmtRating(ratings?.get(d.day))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
