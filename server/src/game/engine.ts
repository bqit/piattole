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
  turnPhase: 'offer' | 'respond' | 'over';
  /** In fase "offer": chi deve offrire. In fase "respond": chi deve rispondere. */
  activePlayerId: string;
  transit: TransitState | null;
  result: GameResult | null;
  nextSerial: number;
  /** Carte uguali davanti che fanno perdere (regola della stanza). */
  loseCount: number;
}

export interface SetupOptions {
  /** Carte a testa; senza, tutto il mazzo diviso in parti uguali. */
  handSize?: number;
  /** Carte uguali che fanno perdere; senza, 4 (5 in due). */
  loseCount?: number;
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
  };
  return ok({ state, deal: { order, removedCount: removed.length } });
}

/** A chi può essere passata la carta in viaggio adesso. */
export function passTargets(state: GameState): string[] {
  const t = state.transit;
  if (!t || !passAllowedFor(state.playerIds.length)) return [];
  return state.playerIds.filter((p) => p !== t.toId && !t.seenBy.includes(p));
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
  if (!state.playerIds.includes(toId)) return fail('Giocatore non valido.');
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
  if (!passAllowedFor(state.playerIds.length)) return fail('In 2 giocatori non si può passare.');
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
  if (!passAllowedFor(state.playerIds.length)) return fail('In 2 giocatori non si può passare.');
  if (!isAnimal(claim)) return fail('Animale non valido.');
  if (!t.peeked) return fail('Prima di passarla devi guardarla.');
  if (toId === playerId) return fail('Non puoi passarla a te stesso.');
  if (!state.playerIds.includes(toId)) return fail('Giocatore non valido.');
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
 * Il ricevente accetta la sfida: "vero" o "falso" rispetto all'ultima dichiarazione.
 * Se indovina, la carta va a chi gliel'ha passata per ultimo; altrimenti la tiene lui.
 */
export function challenge(
  state: GameState,
  playerId: string,
  guess: Guess,
): Result<{ state: GameState; resolution: Resolution }> {
  const t = state.transit;
  if (state.turnPhase !== 'respond' || !t) return fail('Non c’è nessuna carta da girare.');
  if (t.toId !== playerId) return fail('La carta non è per te.');
  if (guess !== 'true' && guess !== 'false') return fail('Risposta non valida.');
  if (t.peeked) return fail('Hai guardato la carta: ora devi passarla.');

  const claimIsTrue = t.card.animal === t.claim;
  const correct = (guess === 'true') === claimIsTrue;
  const takerId = correct ? t.fromId : playerId;

  const next = clone(state);
  next.transit = null;
  penalties(next, takerId).push(t.card);

  const resolution: Resolution = {
    serial: t.serial,
    card: t.card,
    claim: t.claim,
    guesserId: playerId,
    guess,
    correct,
    takerId,
    fromId: t.fromId,
  };

  const sameAnimal = penalties(next, takerId).filter((c) => c.animal === t.card.animal).length;
  if (sameAnimal >= (next.loseCount ?? loseCountFor(next.playerIds.length))) {
    next.turnPhase = 'over';
    next.activePlayerId = takerId;
    next.result = { loserId: takerId, reason: 'same-animal', animal: t.card.animal };
    return ok({ state: next, resolution });
  }

  // Chi si è preso la carta inizia il turno successivo.
  next.turnPhase = 'offer';
  next.activePlayerId = takerId;
  if (hand(next, takerId).length === 0) {
    next.turnPhase = 'over';
    next.result = { loserId: takerId, reason: 'empty-hand', animal: null };
  }
  return ok({ state: next, resolution });
}
