import { describe, expect, it } from 'vitest';
import { ACTIONS_H, computeBoard, handPoses, opponentSlots } from './board.ts';

const SIZES: Array<[number, number]> = [
  [1366, 768],
  [1920, 1080],
  [1100, 700],
  [2560, 1440],
];

describe('tavolo piatto', () => {
  it.each(SIZES)('a %ix%i tutto sta nello schermo e non si sovrappone', (w, h) => {
    const b = computeBoard(w, h);
    expect(b.compact).toBe(w < 1200);
    // la barra azioni sta sotto la mano, la barra a scelta sopra, il centro tra avversari e scelta
    expect(b.actions.y + ACTIONS_H).toBeLessThanOrEqual(h);
    expect(b.hand.y + b.hand.cardH / 2).toBeLessThan(b.actions.y);
    expect(b.choice.y + b.choice.h).toBeLessThan(b.hand.y - b.hand.cardH / 2);
    expect(b.choice.y).toBeGreaterThan(b.strip.y + b.strip.h);
    expect(b.center.y - (b.centerCardW * 88) / 63 / 2).toBeGreaterThan(b.strip.y + b.strip.h);
    // niente a sinistra della sidebar, niente oltre il bordo destro
    expect(b.hand.x0 - b.hand.cardW / 2).toBeGreaterThanOrEqual(b.sidebar.w);
    expect(b.choice.x).toBeGreaterThanOrEqual(b.sidebar.w);
    expect(b.deck.x + b.deck.cardW / 2).toBeLessThanOrEqual(w);
  });

  it.each([1, 3, 7])('%i avversari stanno nella fascia in alto', (n) => {
    for (const [w, h] of SIZES) {
      const b = computeBoard(w, h);
      const slots = opponentSlots(b, n);
      expect(slots).toHaveLength(n);
      expect(slots[0]!.x).toBeGreaterThanOrEqual(b.strip.x);
      const last = slots[n - 1]!;
      expect(last.x + last.w).toBeLessThanOrEqual(b.strip.x + b.strip.w);
      for (let i = 1; i < n; i++) expect(slots[i]!.x).toBeGreaterThanOrEqual(slots[i - 1]!.x + slots[i - 1]!.w);
    }
  });

  it('una mano da 32 carte resta tra i bordi, e la carta scelta si alza', () => {
    const b = computeBoard(1366, 768);
    const poses = handPoses(b, 32, 5, -1);
    expect(poses[0]!.x).toBeGreaterThanOrEqual(b.hand.x0 - 1);
    expect(poses[31]!.x).toBeLessThanOrEqual(b.hand.x1 + 1);
    expect(poses[5]!.lift).toBeGreaterThan(0);
    expect(poses[6]!.lift).toBe(0);
  });
});
