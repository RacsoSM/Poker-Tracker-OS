// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { aggregate } from '../../domain/stats';
import { StatStrip, TagPanel } from './StatCards';

const row = (label: string) => screen.getByText(label).closest<HTMLElement>('.tag-row')!;

describe('cifras y etiquetas', () => {
  it('solo enseña las tarjetas elegidas', () => {
    const stats = { ...aggregate([], []), resultCny: 150, luckCny: 200, allins: 3, coolers: 1, flips: 1 };
    render(<><StatStrip stats={stats} /><TagPanel stats={stats} /></>);
    expect([...document.querySelectorAll('.stat-card .label')].map((l) => l.textContent)).toEqual(['Resultado', 'Manos', 'Tiempo', '¥/h', 'bb/100']);
    expect([...document.querySelectorAll('.tag-name')].map((l) => l.textContent)).toEqual(['Bien jugadas', 'Mal jugadas', 'Flips', 'Coolers', 'Bad beats']);
  });
  it('cada etiqueta dice sus manos y lo ganado o perdido en ellas', () => {
    render(<TagPanel stats={{ ...aggregate([], []), flips: 26, flipCny: 92.38, coolers: 1, coolerCny: -1200 }} />);
    expect(row('Flips')).toHaveTextContent('26 manos');
    expect(within(row('Flips')).getByText('+¥92.38')).toHaveClass('pos');
    expect(row('Coolers')).toHaveTextContent('1 mano');
    expect(within(row('Coolers')).getByText('-¥1200.00')).toHaveClass('neg');
  });
  it('sin manos con la etiqueta no hay importe', () => {
    render(<TagPanel stats={aggregate([], [])} />);
    expect(row('Bad beats')).toHaveTextContent('0 manos');
    expect(within(row('Bad beats')).getByText('—')).toBeInTheDocument();
  });
});
