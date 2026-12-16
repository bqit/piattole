import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BOT_LEVELS,
  BOT_LEVEL_NAMES,
  GAME_MODES,
  MODE_HINTS,
  MODE_NAMES,
  TURN_ORDER_NAMES,
  MAX_LOSE_COUNT,
  MAX_PLAYERS,
  MIN_HAND_SIZE,
  MIN_LOSE_COUNT,
  MIN_PLAYERS,
  MAX_NAME_LENGTH,
  ROOM_CODE_LENGTH,
  DECK_SIZE,
  effectiveHandSize,
  effectiveLoseCount,
  maxHandSizeFor,
  type ClientView,
  type RoomRules,
} from '@piattole/shared';
import { sfx } from '../audio/sfx.ts';
import { api, lastName, SERVER_URL } from '../net/socket.ts';
import { useGame } from '../store.ts';
import { HoldButton, LevelTag, Swatch, WinStar } from './common.tsx';
import { levelOf, loadXp } from '../progress.ts';
import { QuitAppButton, SettingsButton } from './Hud.tsx';
import { CardGallery, RoomsDialog } from './Browse.tsx';

const ROOM_PARAM = 'room';

/** Il codice stanza dal link condiviso (?room=ABCD), se c'è. */
function roomFromUrl(): string {
  const raw = new URLSearchParams(location.search).get(ROOM_PARAM) ?? '';
  const code = raw.toUpperCase().replace(/[^A-Z]/g, '');
  return code.length === ROOM_CODE_LENGTH ? code : '';
}
function clearRoomFromUrl(): void {
  const url = new URL(location.href);
  if (!url.searchParams.has(ROOM_PARAM)) return;
  url.searchParams.delete(ROOM_PARAM);
  history.replaceState(null, '', url);
}
export function inviteLink(code: string): string {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set(ROOM_PARAM, code);
  return url.toString();
}

const LOGO_SRC = `${import.meta.env.BASE_URL}assets/logo.png`;

