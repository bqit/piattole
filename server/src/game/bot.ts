/**
 * Le scelte dei bot. Funzioni pure: guardano solo ciò che quel giocatore può sapere
 * (la sua mano, le carte scoperte di tutti, la carta in viaggio se l'ha vista).
 */
import { ANIMALS, CARDS_PER_ANIMAL, type Animal, type BotLevel, type Guess } from '@piattole/shared';
import { passTargets, type GameState, type Rng } from './engine.ts';

export type BotAction =
  | { type: 'offer'; cardId: number; toId: string; claim: Animal }
  | { type: 'challenge'; guess: Guess }
  | { type: 'peek' }
  | { type: 'pass'; toId: string; claim: Animal };

const pick = <T>(xs: readonly T[], rng: Rng): T => xs[Math.floor(rng() * xs.length)] as T;
const count = (cards: { animal: Animal }[], a: Animal) => cards.filter((c) => c.animal === a).length;

/** Quanti esemplari di un animale il bot vede (mano sua + carte scoperte di tutti). */
function known(state: GameState, me: string, a: Animal): number {
  let n = count(state.hands[me] ?? [], a);
  for (const id of state.playerIds) n += count(state.penalties[id] ?? [], a);
  return n;
}

/** Quanto è "pericoloso" un animale per un giocatore: vicino al limite = peggio. */
function danger(state: GameState, id: string, a: Animal): number {
  return count(state.penalties[id] ?? [], a) / state.loseCount;
}

/** Una dichiarazione: la verità o una bugia, scelta in base al livello. */
function claimFor(state: GameState, me: string, real: Animal, toId: string, level: BotLevel, rng: Rng): Animal {
  const lieRate = level === 'easy' ? 0.5 : level === 'normal' ? 0.45 : 0.4;
  if (rng() >= lieRate) return real;
  const others = ANIMALS.filter((a) => a !== real);
  if (level === 'hard') {
    // bugia credibile: un animale di cui restano molte copie in giro
    const scored = others.map((a) => ({ a, s: CARDS_PER_ANIMAL - known(state, me, a) + rng() * 2 }));
    scored.sort((x, y) => y.s - x.s);
    return scored[0]!.a;
  }
  return pick(others, rng);
}

/** Bersaglio: il giocatore più vicino a perdere con quell'animale (con un po' di caso). */
function targetFor(state: GameState, me: string, ids: string[], a: Animal, level: BotLevel, rng: Rng): string {
  if (level === 'easy') return pick(ids, rng);
  const noise = level === 'hard' ? 0.15 : 0.5;
  const scored = ids.map((id) => ({ id, s: danger(state, id, a) + rng() * noise }));
  scored.sort((x, y) => y.s - x.s);
  return scored[0]!.id;
}

/** Probabilità stimata che la dichiarazione sia vera, da quello che il bot vede. */
function pTrue(state: GameState, me: string, claim: Animal, level: BotLevel): number {
  const left = CARDS_PER_ANIMAL - known(state, me, claim);
  if (left <= 0) return 0; // le ha viste tutte: è per forza una bugia
  const unseen = ANIMALS.reduce((s, a) => s + Math.max(0, CARDS_PER_ANIMAL - known(state, me, a)), 0);
  const base = left / Math.max(1, unseen); // se le carte fossero dichiarate a caso
  // le persone dicono spesso la verità: si parte da metà e ci si sposta in base ai conti
  return level === 'hard' ? 0.55 * 0.5 + 0.45 * Math.min(1, base * ANIMALS.length) * 0.5 + (left >= 4 ? 0.1 : -0.1) : 0.5 + (base * ANIMALS.length - 1) * 0.25;
}

export function decide(state: GameState, me: string, level: BotLevel, rng: Rng): BotAction | null {
  if (state.turnPhase === 'over' || state.activePlayerId !== me) return null;
  const others = state.playerIds.filter((p) => p !== me);

  if (state.turnPhase === 'offer') {
    const hand = state.hands[me] ?? [];
    if (!hand.length) return null;
    let card = pick(hand, rng);
    if (level !== 'easy') {
      // si libera prima degli animali che ha in più copie
      const byCount = [...hand].sort((x, y) => count(hand, y.animal) - count(hand, x.animal) + (rng() - 0.5));
      card = byCount[0]!;
    }
    const toId = targetFor(state, me, others, card.animal, level, rng);
    return { type: 'offer', cardId: card.id, toId, claim: claimFor(state, me, card.animal, toId, level, rng) };
  }

  const t = state.transit;
  if (!t || t.toId !== me) return null;
  if (t.peeked) {
    const targets = passTargets(state);
    if (!targets.length) return null;
    const toId = targetFor(state, me, targets, t.card.animal, level, rng);
    return { type: 'pass', toId, claim: claimFor(state, me, t.card.animal, toId, level, rng) };
  }

  const p = level === 'easy' ? 0.5 : pTrue(state, me, t.claim, level);
  const targetsLeft = passTargets(state).length > 0;
  // incerto e con la possibilità di passarla: guarda e la passa (più spesso se l'animale gli fa paura)
  const scared = danger(state, me, t.claim) >= 0.5;
  const peekRate = level === 'easy' ? 0.1 : level === 'normal' ? 0.2 : 0.3;
  if (targetsLeft && (Math.abs(p - 0.5) < 0.15 || scared) && rng() < peekRate + (scared ? 0.3 : 0)) return { type: 'peek' };
  const guess: Guess = level === 'easy' ? (rng() < 0.5 ? 'true' : 'false') : rng() < p ? 'true' : 'false';
  return { type: 'challenge', guess };
}
