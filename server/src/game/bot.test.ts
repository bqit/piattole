import { describe, expect, it } from 'vitest';
import { BOT_LEVELS } from '@piattole/shared';
import { decide } from './bot.ts';
import { challenge, offerCard, passCard, peekCard, setupGame, type GameState, type Rng } from './engine.ts';

function seeded(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Una partita intera giocata solo da bot: ogni mossa deve essere valida e la partita deve finire. */
function playOut(n: number, level: (typeof BOT_LEVELS)[number], seed: number): GameState {
  const ids = Array.from({ length: n }, (_, i) => `b${i}`);
  const rng = seeded(seed);
  const setup = setupGame(ids, rng);
  if (!setup.ok) throw new Error(setup.error);
  let g = setup.value.state;
  for (let step = 0; step < 2000 && g.turnPhase !== 'over'; step++) {
    const a = decide(g, g.activePlayerId, level, rng);
    if (!a) throw new Error(`nessuna mossa per ${g.activePlayerId}`);
    const r =
      a.type === 'offer'
        ? offerCard(g, g.activePlayerId, a.cardId, a.toId, a.claim)
        : a.type === 'pass'
          ? passCard(g, g.activePlayerId, a.toId, a.claim)
          : a.type === 'peek'
            ? peekCard(g, g.activePlayerId)
            : challenge(g, g.activePlayerId, a.guess);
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
});
