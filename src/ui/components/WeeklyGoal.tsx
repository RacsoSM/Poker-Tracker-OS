import { useState } from 'react';
import { useDb } from '../../db/context';
import { saveSettings } from '../../db/repo';
import { fmtHours, parseDecimal } from '../../domain/format';
import { playingDay, weekProgress } from '../../domain/stats';
import type { SessionChunk, Settings } from '../../domain/types';

const DAY_NAMES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEK_HOURS = 168;
const percent = (part: number, whole: number) => Math.min(100, (part / whole) * 100);

/** Horas jugadas esta semana frente a la meta. Siempre es la semana en curso, sea cual sea el periodo de la página. */
export function WeeklyGoal({ chunks, settings }: { chunks: SessionChunk[]; settings: Settings }) {
  const db = useDb();
  // Lo que se está escribiendo como meta; `null` si no se está cambiando.
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = playingDay(Date.now(), settings.dayCutoffHour);
  const week = weekProgress(chunks, today, settings.dayCutoffHour);
  const goalSec = settings.weeklyGoalHours * 3600;
  const left = goalSec - week.durationSec;
  const parsed = draft === null ? null : parseDecimal(draft);
  const valid = parsed !== null && parsed > 0 && parsed <= WEEK_HOURS;

  async function save() {
    if (!valid) return;
    try {
      await saveSettings(db, { ...settings, weeklyGoalHours: parsed });
      setDraft(null);
      setError(null);
    } catch (e) {
      setError(`No se pudo guardar: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return (
    <section className={`panel goal${left <= 0 ? ' done' : ''}`}>
      <div className="panel-head">
        <h2>Meta de la semana</h2>
        {draft === null && <button type="button" className="btn" onClick={() => setDraft(String(settings.weeklyGoalHours))}>Cambiar meta</button>}
      </div>
      {draft !== null && (
        <form className="goal-edit" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label className={`field${valid ? '' : ' flag'}`}>
            <span>Horas por semana</span>
            <input inputMode="decimal" autoComplete="off" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
          </label>
          <button type="submit" className="btn primary" disabled={!valid}>Guardar</button>
          <button type="button" className="btn" onClick={() => { setDraft(null); setError(null); }}>Cancelar</button>
        </form>
      )}
      {error && <p className="small" role="alert">{error}</p>}
      <div className="goal-total">
        <span className="value">{fmtHours(week.durationSec)}</span> <span className="muted">de {settings.weeklyGoalHours} h</span>
      </div>
      <div
        className="goal-track"
        role="progressbar"
        aria-label="Meta de la semana"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(percent(week.durationSec, goalSec))}
      >
        <div className="goal-fill" style={{ width: `${percent(week.durationSec, goalSec)}%` }} />
      </div>
      <p className="muted small">
        {left <= 0 ? 'Meta cumplida' : `Faltan ${fmtHours(Math.ceil(left / 360) * 360)}`} · {week.hands.toLocaleString('en-US')} manos esta semana
      </p>
      <ol className="goal-days">
        {week.days.map((d, i) => (
          <li key={d.day} className={d.day === today ? 'today' : undefined} aria-current={d.day === today ? 'date' : undefined}>
            <span className="muted small">{DAY_NAMES[i]}</span>
            <div className="goal-track"><div className="goal-fill" style={{ width: `${percent(d.durationSec, goalSec / 7)}%` }} /></div>
            <span className="value">{d.durationSec ? fmtHours(d.durationSec) : '—'}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
