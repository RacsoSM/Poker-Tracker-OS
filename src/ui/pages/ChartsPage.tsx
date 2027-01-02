import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useDb } from '../../db/context';
import { ratingsByDay } from '../../domain/dayRating';
import { fmtDay, fmtMoney } from '../../domain/format';
import { aggregate, allinSeries, cumulativeResult, groupByDay, type Period } from '../../domain/stats';
import { EndLabels } from '../components/EndLabels';
import { PageHead } from '../components/PageHead';
import { PeriodFilter } from '../components/PeriodFilter';
import { RecentDays } from '../components/RecentDays';
import { StartingHandsSection } from '../components/StartingHandsSection';
import { StatStrip, TagPanel } from '../components/StatCards';
import { WeeklyGoal } from '../components/WeeklyGoal';
import { signClass } from '../format';
import { useMoney } from '../money';
import { usePeriodData } from './DaysPage';

const axis = { stroke: 'var(--muted)', fontSize: 12 };
const fmtTick = (v: number) => v.toLocaleString('en-US');
const tooltipStyle = { background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' };

export function ChartsPage() {
  const [period, setPeriod] = useState<Period>({ kind: 'month' });
  const db = useDb();
  const d = usePeriodData(period);
  const saved = useLiveQuery(() => db.dayRatings.toArray(), [db]);
  const { conv, fmt, view } = useMoney();
  // Las series ya vienen convertidas: el tooltip solo les pone el símbolo.
  const money = (v: unknown) => fmtMoney(Number(v), { ...view, cnyPerUsd: 1 });
  if (!d) return <p className="muted page">Cargando…</p>;
  const stats = aggregate(d.chunks, d.hands);
  const days = groupByDay(d.chunks, d.hands, d.settings.dayCutoffHour);
  const cum = cumulativeResult(days).map((p) => ({ ...p, cum: conv(p.cum), sd: conv(p.sd), nsd: conv(p.nsd), ev: conv(p.ev), label: fmtDay(p.day).slice(0, 5) }));
  const ev = allinSeries(d.hands).map((p) => ({ ...p, real: conv(p.real), ev: conv(p.ev) }));
  const hasShowdown = days.some((x) => x.showdownHands > 0);
  const hasAllins = days.some((x) => x.allins > 0);
  // Manos de showdown en días sin "My stats": su resultado se restaría a la línea roja sin tener de dónde.
  const orphanShowdown = days.filter((x) => x.chunks === 0).reduce((n, x) => n + x.showdownHands, 0);
  const last = cum.at(-1);
  const cumLines: { key: string; name: string; color: string; last: number; dash?: string; width?: number }[] = last
    ? [
        ...(hasShowdown ? [{ key: 'sd', name: 'Showdown', color: 'var(--accent)', last: last.sd }, { key: 'nsd', name: 'Sin showdown', color: 'var(--neg)', last: last.nsd }] : []),
        ...(hasAllins ? [{ key: 'ev', name: 'EV all-in', color: 'var(--ev)', last: last.ev, dash: '5 4' }] : []),
        { key: 'cum', name: 'Ganado', color: 'var(--pos)', last: last.cum, width: 3 },
      ]
    : [];
  const lastEv = ev.at(-1);
  return (
    <section className="page">
      <PageHead title="Gráficas"><PeriodFilter value={period} onChange={setPeriod} /></PageHead>
      <WeeklyGoal chunks={d.allChunks} settings={d.settings} />
      <StatStrip stats={stats} />

      <div className="dash">
        <section className="panel chart-panel">
          <h2>Resultado acumulado</h2>
          {cum.length === 0 ? (
            <p className="muted">Sin tramos en este periodo.</p>
          ) : (
            <ResponsiveContainer width="100%" height={262}>
              <LineChart data={cum} margin={{ top: 8, right: 96, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="label" {...axis} minTickGap={24} />
                <YAxis {...axis} width={52} tickFormatter={fmtTick} />
                <ReferenceLine y={0} stroke="var(--zero)" />
                <Tooltip contentStyle={tooltipStyle} formatter={money} />
                {cumLines.map((l) => <Line key={l.key} type="monotone" dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={l.width ?? 2} strokeDasharray={l.dash} dot={false} />)}
                <EndLabels lines={cumLines} />
              </LineChart>
            </ResponsiveContainer>
          )}
          {cum.length > 0 && !hasShowdown && (
            <p className="muted small">Sube las manos que llegaron a showdown para ver las líneas azul (showdown) y roja (sin showdown).</p>
          )}
          {orphanShowdown > 0 && (
            <p className="warning">
              {orphanShowdown === 1 ? 'Hay 1 mano' : `Hay ${orphanShowdown} manos`} de showdown en días sin sesión (My stats): revisa su fecha o la línea roja saldrá descuadrada.
            </p>
          )}
        </section>
        <TagPanel stats={stats} />

        <RecentDays days={days} ratings={saved && ratingsByDay(saved, d.hands, d.settings)} />
        <StartingHandsSection hands={d.hands} bbCny={d.settings.stakes.bb} />

        <section className="panel allin-panel">
          <h2>All-ins: real vs EV</h2>
          {stats.allins > 0 && (
            <p className="small tag-help">
              Tu suerte: {stats.luckCny === 0 ? 'ganaste justo lo que te tocaba' : (
                <>
                  <strong className={signClass(stats.luckCny)}>{fmt(stats.luckCny)}</strong>, lo que ganaste de {stats.luckCny > 0 ? 'más' : 'menos'} frente a lo que te tocaba por tus cartas
                </>
              )} en {stats.allins === 1 ? '1 all-in' : `${stats.allins} all-ins`}.
            </p>
          )}
          {ev.length <= 1 || !lastEv ? (
            <p className="muted">Todavía no hay all-ins registrados en este periodo.</p>
          ) : (
            <ResponsiveContainer width="100%" height={262}>
              <LineChart data={ev} margin={{ top: 8, right: 48, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="n" {...axis} minTickGap={24} />
                <YAxis {...axis} width={52} tickFormatter={fmtTick} />
                <ReferenceLine y={0} stroke="var(--zero)" />
                <Tooltip contentStyle={tooltipStyle} formatter={money} labelFormatter={(n) => `All-in #${n}`} />
                <Line type="monotone" dataKey="ev" name="EV" stroke="var(--ev)" strokeWidth={2} strokeDasharray="5 4" dot={false} />
                <Line type="monotone" dataKey="real" name="Real" stroke="var(--pos)" strokeWidth={3} dot={false} />
                <EndLabels lines={[{ name: 'Real', color: 'var(--pos)', last: lastEv.real }, { name: 'EV', color: 'var(--ev)', last: lastEv.ev }]} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </section>
      </div>
    </section>
  );
}
