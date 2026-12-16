/**
 * L'interfaccia in partita. Tutto ha un posto fisso, calcolato da scene/board.ts solo al
 * ridimensionamento: la sidebar a sinistra, gli avversari in fila in alto, la barra a scelta
 * sopra la mano e la barra azioni sotto. Le barre non si spostano mai: cambia solo cosa c'è dentro.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ANIMALS,
  ANIMAL_COLORS,
  ANIMAL_NAMES,
  claimPhrase,
  effectiveHandSize,
  effectiveLoseCount,
  MODE_NAMES,
  TURN_ORDER_NAMES,
  loseCountFor,
  setAsideCountFor,
  warnCountFor,
  type Animal,
  type ClientView,
  type PublicPlayer,
} from '@piattole/shared';
import { iconUrl } from '../assets.ts';
import { sfx, unlockAudio, useAudioRunning } from '../audio/sfx.ts';
import { api } from '../net/socket.ts';
import { handPoses, opponentSlots, type Rect } from '../scene/board.ts';
import { reduced, useSettings } from '../settings.ts';
import { isMyGiftTurn, isMyOfferTurn, playerName, sortHand, useGame, useIdle } from '../store.ts';
import { ChatDock } from './ChatDock.tsx';
import { KillTag, LevelTag, WinStar, animalFromKey, seatColor, useExit, useKeys } from './common.tsx';
import { QuitAppButton, useStatus } from './Hud.tsx';

const px = (r: Rect): CSSProperties => ({ left: r.x, top: r.y, width: r.w, height: r.h });

function countTone(n: number, warn: number): string {
  if (n >= warn) return 'is-danger';
  if (n >= warn - 1 && n > 0) return 'is-warm';
  return '';
}

function countAnimals(p: PublicPlayer): Record<Animal, number> {
  const out = Object.fromEntries(ANIMALS.map((a) => [a, 0])) as Record<Animal, number>;
  for (const c of p.penalties) out[c.animal]++;
  return out;
}

/** Quadratino col colore e l'iniziale del giocatore. */
function Avatar({ p, me }: { p: PublicPlayer; me?: boolean }) {
  return (
    <span className="avatar" style={{ background: seatColor(p.color) }} title={me ? 'Tu' : p.name} aria-hidden>
      {(me ? 'Tu' : p.name).slice(0, 1).toUpperCase()}
    </span>
  );
}

// ---------- sidebar ----------
function TurnBlock({ view }: { view: ClientView }) {
  const status = useStatus();
  const g = view.game!;
  const t = g.transit;
  const mine = status.tone === 'mine';
  const who = t ? t.toId : g.activePlayerId;
  const title = view.phase === 'over' ? 'Fine partita' : mine ? 'Tocca a te' : `Turno di ${playerName(view, who)}`;
  return (
    <section className={`blk turn ${mine ? 'is-mine' : ''}`} aria-labelledby="turn-title">
      <h2 id="turn-title" className="blk-head">
        {title}
      </h2>
      <p className="blk-body turn-sub" role="status" aria-live="polite">
        {status.text}
      </p>
      {g.turnOrder === 'rotate' && view.phase === 'playing' && <TurnOrder view={view} />}
    </section>
  );
}

/**
 * A turni: le fermate di una metro. Ogni giocatore è un quadratino con l'iniziale, in ordine di gioco
 * lungo un anello rettangolare; chi ha il turno è evidenziato.
 */
function TurnOrder({ view }: { view: ClientView }) {
  const g = view.game!;
  const current = g.transit ? g.transit.originalOffererId : g.activePlayerId;
  const players = view.players;
  const n = players.length;
  // anello in coordinate percentuali: si parte in alto a sinistra e si gira in senso orario
  const W = 100;
  const H = 100;
  const per = 2 * (W + H);
  const at = (d: number): { x: number; y: number } => {
    d = ((d % per) + per) % per;
    if (d < W) return { x: d, y: 0 };
    if (d < W + H) return { x: W, y: d - W };
    if (d < 2 * W + H) return { x: W - (d - W - H), y: H };
    return { x: 0, y: H - (d - 2 * W - H) };
  };
  return (
    <div className="metro" role="list" aria-label="Ordine dei turni">
      <span className="metro-line" aria-hidden="true" />
      {players.map((p, i) => {
        const pos = at((i * per) / n);
        const now = p.id === current;
        return (
          <span
            key={p.id}
            role="listitem"
            className={`metro-stop ${now ? 'is-now' : ''} ${p.out ? 'is-out' : ''}`}
            style={{ left: `${pos.x}%`, top: `${pos.y}%`, '--seat': seatColor(p.color) } as CSSProperties}
            aria-label={`${p.id === view.meId ? 'Tu' : p.name}${now ? ', tocca a lui' : ''}`}
            aria-current={now ? 'step' : undefined}
          >
            {(p.id === view.meId ? 'Tu' : p.name).charAt(0).toUpperCase()}
          </span>
        );
      })}
    </div>
  );
}

function ClaimBlock({ view }: { view: ClientView }) {
  const t = view.game?.transit ?? null;
  const reveal = useGame((s) => s.reveal);
  const claim = t?.claim ?? reveal?.claim ?? null;
  const seen = t ? t.seenBy.map((id) => view.players.find((p) => p.id === id)).filter((p): p is PublicPlayer => !!p) : [];
  return (
    <section className="blk claim" aria-labelledby="claim-title">
      <h2 id="claim-title" className="blk-head small">
        Dichiarazione
      </h2>
      {claim ? (
        <div className="blk-body claim-body">
          <span className="claim-icon">
            <img src={iconUrl(claim)} alt="" width={48} height={48} />
          </span>
          <p className="claim-text">{claimPhrase(claim).toUpperCase()}</p>
          {seen.length > 0 && (
            <p className="chain" aria-label={`L'hanno vista: ${seen.map((p) => (p.id === view.meId ? 'tu' : p.name)).join(', ')}`}>
              <span className="chain-label">Vista da</span>
              {seen.map((p) => (
                <Avatar key={p.id} p={p} me={p.id === view.meId} />
              ))}
            </p>
          )}
        </div>
      ) : (
        <p className="blk-body claim-empty">Nessuna carta in gioco.</p>
      )}
    </section>
  );
}

