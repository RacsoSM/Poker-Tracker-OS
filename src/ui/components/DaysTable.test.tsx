// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { aggregate, type DayStats } from '../../domain/stats';
import { DbProvider } from '../../db/context';
import { PtDb } from '../../db/db';
import { saveSettings } from '../../db/repo';
import { DEFAULT_SETTINGS, type Hand } from '../../domain/types';
import { MoneyProvider } from '../money';
import { DaysTable } from './DaysTable';

const chunk = { id: 'c', startedAt: 0, resultCny: -13, hands: 18, durationSec: 133, stakes: DEFAULT_SETTINGS.stakes, imageId: 'i', createdAt: 0 };

describe('DaysTable', () => {
  it('muestra una fila por día y la fila de totales', () => {
    const day: DayStats = { day: '2026-09-25', ...aggregate([chunk], []) };
    render(<MemoryRouter><DaysTable days={[day]} total={aggregate([chunk], [])} /></MemoryRouter>);
    const link = screen.getByRole('link', { name: '25/09/2026' });
    expect(link).toHaveAttribute('href', '/dias/2026-09-25');
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByText('-¥13.00')).toHaveClass('neg');
    expect(within(rows[1]).getByText('00:02:13')).toBeInTheDocument();
    expect(within(rows[1]).getByText('-36.11')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Total')).toBeInTheDocument();
  });

  it('muestra lo de los coolers y el resultado sin ellos; sin coolers, guiones', () => {
    const cooler: Hand = {
      id: 'h', handId: '1', playedAt: 0, heroPosition: 'BTN', heroCards: [{ rank: 'A', suit: 's' }, { rank: 'A', suit: 'd' }],
      board: [], heroResultCny: -200, kind: 'study', tags: ['cooler'], createdAt: 0,
    };
    const day: DayStats = { day: '2026-09-25', ...aggregate([{ ...chunk, resultCny: -250 }], [cooler]) };
    const empty: DayStats = { day: '2026-09-24', ...aggregate([chunk], []) };
    render(<MemoryRouter><DaysTable days={[day, empty]} total={aggregate([chunk], [])} /></MemoryRouter>);
    const head = within(screen.getAllByRole('row')[0]).getAllByRole('columnheader').map((th) => th.textContent);
    const cells = (row: number) => within(screen.getAllByRole('row')[row]).getAllByRole('cell');
    const col = (name: string) => head.indexOf(name);
    expect(cells(1)[col('Coolers')]).toHaveTextContent('-¥200.00');
    expect(cells(1)[col('Sin coolers')]).toHaveTextContent('-¥50.00');
    expect(cells(1)[col('Sin coolers')]).toHaveClass('neg');
    expect(cells(2)[col('Coolers')]).toHaveTextContent('—');
    expect(cells(2)[col('Sin coolers')]).toHaveTextContent('—');
  });

  it('muestra los bad beats y el resultado sin coolers, flips ni bad beats', () => {
    const base: Omit<Hand, 'id' | 'handId' | 'heroResultCny' | 'tags'> = {
      playedAt: 0, heroPosition: 'BTN', heroCards: [{ rank: 'A', suit: 's' }, { rank: 'A', suit: 'd' }], board: [], kind: 'study', createdAt: 0,
    };
    const hands: Hand[] = [
      { ...base, id: 'a', handId: '1', heroResultCny: -300, tags: ['bad beat'] },
      { ...base, id: 'b', handId: '2', heroResultCny: -100, tags: ['cooler'] },
    ];
    const day: DayStats = { day: '2026-09-25', ...aggregate([{ ...chunk, resultCny: -450 }], hands) };
    render(<MemoryRouter><DaysTable days={[day]} total={aggregate([chunk], [])} /></MemoryRouter>);
    const head = within(screen.getAllByRole('row')[0]).getAllByRole('columnheader').map((th) => th.textContent);
    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
    expect(cells[head.indexOf('Bad beats')]).toHaveTextContent('-¥300.00');
    expect(cells[head.indexOf('Sin coolers ni flips')]).toHaveTextContent('-¥350.00');
    expect(cells[head.indexOf('Sin coolers, flips ni bad beats')]).toHaveTextContent('-¥50.00');
  });

  it('pone la calificación justo después del resultado y la media en el total', () => {
    const days = ['2026-09-26', '2026-09-25', '2026-09-24'].map((day): DayStats => ({ day, ...aggregate([chunk], []) }));
    const ratings = new Map([['2026-09-26', 8], ['2026-09-25', 7.5]]);
    render(<MemoryRouter><DaysTable days={days} total={aggregate([chunk], [])} ratings={ratings} /></MemoryRouter>);
    const rows = screen.getAllByRole('row');
    const head = within(rows[0]).getAllByRole('columnheader').map((th) => th.textContent);
    const col = head.indexOf('Calificación');
    expect(head[col - 1]).toBe('Resultado');
    expect([1, 2, 3, 4].map((r) => within(rows[r]).getAllByRole('cell')[col].textContent)).toEqual(['8', '7.5', '—', '7.8']);
  });

  it('dice cuántas manos de 7 o menos hubo y las bb perdidas en ellas, sin descontar lo ganado', () => {
    const base: Omit<Hand, 'id' | 'handId' | 'heroResultCny' | 'score'> = {
      playedAt: 0, heroPosition: 'BTN', heroCards: [{ rank: 'J', suit: 's' }, { rank: 'J', suit: 'd' }], board: [], kind: 'study', tags: [], createdAt: 0,
    };
    const hands: Hand[] = [
      { ...base, id: 'a', handId: '1', heroResultCny: -250, score: 7 },
      { ...base, id: 'b', handId: '2', heroResultCny: 40, score: 5 },
      { ...base, id: 'c', handId: '3', heroResultCny: -90, score: 8 },
      { ...base, id: 'd', handId: '4', heroResultCny: -60 },
    ];
    const cell = (hs: Hand[]) => {
      const { unmount } = render(<MemoryRouter><DaysTable days={[{ day: '2026-09-26', ...aggregate([chunk], hs) }]} total={aggregate([chunk], hs)} /></MemoryRouter>);
      const head = screen.getAllByRole('columnheader').map((th) => th.textContent);
      const text = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[head.indexOf('Manos de 7 o menos')].textContent;
      unmount();
      return text;
    };
    expect(cell(hands)).toBe('2 (-125 bb)');
    expect(cell(hands.slice(2))).toBe('0');
    expect(cell(hands.slice(3))).toBe('—');
  });

  it('suma por día las manos marcadas como mal jugadas', () => {
    const base: Omit<Hand, 'id' | 'handId' | 'heroResultCny' | 'tags'> = {
      playedAt: 0, heroPosition: 'BTN', heroCards: [{ rank: 'J', suit: 's' }, { rank: 'J', suit: 'd' }], board: [], kind: 'study', createdAt: 0,
    };
    const hands: Hand[] = [
      { ...base, id: 'a', handId: '1', heroResultCny: -250, tags: ['mal jugada'] },
      { ...base, id: 'b', handId: '2', heroResultCny: 40, tags: ['mal jugada', 'flip'] },
      { ...base, id: 'c', handId: '3', heroResultCny: -500, tags: ['bien jugada'] },
    ];
    const day: DayStats = { day: '2026-09-25', ...aggregate([chunk], hands) };
    const empty: DayStats = { day: '2026-09-24', ...aggregate([chunk], []) };
    render(<MemoryRouter><DaysTable days={[day, empty]} total={aggregate([chunk], hands)} /></MemoryRouter>);
    const rows = screen.getAllByRole('row');
    const col = within(rows[0]).getAllByRole('columnheader').map((th) => th.textContent).indexOf('Mal jugadas');
    expect(within(rows[1]).getAllByRole('cell')[col]).toHaveTextContent('-¥210.00');
    expect(within(rows[1]).getAllByRole('cell')[col]).toHaveClass('neg');
    expect(within(rows[2]).getAllByRole('cell')[col]).toHaveTextContent('—');
    expect(within(rows[3]).getAllByRole('cell')[col]).toHaveTextContent('-¥210.00'); // fila Total
  });

  it('en USD convierte los importes con el cambio de los ajustes; bb/100 no cambia', async () => {
    const db = new PtDb(`t-${crypto.randomUUID()}`);
    await saveSettings(db, { ...DEFAULT_SETTINGS, displayCurrency: 'USD', cnyPerUsd: 6.5 });
    const day: DayStats = { day: '2026-09-25', ...aggregate([chunk], []) };
    render(<DbProvider db={db}><MoneyProvider><MemoryRouter><DaysTable days={[day]} total={aggregate([chunk], [])} /></MemoryRouter></MoneyProvider></DbProvider>);
    const rows = screen.getAllByRole('row');
    expect(await within(rows[1]).findByText('-$2.00')).toHaveClass('neg');
    expect(within(rows[0]).getByText('$/h')).toBeInTheDocument();
    expect(within(rows[1]).getByText('-36.11')).toBeInTheDocument();
  });
});
