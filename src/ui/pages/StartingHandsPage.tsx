import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtNum } from '../../domain/format';
import type { Period } from '../../domain/stats';
import { startingHandGrid, startingHandOf, statsByStartingHand, type StartingHand } from '../../domain/startingHands';
import { HandRow } from '../components/HandRow';
import { PeriodFilter } from '../components/PeriodFilter';
import { signClass } from '../format';
import { usePeriodData } from './DaysPage';

const GRID = startingHandGrid();

/** "+12.5 bb" / "-3.0 bb". */
function fmtBb(n: number): string {
  return `${n > 0 ? '+' : ''}${fmtNum(n, 1)} bb`;
}

export function StartingHandsPage() {
  const [period, setPeriod] = useState<Period>({ kind: 'all' });
  const [selected, setSelected] = useState<StartingHand | null>(null);
  const d = usePeriodData(period);
  if (!d) return <p className="muted page">Cargando…</p>;
  const stats = statsByStartingHand(d.hands, d.settings.stakes.bb);
  const rows = [...stats.values()].sort((a, b) => b.bb - a.bb);
  // El color más intenso es para la mano que más ganó o perdió; las demás, en proporción.
  const maxAbs = Math.max(1, ...rows.map((s) => Math.abs(s.bb)));
  const totalBb = rows.reduce((t, s) => t + s.bb, 0);
  const sel = selected ? stats.get(selected) : undefined;
  const selHands = selected ? d.hands.filter((h) => startingHandOf(h) === selected).sort((a, b) => b.playedAt - a.playedAt) : [];
  return (
    <section className="page">
      <p className="small"><Link to="/graficas">← Gráficas</Link></p>
      <h1>Ganancias por mano inicial</h1>
      <PeriodFilter value={period} onChange={(p) => { setPeriod(p); setSelected(null); }} />
      <p className="muted small">
        Cuenta solo las manos que has subido ({d.hands.length} en este periodo), en ciegas grandes de ¥{d.settings.stakes.bb}.
        Total: <span className={signClass(totalBb)}>{fmtBb(totalBb)}</span>
      </p>

      <div className="sh-grid" role="grid" aria-label="Cuadrícula de manos iniciales">
        {GRID.map((row, i) => (
          <div key={i} role="row" className="sh-row">
            {row.map((hand) => {
              const s = stats.get(hand);
              const alpha = s ? 0.2 + 0.8 * (Math.abs(s.bb) / maxAbs) : 0;
              const bg = !s ? undefined : s.bb > 0 ? `rgba(34,197,94,${alpha})` : s.bb < 0 ? `rgba(239,68,68,${alpha})` : 'var(--surface-2)';
              return (
                <button
                  key={hand}
                  type="button"
                  role="gridcell"
                  className={`sh-cell${s ? ' has' : ''}${selected === hand ? ' sel' : ''}`}
                  style={bg ? { background: bg } : undefined}
                  aria-pressed={selected === hand}
                  aria-label={s ? `${hand}: ${fmtBb(s.bb)} en ${s.count} ${s.count === 1 ? 'mano' : 'manos'}` : `${hand}: sin manos`}
                  onClick={() => setSelected(selected === hand ? null : hand)}
                >
                  {hand}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="muted small">Arriba a la derecha, mismo palo (s); abajo a la izquierda, distinto palo (o). Toca una casilla para ver sus manos.</p>

      {selected && (
        <>
          <h2>{selected}</h2>
          {sel ? (
            <>
              <div className="stat-cards">
                <div className="stat-card"><div className="label">Total</div><div className={`value ${signClass(sel.bb)}`}>{fmtBb(sel.bb)}</div></div>
                <div className="stat-card"><div className="label">Por mano</div><div className={`value ${signClass(sel.bbPerHand)}`}>{fmtBb(sel.bbPerHand)}</div></div>
                <div className="stat-card"><div className="label">Manos</div><div className="value">{sel.count}</div></div>
                <div className="stat-card"><div className="label">Ganadas / perdidas</div><div className="value">{sel.wins} / {sel.losses}</div></div>
              </div>
              <div className="list">{selHands.map((h) => <HandRow key={h.id} hand={h} list={selHands.map((x) => x.id)} />)}</div>
            </>
          ) : (
            <p className="muted">No has subido manos con {selected} en este periodo.</p>
          )}
        </>
      )}

      <h2>Todas las manos iniciales</h2>
      {rows.length === 0 ? (
        <p className="muted">No hay manos subidas en este periodo.</p>
      ) : (
        <div className="table-wrap">
          <table className="days-table">
            <thead><tr><th className="sticky">Mano</th><th>Manos</th><th>bb</th><th>bb/mano</th><th>G / P</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.hand} onClick={() => setSelected(s.hand)} style={{ cursor: 'pointer' }}>
                  <td className="sticky">{s.hand}</td>
                  <td>{s.count}</td>
                  <td className={signClass(s.bb)}>{fmtBb(s.bb)}</td>
                  <td className={signClass(s.bbPerHand)}>{fmtBb(s.bbPerHand)}</td>
                  <td>{s.wins} / {s.losses}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
