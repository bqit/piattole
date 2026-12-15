/**
 * Regole di Piattole come funzioni pure.
 * Nessuna funzione modifica lo stato ricevuto: ognuna restituisce uno stato nuovo.
 */
import {
  ANIMALS,
  CARDS_PER_ANIMAL,
  MAX_PLAYERS,
  MIN_PLAYERS,
  setAsideCountFor,
  isAnimal,
  loseCountFor,
  passAllowedFor,
  type Animal,
  type Card,
  type GameResult,
  type Guess,
  type GameMode,
  type TurnOrder,
  type LoseReason,
  POWERS_PER_GAME,
} from '@piattole/shared';

export type Rng = () => number;

export interface TransitState {
  serial: number;
  card: Card;
  originalOffererId: string;
  fromId: string;
  toId: string;
  claim: Animal;
  /** Chi ha già visto la carta. Chi l'ha giocata l'ha vista per forza. */
  seenBy: string[];
  /** Il ricevente attuale l'ha sbirciata: ora può solo passarla. */
  peeked: boolean;
}

export interface GameState {
  playerIds: string[];
  hands: Record<string, Card[]>;
  penalties: Record<string, Card[]>;
  removed: Card[];
  turnPhase: 'offer' | 'respond' | 'gift' | 'over';
  /** In fase "offer": chi deve offrire. In fase "respond": chi deve rispondere. */
  activePlayerId: string;
  transit: TransitState | null;
  result: GameResult | null;
  nextSerial: number;
  /** Carte uguali davanti che fanno perdere (regola della stanza). */
  loseCount: number;
  mode?: GameMode;
  turnOrder?: TurnOrder;
  /** loseCount segue il numero di giocatori rimasti (Battle Royale con regole automatiche). */
  loseCountAuto?: boolean;
  /** Battle Royale: chi è uscito, in ordine. */
  eliminated?: string[];
  /** Ruba / Muta rimasti a testa. */
  powers?: Record<string, number>;
  /** Veggente: chi deve regalare una carta a chi, e chi aveva offerto (per il turno dopo). */
  gift?: { fromId: string; toId: string; offererId: string } | null;
  /** Battle Royale: seme per le carte nuove quando quelle da parte finiscono. */
  seed?: number;
  nextCardId?: number;
  /** Battle Royale: quanti giocatori ha fatto fuori ciascuno. */
  kills?: Record<string, number>;
  /** Quando è cominciata la partita (ms, orologio del server). */
  startedAt?: number;
}

export interface SetupOptions {
  /** Carte a testa; senza, tutto il mazzo diviso in parti uguali. */
  handSize?: number;
  /** Carte uguali che fanno perdere; senza, 4 (5 in due). */
  loseCount?: number;
  mode?: GameMode;
  turnOrder?: TurnOrder;
}

export interface DealInfo {
  order: string[];
  removedCount: number;
}

export interface Resolution {
  serial: number;
  card: Card;
  claim: Animal;
  guesserId: string;
  guess: Guess;
  correct: boolean;
  takerId: string;
  fromId: string;
  named: Animal | null;
  bonus: boolean;
  outId: string | null;
  /** Battle Royale: chi ha vinto lo scontro e pesca una carta. */
  drawerId: string | null;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

export function createDeck(): Card[] {
  const deck: Card[] = [];
  let id = 0;
  for (const animal of ANIMALS) {
    for (let variant = 1; variant <= CARDS_PER_ANIMAL; variant++) {
      deck.push({ id: id++, animal, variant });
    }
  }
  return deck;
}

/** Fisher–Yates. Restituisce un nuovo array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

function clone(state: GameState): GameState {
  return structuredClone(state);
}

function hand(state: GameState, playerId: string): Card[] {
  const h = state.hands[playerId];
  if (!h) throw new Error(`Giocatore sconosciuto: ${playerId}`);
  return h;
}

function penalties(state: GameState, playerId: string): Card[] {
  const p = state.penalties[playerId];
  if (!p) throw new Error(`Giocatore sconosciuto: ${playerId}`);
  return p;
}

/**
 * Mescola, mette da parte le carte che non si dividono in parti uguali
 * (10 in 2 giocatori, altrimenti 64 % n) e distribuisce a turno partendo
 * dal giocatore iniziale, che è anche il primo a offrire. Tutti ricevono
 * lo stesso numero di carte.
 */
export function setupGame(
  playerIds: readonly string[],
  rng: Rng,
  startIndex?: number,
  opts: SetupOptions = {},
): Result<{ state: GameState; deal: DealInfo }> {
  const n = playerIds.length;
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) {
    return fail(`Servono da ${MIN_PLAYERS} a ${MAX_PLAYERS} giocatori.`);
  }
  if (new Set(playerIds).size !== n) return fail('Giocatori duplicati.');