/** Millisecondi rimasti al turno (aggiornati 5 volte al secondo), e di chi è. */
function useTurnLeft(): { left: number; total: number; playerId: string } | null {
  const clock = useGame((s) => s.turnClock);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!clock) return;
    const t = setInterval(() => tick((x) => x + 1), 200);
    return () => clearInterval(t);
  }, [clock]);
  if (!clock) return null;
  // prima c'è l'animazione: il tempo mostrato parte pieno e scende solo dopo
  const left = Math.min(clock.total, Math.max(0, clock.until - performance.now()));
  return { left, total: clock.total, playerId: clock.playerId };
}

/** Il mio conto alla rovescia: anello accanto alla mano, con i tic negli ultimi secondi. */
function MyTimer({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  const t = useTurnLeft();
  const mine = !!t && t.playerId === view.meId && view.phase === 'playing';
  const secs = t ? Math.ceil(t.left / 1000) : 0;
  const last = useRef(secs);
  // il conto alla rovescia compare insieme a «Tocca a te», cioè quando le animazioni sono finite
  const idle = useIdle();
  const pop = useGame((s) => s.pop);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!mine) setArmed(false);
    else if (idle && (!pop || pop.sticky)) setArmed(true);
  }, [mine, idle, pop]);
  useEffect(() => {
    if (!mine || !armed) return;
    if (secs !== last.current && secs > 0) {
      // un suono suo, diverso da quelli della sconfitta: più forte e più acuto negli ultimi 5 secondi
      if (secs <= 10) sfx('timer_low', { volume: secs <= 5 ? 1.2 : 0.6, rate: secs <= 5 ? 1.2 : 1 });
    }
    last.current = secs;
  }, [secs, mine, armed]);
  const on = mine && !!t && armed;
  useEffect(() => {
    if (useGame.getState().timerOn !== on) useGame.setState({ timerOn: on });
  }, [on]);
  useEffect(() => () => useGame.setState({ timerOn: false }), []);
  if (!on) return null;
  const frac = t.left / t.total;
  const tone = secs <= 5 ? 'is-danger' : secs <= 10 ? 'is-warm' : '';
  return (
    <p
      className={`turn-timer ${tone}`}
      style={{ left: board.play.x + 56, top: board.actions.y + board.actions.h / 2, '--frac': frac } as CSSProperties}
      role="timer"
      aria-label={`${secs} secondi per giocare`}
    >
      <b key={secs <= 10 ? secs : 'n'}>{secs}</b>
    </p>
  );
}

/** Da quanto dura la partita, in basso a destra sul tavolo. */
function MatchClock({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  const elapsed = view.game?.elapsedMs ?? null;
  const start = useRef<number | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (elapsed === null) return void (start.current = null);
    const s = performance.now() - elapsed;
    // piccoli ritardi di rete non fanno saltare i secondi
    if (start.current === null || Math.abs(start.current - s) > 1500) start.current = s;
  }, [elapsed]);
  useEffect(() => {
    if (view.phase !== 'playing') return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [view.phase]);
  if (elapsed === null || start.current === null) return null;
  const secs = Math.max(0, Math.floor((performance.now() - start.current) / 1000));
  const mm = String(Math.floor(secs / 60)).padStart(2, '0');
  const ss = String(secs % 60).padStart(2, '0');
  return (
    <p className="match-clock" style={{ left: board.play.x + board.play.w - 18, top: board.actions.y + board.actions.h / 2 }} aria-label="Tempo di gioco">
      {mm}:{ss}
    </p>
  );
}

/** Battle Royale: i miei KO in basso a sinistra, accanto al timer. */
function MyKills({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  const timerOn = useGame((s) => s.timerOn);
  const hold = useGame((s) => s.killHold[view.meId]);
  if (view.game?.mode !== 'royale') return null;
  // senza timer sta al suo posto; quando il timer compare scivola a destra
  return (
    <span className="my-ko-wrap" style={{ left: board.play.x + (timerOn ? 100 : 28), top: board.actions.y + board.actions.h / 2 }}>
      <KillTag kills={hold ?? view.players.find((p) => p.id === view.meId)?.kills ?? 0} />
    </span>
  );
}

/** Le mie carte davanti: icone in colonna a sinistra del tavolo, solo gli animali che ho. */
function MyPenalties({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  const reveal = useGame((s) => s.reveal);
  const me = view.players.find((p) => p.id === view.meId);
  const counts = me ? countAnimals(me) : null;
  // durante la rivelazione la carta che sto per prendere non è ancora arrivata
  if (counts && reveal?.active && reveal.takerId === me!.id) counts[reveal.card.animal] = Math.max(0, counts[reveal.card.animal] - 1);
  const total = counts ? ANIMALS.reduce((n, a) => n + counts[a], 0) : 0;
  const prev = useRef(total);
  // fuori dal Battle Royale: dopo il KO i miei insetti spariscono dal lato
  const outDone = useGame((s) => !!me?.out && !s.outPending.includes(me.id));
  useEffect(() => {
    if (total > prev.current) sfx('counter_tick');
    prev.current = total;
  }, [total]);
  if (!me || !counts || !total || outDone) return null;
  const lose = view.game?.loseCount ?? loseCountFor(view.players.length);
  const shown = ANIMALS.filter((a) => counts[a] > 0);
  return (
    <ul className="my-pens" style={{ left: board.play.x + 18, top: Math.round((board.strip.y + board.strip.h + board.hand.y - board.hand.cardH / 2) / 2) }} aria-label="Le tue carte davanti">
      {shown.map((a) => (
        <li key={a} className={`my-pen ${countTone(counts[a], lose - 1)}`} title={ANIMAL_NAMES[a]} style={{ '--pop-color': ANIMAL_COLORS[a] } as CSSProperties}>
          <img src={iconUrl(a)} alt={ANIMAL_NAMES[a]} width={44} height={44} />
          <b key={counts[a]}>
            {counts[a]}
            <small>/{lose}</small>
          </b>
        </li>
      ))}
    </ul>
  );
}

/** Cosa ha appena risposto qualcuno, sopra la carta al centro. */
function SaidLine({ view }: { view: ClientView }) {
  const said = useGame((s) => s.said);
  const board = useGame((s) => s.board);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => useGame.setState((s) => (s.said?.id === said.id ? { said: null } : {})), 2200);
    return () => clearTimeout(t);
  }, [said]);
  const { item: shown, leaving } = useExit(said, 300);
  if (!shown) return null;
  const p = view.players.find((x) => x.id === shown.playerId);
  // a sinistra della carta, sotto la scritta della dichiarazione
  const cardHalf = Math.round(board.centerCardW * 1.15 * 0.55);
  const top = board.center.y + 56;
  return (
    <p key={shown.id} className={`said said-${shown.tone} ${leaving ? 'is-leaving' : ''}`} style={{ left: board.center.x - cardHalf - 18, top, '--seat': seatColor(p?.color ?? 0) } as CSSProperties} aria-live="polite">
      <b>{shown.playerId === view.meId ? 'Tu' : (p?.name ?? '')}</b>
      <span>«{shown.text}»</span>
    </p>
  );
}