/** Il logo disegnato: grande e ondeggiante nel menu, più piccolo nelle altre schermate. */
function Logo({ big = false }: { big?: boolean }) {
  return (
    <h1 className={big ? 'logo-art big' : 'logo-art'} translate="no">
      <img src={LOGO_SRC} alt="Piattole" width={1372} height={330} draggable={false} />
      {big && (
        <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
          {/* rumore che scorre lento e piega il logo come la carta marmorizzata dello sfondo */}
          <filter id="logo-wobble" x="-5%" y="-10%" width="110%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.006 0.012" numOctaves="2" seed="3" result="n">
              <animate attributeName="baseFrequency" dur="9s" values="0.006 0.012;0.009 0.016;0.006 0.012" repeatCount="indefinite" />
            </feTurbulence>
            <feDisplacementMap in="SourceGraphic" in2="n" scale="14" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}
    </h1>
  );
}

export function LoadingScreen() {
  const progress = useGame((s) => s.progress);
  return (
    <main className="screen">
      <div className="sheet">
        <Logo />
        <p className="lead">Si mescola il mazzo…</p>
        <div className="bar" role="progressbar" aria-label="Caricamento" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <span style={{ transform: `scaleX(${progress})` }} />
        </div>
      </div>
    </main>
  );
}

export function Home() {
  const connected = useGame((s) => s.connected);
  const resuming = useGame((s) => s.resuming);
  const [name, setName] = useState(lastName);
  const [code, setCode] = useState(roomFromUrl);
  const [sending, setSending] = useState(false);
  const invited = useRef(roomFromUrl()).current;
  const autoTried = useRef(false);
  const trimmed = name.trim();
  const [page, setPage] = useState<'home' | 'cards'>('home');
  const [roomsOpen, setRoomsOpen] = useState(false);
  /** Stanza chiusa con password: il codice per cui la sto chiedendo. */
  const [pwFor, setPwFor] = useState<string | null>(null);
  const [pw, setPw] = useState('');

  const run = async (fn: () => Promise<boolean | 'password'>, code?: string) => {
    setSending(true);
    sfx('confirm');
    const ok = await fn();
    setSending(false);
    if (ok === 'password' && code) {
      setRoomsOpen(false);
      setPwFor(code);
      setPw('');
      return;
    }
    if (ok) {
      clearRoomFromUrl();
      setPwFor(null);
    }
  };
  const joinCode = (c: string) => {
    if (!trimmed) {
      useGame.getState().toast('Scrivi prima un nickname.', 'error');
      return;
    }
    void run(() => api.join(trimmed, c), c);
  };

  // Link d'invito con un nickname già ricordato: entra subito.
  useEffect(() => {
    if (autoTried.current || !invited || !connected || resuming || !lastName().trim()) return;
    autoTried.current = true;
    void run(() => api.join(lastName().trim(), invited), invited);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, resuming]);

  const onJoin = (e: FormEvent) => {
    e.preventDefault();
    if (trimmed && code.length === ROOM_CODE_LENGTH) void run(() => api.join(trimmed, code), code);
  };
  const onPassword = (e: FormEvent) => {
    e.preventDefault();
    const c = pwFor;
    if (c && trimmed && pw) void run(() => api.join(trimmed, c, pw), c);
  };

  if (page === 'cards') return <CardGallery onBack={() => setPage('home')} />;

  if (resuming) {
    return (
      <main className="screen">
        <div className="sheet">
          <Logo />
          <p className="lead" role="status">
            Torni al tavolo…
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="screen home">
      <div className="corner-tools">
        <SettingsButton />
        <QuitAppButton />
      </div>
      <div className="home-stack">
        <Logo big />
      <div className="home-menu">
        <p className="lead">Rifila le bestiacce agli altri e mentigli in faccia. Da 2 a 8, tra amici.</p>

        <label className="field">
          <span className="field-label">Nickname</span>
          <input
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoFocus
            autoComplete="nickname"
            placeholder="Come ti chiamano al bar…"
            name="nickname"
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        {pwFor ? (
          <form className="stack pw-form" onSubmit={onPassword}>
            <p>
              La stanza <b className="code-inline" translate="no">{pwFor}</b> è chiusa con una password.
            </p>
            <div className="join-row">
              <input
                className="pw-input"
                type="password"
                value={pw}
                autoFocus
                maxLength={24}
                placeholder="Password"
                aria-label="Password della stanza"
                autoComplete="off"
                onChange={(e) => setPw(e.target.value)}
              />
              <button type="submit" className="btn orange big" disabled={!pw || !trimmed || sending || !connected}>
                Entra
              </button>
            </div>
            <button type="button" className="btn slate" onClick={() => setPwFor(null)}>
              Indietro
            </button>
          </form>
        ) : invited ? (
          <form className="stack" onSubmit={onJoin}>
            <p>
              Ti aspettano nella stanza <b className="code-inline" translate="no">{invited}</b>.
            </p>
            <button type="submit" className="btn primary big" disabled={!trimmed || sending || !connected}>
              Entra nella stanza
            </button>
          </form>
        ) : (
          <div className="home-row">
            <button type="button" className="btn primary big" disabled={!trimmed || sending || !connected} onClick={() => void run(() => api.create(trimmed))}>
              Crea una stanza
            </button>
            <span className="home-or" aria-hidden="true">
              oppure
            </span>
            <form className="join" onSubmit={onJoin}>
              <label htmlFor="room-code" className="field-label">
                Hai un codice?
              </label>
              <div className="join-row">
                <input
                  id="room-code"
                  name="room"
                  className="code-input"
                  value={code}
                  maxLength={ROOM_CODE_LENGTH}
                  placeholder="ABCD"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                />
                <button type="submit" className="btn orange big" disabled={!trimmed || code.length !== ROOM_CODE_LENGTH || sending || !connected}>
                  Entra
                </button>
              </div>
            </form>
          </div>
        )}
        {connected && !trimmed && <p className="why">Scrivi prima un nickname.</p>}
        <div className="home-extra">
          <button
            type="button"
            className="btn blue"
            disabled={!connected}
            onClick={() => {
              sfx('ui_open');
              setRoomsOpen(true);
            }}
          >
            Stanze aperte
          </button>
          <button
            type="button"
            className="btn slate"
            onClick={() => {
              sfx('ui_open');
              setPage('cards');
            }}
          >
            Le carte
          </button>
        </div>
        {!connected && (
          <p className="why warn" role="alert">
            Il server non risponde su {SERVER_URL}. È acceso?
          </p>
        )}
      </div>
      </div>
      <RoomsDialog open={roomsOpen} onClose={() => setRoomsOpen(false)} onJoin={joinCode} disabled={sending || !connected} />
    </main>
  );
}

export function Lobby() {
  const view = useGame((s) => s.view);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 1800);
    return () => clearTimeout(t);
  }, [copied]);
  if (!view) return null;

  const me = view.players.find((p) => p.id === view.meId);
  const isHost = view.hostId === view.meId;
  const n = view.players.length;
  const allOnline = view.players.every((p) => p.connected);
  const notReady = view.players.filter((p) => !p.ready);
  const canStart = isHost && n >= MIN_PLAYERS && n <= MAX_PLAYERS && allOnline && notReady.length === 0;

  const copy = (what: 'link' | 'code') => {
    const text = what === 'link' ? inviteLink(view.roomCode) : view.roomCode;
    void navigator.clipboard?.writeText(text).then(() => {
      sfx('ui_copy');
      setCopied(what);
    });
  };

  const why =
    n < MIN_PLAYERS
      ? 'Serve almeno un altro giocatore.'
      : !allOnline
        ? 'Qualcuno è offline.'
        : notReady.length
          ? `Manca il pronto di ${notReady.map((p) => p.name).join(', ')}.`
          : null;

  return (
    <main className="screen">
      <div className="sheet lobby">
        <h1 className="lobby-title">
          Stanza{' '}
          <span className="room-code" translate="no" aria-label={`codice ${view.roomCode.split('').join(' ')}`}>
            {view.roomCode}
          </span>
        </h1>
        <div className="lobby-copy">
          <button type="button" className="btn" onClick={() => copy('link')}>
            {copied === 'link' ? 'Link copiato' : 'Copia il link'}
          </button>
          <button type="button" className="btn quiet" onClick={() => copy('code')}>
            {copied === 'code' ? 'Codice copiato' : 'Copia il codice'}
          </button>
        </div>
        <p className="fine">Chi apre il link si siede direttamente qui.</p>

        <MyLevel />
        <h2 className="lobby-sub">
          Al tavolo <span className="count">{n} su {MAX_PLAYERS}</span>
        </h2>
        <ol className="seats">
          {Array.from({ length: MAX_PLAYERS }, (_, i) => {
            const p = view.players[i];
            if (!p) {
              return (
                <li key={`empty-${i}`} className="seat empty">
                  <span className="seat-name">Posto libero</span>
                  {isHost && i === n && (
                    <button type="button" className="btn quiet seat-add" onClick={() => { sfx('click'); void api.addBot(); }}>
                      + Bot
                    </button>
                  )}
                </li>
              );
            }
            return (
              <li key={p.id} className={`seat ${p.connected ? '' : 'offline'} ${p.isBot ? 'is-bot' : ''}`}>
                <span className="seat-name">
                  <Swatch color={p.color} />
                  {p.name}
                  {p.id === view.meId && <span className="seat-you"> (tu)</span>}
                  {p.isBot && <span className="seat-tag">bot</span>}
                  {view.gamesPlayed > 0 && <WinStar wins={p.wins} />}
                </span>
                {!p.isBot && <LevelTag level={p.level} />}
                <span className="seat-state">
                  {p.isBot ? BOT_LEVEL_NAMES[view.rules.botLevel].toLowerCase() : `${p.isHost ? 'ha aperto · ' : ''}${!p.connected ? 'offline' : p.ready ? 'pronto' : 'non ancora pronto'}`}
                </span>
                {p.isBot && isHost && (
                  <button type="button" className="btn quiet seat-x" aria-label={`Togli ${p.name}`} onClick={() => { sfx('click'); void api.removeBot(p.id); }}>
                    ✕
                  </button>
                )}
              </li>
            );
          })}
        </ol>

        <div className="lobby-actions">
          {!isHost && me && (
            <button
              type="button"
              className={`btn wide ${me.ready ? '' : 'primary'}`}
              aria-pressed={me.ready}
              onClick={() => {
                sfx('click');
                void api.ready(!me.ready);
              }}
            >
              {me.ready ? 'Non sono più pronto' : 'Sono pronto'}
            </button>
          )}
          {isHost ? (
            <>
              <button
                type="button"
                className="btn primary wide"
                disabled={!canStart || sending}
                aria-describedby="start-why"
                onClick={async () => {
                  setSending(true);
                  sfx('confirm');
                  await api.start();
                  setSending(false);
                }}
              >
                Inizia
              </button>
              <p className="why" id="start-why">
                {why ?? 'Ci siete tutti.'}
              </p>
            </>
          ) : (
            <p className="why">Quando siete tutti pronti, chi ha aperto la stanza fa partire.</p>
          )}
          <button type="button" className="btn quiet wide" onClick={() => void api.leave()}>
            Esci dalla stanza
          </button>
        </div>
      </div>
      <RulesPanel view={view} isHost={isHost} />
    </main>
  );
}