  const deck = shuffle(createDeck(), rng);
  const handSize = opts.handSize ?? Math.floor((deck.length - setAsideCountFor(n)) / n);
  if (handSize < 1 || handSize * n > deck.length) return fail('Troppe carte a testa per questo mazzo.');
  const removed = deck.splice(0, deck.length - handSize * n);
  const start = startIndex ?? Math.floor(rng() * n);

  const hands: Record<string, Card[]> = {};
  const pens: Record<string, Card[]> = {};
  for (const id of playerIds) {
    hands[id] = [];
    pens[id] = [];
  }
  const order: string[] = [];
  deck.forEach((card, k) => {
    const pid = playerIds[(start + k) % n] as string;
    (hands[pid] as Card[]).push(card);
    order.push(pid);
  });

  const state: GameState = {
    playerIds: [...playerIds],
    hands,
    penalties: pens,
    removed,
    turnPhase: 'offer',
    activePlayerId: playerIds[start] as string,
    transit: null,
    result: null,
    nextSerial: 1,
    loseCount: opts.loseCount ?? loseCountFor(n),
    mode: opts.mode ?? 'classic',
    turnOrder: opts.turnOrder ?? 'taker',
    loseCountAuto: opts.loseCount == null,
    eliminated: [],
    powers: Object.fromEntries(playerIds.map((id) => [id, POWERS_PER_GAME])),
    gift: null,
    seed: Math.floor(rng() * 2 ** 32),
    nextCardId: 1000,
  };
  return ok({ state, deal: { order, removedCount: removed.length } });
}

/** Chi è ancora al tavolo (in Battle Royale chi perde esce). */
export function alive(state: GameState): string[] {
  const out = state.eliminated ?? [];
  return state.playerIds.filter((p) => !out.includes(p));
}

/** Carte uguali che fanno perdere adesso. */
export function loseCountNow(state: GameState): number {
  return state.loseCountAuto && state.mode === 'royale' ? loseCountFor(alive(state).length) : state.loseCount;
}

/** Il prossimo giocatore ancora in gioco dopo `id`, in ordine di posto. */
function nextAlive(state: GameState, id: string): string {
  const n = state.playerIds.length;
  const i = state.playerIds.indexOf(id);
  const out = state.eliminated ?? [];
  for (let k = 1; k <= n; k++) {
    const p = state.playerIds[(i + k) % n] as string;
    if (!out.includes(p)) return p;
  }
  return id;
}

/** A chi può essere passata la carta in viaggio adesso. */
export function passTargets(state: GameState): string[] {
  const t = state.transit;
  if (!t || !passAllowedFor(alive(state).length)) return [];
  return alive(state).filter((p) => p !== t.toId && !t.seenBy.includes(p));
}

export function canPass(state: GameState): boolean {
  return passTargets(state).length > 0;
}

/** Il giocatore attivo dà una carta coperta a un altro, dichiarando un animale. */
export function offerCard(
  state: GameState,
  playerId: string,
  cardId: number,
  toId: string,
  claim: Animal,
): Result<GameState> {
  if (state.turnPhase === 'over') return fail('La partita è finita.');
  if (state.turnPhase !== 'offer') return fail('Adesso non si offrono carte: c’è una carta in viaggio.');
  if (state.activePlayerId !== playerId) return fail('Non è il tuo turno.');
  if (!isAnimal(claim)) return fail('Animale non valido.');
  if (toId === playerId) return fail('Non puoi dare la carta a te stesso.');
  if (!alive(state).includes(toId)) return fail('Giocatore non valido.');
  const idx = hand(state, playerId).findIndex((c) => c.id === cardId);
  if (idx < 0) return fail('Quella carta non è nella tua mano.');

  const next = clone(state);
  const [card] = hand(next, playerId).splice(idx, 1);
  next.transit = {
    serial: next.nextSerial++,
    card: card as Card,
    originalOffererId: playerId,
    fromId: playerId,
    toId,
    claim,
    seenBy: [playerId],
    peeked: false,
  };
  next.turnPhase = 'respond';
  next.activePlayerId = toId;
  return ok(next);
}

