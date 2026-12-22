// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DbProvider } from '../../db/context';
import { PtDb } from '../../db/db';
import { addPlayerNotes } from '../../db/repo';
import { PlayersPage } from './PlayersPage';

async function setup() {
  const db = new PtDb(`t-${crypto.randomUUID()}`);
  await addPlayerNotes(db, [
    { player: 'Pez_Gordo', text: 'Paga todo', source: 'manual' },
    { player: 'Pez_Gordo', text: 'Nunca farolea', source: 'ia' },
    { player: 'Tiburon', text: '3-bet ligero', source: 'ia' },
  ]);
  render(<DbProvider db={db}><MemoryRouter><PlayersPage /></MemoryRouter></DbProvider>);
  await screen.findByRole('button', { name: /Tiburon/ });
  return db;
}

describe('PlayersPage', () => {
  it('filtra con cada tecla y al pulsar un nombre salen todas sus notas', async () => {
    await setup();
    await userEvent.type(screen.getByLabelText('Buscar jugador'), 'p');
    expect(screen.queryByRole('button', { name: /Tiburon/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Pez_Gordo/ }));
    expect(screen.getByText('Paga todo')).toBeInTheDocument();
    expect(screen.getByText('Nunca farolea')).toBeInTheDocument();
  });

  it('añade a mano una nota al jugador buscado que no existe', async () => {
    const db = await setup();
    await userEvent.type(screen.getByLabelText('Buscar jugador'), 'Nuevo');
    await userEvent.click(screen.getByRole('button', { name: 'Añadir nota a «Nuevo»' }));
    await userEvent.type(screen.getByLabelText('Nota'), 'Limpea mucho');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar nota' }));
    // Al cerrarse el formulario, el jugador queda desplegado.
    expect(await screen.findByRole('button', { name: /Nuevo/, expanded: true })).toBeInTheDocument();
    expect(screen.getByText('Limpea mucho')).toBeInTheDocument();
    expect((await db.playerNotes.toArray()).find((n) => n.player === 'Nuevo')).toMatchObject({ text: 'Limpea mucho', source: 'manual' });
  });

  it('guarda las notas de la respuesta pegada y no las repite', async () => {
    const db = await setup();
    const reply = 'NOTAS DE JUGADORES 2026-12-18\ntiburon | #3 21:15 | Farol en river\nRoca | #4 22:00 | Solo sube con AA';
    for (const pass of [1, 2]) {
      await userEvent.click(screen.getByRole('button', { name: 'Pegar respuesta de Claude' }));
      await userEvent.click(screen.getByLabelText(/Respuesta de Claude/));
      await userEvent.paste(reply);
      if (pass === 1) await userEvent.click(screen.getByRole('button', { name: 'Guardar 2 notas' }));
      else {
        expect(screen.getByText('2 notas ya estaban guardadas.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Guardar nota' })).toBeDisabled();
      }
      if (pass === 1) await screen.findByText('Guardé 2 notas.');
    }
    await waitFor(async () => expect(await db.playerNotes.count()).toBe(5));
    expect(screen.getByRole('button', { name: /Tiburon/i })).toHaveTextContent(/^tiburon\(2\)$/i);
    expect(screen.getByRole('button', { name: /Roca/ })).toHaveTextContent(/^Roca$/);
  });

  it('pinta a los jugadores guardados al pegar sus notas con color, sin duplicarlas, y deja corregirlo a mano', async () => {
    const db = await setup();
    await userEvent.click(screen.getByRole('button', { name: 'Pegar respuesta de Claude' }));
    await userEvent.click(screen.getByLabelText(/Respuesta de Claude/));
    await userEvent.paste('NOTAS DE JUGADORES\nTiburon | #3 21:15 | rojo | 3-bet ligero');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar colores' }));
    await screen.findByText('Cambié el color de 1 jugador.');
    const card = () => screen.getByRole('button', { name: /Tiburon/ }).parentElement;
    await waitFor(() => expect(card()).toHaveAttribute('data-color', 'rojo'));
    expect(await db.playerNotes.count()).toBe(3);
    await userEvent.click(screen.getByRole('button', { name: /Tiburon/ }));
    await userEvent.selectOptions(screen.getByLabelText('Color del jugador'), 'azul');
    await waitFor(() => expect(card()).toHaveAttribute('data-color', 'azul'));
    await userEvent.selectOptions(screen.getByLabelText('Color del jugador'), '');
    await waitFor(() => expect(card()).toHaveAttribute('data-color', 'rojo'));
  });
});