/** Regole della stanza: le cambia l'host, gli altri le vedono. */
function RulesPanel({ view, isHost }: { view: ClientView; isHost: boolean }) {
  const r = view.rules;
  const n = Math.max(MIN_PLAYERS, view.players.length);
  const hand = effectiveHandSize(r, n);
  const lose = effectiveLoseCount(r, n);
  const aside = DECK_SIZE - hand * n;
  const bots = view.players.filter((p) => p.isBot).length;
  const set = (p: Partial<RoomRules>) => {
    sfx('click');
    void api.rules(p);
  };
  const [open, setOpen] = useState(false);
  const summary = `${MODE_NAMES[r.mode]}${r.turnOrder === 'rotate' ? ' · a turni' : ''}`;
  return (
    <aside className={`rules-side ${open ? 'is-open' : ''}`} aria-label="Regole della partita">
      <button
        type="button"
        className="rules-toggle"
        aria-expanded={open}
        onClick={() => {
          sfx(open ? 'ui_close' : 'ui_open');
          setOpen(!open);
        }}
      >
        <span className="lobby-sub">Regole</span>
        <span className="rules-mode">{summary}</span>
        <span className="rules-chevron" aria-hidden="true">
          {open ? '▸' : '◂'}
        </span>
      </button>
      {!open && (
        <p className="fine rules-short">
          {`${view.access.open ? 'Aperta' : view.access.locked ? 'Chiusa con password' : 'Chiusa'} · ${hand} carte a testa · perde a ${lose} uguali${bots ? ` · ${bots} bot` : ''}`}
        </p>
      )}
      {open && (
    <section className="rules-panel dialog-scroll">
      <AccessRow view={view} isHost={isHost} />
      <div className="rule-col">
        <span className="rule-label">Modalità</span>
        <div className="mode-grid" role="radiogroup" aria-label="Modalità">
          {GAME_MODES.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={r.mode === m} className={`btn ${r.mode === m ? 'is-on' : ''}`} disabled={!isHost} onClick={() => set({ mode: m })}>
              {MODE_NAMES[m]}
            </button>
          ))}
        </div>
        <p className="fine mode-hint">{MODE_HINTS[r.mode]}</p>
      </div>
      <div className="rule-row">
        <span className="rule-label">Turni</span>
        <div className="segmented" role="radiogroup" aria-label="Chi inizia il turno dopo">
          {(['taker', 'rotate'] as const).map((o) => (
            <button key={o} type="button" role="radio" aria-checked={r.turnOrder === o} className={`btn ${r.turnOrder === o ? 'is-on' : ''}`} disabled={!isHost} onClick={() => set({ turnOrder: o })}>
              {TURN_ORDER_NAMES[o]}
            </button>
          ))}
        </div>
      </div>
      <p className="fine mode-hint">
        {r.turnOrder === 'rotate' ? 'Dopo ogni carta tocca a chi siede dopo chi l’ha data, chiunque la prenda.' : 'Dopo ogni carta inizia chi se l’è presa.'}
      </p>
      <Stepper isHost={isHost} label="Carte a testa" value={hand} auto={r.handSize === null} min={MIN_HAND_SIZE} max={maxHandSizeFor(n)} onSet={(v) => set({ handSize: v })} />
      <Stepper isHost={isHost} label="Uguali per perdere" value={lose} auto={r.loseCount === null} min={MIN_LOSE_COUNT} max={MAX_LOSE_COUNT} onSet={(v) => set({ loseCount: v })} />
      <div className="rule-row">
        <span className="rule-label">Bot</span>
        <div className="stepper" role="group" aria-label="Bot">
          {isHost && (
            <>
              <HoldButton
                disabled={view.players.length >= MAX_PLAYERS}
                onStep={() => {
                  const n = useGame.getState().view?.players.length ?? MAX_PLAYERS;
                  if (n >= MAX_PLAYERS) return false;
                  sfx('click');
                  void api.addBot();
                  return n + 1 < MAX_PLAYERS;
                }}
              >
                + Bot
              </HoldButton>
              <button
                type="button"
                className="btn"
                disabled={view.players.length >= MAX_PLAYERS}
                onClick={async () => {
                  sfx('click');
                  for (let i = view.players.length; i < MAX_PLAYERS; i++) await api.addBot();
                }}
              >
                Riempi
              </button>
            </>
          )}
          {!isHost && <b className="stepper-value">{bots}</b>}
        </div>
      </div>
      <div className="rule-row">
        <span className="rule-label">Difficoltà bot</span>
        <div className="segmented" role="radiogroup" aria-label="Difficoltà dei bot">
          {BOT_LEVELS.map((l) => (
            <button key={l} type="button" role="radio" aria-checked={r.botLevel === l} className={`btn ${r.botLevel === l ? 'is-on' : ''}`} disabled={!isHost} onClick={() => set({ botLevel: l })}>
              {BOT_LEVEL_NAMES[l]}
            </button>
          ))}
        </div>
      </div>
      <p className="fine">
        {`${hand} carte a testa${aside > 0 ? `, ${aside} ${aside === 1 ? 'messa' : 'messe'} da parte` : ''}. Perde chi ha davanti ${lose} carte uguali${view.players.length === 2 ? '. In due non si passa.' : '.'}${r.mode === 'royale' && r.loseCount === null ? ' In Battle Royale il limite segue chi resta (5 uguali quando restate in due).' : ''}`}
      </p>
    </section>
      )}
    </aside>
  );
}


