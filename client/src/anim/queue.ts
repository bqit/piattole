/**
 * Coda delle animazioni.
 *
 * Ogni aggiornamento del server (vista + evento) entra in coda e viene riprodotto in ordine:
 * il successivo parte solo quando l'animazione del precedente è finita, così non si sovrappongono.
 * Se la scheda è nascosta si salta subito allo stato finale.
 */
import {
  ANIMAL_NAMES,
  claimPhrase,
  countAnimal,
  warnCountFor,
  type ClientView,
  type GameEvent,
} from '@piattole/shared';
import { sfx } from '../audio/sfx.ts';
import { addXp, levelOf, XP } from '../progress.ts';
import { sendLevel } from '../net/socket.ts';
import { reduced, timeScale } from '../settings.ts';
import { isMyGiftTurn, isMyOfferTurn, isMyResponse, playerName, showPop, showSaid, useGame } from '../store.ts';
import { OFFER_FLIGHT, PEEK_TIME, REVEAL_CENTER, REVEAL_FLIP, REVEAL_FLY, REVEAL_SUSPENSE, REVEAL_TOTAL, TO_PENALTY, dealDuration } from '../timing.ts';

interface Item {
  view: ClientView;
  event: GameEvent | null;
}

const queue: Item[] = [];
let busyUntil = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Timer degli effetti legati all'animazione corrente (suoni, toast): annullati se si salta. */
let pending: Array<ReturnType<typeof setTimeout>> = [];

function later(ms: number, fn: () => void): void {
  pending.push(setTimeout(fn, Math.max(0, ms)));
}

export function enqueue(view: ClientView, event: GameEvent | null): void {
  // Uscito dalla partita o cambiata stanza: niente da animare, si mostra subito.
  const cur = useGame.getState().view;
  if (!cur || cur.roomCode !== view.roomCode || view.phase === 'lobby') {
    queue.length = 0;
    skipCurrent();
    apply({ view, event: null }, true);
    return;
  }
  queue.push({ view, event });
  pump();
}

/** Svuota la coda (es. uscita dalla stanza). */
export function resetQueue(): void {
  queue.length = 0;
  skipCurrent();
}

function pump(): void {
  clearTimeout(timer);
  while (queue.length) {
    const now = performance.now();
    if (now < busyUntil) {
      if (!document.hidden) {
        timer = setTimeout(pump, busyUntil - now);
        return;
      }
      skipCurrent();
    }
    const item = queue.shift() as Item;
    const ms = apply(item, document.hidden);
    busyUntil = performance.now() + ms;
    if (ms > 0) {
      useGame.setState({ busy: true });
      timer = setTimeout(pump, ms);
      return;
    }
  }
  useGame.setState({ busy: false });
}

/** Chiude l'animazione in corso e porta tutto allo stato finale. */
function skipCurrent(): void {
  for (const t of pending) clearTimeout(t);
  pending = [];
  busyUntil = 0;
  const s = useGame.getState();
  useGame.setState({
    deal: null,
    reveal: null,
    move: null,
    busy: false,
    snapUntil: performance.now() + 250,
    over: s.view?.phase === 'over' && s.view.result ? (s.over ?? { startAt: performance.now() - 10_000, loserId: s.view.result.loserId }) : null,
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // La scheda sparisce: finisce tutto subito; al ritorno le carte sono già al loro posto.
    if (busyUntil > performance.now()) skipCurrent();
    pump();
  } else {
    useGame.setState({ snapUntil: performance.now() + 250 });
  }
});

