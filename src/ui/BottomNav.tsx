import { NavLink } from 'react-router-dom';
import { Icon, type IconName } from './components/Icon';

const TABS: { to: string; label: string; icon: IconName }[] = [
  { to: '/graficas', label: 'Gráficas', icon: 'chart' },
  { to: '/dias', label: 'Días', icon: 'calendar' },
  { to: '/manos', label: 'Manos', icon: 'cards' },
  { to: '/jugadores', label: 'Jugadores', icon: 'user' },
  { to: '/ajustes', label: 'Ajustes', icon: 'settings' },
];

/** Abajo en el celular; en pantallas anchas, columna a la izquierda. */
export function BottomNav() {
  return (
    <nav className="main-nav" aria-label="Secciones">
      {TABS.map((t) => (
        <NavLink key={t.to} to={t.to} className={({ isActive }) => (isActive ? 'active' : '')}>
          <Icon name={t.icon} size={22} />
          <span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