function InfoBlock({ view }: { view: ClientView }) {
  const n = view.players.length;
  return (
    <section className="blk info" aria-label="Partita">
      <div className="info-top">
      <dl className="blk-body info-grid">
        <div>
          <dt>Giocatori</dt>
          <dd>{n}</dd>
        </div>
        <div>
          <dt>In mano</dt>
          <dd>{view.myHand.length}</dd>
        </div>
        {view.game?.mode !== 'royale' && (
          <div>
            <dt>Da parte</dt>
            <dd>{view.game?.removedCount ?? setAsideCountFor(n)}</dd>
          </div>
        )}
        <div>
          <dt>Stanza</dt>
          <dd translate="no">{view.roomCode}</dd>
        </div>
        {view.gamesPlayed > 0 && (
          <div>
            <dt>Vinte</dt>
            <dd>{view.players.find((p) => p.id === view.meId)?.wins ?? 0} su {view.gamesPlayed}</dd>
          </div>
        )}
      </dl>
      <LeaveButton view={view} />
      </div>
      <dl className="blk-body match-info" aria-label="Regole della partita">
        <div>
          <dt>Modalità</dt>
          <dd>{MODE_NAMES[view.rules.mode]}</dd>
        </div>
        <div>
          <dt>Turni</dt>
          <dd>{TURN_ORDER_NAMES[view.rules.turnOrder]}</dd>
        </div>
        <div>
          <dt>Carte a testa</dt>
          <dd>{effectiveHandSize(view.rules, n)}</dd>
        </div>
        <div>
          <dt>Uguali per perdere</dt>
          <dd>{view.game?.loseCount ?? effectiveLoseCount(view.rules, n)}</dd>
        </div>
      </dl>
    </section>
  );
}

function LeaveButton({ view }: { view: ClientView }) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(t);
  }, [confirm]);
  return (
    <button
      type="button"
      className={`btn tiny ${confirm ? 'red' : 'slate'}`}
      onClick={() => {
        if (view.phase === 'playing' && !confirm) return setConfirm(true);
        // chi è già fuori sta solo guardando: niente sconfitta da annunciare
        sfx('click');
        void api.leave();
      }}
    >
      {confirm ? (view.players.find((p) => p.id === view.meId)?.out ? 'Sicuro?' : 'Sicuro? Perdi') : 'Esci'}
    </button>
  );
}