/** Applica un elemento della coda. Restituisce quanti ms occupa la sua animazione. */
function apply(item: Item, skip: boolean): number {
  const g = useGame.getState();
  const prev = g.view;
  const { view, event } = item;
  const ts = timeScale();
  const now = performance.now();

  if (skip || !event) {
    g.setView(view);
    // rientrati (ricarica, cambio lingua) mentre una carta è in gioco: la dichiarazione torna a schermo
    const t = view.phase === 'playing' ? view.game?.transit : null;
    if (t && !useGame.getState().pop) showPop(claimPhrase(t.claim).toUpperCase(), 'claim', t.claim, { sticky: true });
    if (skip) useGame.setState({ snapUntil: now + 250, deal: null, reveal: null, move: null, killHold: {}, handHold: {} });
    afterEffects(prev, view, 0, skip);
    return 0;
  }

  let ms = 0;
  const outId = 'outId' in event ? event.outId : null;
  if (outId) useGame.setState((st) => ({ outPending: [...st.outPending, outId] }));
  if (outId && outId === view.meId && view.phase === 'playing') useGame.setState({ ghostHand: prev?.myHand ?? [] });
  // chi ha fatto il KO: il suo contatore resta indietro finché il KO non suona
  if (prev) {
    const hold: Record<string, number> = {};
    for (const p of view.players) {
      const before = prev.players.find((x) => x.id === p.id)?.kills ?? 0;
      if ((p.kills ?? 0) > before) hold[p.id] = before;
    }
    if (Object.keys(hold).length) useGame.setState((st) => ({ killHold: { ...st.killHold, ...hold } }));
  }
  switch (event.type) {
    case 'deal': {
      // prima lo stato dell'animazione, poi la vista: le carte nascono già sapendo da dove partire
      useGame.setState({ xpRun: { guess: 0, fool: 0, survive: 0 }, xpResult: null });
      useGame.setState({ deal: { order: event.order, removedCount: event.removedCount, startAt: now, ts }, reveal: null, move: null, over: null, selectedCardId: null });
      g.setView(view);
      ms = dealDuration(event.order.length, event.removedCount) * ts * 1000;
      // niente suono qui: lo shuffle (e il suo deck_shuffle) parte dal mazzo, nel frame in cui si anima
      later(ms, () => useGame.setState({ deal: null }));
      break;
    }
    case 'offered':
    case 'passed': {
      useGame.setState({ move: { ...event, startAt: now, ts } });
      g.setView(view);
      sfx(event.type === 'passed' ? 'card_pass' : 'slide');
      ms = OFFER_FLIGHT * ts * 1000;
      // la dichiarazione "esplode" sopra la carta quando atterra al centro
      later(ms * 0.55, () => {
        sfx('claim');
        sfx(`claim_${event.claim}`);
        showPop(claimPhrase(event.claim).toUpperCase(), 'claim', event.claim, { sticky: true });
      });
      later(ms, () => useGame.setState({ move: null }));
      break;
    }
    case 'peeked': {
      showSaid(event.byId, 'Passo!', 'pass');
      g.setView(view);
      ms = PEEK_TIME * ts * 1000;
      if (event.byId === view.meId) sfx('card_peek');
      break;
    }
    case 'resolved': {
      showSaid(
        event.guesserId,
        event.guess === 'true' ? 'È vero!' : event.named ? `Non è vero: è ${claimPhrase(event.named).replace(/^È /i, '')}!` : 'Non è vero!',
        event.guess === 'true' ? 'true' : 'false',
      );
      const logFrom = (prev?.log.at(-1)?.seq ?? -1) + 1;
      // la dichiarazione è rimasta a schermo fino a qui: ora si risponde, e la scritta lascia il posto alla rivelazione
      useGame.setState({ reveal: { ...event, startAt: now, ts, active: true, logFrom }, move: null, selectedCardId: null, pop: null });
      g.setView(view);
      ms = REVEAL_TOTAL * ts * 1000;
      const flipAt = (REVEAL_FLY + REVEAL_SUSPENSE) * ts * 1000;
      later(REVEAL_FLY * ts * 1000 * 0.6, () => sfx('suspense'));
      later(flipAt, () => {
        sfx('flip');
        const at = performance.now();
        useGame.setState({ flash: { at, color: event.correct ? 'good' : 'bad' }, shakeAt: reduced() ? 0 : at });
      });
      later(flipAt + REVEAL_FLIP * ts * 1000 + 60, () => {
        // la stessa rivelazione si legge diversa a seconda di chi sei
        const me = view.meId;
        const what = claimPhrase(event.card.animal).toUpperCase();
        if (me === event.fromId) {
          // ho offerto io: se lui indovina la prendo io, se sbaglia l'ho fregato
          sfx(event.correct ? 'wrong' : 'right');
          if (event.correct) showPop(`TI HA SCOPERTO!\n${what}`, 'bad', event.card.animal, { anim: 'caught' });
          else showPop(`CI È CASCATO!\n${what}`, 'good', event.card.animal, { anim: 'fooled' });
        } else if (me === event.guesserId) {
          sfx(event.correct ? 'right' : 'wrong');
          showPop(`${event.correct ? 'INDOVINATO!' : 'SBAGLIATO!'}\n${what}`, event.correct ? 'good' : 'bad', event.card.animal);
        } else {
          sfx('flip');
          showPop(`${playerName(view, event.takerId).toUpperCase()} LA PRENDE\n${what}`, 'info', event.card.animal);
        }
      });
      // il contatore si aggiorna quando la carta arriva davvero, non quando parte dal centro
      later((REVEAL_CENTER + TO_PENALTY * 0.92) * ts * 1000, () => {
        const r = useGame.getState().reveal;
        if (r && r.serial === event.serial) useGame.setState({ reveal: { ...r, active: false } });
      });
      later(ms, () => useGame.setState({ reveal: null }));
      if (event.bonus)
        later(ms - 200, () => {
          sfx('right');
          showPop(
            event.guesserId === view.meId ? 'HAI VISTO GIUSTO!\nREGALA UNA CARTA' : `${playerName(view, event.guesserId).toUpperCase()} HA VISTO GIUSTO!`,
            'good',
            event.card.animal,
          );
        });
      if (event.outId) later(ms - 100, () => showOut(view, event.outId!));
      {
        const me = view.meId;
        const run = useGame.getState().xpRun;
        useGame.setState({
          xpRun: {
            guess: run.guess + (event.guesserId === me && event.correct ? 1 : 0),
            fool: run.fool + (event.fromId === me && !event.correct ? 1 : 0),
            survive: run.survive + (event.outId && event.outId !== me ? 1 : 0),
          },
        });
        if (event.drawerId) {
          // la carta pescata parte dal mazzo infinito solo dopo che la carta è girata e l'esito è a schermo
          const had = new Set((prev?.myHand ?? []).map((c) => c.id));
          const drawn = event.drawerId === me ? view.myHand.filter((c) => !had.has(c.id)).at(-1) : undefined;
          const at = now + ms - 250;
          useGame.setState({ draw: { cardId: drawn?.id, playerId: event.drawerId, at } });
          // la mano fa spazio solo ora, quando l'esito è a schermo e la carta parte dal mazzo
          later(ms - 250, () => {
            const d = useGame.getState().draw;
            if (d && d.at === at) useGame.setState({ draw: { ...d, landed: true } });
          });
        }
      }
      break;
    }
    case 'stolen': {
      {
        const me = view.meId;
        const had = new Set((prev?.myHand ?? []).map((c) => c.id));
        const has = new Set(view.myHand.map((c) => c.id));
        const gained = event.byId === me ? view.myHand.find((c) => !had.has(c.id)) : undefined;
        const lost = event.fromId === me ? prev?.myHand.find((c) => !has.has(c.id)) : undefined;
        useGame.setState({
          steal: {
            gained: gained ? { cardId: gained.id, fromId: event.fromId } : undefined,
            lost: lost ? { card: lost, toId: event.byId } : undefined,
            at: now,
          },
        });
        later(1400 * ts, () => useGame.setState({ steal: null }));
      }
      g.setView(view);
      sfx('card_pass');
      const me = view.meId;
      const text =
        event.byId === me
          ? `RUBI A ${playerName(view, event.fromId).toUpperCase()}!`
          : event.fromId === me
            ? `${playerName(view, event.byId).toUpperCase()} TI RUBA UNA CARTA!`
            : `${playerName(view, event.byId).toUpperCase()} RUBA A ${playerName(view, event.fromId).toUpperCase()}`;
      showPop(text, event.fromId === me ? 'bad' : 'info');
      ms = 1300 * ts;
      break;
    }
    case 'mutated': {
      g.setView(view);
      sfx('flip');
      const who = event.byId === view.meId ? 'TRASFORMI' : `${playerName(view, event.byId).toUpperCase()} TRASFORMA`;
      showPop(`${who}\n${ANIMAL_NAMES[event.from].toUpperCase()} → ${ANIMAL_NAMES[event.to].toUpperCase()}`, 'info', event.to);
      ms = 1500 * ts;
      break;
    }
    case 'timeout': {
      g.setView(view);
      const mine = event.playerId === view.meId;
      sfx(mine ? 'wrong' : 'penalty');
      const who = mine ? 'TEMPO SCADUTO!' : `${playerName(view, event.playerId).toUpperCase()}: TEMPO SCADUTO`;
      showPop(event.card ? `${who}\n${mine ? 'TI PRENDI' : 'SI PRENDE'} ${ANIMAL_NAMES[event.card.animal].toUpperCase()}` : who, mine ? 'bad' : 'info', event.card?.animal);
      ms = 1800 * ts;
      if (event.outId) later(ms - 100, () => showOut(view, event.outId!));
      break;
    }
    case 'gifted': {
      g.setView(view);
      sfx('card_pass');
      const to = event.toId === view.meId ? 'TI REGALA' : `REGALA A ${playerName(view, event.toId).toUpperCase()}`;
      showPop(`${playerName(view, event.fromId).toUpperCase()} ${to}\n${claimPhrase(event.card.animal).toUpperCase()}`, event.toId === view.meId ? 'bad' : 'info', event.card.animal);
      ms = 1600 * ts;
      if (event.outId) later(ms - 100, () => showOut(view, event.outId!));
      break;
    }
  }
  // il numero di carte di un avversario sale solo quando la carta gli è arrivata
  if (prev) {
    const hold: Record<string, number> = {};
    for (const p of view.players) {
      if (p.id === view.meId) continue;
      const before = prev.players.find((x) => x.id === p.id)?.handCount ?? 0;
      if (p.handCount > before) hold[p.id] = before;
    }
    const ids = Object.keys(hold);
    if (ids.length) {
      useGame.setState((st) => ({ handHold: { ...st.handHold, ...hold } }));
      later(ms + 450, () =>
        useGame.setState((st) => {
          const h = { ...st.handHold };
          for (const id of ids) if (h[id] === hold[id]) delete h[id];
          return { handHold: h };
        }),
      );
    }
  }
  afterEffects(prev, view, ms, false);
  return ms;
}