/** Il ricevente sbircia la carta: da quel momento deve passarla. */
export function peekCard(state: GameState, playerId: string): Result<{ state: GameState; card: Card }> {
  const t = state.transit;
  if (state.turnPhase !== 'respond' || !t) return fail('Non c’è nessuna carta da guardare.');
  if (t.toId !== playerId) return fail('La carta non è per te.');
  if (!passAllowedFor(alive(state).length)) return fail('In 2 giocatori non si può passare.');
  if (t.peeked) return ok({ state, card: t.card });
  if (!canPass(state)) return fail('Tutti gli altri hanno già visto la carta: devi accettare la sfida.');

  const next = clone(state);
  const nt = next.transit as TransitState;
  nt.peeked = true;
  if (!nt.seenBy.includes(playerId)) nt.seenBy.push(playerId);
  return ok({ state: next, card: nt.card });
}

/** Il ricevente (che l'ha guardata) la passa coperta a chi non l'ha ancora vista. */
export function passCard(state: GameState, playerId: string, toId: string, claim: Animal): Result<GameState> {
  const t = state.transit;
  if (state.turnPhase !== 'respond' || !t) return fail('Non c’è nessuna carta da passare.');
  if (t.toId !== playerId) return fail('La carta non è per te.');
  if (!passAllowedFor(alive(state).length)) return fail('In 2 giocatori non si può passare.');
  if (!isAnimal(claim)) return fail('Animale non valido.');
  if (!t.peeked) return fail('Prima di passarla devi guardarla.');
  if (toId === playerId) return fail('Non puoi passarla a te stesso.');
  if (!alive(state).includes(toId)) return fail('Giocatore non valido.');
  if (t.seenBy.includes(toId)) return fail('Quel giocatore ha già visto la carta.');

  const next = clone(state);
  const nt = next.transit as TransitState;
  nt.fromId = playerId;
  nt.toId = toId;
  nt.claim = claim;
  nt.peeked = false;
  next.activePlayerId = toId;
  return ok(next);
}

/**
 * Battle Royale: pesca una carta da quelle messe da parte; finite quelle, il mazzo da parte è infinito
 * e se ne crea una nuova a caso.
 */
function draw(next: GameState, id: string): Card {
  let card = next.removed.pop();
  if (!card) {
    let s = next.seed ?? 1;
    const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    card = { id: next.nextCardId ?? 1000, animal: ANIMALS[Math.floor(r() * ANIMALS.length)] as Animal, variant: 1 + Math.floor(r() * CARDS_PER_ANIMAL) };
    next.seed = s;
    next.nextCardId = (next.nextCardId ?? 1000) + 1;
  }
  hand(next, id).push(card);
  return card;
}

/** Perde `id`: fine partita, o in Battle Royale esce dal tavolo. Restituisce true se la partita è finita. */
function lose(next: GameState, id: string, reason: LoseReason, animal: Animal | null): boolean {
  if (next.mode === 'royale' && alive(next).length > 2) {
    next.eliminated = [...(next.eliminated ?? []), id];
    // la sua mano esce dal gioco
    next.removed.push(...hand(next, id));
    next.hands[id] = [];
    return false;
  }
  next.turnPhase = 'over';
  next.activePlayerId = id;
  next.transit = null;
  next.gift = null;
  const rest = alive(next).filter((p) => p !== id);
  next.result = next.mode === 'royale' ? { loserId: id, reason, animal, winnerId: rest[0] ?? null } : { loserId: id, reason, animal };
  if (next.mode === 'royale') next.eliminated = [...(next.eliminated ?? []), id];
  return true;
}

/** Controlla se chi ha appena preso una carta ha perso. Restituisce l'id di chi è uscito (Royale) o null. */
function checkTaker(next: GameState, takerId: string, animal: Animal, killerId: string | null = null): { over: boolean; outId: string | null } {
  const same = penalties(next, takerId).filter((c) => c.animal === animal).length;
  if (same >= loseCountNow(next)) {
    if (next.mode === 'royale' && killerId && killerId !== takerId) next.kills = { ...next.kills, [killerId]: (next.kills?.[killerId] ?? 0) + 1 };
    const over = lose(next, takerId, 'same-animal', animal);
    return { over, outId: over ? null : takerId };
  }
  return { over: false, outId: null };
}