/** Un numero con − e +: tenendo premuto continua a scendere o salire finché può. */
function Stepper({ isHost, label, value, auto, min, max, onSet }: { isHost: boolean; label: string; value: number; auto: boolean; min: number; max: number; onSet: (v: number | null) => void }) {
  // il valore arriva dal server con un attimo di ritardo: durante la ripetizione conto da qui
  const target = useRef(value);
  const holding = useRef(false);
  if (!holding.current) target.current = value;
  const step = (d: number) => () => {
    const next = target.current + d;
    if (next < min || next > max) {
      holding.current = false;
      return false;
    }
    holding.current = true;
    target.current = next;
    sfx('click');
    onSet(next);
    window.addEventListener('pointerup', () => (holding.current = false), { once: true });
    return next + d >= min && next + d <= max;
  };
  return (
    <div className="rule-row">
      <span className="rule-label">{label}</span>
      <div className="stepper" role="group" aria-label={label}>
        <HoldButton disabled={!isHost || value <= min} label="Meno" onStep={step(-1)}>
          −
        </HoldButton>
        <b className="stepper-value">{value}</b>
        <HoldButton disabled={!isHost || value >= max} label="Più" onStep={step(1)}>
          +
        </HoldButton>
        <button type="button" className={`btn chip-auto ${auto ? 'is-on' : ''}`} disabled={!isHost} aria-pressed={auto} onClick={() => onSet(null)}>
          Auto
        </button>
      </div>
    </div>
  );
}