/** Battle Royale: qualcuno esce dal tavolo (KO sull'etichetta, poi si sbiadisce). */
function showOut(view: ClientView, id: string): void {
  knockOut(id);
  useGame.setState({ killHold: {} });
  sfx('player_out', { volume: id === view.meId ? 1.2 : 0.9 });
  if (id !== view.meId) showPop(`${playerName(view, id).toUpperCase()} È FUORI!`, 'info');
  if (id === view.meId && view.phase === 'playing') {
    // la partita va avanti senza di me: subito il risultato e l'esperienza
    later(900, () => {
      awardXp(view, true);
      useGame.setState({ outScreen: 'shown' });
      sfx('lose');
    });
  }
}

/** Fine partita: somma l'esperienza, la salva e la manda alla schermata finale. */
function awardXp(view: ClientView, lost: boolean): void {
  const run = useGame.getState().xpRun;
  const royale = !!view.result?.winnerId;
  const lines: { label: string; xp: number }[] = [{ label: 'Partita giocata', xp: XP.played }];
  if (!lost) lines.push({ label: royale ? 'Ultimo rimasto!' : 'Vittoria', xp: royale ? XP.royaleWin : XP.win });
  if (run.guess) lines.push({ label: `Risposte giuste ×${run.guess}`, xp: run.guess * XP.guess });
  if (run.fool) lines.push({ label: `Avversari fregati ×${run.fool}`, xp: run.fool * XP.fool });
  if (royale && run.survive) lines.push({ label: `Sopravvissuto a ×${run.survive}`, xp: run.survive * XP.survive });
  const { before, after } = addXp(lines.reduce((n, l) => n + l.xp, 0));
  useGame.setState({ xpResult: { lines, before, after } });
  if (levelOf(after).level > levelOf(before).level) sendLevel();
}

