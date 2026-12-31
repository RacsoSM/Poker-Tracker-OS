import { Link } from 'react-router-dom';
import { Icon } from './components/Icon';

/** Arriba a la derecha en el celular; en pantallas anchas, encima del menú. */
export function Fab() {
  return (
    <Link to="/subir" className="upload-link" aria-label="Subir capturas">
      <Icon name="plus" />
      <span aria-hidden="true">Subir</span>
    </Link>
  );
}
