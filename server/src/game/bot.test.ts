import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, GAME_MODES, type GameMode, type TurnOrder } from '@piattole/shared';
import { decide } from './bot.ts';
import { alive, challenge, giftCard, mutateCard, offerCard, passCard, peekCard, setupGame, stealCard, type GameState, type Rng } from './engine.ts';

function seeded(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Una partita intera giocata solo da bot: ogni mossa deve essere valida e la partita deve finire. */
function playOut(n: number, level: (typeof BOT_LEVELS)[number], seed: number, mode: GameMode = 'classic', turnOrder: TurnOrder = 'taker'): GameState {
  const ids = Array.from({ length: n }, (_, i) => `b${i}`);
  const rng = seeded(seed);
  const setup = setupGame(ids, rng, undefined, { mode, turnOrder });
  if (!setup.ok) throw new Error(setup.error);
  let g = setup.value.state;
  for (let step = 0; step < 6000 && g.turnPhase !== 'over'; step++) {
    const a = decide(g, g.activePlayerId, level, rng);
    if (!a) throw new Error(`nessuna mossa per ${g.activePlayerId}`);
    const r =
      a.type === 'offer'
        ? offerCard(g, g.activePlayerId, a.cardId, a.toId, a.claim)
        : a.type === 'pass'
          ? passCard(g, g.activePlayerId, a.toId, a.claim)
          : a.type === 'peek'
            ? peekCard(g, g.activePlayerId)
            : a.type === 'steal'
              ? stealCard(g, g.activePlayerId, a.fromId, rng)
              : a.type === 'mutate'
                ? mutateCard(g, g.activePlayerId, a.cardId, a.animal)
                : a.type === 'gift'
                  ? giftCard(g, g.activePlayerId, a.cardId)
                  : challenge(g, g.activePlayerId, a.guess, a.animal);
    if (!r.ok) throw new Error(`mossa non valida (${a.type}): ${r.error}`);
    g = 'state' in r.value ? r.value.state : r.value;
  }
  return g;
}

describe('bot', () => {
  for (const level of BOT_LEVELS) {
    for (const n of [2, 3, 5, 8]) {
      it(`${level}, ${n} giocatori: solo mosse valide e la partita finisce`, () => {
        for (let seed = 1; seed <= 6; seed++) expect(playOut(n, level, seed * 31 + n).turnPhase).toBe('over');
      });
    }
  }

  for (const mode of GAME_MODES) {
    for (const turnOrder of ['taker', 'rotate'] as const) {
      it(`modalità ${mode}, ${turnOrder}: la partita finisce`, () => {
        for (const n of [2, 3, 5, 8]) {
          for (let seed = 1; seed <= 4; seed++) {
            const g = playOut(n, 'hard', seed * 17 + n, mode, turnOrder);
            expect(g.turnPhase).toBe('over');
            if (mode === 'royale') {
              expect(g.result?.winnerId).toBeTruthy();
              expect(alive(g).filter((p) => p !== g.result?.loserId)).toEqual([g.result?.winnerId]);
            }
          }
        }
      });
    }
  }
});
