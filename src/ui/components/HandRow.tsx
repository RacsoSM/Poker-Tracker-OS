import { Link } from 'react-router-dom';
import { formatCard } from '../../domain/cards';
import { ESTIMATED_TAG, isBadBeat, isBadPlay, isCooler, isFlip, isStudy, isWellPlayed } from '../../domain/stats';
import type { Hand } from '../../domain/types';
import { signClass } from '../format';
import { useMoney } from '../money';
import { CardChip } from './CardChip';
import { Icon, type IconName } from './Icon';

/** Estado que la lista pasa al detalle para poder ir a la mano anterior o siguiente en el mismo orden. */
export interface HandListState { ids: string[] }

const MARKS: { icon: IconName; label: string; has: (h: Hand) => boolean }[] = [
  { icon: 'cooler', label: 'Cooler', has: isCooler },
  { icon: 'flip', label: 'Flip', has: isFlip },
  { icon: 'bad-beat', label: 'Bad beat', has: isBadBeat },
  { icon: 'well-played', label: 'Bien jugada', has: isWellPlayed },
  { icon: 'bad-play', label: 'Mal jugada', has: isBadPlay },
  { icon: 'study-mark', label: 'Para estudiar', has: isStudy },
];

export function HandRow({ hand, list }: { hand: Hand; list?: string[] }) {
  const { fmt } = useMoney();
  return (
    <Link to={`/manos/${hand.id}`} state={list ? ({ ids: list } satisfies HandListState) : undefined} className="hand-row">
      <span className="hand-cards">{hand.heroCards.map((c) => <CardChip key={c.rank + c.suit} card={c} />)}</span>
      <span className="hand-info">
        <span>
          <strong>{hand.heroPosition}</strong>
          {hand.num && <span className="muted"> #{hand.num}</span>}
          {hand.kind === 'allin' && <span className="kind allin">All-in</span>}
          {hand.tags.includes(ESTIMATED_TAG) && <span className="kind">Estimada</span>}
        </span>
        <span className="muted small">{hand.board.map(formatCard).join(' ') || 'Sin tablero'}</span>
      </span>
      <span className="hand-marks">
        {MARKS.filter((m) => m.has(hand)).map((m) => <span key={m.icon} className={`tag-icon ${m.icon}`} role="img" title={m.label} aria-label={m.label}><Icon name={m.icon} size={18} /></span>)}
      </span>
      <span className={`value ${signClass(hand.heroResultCny)}`}>{fmt(hand.heroResultCny)}</span>
    </Link>
  );
}