/** Chi inizia il turno successivo; chi deve iniziare senza carte perde (o esce). */
function startNextTurn(next: GameState, takerId: string, offererId: string): void {
  next.turnPhase = 'offer';
  next.gift = null;
  const out = next.eliminated ?? [];
  let starter = next.turnOrder === 'rotate' ? nextAlive(next, offererId) : out.includes(takerId) ? nextAlive(next, takerId) : takerId;
  for (let guard = 0; guard < next.playerIds.length; guard++) {
    next.activePlayerId = starter;
    if (next.mode === 'royale' && hand(next, starter).length === 0) draw(next, starter);
    if (hand(next, starter).length > 0) return;
    if (lose(next, starter, 'empty-hand', null)) return;
    starter = nextAlive(next, starter);
  }
}

/**
 * Il ricevente accetta la sfida: "vero" o "falso" rispetto all'ultima dichiarazione.
 * Se indovina, la carta va a chi gliel'ha passata per ultimo; altrimenti la tiene lui.
 * Veggente: con "falso" va detto anche l'animale; se è giusto si regala una carta in più.
 */
export function challenge(
  state: GameState,
  playerId: string,
  guess: Guess,
  named?: Animal | null,
): Result<{ state: GameState; resolution: Resolution }> {
  const t = state.transit;
  if (state.turnPhase !== 'respond' || !t) return fail('Non c’è nessuna carta da girare.');
  if (t.toId !== playerId) return fail('La carta non è per te.');
  if (guess !== 'true' && guess !== 'false') return fail('Risposta non valida.');
  if (t.peeked) return fail('Hai guardato la carta: ora devi passarla.');
  const seer = state.mode === 'seer' && guess === 'false';
  if (seer && !isAnimal(named)) return fail('Di’ anche quale animale pensi che sia.');
  if (seer && named === t.claim) return fail('Se non è vero, non può essere l’animale dichiarato.');

  const claimIsTrue = t.card.animal === t.claim;
  const correct = (guess === 'true') === claimIsTrue;
  const takerId = correct ? t.fromId : playerId;

  const next = clone(state);
  next.transit = null;
  penalties(next, takerId).push(t.card);

  const { over, outId } = checkTaker(next, takerId, t.card.animal, correct ? playerId : t.fromId);
  // Battle Royale: chi vince lo scontro pesca una carta in più
  const winnerId = correct ? playerId : t.fromId;
  const drawerId = next.mode === 'royale' && !over && alive(next).includes(winnerId) ? winnerId : null;
  if (drawerId) draw(next, drawerId);
  const bonus = seer && correct && named === t.card.animal && !over && !outId && hand(next, playerId).length >= 2;

  const resolution: Resolution = {
    serial: t.serial,
    card: t.card,
    claim: t.claim,
    guesserId: playerId,
    guess,
    correct,
    takerId,
    fromId: t.fromId,
    named: seer ? (named as Animal) : null,
    bonus,
    outId,
    drawerId,
  };
  if (over) return ok({ state: next, resolution });

  if (bonus) {
    next.turnPhase = 'gift';
    next.activePlayerId = playerId;
    next.gift = { fromId: playerId, toId: takerId, offererId: t.originalOffererId };
    return ok({ state: next, resolution });
  }
  startNextTurn(next, takerId, t.originalOffererId);
  return ok({ state: next, resolution });
}

/** Veggente: chi ha indovinato anche l'animale regala una carta della sua mano (scoperta, conta come presa). */
export function giftCard(state: GameState, playerId: string, cardId: number): Result<{ state: GameState; card: Card; toId: string; outId: string | null }> {
  const g = state.gift;
  if (state.turnPhase !== 'gift' || !g) return fail('Non c’è nessuna carta da regalare.');
  if (g.fromId !== playerId) return fail('Non tocca a te.');
  const idx = hand(state, playerId).findIndex((c) => c.id === cardId);
  if (idx < 0) return fail('Quella carta non è nella tua mano.');
  const next = clone(state);
  const [card] = hand(next, playerId).splice(idx, 1) as [Card];
  penalties(next, g.toId).push(card);
  const { over, outId } = checkTaker(next, g.toId, card.animal, playerId);
  if (!over) startNextTurn(next, g.toId, g.offererId);
  return ok({ state: next, card, toId: g.toId, outId });
}

