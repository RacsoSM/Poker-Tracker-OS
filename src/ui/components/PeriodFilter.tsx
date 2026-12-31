import type { Period } from '../../domain/stats';

const OPTIONS: { value: Period['kind']; label: string; short: string }[] = [
  { value: 'today', label: 'Hoy', short: 'Hoy' },
  { value: 'week', label: 'Esta semana', short: 'Semana' },
  { value: 'month', label: 'Este mes', short: 'Mes' },
  { value: 'year', label: 'Este año', short: 'Año' },
  { value: 'all', label: 'Todo', short: 'Todo' },
  { value: 'range', label: 'Rango…', short: 'Rango' },
];

/** Botones en pantallas anchas y lista desplegable en el celular; el CSS enseña solo uno de los dos. */
export function PeriodFilter({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const pick = (kind: Period['kind']) => {
    if (kind === value.kind) return;
    onChange(kind === 'range' ? { kind, from: '2026-01-01', to: '2099-12-31' } : { kind });
  };
  return (
    <>
      <div className="period-tabs" role="group" aria-label="Periodo">
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" aria-pressed={value.kind === o.value} onClick={() => pick(o.value)}>{o.short}</button>
        ))}
      </div>
      <select className="period-select" aria-label="Periodo" value={value.kind} onChange={(e) => pick(e.target.value as Period['kind'])}>
        {OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {value.kind === 'range' && (
        <div className="period-range">
          <label className="field"><span>Desde</span><input type="date" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} /></label>
          <label className="field"><span>Hasta</span><input type="date" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} /></label>
        </div>
      )}
    </>
  );
}