function Sidebar({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  return (
    <aside className={`sidebar ${board.compact ? 'is-compact' : ''}`} style={{ width: board.sidebar.w, '--side-w': `${board.sidebar.w}px` } as CSSProperties} aria-label="La tua partita">
      <TurnBlock view={view} />
      <ClaimBlock view={view} />
      <InfoBlock view={view} />
      <div className="side-buttons">
        <button
          type="button"
          className="btn big red"
          onClick={() => {
            sfx('ui_open');
            useGame.setState({ regoleOpen: true });
          }}
        >
          Regole
          <small className="btn-sub">{MODE_NAMES[view.rules.mode]}</small>
        </button>
        <button
          type="button"
          className="btn big orange"
          onClick={() => {
            sfx('ui_open');
            useGame.setState({ settingsOpen: true });
          }}
        >
          Opzioni
        </button>
        <QuitAppButton className="btn big slate quit-app" label="Esci" />
        <MusicButton />
      </div>
      <ChatDock />
    </aside>
  );
}

// ---------- avversari ----------
function Opponents({ view }: { view: ClientView }) {
  const turnLeft = useTurnLeft();
  const koIds = useGame((s) => s.koIds);
  const outPending = useGame((s) => s.outPending);
  const killHold = useGame((s) => s.killHold);
  const handHold = useGame((s) => s.handHold);
  const board = useGame((s) => s.board);
  const deal = useGame((s) => !!s.deal);
  const reveal = useGame((s) => s.reveal);
  const others = view.players.filter((p) => p.id !== view.meId);
  const slots = opponentSlots(board, others.length);
  const g = view.game!;
  const t = g.transit;
  const deciding = t ? t.toId : view.phase === 'playing' ? g.activePlayerId : null;
  const warn = (view.game?.loseCount ?? warnCountFor(view.players.length) + 1) - 1;
  const narrow = slots[0] ? slots[0].w < 150 : false;
  const pick = useGame((s) => s.targetPick);
  // finché non ha scelto a chi darla, le etichette chiudono la tendina e scendono sopra la barra di scelta
  const open = !!pick;
  const pickIds = pick ? others.filter((p) => pick.ids.includes(p.id)).map((p) => p.id) : [];
  // etichette larghe quanto serve per il nome intero e il riepilogo delle carte raccolte
  const PICK_H = 78;
  const pickW = (id: string): number => {
    const p = others.find((x) => x.id === id)!;
    const kinds = new Set(p.penalties.map((c) => c.animal)).size;
    return Math.round(Math.max(120, p.name.length * 13 + 36, kinds * 46 + 24));
  };
  const widths = pickIds.map(pickW);
  const totalW = widths.reduce((a, b) => a + b, 0) + 12 * Math.max(0, pickIds.length - 1);
  const px0 = Math.max(board.play.x + 8, board.choice.x + board.choice.w / 2 - totalW / 2);
  const pickRect = (id: string): Rect => {
    const k = pickIds.indexOf(id);
    const x = px0 + widths.slice(0, k).reduce((a, b) => a + b + 12, 0);
    return { x: Math.round(x), y: board.choice.y - PICK_H - 12, w: widths[k]!, h: PICK_H };
  };
  return (
    <ul className={`opps ${narrow ? 'is-narrow' : ''} ${open ? 'is-picking' : ''}`} aria-label="Avversari">
      {others.map((p, i) => {
        const counts = countAnimals(p);
        // finché la carta non è arrivata, non la mostro: altrimenti l'esito si vede prima del giro
        if (reveal?.active && reveal.takerId === p.id) counts[reveal.card.animal] = Math.max(0, counts[reveal.card.animal] - 1);
        const shown = ANIMALS.filter((a) => counts[a] > 0);
        const active = deciding === p.id && !deal && !reveal;
        const ko = koIds.includes(p.id);
        const faded = p.out && !outPending.includes(p.id);
        const timing = !!turnLeft && turnLeft.playerId === p.id && !p.out;
        // la carta che sto per giudicare arriva da qui
        const sender = !!t && !reveal && t.toId === view.meId && t.fromId === p.id;
        const pickable = !!pick && pick.ids.includes(p.id);
        const lifted = open && pickable;
        const chosen = !!pick && pick.to === p.id;
        const head = (
          <>
            <span className="opp-name">{p.name}</span>
            {view.gamesPlayed > 0 && <WinStar wins={p.wins} />}
            {!p.connected && <span className="opp-away">via</span>}
            {faded && <span className="opp-away">fuori</span>}
          </>
        );
        return (
          <li
            key={p.id}
            className={`opp ${active ? 'is-active' : ''} ${p.connected ? '' : 'is-away'} ${lifted ? 'is-lifted' : ''} ${pickable ? 'is-pickable' : ''} ${chosen ? 'is-chosen' : ''} ${sender ? 'is-sender' : ''} ${faded ? 'is-out' : ''} ${ko ? 'is-ko' : ''}`}
            style={{ ...px(lifted ? pickRect(p.id) : slots[i]!), '--seat': seatColor(p.color) } as CSSProperties}
          >
            {lifted ? (
              /* scelta del destinatario: tutta l'etichetta è il pulsante, con le carte che ha davanti sopra il nome */
              <button
                type="button"
                className="opp-pick"
                aria-pressed={chosen}
                aria-label={`Dalla a ${p.name}`}
                onClick={() => {
                  sfx('target_select');
                  pick!.choose(p.id);
                }}
              >
                <span className="opp-pick-pens">
                  {shown.length === 0 ? (
                    <span className="opp-none">nessuna carta</span>
                  ) : (
                    shown.map((a) => (
                      <span key={a} className={`opp-pen ${countTone(counts[a], warn)}`} title={ANIMAL_NAMES[a]}>
                        <img src={iconUrl(a)} alt={ANIMAL_NAMES[a]} width={20} height={20} />
                        <b>{counts[a]}</b>
                      </span>
                    ))
                  )}
                </span>
                <span className="opp-pick-name" style={{ background: seatColor(p.color) }}>
                  {p.name}
                </span>
              </button>
            ) : (
              <>
                {pickable ? (
                  <button
                    type="button"
                    className="opp-head"
                    style={{ background: seatColor(p.color) }}
                    aria-pressed={chosen}
                    title={`Dalla a ${p.name}`}
                    onClick={() => {
                      sfx('target_select');
                      pick!.choose(p.id);
                    }}
                  >
                    {head}
                  </button>
                ) : (
                  <div className="opp-head" style={{ background: seatColor(p.color) }}>
                    {head}
                  </div>
                )}
                <div className="opp-body">
                  <span className="opp-stack" aria-label={`${handHold[p.id] ?? p.handCount} carte in mano`}>
                    <span className="mini-back" />
                    <span className="mini-back" />
                    <span className="opp-count">{handHold[p.id] ?? p.handCount}</span>
                  </span>
                  <ul className="opp-pens" aria-label="Carte davanti">
                    {shown.length === 0 ? (
                      <li className="opp-none">nessuna</li>
                    ) : (
                      shown.map((a) => (
                        <li key={a} className={`opp-pen ${countTone(counts[a], warn)}`} title={ANIMAL_NAMES[a]}>
                          <img src={iconUrl(a)} alt={ANIMAL_NAMES[a]} width={20} height={20} />
                          <b key={counts[a]}>{counts[a]}</b>
                        </li>
                      ))
                    )}
                  </ul>
                  <span className="opp-badges">
                    {view.game?.mode === 'royale' && <KillTag kills={killHold[p.id] ?? p.kills ?? 0} />}
                    {!p.isBot && <LevelTag level={p.level} />}
                  </span>
                </div>
              </>
            )}
            {timing && (
              <span className={`opp-timer ${turnLeft!.left < 5000 ? 'is-danger' : ''}`} style={{ '--frac': turnLeft!.left / turnLeft!.total } as CSSProperties} aria-hidden="true" />
            )}
            {ko && <span className="opp-ko" aria-hidden="true">FUORI!</span>}
            {active && <span className="opp-flag">{t ? 'decide' : 'sceglie'}</span>}
          </li>
        );
      })}
    </ul>
  );
}

// ---------- scritte che esplodono al centro ----------
function CenterPop() {
  const pop = useGame((s) => s.pop);
  const board = useGame((s) => s.board);
  const over = useGame((s) => s.view?.phase === 'over');
  useEffect(() => {
    if (!pop || pop.sticky) return;
    const t = setTimeout(() => useGame.setState((s) => (s.pop?.id === pop.id ? { pop: null } : {})), reduced() ? 1400 : 1900);
    return () => clearTimeout(t);
  }, [pop]);
  const { item: shownPop, leaving } = useExit(pop, 260);
  if (!shownPop || over) return null;
  // a sinistra della carta al centro: la scritta non copre mai la carta che si gira
  const cardHalf = Math.round(board.centerCardW * 1.15 * 0.55);
  const right = board.center.x - cardHalf - 18;
  const room = right - board.play.x - 24;
  return (
    <p
      key={shownPop.id}
      className={`pop pop-${shownPop.tone} pop-anim-${shownPop.anim ?? 'pop'} ${leaving ? (shownPop.sticky ? 'is-leaving' : 'is-gone') : ''}`}
      style={{ left: right, top: board.center.y, maxWidth: room, ...(shownPop.animal ? { '--pop-color': ANIMAL_COLORS[shownPop.animal] } : {}) } as CSSProperties}
      aria-live="polite"
    >
      {shownPop.animal && <img className="pop-icon" src={iconUrl(shownPop.animal)} alt="" width={64} height={64} />}
      <span className="pop-text">{shownPop.text}</span>
    </p>
  );
}

/** "Tocca a te", al centro del tavolo quando è il mio turno di offrire e non c'è nessuna carta in gioco. */
function TurnBanner({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  const idle = useIdle();
  const pop = useGame((s) => s.pop);
  const picked = useGame((s) => s.selectedCardId !== null || !!s.targetPick);
  const show = isMyOfferTurn(view) && idle && !view.game?.transit && !pop && !picked;
  if (!show) return null;
  return (
    <p className="turn-banner" style={{ left: board.center.x, top: board.center.y }} aria-hidden="true">
      Tocca a te
      <small>Scegli una carta da rifilare</small>
    </p>
  );
}

// ---------- barra a scelta e barra azioni ----------
interface Choice {
  players: PublicPlayer[];
  to: string | null;
  setTo: (id: string) => void;
  claim: Animal | null;
  setClaim: (a: Animal) => void;
  hint: string;
  /** Il pulsante che conferma (Offri / Passala): sta dentro la barra, accanto agli animali. */
  action?: ReactNode;
}

function ChoiceBar({ c }: { c: Choice | null }) {
  const board = useGame((s) => s.board);
  return (
    <div className={`choice ${c ? 'is-open' : ''}`} style={px(board.choice)} aria-hidden={!c}>
      {c && (
        <>
          <div className="choice-group" role="radiogroup" aria-label="Cosa dici">
            <span className="choice-label">Dici</span>
            {ANIMALS.map((a, i) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={c.claim === a}
                className="chip chip-animal"
                title={`${ANIMAL_NAMES[a]} (tasto ${i + 1})`}
                onClick={() => {
                  sfx('click');
                  c.setClaim(a);
                }}
              >
                <img src={iconUrl(a)} alt={ANIMAL_NAMES[a]} width={32} height={32} />
              </button>
            ))}
          </div>
          {c.action && <div className="choice-act">{c.action}</div>}
          <p className="choice-hint" aria-live="polite">
            {c.hint}
          </p>
        </>
      )}
    </div>
  );
}

function Act({ tone, children, onClick, disabled, why, keyHint }: { tone: string; children: ReactNode; onClick: () => void; disabled?: boolean; why?: string; keyHint?: string }) {
  return (
    <span className="act-wrap" data-why={disabled && why ? why : undefined}>
      <button
        type="button"
        className={`btn big ${tone}`}
        disabled={disabled}
        title={disabled && why ? why : keyHint}
        aria-describedby={disabled && why ? undefined : undefined}
        onClick={onClick}
      >
        {children}
      </button>
      {disabled && why && <span className="sr-only">{why}</span>}
    </span>
  );
}

/** Ordina per animale o nell'ordine d'arrivo. */
function SortButton() {
  const sort = useGame((s) => s.handSort);
  return (
    <Act
      tone="orange"
      onClick={() => {
        sfx('click');
        useGame.setState({ handSort: sort === 'animal' ? 'arrival' : 'animal' });
      }}
    >
      {sort === 'animal' ? 'Ordina: per animale' : 'Ordina: come arrivano'}
    </Act>
  );
}

function Controls({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  const outScreen = useGame((s) => s.outScreen);
  const selectedId = useGame((s) => s.selectedCardId);
  const select = useGame((s) => s.select);
  const idle = useIdle();
  const [to, setTo] = useState<string | null>(null);
  const [claim, setClaim] = useState<Animal | null>(null);
  const [sending, setSending] = useState(false);
  // modalità: Ruba / Muta aperti, Veggente che sceglie l'animale
  const [power, setPower] = useState<null | 'steal' | 'mutate'>(null);
  const [seerOpen, setSeerOpen] = useState(false);
  /** Veggente: l'animale scelto, che parte solo premendo «Prevedi». */
  const [seerPick, setSeerPick] = useState<Animal | null>(null);
  useEffect(() => {
    if (!seerOpen) setSeerPick(null);
  }, [seerOpen]);
  const [mutFrom, setMutFrom] = useState<Animal | null>(null);
  const [mutTo, setMutTo] = useState<Animal | null>(null);

  const g = view.game!;
  const meP = view.players.find((p) => p.id === view.meId);
  const powers = meP?.powers ?? 0;
  const gifting = isMyGiftTurn(view) && idle;
  const giftCard = gifting ? (view.myHand.find((c) => c.id === selectedId) ?? null) : null;
  const t = g.transit;
  const others = view.players.filter((p) => p.id !== view.meId && !p.out);
  const offering = isMyOfferTurn(view) && idle;
  const responding = !!t && view.phase === 'playing' && t.toId === view.meId && idle;
  const passing = responding && t.peeked && !!t.card;
  const card = offering ? (view.myHand.find((c) => c.id === selectedId) ?? null) : null;
  const targets = passing ? others.filter((p) => !t.seenBy.includes(p.id)) : others;

  // nuova situazione: si riparte da capo, con le scelte ovvie già fatte
  const serial = t?.serial;
  const peeked = t?.peeked;
  useEffect(() => {
    setPower(null);
    setSeerOpen(false);
    setMutFrom(null);
    setMutTo(null);
  }, [serial, offering, g.turnPhase]);
  useEffect(() => {
    setClaim(passing ? (t?.claim ?? null) : null);
    setTo(targets.length === 1 ? targets[0]!.id : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serial, peeked, offering, passing, targets.length]);

  const act = async (fn: () => Promise<{ ok: boolean }>, after?: () => void) => {
    if (sending) return;
    setSending(true);
    sfx('confirm');
    const r = await fn();
    setSending(false);
    if (r.ok) after?.();
  };

  const offer = () =>
    card && to && claim
      ? act(
          () => api.offer(card.id, to, claim),
          () => select(null),
        )
      : undefined;
  const pass = () => (to && claim ? act(() => api.pass(to, claim)) : undefined);

  const passReason = !g.passAllowed ? 'In due non si passa.' : t && !t.canPass ? 'L’hanno già vista tutti: non si passa più.' : null;

  useKeys((e) => {
    const a = animalFromKey(e.key);
    if (a && (offering || passing)) {
      setClaim(a);
      sfx('click');
      return;
    }
    if (e.key === 'Enter' && (offering || passing)) {
      e.preventDefault();
      void (passing ? pass() : offer());
      return;
    }
    if (e.key === 'Escape' && offering) {
      select(null);
      return;
    }
    if (offering && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const hand = sortHand(view.myHand);
      if (!hand.length) return;
      const i = hand.findIndex((c) => c.id === selectedId);
      const step = e.key === 'ArrowRight' ? 1 : -1;
      const next = i < 0 ? (step > 0 ? 0 : hand.length - 1) : (i + step + hand.length) % hand.length;
      e.preventDefault();
      sfx('hover');
      select(hand[next]!.id);
      return;
    }
    if (responding && !passing) {
      const k = e.key.toLowerCase();
      if (k === 'v') void act(() => api.challenge('true'));
      else if (k === 'f') {
        if (g.mode === 'seer') setSeerOpen(true);
        else void act(() => api.challenge('false'));
      }
      else if (k === 'p' && !passReason) void act(() => api.peek());
    }
  }, offering || responding);

  // il destinatario si sceglie cliccando le etichette degli avversari (vedi Opponents)
  const victims = others.filter((p) => p.handCount >= 2);
  const pickIds =
    offering && power === 'steal'
      ? victims.map((p) => p.id)
      : offering && card && !power
        ? others.map((p) => p.id)
        : passing
          ? targets.map((p) => p.id)
          : null;
  const pickKey = pickIds ? pickIds.join(',') : '';
  useEffect(() => {
    if (!pickIds || (pickIds.length < 2 && power !== 'steal')) {
      useGame.setState({ targetPick: null });
      return;
    }
    // Ruba: cliccare l'avversario ruba subito
    const choose = power === 'steal' ? (id: string) => void act(() => api.steal(id), () => setPower(null)) : setTo;
    useGame.setState({ targetPick: { ids: pickIds, to: power === 'steal' ? null : to, choose } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickKey, to, power]);
  useEffect(() => () => useGame.setState({ targetPick: null }), []);

  let choice: Choice | null = null;
  if (offering && card && !power) {
    choice = {
      players: others,
      to,
      setTo,
      claim,
      setClaim,
      hint: !to ? 'Clicca su un avversario qui sopra per scegliere a chi darla.' : !claim ? 'Scegli cosa dire.' : claim === card.animal ? 'Dici la verità.' : 'Stai bluffando.',
    };
  } else if (passing) {
    choice = {
      players: targets,
      to,
      setTo,
      claim,
      setClaim,
      hint: `${claimPhrase(t.card!.animal)}. ${!to ? 'A chi la passi? Clicca un avversario qui sopra.' : !claim ? 'Cosa dici?' : `La passi a ${playerName(view, to)}.`}`,
    };
  }

  const offerBtn = (
    <Act tone="blue" onClick={() => void offer()} disabled={!card || !to || !claim || sending} why={!card ? 'Prima scegli una carta.' : !to ? 'Scegli a chi darla.' : 'Scegli cosa dire.'} keyHint="Invio">
      {to && card && claim ? `Offri a ${playerName(view, to)}` : 'Offri'}
    </Act>
  );
  const passBtn = (
    <Act tone="blue" onClick={() => void pass()} disabled={!to || !claim || sending} why={!to ? 'Scegli a chi passarla.' : 'Scegli cosa dire.'} keyHint="Invio">
      Passala
    </Act>
  );
  if (choice) choice.action = passing ? passBtn : offerBtn;

  // la barra in basso: l'ordinamento e, nelle modalità che li hanno, Ruba / Muta
  const myPens = meP?.penalties ?? [];
  const canSteal = g.mode === 'steal' && offering && powers > 0 && victims.length > 0;
  const canMutate = g.mode === 'shapeshift' && offering && powers > 0 && myPens.length > 0;
  const actions: ReactNode = (
    <>
      {canSteal && (
        <Act
          tone={power === 'steal' ? 'red' : 'green'}
          onClick={() => {
            sfx('click');
            select(null);
            setPower(power === 'steal' ? null : 'steal');
          }}
        >
          {power === 'steal' ? 'Annulla' : `Ruba (${powers})`}
        </Act>
      )}
      {canMutate && (
        <Act
          tone={power === 'mutate' ? 'red' : 'green'}
          onClick={() => {
            sfx('click');
            select(null);
            setPower(power === 'mutate' ? null : 'mutate');
          }}
        >
          {power === 'mutate' ? 'Annulla' : `Muta (${powers})`}
        </Act>
      )}
      {view.players.find((p) => p.id === view.meId)?.out ? (outScreen === 'hidden' ? <p className="watching">STAI GUARDANDO</p> : null) : <SortButton />}
    </>
  );
  const answering = responding && !passing;
  const lose = g.loseCount;
  const mutCount = (a: Animal) => myPens.filter((c) => c.animal === a).length;
  const mutate = () => {
    const c = myPens.find((x) => x.animal === mutFrom);
    if (c && mutTo) void act(() => api.mutate(c.id, mutTo), () => setPower(null));
  };

  return (
    <>
      <ChoiceBar c={choice} />
      {/* la risposta sta vicino alla carta in gioco, dove c'è la barra di scelta */}
      {answering && !seerOpen && (
        <p
          className="from-note is-under-claim"
          style={{ left: board.center.x - Math.round(board.centerCardW * 1.15 * 0.55) - 18, top: board.center.y + 34, '--seat': seatColor(view.players.find((p) => p.id === t.fromId)?.color ?? 0) } as CSSProperties}
        >
          da <b>{playerName(view, t.fromId)}</b>
        </p>
      )}
      {offering && power === 'steal' && (
        <div className="choice is-open" style={px(board.choice)} role="group" aria-label="Ruba">
          <p className="choice-hint big-hint">Clicca un avversario qui sopra: gli rubi una carta a caso dalla mano.</p>
        </div>
      )}
      {offering && power === 'mutate' && (
        <div className="choice is-open" style={px(board.choice)} role="group" aria-label="Trasforma">
          <div className="choice-group" role="radiogroup" aria-label="Quale carta">
            <span className="choice-label">Da</span>
            {ANIMALS.filter((a) => mutCount(a) > 0).map((a) => (
              <button key={a} type="button" role="radio" aria-checked={mutFrom === a} className="chip chip-animal" title={ANIMAL_NAMES[a]} onClick={() => (sfx('click'), setMutFrom(a))}>
                <img src={iconUrl(a)} alt={ANIMAL_NAMES[a]} width={32} height={32} />
              </button>
            ))}
            <span className="choice-label">In</span>
            {ANIMALS.map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={mutTo === a}
                className="chip chip-animal"
                title={ANIMAL_NAMES[a]}
                disabled={a === mutFrom || mutCount(a) + 1 >= lose}
                onClick={() => (sfx('click'), setMutTo(a))}
              >
                <img src={iconUrl(a)} alt={ANIMAL_NAMES[a]} width={32} height={32} />
              </button>
            ))}
          </div>
          <div className="choice-act">
            <Act tone="blue" onClick={mutate} disabled={!mutFrom || !mutTo || sending} why="Scegli la carta e in cosa trasformarla.">
              Trasforma
            </Act>
          </div>
        </div>
      )}
      {gifting && (
        <div className="choice is-open" style={px(board.choice)} role="group" aria-label="Regala">
          <p className="choice-hint big-hint">Hai indovinato anche l’animale! Scegli una carta dalla mano da regalare a {playerName(view, g.gift!.toId)}.</p>
          <div className="choice-act">
            <Act tone="blue" onClick={() => giftCard && void act(() => api.gift(giftCard.id), () => select(null))} disabled={!giftCard || sending} why="Scegli una carta dalla mano.">
              {giftCard ? `Regala ${ANIMAL_NAMES[giftCard.animal]}` : 'Regala'}
            </Act>
          </div>
        </div>
      )}
      {answering && seerOpen && (
        <div className="choice is-open" style={px(board.choice)} role="group" aria-label="Che animale è">
          <div className="choice-group" role="radiogroup" aria-label="Cos'è secondo te">
            <span className="choice-label">È un</span>
            {ANIMALS.filter((a) => a !== t.claim).map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={seerPick === a}
                className="chip chip-animal"
                title={ANIMAL_NAMES[a]}
                disabled={sending}
                onClick={() => {
                  sfx('click');
                  setSeerPick(a);
                }}
              >
                <img src={iconUrl(a)} alt={ANIMAL_NAMES[a]} width={32} height={32} />
              </button>
            ))}
          </div>
          <div className="choice-act">
            <Act
              tone="blue"
              onClick={() => seerPick && void act(() => api.challenge('false', seerPick))}
              disabled={!seerPick || sending}
              why="Scegli prima l’animale."
            >
              Prevedi
            </Act>
          </div>
          <p className="choice-hint">Non è vero: allora cos’è? Se indovini anche l’animale, regali una carta in più.</p>
        </div>
      )}
      {answering && !seerOpen && (
        <div className="choice is-open respond" style={px(board.choice)} role="group" aria-label="Rispondi">
          <div className="choice-act">
            <Act tone="blue" onClick={() => void act(() => api.challenge('true'))} disabled={sending} keyHint="Tasto V">
              È vero
            </Act>
            <Act tone="red" onClick={() => (g.mode === 'seer' ? setSeerOpen(true) : void act(() => api.challenge('false')))} disabled={sending} keyHint="Tasto F">
              Non è vero
            </Act>
            <Act tone="orange" onClick={() => void act(() => api.peek())} disabled={sending || !!passReason} why={passReason ?? undefined} keyHint="Tasto P">
              Passa
            </Act>
          </div>
        </div>
      )}
      <div className="actions" style={px(board.actions)} role="group" aria-label="Azioni">
        {actions}
      </div>
    </>
  );
}

/** Tenendo il mouse su una carta per un secondo: icona e nome dell'animale, sopra la carta. */
function CardTip({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  const hovered = useGame((s) => s.hoveredCardId);
  const selected = useGame((s) => s.selectedCardId);
  const deal = useGame((s) => !!s.deal);
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    setShown(null);
    if (hovered === null) return;
    const t = setTimeout(() => setShown(hovered), 1000);
    return () => clearTimeout(t);
  }, [hovered]);
  if (deal || shown === null || shown !== hovered) return null;
  const hand = sortHand(view.myHand);
  const i = hand.findIndex((c) => c.id === shown);
  if (i < 0) return null;
  const card = hand[i]!;
  const pose = handPoses(board, hand.length, hand.findIndex((c) => c.id === selected), i)[i]!;
  const top = pose.y - pose.lift - (board.hand.cardW * 88) / 63 / 2 - 10;
  return (
    <p className="card-tip" style={{ left: pose.x, top, '--pop-color': ANIMAL_COLORS[card.animal] } as CSSProperties} role="tooltip">
      <img src={iconUrl(card.animal)} alt="" width={28} height={28} />
      {ANIMAL_NAMES[card.animal]}
    </p>
  );
}