/** Rubacarta: nel proprio turno, prima di offrire, prende una carta a caso dalla mano di un avversario. */
export function stealCard(state: GameState, playerId: string, fromId: string, rng: Rng): Result<{ state: GameState; card: Card }> {
  if (state.mode !== 'steal') return fail('In questa modalità non si ruba.');
  if (state.turnPhase !== 'offer' || state.activePlayerId !== playerId) return fail('Puoi rubare solo nel tuo turno.');
  if ((state.powers?.[playerId] ?? 0) <= 0) return fail('Hai già rubato tutte le volte che potevi.');
  if (fromId === playerId || !alive(state).includes(fromId)) return fail('Giocatore non valido.');
  if (hand(state, fromId).length < 2) return fail('Ha troppe poche carte per rubargliene una.');
  const next = clone(state);
  const from = hand(next, fromId);
  const [card] = from.splice(Math.floor(rng() * from.length), 1) as [Card];
  hand(next, playerId).push(card);
  next.powers = { ...next.powers, [playerId]: (next.powers?.[playerId] ?? 1) - 1 };
  return ok({ state: next, card });
}

/** Mutaforma: nel proprio turno trasforma una carta che ha davanti in un altro animale. */
export function mutateCard(state: GameState, playerId: string, cardId: number, animal: Animal): Result<{ state: GameState; from: Animal }> {
  if (state.mode !== 'shapeshift') return fail('In questa modalità non si trasforma.');
  if (state.turnPhase !== 'offer' || state.activePlayerId !== playerId) return fail('Puoi trasformare solo nel tuo turno.');
  if ((state.powers?.[playerId] ?? 0) <= 0) return fail('Hai già usato tutte le trasformazioni.');
  if (!isAnimal(animal)) return fail('Animale non valido.');
  const card = penalties(state, playerId).find((c) => c.id === cardId);
  if (!card) return fail('Puoi trasformare solo una carta che hai davanti.');
  if (card.animal === animal) return fail('È già quell’animale.');
  if (penalties(state, playerId).filter((c) => c.animal === animal).length + 1 >= loseCountNow(state))
    return fail('Così perderesti: scegli un altro animale.');
  const next = clone(state);
  const c = penalties(next, playerId).find((x) => x.id === cardId)!;
  c.animal = animal;
  next.powers = { ...next.powers, [playerId]: (next.powers?.[playerId] ?? 1) - 1 };
  return ok({ state: next, from: card.animal });
}

/**
 * Tempo scaduto: chi doveva giocare si prende davanti una carta (quella in viaggio se doveva rispondere,
 * altrimenti una a caso dalla sua mano) e il turno passa a chi siede dopo, in qualunque modalità.
 */
export function timeoutTurn(state: GameState, rng: Rng): Result<{ state: GameState; playerId: string; card: Card | null; outId: string | null }> {
  if (state.turnPhase === 'over') return fail('La partita è finita.');
  const id = state.activePlayerId;
  const next = clone(state);
  let card: Card | null = null;
  if (next.turnPhase === 'respond' && next.transit) {
    card = next.transit.card;
    next.transit = null;
  } else {
    const h = hand(next, id);
    if (h.length) card = h.splice(Math.floor(rng() * h.length), 1)[0] as Card;
  }
  next.gift = null;
  let outId: string | null = null;
  if (card) {
    penalties(next, id).push(card);
    const r = checkTaker(next, id, card.animal);
    if (r.over) return ok({ state: next, playerId: id, card, outId: null });
    outId = r.outId;
  }
  next.turnPhase = 'offer';
  // il turno passa a chi siede dopo, anche se lui è appena uscito
  let starter = nextAlive(next, id);
  for (let guard = 0; guard < next.playerIds.length; guard++) {
    next.activePlayerId = starter;
    if (next.mode === 'royale' && hand(next, starter).length === 0) draw(next, starter);
    if (hand(next, starter).length > 0) break;
    if (lose(next, starter, 'empty-hand', null)) break;
    starter = nextAlive(next, starter);
  }
  return ok({ state: next, playerId: id, card, outId });
}
