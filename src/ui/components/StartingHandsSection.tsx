import { useState } from 'react';
import { fmtNum } from '../../domain/format';
import { startingHandGrid, startingHandOf, statsByStartingHand, type StartingHand } from '../../domain/startingHands';
import type { Hand } from '../../domain/types';
import { signClass } from '../format';
import { HandRow } from './HandRow';

const GRID = startingHandGrid();

/** "+12.5 bb" / "-3.0 bb". */
function fmtBb(n: number): string {
  return `${n > 0 ? '+' : ''}${fmtNum(n, 1)} bb`;
}

/** Ganado o perdido en bb con cada mano inicial, para las manos del periodo que se le pasan. */
export function StartingHandsSection({ hands, bbCny }: { hands: Hand[]; bbCny: number }) {
  const [selected, setSelected] = useState<StartingHand | null>(null);
  const stats = statsByStartingHand(hands, bbCny);
  const rows = [...stats.values()].sort((a, b) => b.bb - a.bb);
  // El color más intenso es para la mano que más ganó o perdió; las demás, en proporción.
  const maxAbs = Math.max(1, ...rows.map((s) => Math.abs(s.bb)));
  const totalBb = rows.reduce((t, s) => t + s.bb, 0);
  const sel = selected ? stats.get(selected) : undefined;
  const selHands = selected ? hands.filter((h) => startingHandOf(h) === selected).sort((a, b) => b.playedAt - a.playedAt) : [];
  return (
    <>
      <section className="panel sh-panel">
      <h2>Ganancias por mano inicial (bb)</h2>
      <p className="muted small">
        Cuenta solo las manos que has subido ({hands.length} en este periodo), en ciegas grandes de ¥{bbCny}.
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
      </section>

      {selected && (
        <section className="panel wide">
          <h2>{selected}</h2>
          {sel ? (
            <>
              <div className="stat-strip">
                <div className="stat-card"><div className="label">Total</div><div className={`value ${signClass(sel.bb)}`}>{fmtBb(sel.bb)}</div></div>
                <div className="stat-card"><div className="label">Por mano</div><div className={`value ${signClass(sel.bbPerHand)}`}>{fmtBb(sel.bbPerHand)}</div></div>
                <div className="stat-card"><div className="label">Manos</div><div className="value">{sel.count}</div></div>
                <div className="stat-card"><div className="label">Ganadas / perdidas</div><div className="value">{sel.wins} / {sel.losses}</div></div>
              </div>
              <div className="hand-list">{selHands.map((h) => <HandRow key={h.id} hand={h} list={selHands.map((x) => x.id)} />)}</div>
            </>
          ) : (
            <p className="muted">No has subido manos con {selected} en este periodo.</p>
          )}
        </section>
      )}

      <section className="panel sh-table">
      <h2>Todas las manos iniciales</h2>
      {rows.length === 0 ? (
        <p className="muted">No hay manos subidas en este periodo.</p>
      ) : (
        <div className="table-wrap tall">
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
    </>
  );
}