/** KO sull'etichetta: trema, lampeggia, timbro; dopo l'animazione si sbiadisce. */
export function knockOut(id: string): void {
  useGame.setState((st) => ({ koIds: [...st.koIds, id], shakeAt: reduced() ? 0 : performance.now() }));
  later(1100, () => useGame.setState((st) => ({ outPending: st.outPending.filter((x) => x !== id), koIds: st.koIds.filter((x) => x !== id) })));
}

/** Suoni e segnali che dipendono dal confronto tra la vista vecchia e quella nuova. */
function afterEffects(prev: ClientView | null, view: ClientView, delay: number, skip: boolean): void {
  if (!prev || prev.roomCode !== view.roomCode) return;
  const me = view.meId;

  // Tocca a me (offrire o rispondere): un rintocco quando l'animazione finisce.
  const wasMine = isMyOfferTurn(prev) || isMyResponse(prev) || isMyGiftTurn(prev);
  const isMine = isMyOfferTurn(view) || isMyGiftTurn(view) || (isMyResponse(view) && !view.game?.transit?.peeked);
  if (isMine && !wasMine && !skip) later(delay, () => sfx('turn'));

  // Penalità: "pop" quando la carta si impila, avviso a una carta dalla sconfitta.
  if (view.game && prev.game) {
    const warnAt = (view.game?.loseCount ?? warnCountFor(view.players.length) + 1) - 1;
    for (const p of view.players) {
      const before = prev.players.find((x) => x.id === p.id)?.penalties ?? [];
      if (p.penalties.length <= before.length) continue;
      const added = p.penalties.at(-1);
      if (!added) continue;
      const count = p.penalties.filter((c) => c.animal === added.animal).length;
      if (count === warnAt && view.phase === 'playing') {
        later(delay + 150, () => {
          if (!skip) sfx('warn', { volume: p.id === me ? 1.2 : 0.7 });
          const who = p.id === me ? 'Attento: hai' : `${p.name} ha`;
          useGame.getState().toast(`${who} ${countAnimal(count, added.animal)} davanti: ancora uno e ${p.id === me ? 'perdi' : 'perde'}.`, 'info');
        });
      }
    }
  }

  // Fine partita: lampada che sfarfalla sul perdente, suono di vittoria o sconfitta.
  if (view.phase === 'over' && prev.phase === 'playing' && view.result) {
    const loserId = view.result.loserId;
    useGame.setState({ overPending: true });
    later(delay, () => {
      useGame.setState({ over: { startAt: performance.now(), loserId }, overPending: false });
      if (!skip && !view.result?.winnerId) knockOut(loserId);
      // il KO suona in ogni modalità, anche sull'ultimo eliminato del Battle Royale
      if (!skip) sfx('player_out', { volume: loserId === me ? 1.2 : 0.9 });
      useGame.setState({ killHold: {} });
      const lost = view.result?.winnerId ? view.result.winnerId !== me : loserId === me;
      // chi era già uscito ha già avuto la sua esperienza e il suo suono
      const wasOut = useGame.getState().outScreen !== null;
      useGame.setState({ outScreen: null, ghostHand: [] });
      if (!skip && !wasOut) awardXp(view, lost);
      if (!skip && !wasOut) sfx(lost ? 'lose' : 'win');
    });
  }
  if (view.phase !== 'over' && useGame.getState().over) useGame.setState({ over: null });
  // nuova partita: via il pannello di chi era uscito
  if (view.phase === 'playing' && !view.players.find((p) => p.id === me)?.out && useGame.getState().outScreen) useGame.setState({ outScreen: null, ghostHand: [] });
}