function HandCount({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  const deal = useGame((s) => !!s.deal);
  if (deal || view.myHand.length === 0) return null;
  const x = (board.hand.x0 + board.hand.x1) / 2;
  return (
    <p className="hand-count" style={{ left: x, top: board.hand.y + board.hand.cardH / 2 + 4 }}>
      <b>{view.myHand.length}</b>
      <span className="sr-only"> carte in mano</span>
    </p>
  );
}

function InfiniteDeck({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  if (view.game?.mode !== 'royale') return null;
  const h = (board.deck.cardW * 88) / 63;
  return (
    <p className="aside-count inf-count" style={{ left: board.deck.x, top: board.deck.y + h / 2 + 6 }}>
      <b aria-hidden="true">∞</b>
      <span>Carte infinite</span>
    </p>
  );
}

function AsideCount({ view }: { view: ClientView }) {
  const board = useGame((s) => s.board);
  const n = view.game?.removedCount ?? 0;
  if (!n || view.game?.mode === 'royale') return null;
  const h = (board.deck.cardW * 88) / 63;
  return (
    <p className="aside-count" style={{ left: board.aside.x, top: board.aside.y + h / 2 + 6 }}>
      Da parte <b>{n}</b>
    </p>
  );
}

/** Scossa di tutta l'interfaccia insieme al tavolo. */
function useShake(): boolean {
  const shakeAt = useGame((s) => s.shakeAt);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!shakeAt || reduced()) return;
    setOn(true);
    const t = setTimeout(() => setOn(false), 420);
    return () => clearTimeout(t);
  }, [shakeAt]);
  return on;
}

