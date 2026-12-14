import { useEffect, useRef } from 'react';
import { ANIMALS, ANIMAL_NAMES, type Animal, type PublicPlayer, type ReactionId } from '@piattole/shared';
import { iconUrl } from '../assets.ts';
import { sfx } from '../audio/sfx.ts';
import { useGame } from '../store.ts';

/** Colore del giocatore dai token (otto colori leggibili sul legno, senza viola). */
export const seatColor = (index: number) => `var(--p${((index % 8) + 8) % 8})`;

/** Le reazioni rapide, solo testo. */
export const REACTION_LABELS: Record<ReactionId, string> = {
  liar: 'Bugiardo!',
  trust: 'Fidati',
  hmm: 'Mmm…',
  lucky: 'Che fortuna!',
  oops: 'Ops',
  gg: 'GG',
};

/** Quadratino col colore del giocatore. */
export function Swatch({ color }: { color: number }) {
  return <span className="swatch" style={{ background: seatColor(color) }} aria-hidden />;
}

/** Le scorciatoie di gioco non scattano mentre si scrive o con un dialogo aperto. */
export function shortcutsBlocked(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  if (useGame.getState().settingsOpen) return true;
  if (!t) return false;
  const tag = t.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
}

/** Tasto numerico 1–8 → animale. */
export function animalFromKey(key: string): Animal | null {
  const n = Number(key);
  if (!Number.isInteger(n) || n < 1 || n > ANIMALS.length) return null;
  return ANIMALS[n - 1] ?? null;
}

export function useKeys(handler: (e: KeyboardEvent) => void, active: boolean): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    const on = (e: KeyboardEvent) => {
      if (shortcutsBlocked(e)) return;
      ref.current(e);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [active]);
}

/** A chi: un gruppo radio di nomi. */
export function PlayerChoice({
  players,
  value,
  onChange,
  legend,
}: {
  players: PublicPlayer[];
  value: string | null;
  onChange: (id: string) => void;
  legend: string;
}) {
  return (
    <fieldset className="pick">
      <legend>{legend}</legend>
      <div className="pick-row" role="radiogroup" aria-label={legend}>
        {players.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={value === p.id}
            className="opt opt-player"
            onClick={() => {
              sfx('target_select');
              onChange(p.id);
            }}
          >
            <Swatch color={p.color} />
            <span className="opt-name">{p.name}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Cosa dici: gli otto animali, con le loro icone. La carta vera è segnata. */
export function AnimalChoice({
  value,
  onChange,
  truth,
  legend,
}: {
  value: Animal | null;
  onChange: (a: Animal) => void;
  truth?: Animal;
  legend: string;
}) {
  return (
    <fieldset className="pick">
      <legend>{legend}</legend>
      <div className="pick-animals" role="radiogroup" aria-label={legend}>
        {ANIMALS.map((a, i) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={value === a}
            title={`Tasto ${i + 1}`}
            className="opt opt-animal"
            onClick={() => {
              sfx('click');
              onChange(a);
            }}
          >
            <img src={iconUrl(a)} alt="" width={36} height={36} />
            <span className="opt-name">{ANIMAL_NAMES[a]}</span>
            {truth === a && <span className="sr-only">, è la carta vera</span>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
