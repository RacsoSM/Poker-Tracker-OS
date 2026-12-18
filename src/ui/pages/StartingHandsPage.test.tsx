// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DbProvider } from '../../db/context';
import { PtDb } from '../../db/db';
import { addHand } from '../../db/repo';
import type { HandValues } from '../../domain/types';
import { StartingHandsPage } from './StartingHandsPage';

const HAND: HandValues = {
  handId: '1', playedAt: new Date(2026, 9, 25, 11).getTime(), heroPosition: 'HJ',
  heroCards: [{ rank: 'A', suit: 'd' }, { rank: 'K', suit: 'c' }], board: [], heroResultCny: 30, kind: 'study', tags: [],
};

describe('StartingHandsPage', () => {
  it('muestra las bb de cada mano inicial y sus manos al tocar la casilla', async () => {
    const db = new PtDb(`t-${crypto.randomUUID()}`);
    await addHand(db, HAND);
    await addHand(db, { ...HAND, handId: '2', heroResultCny: -10 });
    await addHand(db, { ...HAND, handId: '3', heroCards: [{ rank: '9', suit: 's' }, { rank: '9', suit: 'h' }], heroResultCny: -40 });
    render(<DbProvider db={db}><MemoryRouter><StartingHandsPage /></MemoryRouter></DbProvider>);

    const ako = await screen.findByRole('gridcell', { name: 'AKo: +10.0 bb en 2 manos' });
    expect(screen.getByRole('gridcell', { name: '99: -20.0 bb en 1 mano' })).toBeInTheDocument();
    expect(screen.getByRole('gridcell', { name: 'AKs: sin manos' })).toBeInTheDocument();

    fireEvent.click(ako);
    expect(screen.getByRole('heading', { name: 'AKo' })).toBeInTheDocument();
    expect(screen.getAllByText('+5.0 bb')).toHaveLength(2); // por mano: tarjeta y tabla
    expect(screen.getAllByRole('link', { name: /A♦/ })).toHaveLength(2);
  });
});