export function GameUI() {
  const view = useGame((s) => s.view);
  const shaking = useShake();
  if (!view?.game) return null;
  return (
    <div className={`hud ${shaking ? 'is-shaking' : ''}`}>
      <h1 className="sr-only">Piattole, partita in corso</h1>
      <Sidebar view={view} />
      <Opponents view={view} />
      <CenterPop />
      <MyPenalties view={view} />
      <MyTimer view={view} />
      <MyKills view={view} />
      <MatchClock view={view} />
      <SaidLine view={view} />
      <TurnBanner view={view} />
      <Controls view={view} />
      <HandCount view={view} />
      <CardTip view={view} />
      <AsideCount view={view} />
      <InfiniteDeck view={view} />
      <AudioNotice />
    </div>
  );
}

function MusicButton() {
  const music = useSettings((s) => s.music);
  return (
    <button
      type="button"
      className="btn music-toggle"
      aria-pressed={music}
      onClick={() => {
        sfx(music ? 'ui_toggle_off' : 'ui_toggle_on');
        useSettings.getState().set({ music: !music });
      }}
    >
      Musica: {music ? 'on' : 'off'}
    </button>
  );
}

/** Se il browser tiene l'audio bloccato, un avviso piccolo in alto: un clic qualsiasi lo sblocca. */
function AudioNotice() {
  const running = useAudioRunning();
  const muted = useSettings((s) => s.muted);
  if (running || muted) return null;
  return (
    <button type="button" className="audio-notice" onClick={() => unlockAudio()}>
      Clicca per attivare l'audio
    </button>
  );
}

