import { useEffect, useRef, useState, type ReactNode } from 'react';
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


/**
 * Pulsante che, tenuto premuto, ripete l'azione: una volta subito, poi sempre più veloce.
 * onStep restituisce false quando non si può più andare avanti (e la ripetizione si ferma).
 */
export function HoldButton({ onStep, disabled, className = 'btn', label, children }: { onStep: () => boolean | void; disabled?: boolean; className?: string; label?: string; children: ReactNode }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const step = useRef(onStep);
  step.current = onStep;
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  useEffect(() => {
    if (disabled) stop();
  }, [disabled]);
  const run = (delay: number) => {
    timer.current = setTimeout(() => {
      if (step.current() === false) return stop();
      run(Math.max(60, delay * 0.8));
    }, delay);
  };
  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        stop();
        if (step.current() !== false) run(380);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={(e) => {
        // da tastiera (Invio/Spazio) arriva solo il click
        if (e.detail === 0) step.current();
      }}
    >
      {children}
    </button>
  );
}

/** Il livello di un giocatore: una targhetta «LV 9», mai attaccata al nome. */
export function LevelTag({ level, className = '' }: { level: number; className?: string }) {
  return (
    <span className={`lv-tag ${className}`} title={`Livello ${level}`}>
      <small>LV</small>
      {level}
    </span>
  );
}

/** Battle Royale: quanti giocatori ha fatto fuori, accanto al livello. */
export function KillTag({ kills }: { kills: number }) {
  return (
    <span key={kills} className={`ko-tag ${kills ? 'has-kills' : ''}`} title={`${kills} eliminati`}>
      <small>KO</small>
      {kills}
    </span>
  );
}

/** Vittorie di fila: solo la stella e il numero. */
export function WinStar({ wins }: { wins: number }) {
  return (
    <span className="win-star" title={`${wins} vinte`}>
      <span aria-hidden="true">★</span>
      {wins}
    </span>
  );
}

/** Cursore disegnato, sotto il velo CRT (così prende righe e grana). Solo con un mouse.
 *  Sta nel livello più alto (popover) e si rialza quando si apre una finestra. */
const CURSOR_SVG = `
<svg class="cur-arrow" width="26" height="30" viewBox="0 0 13 15"><path d="M1 1 L1 12 L4 9.5 L6 14 L8 13 L6 8.6 L10 8.6 Z" fill="#f5e8c8" stroke="#140e0a" stroke-width="1.2" stroke-linejoin="round"/></svg>
<svg class="cur-point" width="28" height="30" viewBox="0 0 14 15"><path d="M4 1.5 h2 v5 h1 v-1.5 h2 v1.5 h1 v-1 h2 v1 h1 v5 l-1.5 3 h-6.5 l-3.5 -4.5 v-1.5 h2 l1 1 Z" fill="#d66226" stroke="#140e0a" stroke-width="1.1" stroke-linejoin="round"/></svg>
<svg class="cur-text" width="14" height="28" viewBox="0 0 7 14"><path d="M1 1 h5 M3.5 1 v12 M1 13 h5" stroke="#f5e8c8" stroke-width="1.6" fill="none"/><path d="M1 1 h5 M3.5 1 v12 M1 13 h5" stroke="#140e0a" stroke-width="0.6" fill="none"/></svg>`;

export function CrtCursor() {
  useEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches) return;
    const el = document.createElement('div');
    el.className = 'crt-cursor';
    el.dataset.kind = 'arrow';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = CURSOR_SVG;
    // nel livello più alto della pagina (popover), così sta sopra anche alle finestre <dialog>
    el.setAttribute('popover', 'manual');
    document.body.appendChild(el);
    const raise = () => {
      try {
        if (el.matches(':popover-open')) el.hidePopover();
        el.showPopover();
      } catch {
        /* browser senza popover: resta nel body */
      }
    };
    raise();
    let dialog: Element | null = null;
    document.documentElement.classList.add('has-crt-cursor');
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      // si è aperta una finestra: torno sopra di lei
      const d = document.querySelector('dialog[open]');
      if (d !== dialog) {
        dialog = d;
        raise();
      }
      el.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      const t = e.target as HTMLElement | null;
      const point = !!t?.closest('button:not(:disabled), a, [role="button"], [role="radio"], [role="tab"], label, select, input[type="range"], input[type="checkbox"], .is-pickable') || document.body.style.cursor === 'pointer';
      const text = !point && !!t?.closest('input:not([type="range"]):not([type="checkbox"]), textarea');
      el.dataset.kind = point ? 'point' : text ? 'text' : 'arrow';
      el.style.opacity = '1';
    };
    const down = () => el.classList.add('is-down');
    const up = () => el.classList.remove('is-down');
    const leave = () => (el.style.opacity = '0');
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      document.documentElement.removeEventListener('pointerleave', leave);
      document.documentElement.classList.remove('has-crt-cursor');
      el.remove();
    };
  }, []);
  return null;
}


/**
 * Tiene a schermo l'ultimo valore per `ms` dopo che è diventato null (o è cambiato),
 * così può uscire con un'animazione invece di sparire di colpo.
 */
export function useExit<T extends { id: number }>(value: T | null, ms = 320): { item: T | null; leaving: boolean } {
  const [state, setState] = useState<{ item: T | null; leaving: boolean }>({ item: value, leaving: false });
  useEffect(() => {
    if (value && value.id === state.item?.id) {
      if (state.leaving || value !== state.item) setState({ item: value, leaving: false });
      return;
    }
    if (!state.item) {
      setState({ item: value, leaving: false });
      return;
    }
    // il vecchio esce; poi entra il nuovo (se c'è)
    setState((s) => ({ item: s.item, leaving: true }));
    const t = setTimeout(() => setState({ item: value, leaving: false }), ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return state;
}
