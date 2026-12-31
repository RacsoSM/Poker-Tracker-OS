import { usePlotArea, useYAxisScale } from 'recharts';

const GAP = 16;

/** Separa las alturas que quedarían encimadas, sin salirse de [min, max]. Devuelve las alturas en el mismo orden. */
export function spreadLabels(ys: number[], min: number, max: number, gap = GAP): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) order[k].y = Math.max(order[k].y, order[k - 1].y + gap);
  let limit = max;
  for (let k = order.length - 1; k >= 0; k--) {
    order[k].y = Math.max(min, Math.min(order[k].y, limit));
    limit = order[k].y - gap;
  }
  const out: number[] = [];
  for (const o of order) out[o.i] = o.y;
  return out;
}

/** Nombre de cada línea al final de ella, en su color, en lugar de una leyenda aparte. */
export function EndLabels({ lines }: { lines: { name: string; color: string; last: number }[] }) {
  const area = usePlotArea();
  const scale = useYAxisScale();
  if (!area || !scale) return null;
  const ys = spreadLabels(lines.map((l) => Number(scale(l.last))), area.y + 4, area.y + area.height);
  return (
    <g>
      {lines.map((l, i) => (
        <text key={l.name} x={area.x + area.width + 8} y={ys[i]} dy="0.32em" fontSize={13} fontWeight={600} fill={l.color}>{l.name}</text>
      ))}
    </g>
  );
}
