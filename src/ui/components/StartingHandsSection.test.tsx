// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Hand } from '../../domain/types';
import { StartingHandsSection } from './StartingHandsSection';

const HAND: Hand = {
  id: '1', createdAt: 0,
  handId: '1', playedAt: new Date(2026, 9, 25, 11).getTime(), heroPosition: 'HJ',
  heroCards: [{ rank: 'A', suit: 'd' }, { rank: 'K', suit: 'c' }], board: [], heroResultCny: 30, kind: 'study', tags: [],
};

describe('StartingHandsSection', () => {
  it('muestra las bb de cada mano inicial y sus manos al tocar la casilla', () => {
    const hands: Hand[] = [
      HAND,
      { ...HAND, id: '2', handId: '2', heroResultCny: -10 },
      { ...HAND, id: '3', handId: '3', heroCards: [{ rank: '9', suit: 's' }, { rank: '9', suit: 'h' }], heroResultCny: -40 },
    ];
    render(<MemoryRouter><StartingHandsSection hands={hands} bbCny={2} /></MemoryRouter>);

    const ako = screen.getByRole('gridcell', { name: 'AKo: +10.0 bb en 2 manos' });
    expect(screen.getByRole('gridcell', { name: '99: -20.0 bb en 1 mano' })).toBeInTheDocument();
    expect(screen.getByRole('gridcell', { name: 'AKs: sin manos' })).toBeInTheDocument();

    fireEvent.click(ako);
    expect(screen.getByRole('heading', { name: 'AKo' })).toBeInTheDocument();
    expect(screen.getAllByText('+5.0 bb')).toHaveLength(2); // por mano: tarjeta y tabla
    expect(screen.getAllByRole('link', { name: /A♦/ })).toHaveLength(2);
  });
});
