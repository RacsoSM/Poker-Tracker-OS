import type { ReactNode } from 'react';

/** Título de la página y, a su derecha, lo que la controla (el periodo). */
export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {children}
    </header>
  );
}
