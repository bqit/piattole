import { desktop } from '../desktop.ts';
import { useEffect, useState, type CSSProperties } from 'react';
import { ANIMALS, ANIMAL_NAMES, countAnimal, loseCountFor, type Animal, type ClientView } from '@piattole/shared';
import { levelOf } from '../progress.ts';
import { sfx } from '../audio/sfx.ts';
import { iconUrl } from '../assets.ts';
import { api } from '../net/socket.ts';
import { isMyOfferTurn, playerName, useGame } from '../store.ts';

type Tone = 'mine' | 'wait' | 'alert';

/** Cosa sta succedendo e cosa devo fare, in una riga. */
export function useStatus(): { text: string; tone: Tone } {
  const view = useGame((s) => s.view);
  const connected = useGame((s) => s.connected);
  const deal = useGame((s) => !!s.deal);
  const revealing = useGame((s) => !!s.reveal?.active);
  const busy = useGame((s) => s.busy);
  const selected = useGame((s) => s.selectedCardId);
  if (!connected) return { text: 'Connessione persa, riprovo…', tone: 'alert' };
  if (!view?.game) return { text: '', tone: 'wait' };
  const g = view.game;
  if (view.phase === 'over' && view.result) {
    const w = view.result.winnerId;
    if (w) return w === view.meId ? { text: 'Finita. Sei l’ultimo rimasto!', tone: 'mine' } : { text: `Finita. Vince ${playerName(view, w)}.`, tone: 'wait' };
    return view.result.loserId === view.meId
      ? { text: 'Finita. Hai perso tu.', tone: 'alert' }
      : { text: `Finita. Ha perso ${view.result.loserName}.`, tone: 'wait' };
  }
  if (deal) return { text: 'Si distribuisce…', tone: 'wait' };
  if (revealing) return { text: 'Si gira la carta…', tone: 'wait' };
  // finché la coda di animazioni non è libera i comandi non rispondono: non diciamo ancora «tocca a te»
  if (busy) return { text: 'La carta è in viaggio…', tone: 'wait' };
  const active = playerName(view, g.activePlayerId);
  if (isMyOfferTurn(view)) {
    return selected === null
      ? { text: 'Tocca a te. Scegli una carta da rifilare.', tone: 'mine' }
      : { text: 'Tocca a te. A chi la dai, e cosa dici?', tone: 'mine' };
  }
  if (g.turnPhase === 'gift' && g.gift) {
    return g.gift.fromId === view.meId
      ? { text: `Hai visto giusto! Regala una carta a ${playerName(view, g.gift.toId)}.`, tone: 'mine' }
      : { text: `${playerName(view, g.gift.fromId)} regala una carta a ${playerName(view, g.gift.toId)}.`, tone: 'wait' };
  }
  const t = g.transit;
  if (t && t.toId === view.meId) {
    if (t.peeked) return { text: 'L’hai guardata. Passala a chi non l’ha vista.', tone: 'mine' };
    return { text: `Tocca a te. ${playerName(view, t.fromId)} dice ${ANIMAL_NAMES[t.claim]}: ci credi?`, tone: 'mine' };
  }
  if (t) return { text: `${playerName(view, t.toId)} deve rispondere a ${playerName(view, t.fromId)}.`, tone: 'wait' };
  return { text: `${active} sceglie una carta.`, tone: 'wait' };
}

function openSettings() {
  sfx('ui_open');
  useGame.setState({ settingsOpen: true });
}

/** Solo nell'app per Windows: chiude il gioco. In partita chiede conferma, perché si perde. */
export function QuitAppButton({ className = 'btn slate', label = 'Esci dal gioco' }: { className?: string; label?: string }) {
  const playing = useGame((s) => s.view?.phase === 'playing' && !s.view.players.find((p) => p.id === s.view?.meId)?.out);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(t);
  }, [confirm]);
  if (!desktop) return null;
  return (
    <button
      type="button"
      className={confirm ? className.replace(/\bslate\b/, 'red') : className}
      onClick={() => {
        sfx('click');
        if (playing && !confirm) return setConfirm(true);
        desktop!.quit();
      }}
    >
      {confirm ? 'Sicuro? Perdi' : label}
    </button>
  );
}

export function SettingsButton() {
  return (
    <button type="button" className="btn orange" onClick={openSettings}>
      Opzioni
    </button>
  );
}