// ---------- regole ----------
const RULES_BY_MODE: Record<string, string[]> = {
  "classic": [
    "Il primo che raccoglie troppe carte uguali perde: la partita finisce lì."
  ],
  "royale": [
    "Chi perde esce dal tavolo; si gioca finché ne resta uno solo, che vince.",
    "Non ci sono carte da parte: il mazzo è infinito.",
    "Chi vince lo scontro pesca una carta dal mazzo infinito, dopo che la carta è stata girata.",
    "Se tocca a te e non hai carte, peschi invece di perdere.",
    "Le carte uguali per perdere si adattano a quanti restano.",
    "Ogni giocatore fatto fuori vale un KO per chi ha vinto lo scontro."
  ],
  "steal": [
    "Due volte a partita, nel tuo turno, puoi rubare una carta a caso dalla mano di un avversario."
  ],
  "seer": [
    "Se dici «Non è vero» devi dire anche l’animale vero.",
    "Se indovini anche quello, regali in più una carta dalla tua mano."
  ],
  "shapeshift": [
    "Due volte a partita, nel tuo turno, puoi trasformare una carta che hai davanti in un altro animale."
  ]
};

export function RulesDialog() {
  const open = useGame((s) => s.regoleOpen);
  const players = useGame((s) => s.view?.players.length ?? 4);
  const mode = useGame((s) => s.view?.rules.mode ?? 'classic');
  const turnOrder = useGame((s) => s.view?.rules.turnOrder ?? 'taker');
  const [el, setEl] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open, el]);
  const close = () => {
    if (useGame.getState().regoleOpen) sfx('ui_close');
    useGame.setState({ regoleOpen: false });
  };
  return (
    <dialog
      ref={setEl}
      className="dialog rules"
      aria-labelledby="rules-title"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="crt" aria-hidden="true" />
      <header className="dialog-head">
        <h2 id="rules-title" className="d-title">
          Regole · {MODE_NAMES[mode]}
        </h2>
        <button type="button" className="btn tiny slate" onClick={close}>
          Chiudi
        </button>
      </header>
      <div className="dialog-scroll">
      {useSettings.getState().lang === 'en' ? (
      <div className="rules-body" translate="no">
        <p>The deck has 64 cards: eight critters, eight cards each. Everything is dealt; a few cards stay aside face down.</p>
        <ol>
          <li>On your turn, pick a card from your hand and give it face down to another player, saying which animal it is. You can tell the truth or bluff.</li>
          <li>
            Whoever receives it answers: <b>True</b> or <b>Not true</b>. If they guess right, the card goes back to whoever gave it. If they’re wrong, they keep it.
          </li>
          <li>
            Or <b>Pass</b>: look at the card and hand it to someone who hasn’t seen it yet, claiming an animal again. With two players you can’t pass, and once
            everyone has seen it no more passing.
          </li>
          <li>Cards you take stay face up in front of you. Whoever takes a card starts the next turn.</li>
        </ol>
        <p>
          You lose with <b>{loseCountFor(players)}</b> cards of the same animal in front of you, or if you must give a card and have none left.
        </p>
      </div>
      ) : (
      <div className="rules-body">
        <p>Il mazzo ha 64 carte: otto bestiacce, otto carte ciascuna. Si distribuisce tutto, qualche carta resta da parte coperta.</p>
        <ol>
          <li>Quando tocca a te, scegli una carta della tua mano e la dai coperta a un altro giocatore, dicendo che animale è. Puoi dire la verità o bluffare.</li>
          <li>
            Chi la riceve risponde: <b>È vero</b> o <b>Non è vero</b>. Se indovina, la carta la prende chi l’ha data. Se sbaglia, la tiene lui.
          </li>
          <li>
            Oppure <b>Passa</b>: guarda la carta e la gira a qualcuno che non l’ha ancora vista, dicendo di nuovo che animale è. In due non si passa, e quando
            l’hanno vista tutti non si passa più.
          </li>
          <li>Le carte prese restano scoperte davanti a te. Chi prende una carta comincia il turno dopo.</li>
        </ol>
        <p>
          Perde chi ha davanti <b>{loseCountFor(players)}</b> carte dello stesso animale, o chi deve dare una carta e non ne ha più.
        </p>
      </div>
      )}
      <section className="rules-mode">
        <h3 className="legend-like">Modalità: {MODE_NAMES[mode]}</h3>
        <ul>
          {(RULES_BY_MODE[mode] ?? []).map((l) => (
            <li key={l}>{l}</li>
          ))}
          <li>{turnOrder === 'rotate' ? 'Il turno passa in giro a ogni giocatore, a prescindere da chi prende la carta.' : 'Chi prende una carta comincia il turno dopo.'}</li>
        </ul>
      </section>
      </div>
    </dialog>
  );
}