/** Il mio livello in stanza: numero grande, barra e percentuale sotto. */
function MyLevel() {
  const { level, into, need } = levelOf(loadXp());
  const pct = Math.floor((into / need) * 100);
  return (
    <section className="my-level" aria-label={`Sei al livello ${level}, ${pct}% verso il prossimo`}>
      <span className="my-level-num">
        <small>LV</small>
        {level}
      </span>
      <div className="my-level-bar">
        <span className="xp-bar">
          <span style={{ width: `${pct}%` }} />
        </span>
        <span className="my-level-pct">
          {pct}% <small>· {into}/{need} XP</small>
        </span>
      </div>
    </section>
  );
}

/** Aperta (compare tra le stanze aperte) o chiusa (solo col codice, con password facoltativa). */
function AccessRow({ view, isHost }: { view: ClientView; isHost: boolean }) {
  const a = view.access;
  const [pw, setPw] = useState(a.password);
  useEffect(() => setPw(a.password), [a.password]);
  const save = (open: boolean, password: string) => {
    sfx('click');
    void api.access(open, password);
  };
  return (
    <div className="rule-col access">
      <div className="rule-row">
        <span className="rule-label">Stanza</span>
        <div className="segmented" role="radiogroup" aria-label="Chi può trovare la stanza">
          {[true, false].map((o) => (
            <button key={String(o)} type="button" role="radio" aria-checked={a.open === o} className={`btn ${a.open === o ? 'is-on' : ''}`} disabled={!isHost} onClick={() => save(o, o ? '' : pw)}>
              {o ? 'Aperta' : 'Chiusa'}
            </button>
          ))}
        </div>
      </div>
      {!a.open && isHost && (
        <form
          className="rule-row access-pw"
          onSubmit={(e) => {
            e.preventDefault();
            save(false, pw.trim());
          }}
        >
          <input
            className="pw-input"
            value={pw}
            maxLength={24}
            placeholder="Password (facoltativa)"
            aria-label="Password della stanza"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setPw(e.target.value)}
          />
          <button type="submit" className="btn" disabled={pw.trim() === a.password}>
            {pw.trim() ? 'Salva' : a.password ? 'Togli' : 'Salva'}
          </button>
        </form>
      )}
      <p className="fine mode-hint">
        {a.open
          ? 'Compare tra le stanze aperte nella schermata iniziale: chiunque può entrare.'
          : a.locked
            ? 'Non compare nella lista. Per entrare servono il codice e la password.'
            : 'Non compare nella lista: si entra solo con il codice o il link.'}
      </p>
    </div>
  );
}