/** La riga in alto della lobby: nome del gioco, stanza, opzioni, uscita. */
export function TopBar() {
  const view = useGame((s) => s.view);
  return (
    <header className="topbar">
      <h1 className="wordmark" translate="no">
        <img className="wordmark-logo" src={`${import.meta.env.BASE_URL}assets/logo.png`} alt="Piattole" width={1372} height={330} />
      </h1>
      <div className="topbar-tools">
        {view && (
          <span className="room-tag">
            Stanza <b translate="no">{view.roomCode}</b>
          </span>
        )}
        <SettingsButton />
        <QuitAppButton />
        {view && (
          <button
            type="button"
            className="btn slate"
            onClick={() => {
              sfx('click');
              void api.leave();
            }}
          >
            Esci
          </button>
        )}
      </div>
    </header>
  );
}

export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  const dismiss = useGame((s) => s.dismissToast);
  // a partita finita parla solo il pannello di fine partita
  const over = useGame((s) => s.view?.phase === 'over');
  if (over) return null;
  return (
    <div className="toasts" aria-live="polite" aria-relevant="additions">
      {toasts.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`toast toast-${t.kind} ${t.leaving ? 'is-leaving' : ''}`}
          onClick={() => dismiss(t.id)}
          role={t.kind === 'error' ? 'alert' : undefined}
          title="Chiudi"
        >
          {t.text}
        </button>
      ))}
    </div>
  );
}

/** Riepilogo per gli screen reader: i badge in scena sono solo visivi. */
export function SrPlayers() {
  const view = useGame((s) => s.view);
  if (!view?.game) return null;
  return (
    <section className="sr-only" aria-label="Giocatori al tavolo">
      <ul>
        {view.players.map((p) => (
          <li key={p.id}>
            {p.id === view.meId ? 'Tu' : p.name}: {p.handCount} carte in mano
            {p.penalties.length ? `, davanti: ${summarize(p.penalties.map((c) => c.animal))}` : ', nessuna carta davanti'}
            {view.game?.activePlayerId === p.id ? ' (di turno)' : ''}
          </li>
        ))}
      </ul>
    </section>
  );
}

function summarize(animals: Animal[]): string {
  return ANIMALS.map((a) => ({ a, n: animals.filter((x) => x === a).length }))
    .filter((x) => x.n)
    .map((x) => countAnimal(x.n, x.a))
    .join(', ');
}

// ---------- fine partita ----------
function reasonText(view: ClientView): string {
  const r = view.result;
  if (!r) return '';
  const me = r.loserId === view.meId;
  switch (r.reason) {
    case 'same-animal':
      return r.animal
        ? `${me ? 'Hai' : `${r.loserName} ha`} davanti ${countAnimal(view.game?.loseCount ?? loseCountFor(view.players.length), r.animal)}.`
        : `${me ? 'Hai' : `${r.loserName} ha`} troppe carte uguali.`;
    case 'empty-hand':
      return me ? 'Toccava a te e non avevi più carte.' : `Toccava a ${r.loserName} e non aveva più carte.`;
    case 'left':
      return me ? 'Sei uscito dalla partita.' : `${r.loserName} è uscito dalla partita.`;
  }
}

/** Battle Royale: chi ha vinto. */
function royaleText(view: ClientView): string {
  const w = view.result?.winnerId;
  if (!w) return '';
  return w === view.meId ? 'Sei l’ultimo rimasto al tavolo.' : `Ultimo rimasto: ${playerName(view, w)}.`;
}

