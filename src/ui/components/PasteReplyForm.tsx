import { useState } from 'react';
import { useDb } from '../../db/context';
import { addPlayerNotes, applyHandTags } from '../../db/repo';
import { formatCard } from '../../domain/cards';
import { parseHandTags, planHandTags } from '../../domain/handTags';
import { findNoteHand, mergeNotes, parseNotes, playerKey, type NoteInput } from '../../domain/playerNotes';
import type { Hand, PlayerNote, Settings } from '../../domain/types';
import { useSafeSave } from './useSafeSave';

/** Pegar la respuesta de la IA: enseña qué notas de jugadores y qué etiquetas de manos trae antes de guardarlas. */
export function PasteReplyForm({ existing, hands, settings, onDone, onCancel }: {
  existing: PlayerNote[];
  /** Todas las manos guardadas, no solo las de un día. */
  hands: Hand[];
  settings: Settings;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const db = useDb();
  const [text, setText] = useState('');
  const { saving, error, run } = useSafeSave();
  const { found, notes } = parseNotes(text);
  const tagged = parseHandTags(text);
  const { changes, same, problems } = planHandTags(tagged.rows, hands);
  const inputs = notes.map((n): NoteInput => {
    const hand = findNoteHand(n, hands, settings.dayCutoffHour);
    return { player: n.player, text: n.text, source: 'ia', ...(n.color ? { color: n.color } : {}), ...(n.day ? { day: n.day } : {}), ...(hand ? { handRef: hand.id } : {}) };
  });
  const { fresh, recolored, repeated } = mergeNotes(existing, inputs);
  const recoloredIds = new Set(recolored.map((r) => r.id));
  const painted = new Set(existing.filter((n) => recoloredIds.has(n.id)).map((n) => playerKey(n.player))).size;

  const save = async () => {
    if (changes.length) await applyHandTags(db, changes.map(({ hand, tags }) => ({ id: hand.id, tags })));
    const saved = await addPlayerNotes(db, inputs);
    onDone([
      changes.length > 0 && (changes.length === 1 ? 'Puse las etiquetas de 1 mano.' : `Puse las etiquetas de ${changes.length} manos.`),
      saved > 0 && (saved === 1 ? 'Guardé 1 nota.' : `Guardé ${saved} notas.`),
      painted > 0 && (painted === 1 ? 'Cambié el color de 1 jugador.' : `Cambié el color de ${painted} jugadores.`),
    ].filter(Boolean).join(' '));
  };
  const noteLabel = fresh.length > 1 ? `${fresh.length} notas` : fresh.length ? 'nota' : painted ? 'colores' : '';
  const label = changes.length ? `etiquetas${noteLabel && ` y ${noteLabel}`}` : noteLabel || 'nota';

  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void run(save); }}>
      <label className="field">
        <span>Respuesta de Claude (entera o solo los bloques de etiquetas y notas)</span>
        <textarea rows={6} value={text} autoFocus onChange={(e) => setText(e.target.value)} />
      </label>
      {text.trim() && !notes.length && !tagged.rows.length && (
        <p className="notice" role="status">
          {found || tagged.found
            ? 'Claude no propuso ninguna nota ni etiqueta en esta tanda.'
            : 'No encuentro etiquetas ni notas en este texto. Tiene que traer el bloque «ETIQUETAS DE MANOS» o «NOTAS DE JUGADORES», que se piden en las tandas nuevas.'}
        </p>
      )}
      {changes.length > 0 && (
        <div className="list" aria-label="Etiquetas encontradas">
          {changes.map(({ hand, tags }) => (
            <div key={hand.id} className="list-item">
              <div className="grow">
                <strong>#{hand.num}</strong> {hand.heroCards.map(formatCard).join(' ')} · {hand.heroPosition}
                <div>{tags.join(', ') || 'sin etiquetas'}</div>
                {hand.tags.length > 0 && <div className="muted small">Antes: {hand.tags.join(', ')}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
      {same > 0 && <p className="muted small">{same === 1 ? '1 mano ya tenía esas etiquetas.' : `${same} manos ya tenían esas etiquetas.`}</p>}
      {problems.length > 0 && <div className="notice" role="status">{problems.map((p) => <div key={p}>{p} No la toco.</div>)}</div>}
      {fresh.length > 0 && (
        <div className="list" aria-label="Notas encontradas">
          {fresh.map((n, i) => <div key={i} className="list-item" data-color={n.color}><div className="grow"><strong>{n.player}</strong><div>{n.text}</div></div></div>)}
        </div>
      )}
      {repeated > 0 && <p className="muted small">{repeated === 1 ? '1 nota ya estaba guardada.' : `${repeated} notas ya estaban guardadas.`}</p>}
      {painted > 0 && <p className="muted small">{painted === 1 ? '1 jugador ya guardado cambia de color.' : `${painted} jugadores ya guardados cambian de color.`}</p>}
      {error && <p className="warning" role="alert">{error}</p>}
      <div className="btn-row">
        <button type="submit" className="btn primary" disabled={saving || (!changes.length && !fresh.length && !painted)}>Guardar {label}</button>
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