export function GameOver() {
  const view = useGame((s) => s.view);
  const over = useGame((s) => s.over);
  const pending = useGame((s) => s.overPending);
  const [shown, setShown] = useState(false);
  const [sending, setSending] = useState(false);

  const ended = view?.phase === 'over';
  const outScreen = useGame((s) => s.outScreen);
  // ero già uscito: a fine partita il pannello torna con una dissolvenza
  const [wasOut, setWasOut] = useState(false);
  useEffect(() => {
    if (outScreen) setWasOut(true);
    else if (!ended) setWasOut(false);
  }, [outScreen, ended]);
  useEffect(() => {
    // rientrati a partita già finita (ricarica): si mostra subito; in diretta si aspetta la fine della rivelazione
    if (!over) {
      setShown(ended && !pending);
      return;
    }
    const wait = Math.max(0, over.startAt + 700 - performance.now());
    const t = setTimeout(() => setShown(true), wait);
    return () => clearTimeout(t);
  }, [over, ended, pending]);

  if (view && view.phase === 'playing' && outScreen === 'shown') {
    return (
      <section className="gameover is-lost" aria-labelledby="go-title">
        <h2 id="go-title" className="go-title">HAI PERSO!</h2>
        <p className="go-sub">Sei fuori dal Battle Royale. Gli altri continuano a giocare.</p>
        <XpPanel />
        <div className="go-actions">
          <button type="button" className="btn big blue" onClick={() => useGame.setState({ outScreen: 'hidden' })}>
            Guarda
          </button>
          <button type="button" className="btn big slate" onClick={() => void api.leave()}>
            Esci dalla stanza
          </button>
        </div>
      </section>
    );
  }
  if (!view || view.phase !== 'over' || !view.result || !shown) return null;
  const lost = view.result.winnerId ? view.result.winnerId !== view.meId : view.result.loserId === view.meId;

  return (
    <section className={`gameover ${lost ? 'is-lost' : 'is-won'} ${wasOut ? 'is-return' : ''}`} aria-labelledby="go-title">
      {!wasOut && <div className="go-burst" aria-hidden="true">
        {Array.from({ length: 34 }, (_, i) => (
          <span
            key={i}
            style={
              {
                '--a': `${(i * 360) / 34 + ((i * 37) % 11)}deg`,
                '--d': `${170 + ((i * 53) % 130)}px`,
                '--s': `${6 + ((i * 7) % 9)}px`,
                '--t': `${(i % 5) * 0.04}s`,
                '--c': i % 3 === 0 ? 'var(--card-edge)' : lost ? 'var(--num-danger)' : 'var(--num-good)',
              } as CSSProperties
            }
          />
        ))}
      </div>}
      <h2 id="go-title" className="go-title">
        {lost ? 'HAI PERSO!' : 'HAI VINTO!'}
      </h2>
      <p className="go-sub">{view.result.winnerId ? royaleText(view) : lost ? reasonText(view) : `Ha perso ${view.result.loserName}. ${reasonText(view)}`}</p>
      <XpPanel />
      <div className="go-actions">
        <button
          type="button"
          className="btn big blue"
          disabled={sending}
          onClick={async () => {
            setSending(true);
            sfx('confirm');
            await api.rematch();
            setSending(false);
          }}
        >
          Rivincita
        </button>
        <button type="button" className="btn big slate" onClick={() => void api.leave()}>
          Esci dalla stanza
        </button>
      </div>
    </section>
  );
}


/** Esperienza della partita: righe una alla volta, barra che si riempie, «LIVELLO SU!» se si sale. */
function XpPanel() {
  const xp = useGame((s) => s.xpResult);
  const [step, setStep] = useState(0);
  // esperienza mostrata: sale un punto alla volta, con un clic a ogni scatto della barra
  const [shownXp, setShownXp] = useState(xp?.before ?? 0);
  const [up, setUp] = useState(false);
  useEffect(() => {
    setStep(0);
    setUp(false);
    if (!xp) return;
    setShownXp(xp.before);
    const n = xp.lines.length;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let raf = 0;
    for (let i = 1; i <= n; i++)
      timers.push(
        setTimeout(() => {
          setStep(i);
          sfx('xp_gain', { rate: 1 + i * 0.06, volume: 0.7 });
        }, 400 + i * 300),
      );
    // poi la barra sale: circa un secondo e mezzo per tutto il guadagno
    timers.push(
      setTimeout(() => {
        const gain = xp.after - xp.before;
        const dur = Math.min(2600, 900 + gain * 8);
        const t0 = performance.now();
        let last = xp.before;
        let lastTick = 0;
        let level = levelOf(xp.before).level;
        const frame = (now: number) => {
          const k = Math.min(1, (now - t0) / dur);
          const v = Math.round(xp.before + gain * (1 - (1 - k) ** 2));
          if (v !== last) {
            last = v;
            setShownXp(v);
            if (now - lastTick > 55) {
              lastTick = now;
              const info = levelOf(v);
              sfx('ui_slider_tick', { volume: 0.55, rate: 0.9 + (info.into / info.need) * 0.5 });
            }
            const lv = levelOf(v).level;
            if (lv > level) {
              level = lv;
              setUp(true);
              sfx('level_up');
            }
          }
          if (k < 1) raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
      }, 500 + n * 300),
    );
    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
    };
  }, [xp]);
  if (!xp) return null;
  const cur = levelOf(shownXp);
  const total = xp.lines.reduce((n, l) => n + l.xp, 0);
  return (
    <section className="blk xp-panel" aria-label="Esperienza guadagnata">
      <h3 className="blk-head small">
        {up ? 'Livello su!' : 'Esperienza'}
      </h3>
      <div className="blk-body">
        <ul className="xp-lines">
          {xp.lines.map((l, i) => (
            <li key={l.label} className={i < step ? 'is-in' : ''}>
              <span>{l.label}</span>
              <b>+{l.xp}</b>
            </li>
          ))}
        </ul>
        <div className="xp-bar-row">
          <span className={`lv-tag ${up ? 'is-up' : ''}`} key={cur.level}>
            <small>LV</small>
            {cur.level}
          </span>
          <span className="xp-bar">
            <span style={{ width: `${(cur.into / cur.need) * 100}%` }} />
          </span>
          <span className="xp-total">+{total}</span>
        </div>
      </div>
    </section>
  );
}
