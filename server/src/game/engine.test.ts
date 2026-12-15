import { describe, expect, it } from 'vitest';
import { handSizeFor, loseCountFor, setAsideCountFor, type Animal, type Card } from '@piattole/shared';
import {
  challenge,
  createDeck,
  offerCard,
  passCard,
  passTargets,
  peekCard,
  setupGame,
  type GameState,
  type Result,
  alive, giftCard, loseCountNow, mutateCard, stealCard, timeoutTurn,
} from './engine.ts';

/** Rng deterministico (mulberry32). */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

function card(id: number, animal: Animal): Card {
  return { id, animal, variant: 1 };
}

/** Stato costruito a mano: A è di turno. */
function makeState(ids: string[], hands: Record<string, Card[]>, pens: Record<string, Card[]> = {}): GameState {
  return {
    playerIds: ids,
    hands: Object.fromEntries(ids.map((id) => [id, hands[id] ?? []])),
    penalties: Object.fromEntries(ids.map((id) => [id, pens[id] ?? []])),
    removed: [],
    turnPhase: 'offer',
    activePlayerId: ids[0] as string,
    transit: null,
    result: null,
    nextSerial: 1,
    loseCount: loseCountFor(ids.length),
  };
}

describe('distribuzione', () => {
  it('crea un mazzo di 64 carte, 8 per animale, id univoci', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(64);
    expect(new Set(deck.map((c) => c.id)).size).toBe(64);
    const perAnimal = new Map<string, number>();
    for (const c of deck) perAnimal.set(c.animal, (perAnimal.get(c.animal) ?? 0) + 1);
    expect([...perAnimal.values()]).toEqual([8, 8, 8, 8, 8, 8, 8, 8]);
  });

  // Tabella attesa: carte a testa e carte messe da parte coperte.
  it.each([
    [2, 27, 10],
    [3, 21, 1],
    [4, 16, 0],
    [5, 12, 4],
    [6, 10, 4],
    [7, 9, 1],
    [8, 8, 0],
  ])('con %i giocatori: %i carte a testa, %i messe da parte', (n, each, aside) => {
    expect(handSizeFor(n)).toBe(each);
    expect(setAsideCountFor(n)).toBe(aside);
    for (const seed of [1, 2, 3]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const { state, deal } = unwrap(setupGame(ids, seeded(seed * 10 + n)));
      for (const id of ids) expect(state.hands[id]).toHaveLength(each);
      expect(state.removed).toHaveLength(aside);
      expect(deal.removedCount).toBe(aside);
      expect(deal.order).toHaveLength(each * n);
      // ogni giocatore compare nell'ordine di distribuzione esattamente "each" volte
      for (const id of ids) expect(deal.order.filter((x) => x === id)).toHaveLength(each);
      // nessuna carta persa o duplicata
      const all = [...state.removed, ...ids.flatMap((id) => state.hands[id] ?? [])].map((c) => c.id);
      expect(all).toHaveLength(64);
      expect(new Set(all).size).toBe(64);
      expect(Math.min(...all)).toBe(0);
      expect(Math.max(...all)).toBe(63);
    }
  });

  it('rifiuta meno di 2 o più di 8 giocatori', () => {
    expect(setupGame(['a'], seeded(1)).ok).toBe(false);
    expect(unwrap(setupGame(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], seeded(1))).state.playerIds).toHaveLength(8);
    expect(setupGame(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], seeded(1)).ok).toBe(false);
  });

  it('rifiuta giocatori duplicati', () => {
    expect(setupGame(['a', 'a', 'b'], seeded(1)).ok).toBe(false);
  });

  it('il primo a offrire è il primo che riceve carte', () => {
    const { state, deal } = unwrap(setupGame(['a', 'b', 'c'], seeded(3), 1));
    expect(state.activePlayerId).toBe('b');
    expect(deal.order[0]).toBe('b');
  });
});

describe('risoluzione della sfida', () => {
  const base = () =>
    makeState(['A', 'B', 'C'], {
      A: [card(1, 'rat'), card(2, 'fly')],
      B: [card(3, 'toad')],
      C: [card(4, 'bat')],
    });

  it('"vero" con dichiarazione vera: indovina, la carta va a chi l\'ha data', () => {
    const s = unwrap(offerCard(base(), 'A', 1, 'B', 'rat'));
    const { state, resolution } = unwrap(challenge(s, 'B', 'true'));
    expect(resolution.correct).toBe(true);
    expect(resolution.takerId).toBe('A');
    expect(state.penalties.A?.map((c) => c.id)).toEqual([1]);
    expect(state.activePlayerId).toBe('A');
    expect(state.turnPhase).toBe('offer');
  });

  it('"vero" con dichiarazione falsa: sbaglia, la carta la tiene chi ha risposto', () => {
    const s = unwrap(offerCard(base(), 'A', 1, 'B', 'spider'));
    const { state, resolution } = unwrap(challenge(s, 'B', 'true'));
    expect(resolution.correct).toBe(false);
    expect(resolution.takerId).toBe('B');
    expect(state.penalties.B?.map((c) => c.id)).toEqual([1]);
    expect(state.activePlayerId).toBe('B');
  });

  it('"falso" con dichiarazione falsa: indovina, la carta va a chi l\'ha data', () => {
    const s = unwrap(offerCard(base(), 'A', 2, 'B', 'rat'));
    const { resolution, state } = unwrap(challenge(s, 'B', 'false'));
    expect(resolution.correct).toBe(true);
    expect(resolution.takerId).toBe('A');
    expect(state.penalties.A).toHaveLength(1);
  });

  it('"falso" con dichiarazione vera: sbaglia, la carta la tiene chi ha risposto', () => {
    const s = unwrap(offerCard(base(), 'A', 2, 'B', 'fly'));
    const { resolution, state } = unwrap(challenge(s, 'B', 'false'));
    expect(resolution.correct).toBe(false);
    expect(resolution.takerId).toBe('B');
    expect(state.penalties.B).toHaveLength(1);
  });

  it('non modifica lo stato di partenza', () => {
    const s0 = base();
    const snapshot = structuredClone(s0);
    unwrap(offerCard(s0, 'A', 1, 'B', 'rat'));
    expect(s0).toEqual(snapshot);
  });
});

describe('mosse non valide', () => {
  const s0 = () => makeState(['A', 'B', 'C'], { A: [card(1, 'rat')], B: [card(2, 'fly')], C: [card(3, 'bat')] });

  it('rifiuta chi gioca fuori turno', () => {
    expect(offerCard(s0(), 'B', 2, 'A', 'fly').ok).toBe(false);
  });
  it('rifiuta una carta che non è in mano', () => {
    expect(offerCard(s0(), 'A', 2, 'B', 'fly').ok).toBe(false);
  });
  it('rifiuta di dare la carta a sé stessi', () => {
    expect(offerCard(s0(), 'A', 1, 'A', 'rat').ok).toBe(false);
  });
  it('rifiuta la risposta di chi non ha ricevuto la carta', () => {
    const s = unwrap(offerCard(s0(), 'A', 1, 'B', 'rat'));
    expect(challenge(s, 'C', 'true').ok).toBe(false);
  });
  it('rifiuta un animale inesistente', () => {
    expect(offerCard(s0(), 'A', 1, 'B', 'unicorn' as Animal).ok).toBe(false);
  });
});

describe('catena di passaggi', () => {
  const four = () =>
    makeState(['A', 'B', 'C', 'D'], {
      A: [card(1, 'rat'), card(9, 'toad')],
      B: [card(2, 'fly')],
      C: [card(3, 'bat')],
      D: [card(4, 'toad')],
    });

  it('si può passare solo dopo aver guardato, e solo a chi non l\'ha vista', () => {
    let s = unwrap(offerCard(four(), 'A', 1, 'B', 'rat'));
    expect(passCard(s, 'B', 'C', 'rat').ok).toBe(false); // non l'ha guardata
    s = unwrap(peekCard(s, 'B')).state;
    expect(s.transit?.seenBy).toEqual(['A', 'B']);
    expect(challenge(s, 'B', 'true').ok).toBe(false); // dopo aver guardato deve passare
    expect(passCard(s, 'B', 'A', 'rat').ok).toBe(false); // A l'ha giocata: l'ha vista
    s = unwrap(passCard(s, 'B', 'C', 'fly'));
    expect(s.transit?.fromId).toBe('B');
    expect(s.transit?.toId).toBe('C');
    expect(s.transit?.claim).toBe('fly');
    expect(s.activePlayerId).toBe('C');
  });

  it('l\'esito si valuta sull\'ultima dichiarazione e su chi l\'ha passata per ultimo', () => {
    let s = unwrap(offerCard(four(), 'A', 1, 'B', 'rat')); // vero
    s = unwrap(peekCard(s, 'B')).state;
    s = unwrap(passCard(s, 'B', 'C', 'fly')); // falso
    const { resolution, state } = unwrap(challenge(s, 'C', 'false'));
    expect(resolution.correct).toBe(true);
    expect(resolution.takerId).toBe('B');
    expect(state.penalties.B?.map((c) => c.id)).toEqual([1]);
    expect(state.penalties.A).toHaveLength(0);
    expect(state.activePlayerId).toBe('B');
  });

  it('quando tutti l\'hanno vista l\'ultimo deve accettare la sfida', () => {
    let s = unwrap(offerCard(four(), 'A', 1, 'B', 'rat'));
    s = unwrap(peekCard(s, 'B')).state;
    s = unwrap(passCard(s, 'B', 'C', 'rat'));
    expect(passTargets(s)).toEqual(['D']);
    s = unwrap(peekCard(s, 'C')).state;
    s = unwrap(passCard(s, 'C', 'D', 'rat'));
    // D è l'ultimo: A, B e C l'hanno già vista.
    expect(passTargets(s)).toEqual([]);
    expect(peekCard(s, 'D').ok).toBe(false);
    expect(passCard(s, 'D', 'A', 'rat').ok).toBe(false);
    const { resolution } = unwrap(challenge(s, 'D', 'true'));
    expect(resolution.correct).toBe(true);
    expect(resolution.takerId).toBe('C');
  });
});

describe('fine partita', () => {
  it('perde chi ha 4 carte dello stesso animale', () => {
    const s0 = makeState(
      ['A', 'B', 'C'],
      { A: [card(1, 'rat'), card(9, 'fly')], B: [card(2, 'fly')], C: [card(3, 'bat')] },
      { B: [card(10, 'rat'), card(11, 'rat'), card(12, 'rat')] },
    );
    const s = unwrap(offerCard(s0, 'A', 1, 'B', 'fly'));
    const { state } = unwrap(challenge(s, 'B', 'true')); // sbaglia: tiene il quarto ratto
    expect(state.turnPhase).toBe('over');
    expect(state.result).toEqual({ loserId: 'B', reason: 'same-animal', animal: 'rat' });
  });

  it('con 3 uguali non si perde', () => {
    const s0 = makeState(
      ['A', 'B', 'C'],
      { A: [card(1, 'rat'), card(9, 'fly')], B: [card(2, 'fly')], C: [] },
      { B: [card(10, 'rat'), card(11, 'rat')] },
    );
    const s = unwrap(offerCard(s0, 'A', 1, 'B', 'fly'));
    const { state } = unwrap(challenge(s, 'B', 'true'));
    expect(state.turnPhase).toBe('offer');
    expect(state.result).toBeNull();
  });

  it('in 2 giocatori 4 uguali non bastano', () => {
    const pens = { B: [card(10, 'rat'), card(11, 'rat'), card(12, 'rat')] };
    const s0 = makeState(['A', 'B'], { A: [card(1, 'rat'), card(5, 'fly')], B: [card(3, 'fly')] }, pens);
    const s = unwrap(offerCard(s0, 'A', 1, 'B', 'fly'));
    const { state } = unwrap(challenge(s, 'B', 'true')); // sbaglia: 4° ratto
    expect(state.penalties.B?.filter((c) => c.animal === 'rat')).toHaveLength(4);
    expect(state.turnPhase).toBe('offer');
    expect(state.result).toBeNull();
    expect(state.activePlayerId).toBe('B');
  });

  it('in 2 giocatori perde chi arriva a 5 uguali', () => {
    const pens = { B: [card(10, 'rat'), card(11, 'rat'), card(12, 'rat'), card(13, 'rat')] };
    const s0 = makeState(['A', 'B'], { A: [card(1, 'rat'), card(5, 'fly')], B: [card(3, 'fly')] }, pens);
    const s = unwrap(offerCard(s0, 'A', 1, 'B', 'rat'));
    const { state } = unwrap(challenge(s, 'B', 'false')); // sbaglia
    expect(state.result).toEqual({ loserId: 'B', reason: 'same-animal', animal: 'rat' });
  });

  it('perde chi deve iniziare il turno senza carte in mano', () => {
    const s0 = makeState(['A', 'B', 'C'], { A: [card(1, 'rat'), card(2, 'fly')], B: [], C: [card(3, 'bat')] });
    const s = unwrap(offerCard(s0, 'A', 1, 'B', 'rat'));
    const { state } = unwrap(challenge(s, 'B', 'false')); // sbaglia: tocca a B, che non ha carte
    expect(state.turnPhase).toBe('over');
    expect(state.result).toEqual({ loserId: 'B', reason: 'empty-hand', animal: null });
  });

  it('dopo la fine non si gioca più', () => {
    const s0 = makeState(['A', 'B', 'C'], { A: [card(1, 'rat'), card(2, 'fly')], B: [], C: [card(3, 'bat')] });
    const s = unwrap(offerCard(s0, 'A', 1, 'B', 'rat'));
    const { state } = unwrap(challenge(s, 'B', 'false'));
    expect(offerCard(state, 'B', 1, 'A', 'rat').ok).toBe(false);
  });
});

describe('2 giocatori', () => {
  it('non si può passare né sbirciare', () => {
    const s0 = makeState(['A', 'B'], { A: [card(1, 'rat')], B: [card(2, 'fly')] });
    const s = unwrap(offerCard(s0, 'A', 1, 'B', 'rat'));
    expect(passTargets(s)).toEqual([]);
    expect(peekCard(s, 'B').ok).toBe(false);
    expect(passCard({ ...s, transit: s.transit && { ...s.transit, peeked: true } }, 'B', 'A', 'rat').ok).toBe(false);
    expect(challenge(s, 'B', 'true').ok).toBe(true);
  });
});

describe('regole della stanza', () => {
  it('distribuisce il numero di carte scelto e mette da parte il resto', () => {
    const { state, deal } = unwrap(setupGame(['a', 'b', 'c'], seeded(7), 0, { handSize: 6, loseCount: 3 }));
    for (const id of ['a', 'b', 'c']) expect(state.hands[id]).toHaveLength(6);
    expect(deal.removedCount).toBe(64 - 18);
    expect(state.loseCount).toBe(3);
  });

  it('rifiuta più carte di quante ce ne siano', () => {
    expect(setupGame(['a', 'b', 'c'], seeded(1), 0, { handSize: 30 }).ok).toBe(false);
  });

  it('si perde al numero di carte uguali scelto', () => {
    let s = makeState(['A', 'B'], { A: [card(1, 'rat'), card(9, 'bat')], B: [card(2, 'bat')] }, { B: [card(3, 'rat')] });
    s = { ...s, loseCount: 2 };
    s = unwrap(offerCard(s, 'A', 1, 'B', 'rat'));
    const r = unwrap(challenge(s, 'B', 'false'));
    expect(r.state.turnPhase).toBe('over');
    expect(r.state.result?.loserId).toBe('B');
  });
});

describe('modalità', () => {
  const rng = () => 0.3;
  it('a turni: tocca a chi siede dopo chi ha offerto, non a chi prende la carta', () => {
    const s = setupGame(['A', 'B', 'C'], rng, 0, { turnOrder: 'rotate' });
    if (!s.ok) throw new Error(s.error);
    const g = s.value.state;
    const card = g.hands.A![0]!;
    const o = offerCard(g, 'A', card.id, 'C', card.animal);
    if (!o.ok) throw new Error(o.error);
    const r = challenge(o.value, 'C', 'false'); // sbaglia: la tiene C
    if (!r.ok) throw new Error(r.error);
    expect(r.value.resolution.takerId).toBe('C');
    expect(r.value.state.activePlayerId).toBe('B');
  });
  it('veggente: con «non è vero» serve l’animale, e se è giusto si regala una carta', () => {
    const s = setupGame(['A', 'B', 'C'], rng, 0, { mode: 'seer' });
    if (!s.ok) throw new Error(s.error);
    const g = s.value.state;
    const card = g.hands.A![0]!;
    const lie = card.animal === 'rat' ? 'fly' : 'rat';
    const o = offerCard(g, 'A', card.id, 'B', lie);
    if (!o.ok) throw new Error(o.error);
    expect(challenge(o.value, 'B', 'false').ok).toBe(false);
    const r = challenge(o.value, 'B', 'false', card.animal);
    if (!r.ok) throw new Error(r.error);
    expect(r.value.resolution.bonus).toBe(true);
    expect(r.value.state.turnPhase).toBe('gift');
    const gift = g.hands.B![0]!;
    const gv = giftCard(r.value.state, 'B', gift.id);
    if (!gv.ok) throw new Error(gv.error);
    expect(gv.value.state.penalties.A!.map((c) => c.id)).toEqual([card.id, gift.id]);
    expect(gv.value.state.turnPhase).toBe('offer');
  });
  it('rubacarta: due furti a partita, solo nel proprio turno', () => {
    const s = setupGame(['A', 'B', 'C'], rng, 0, { mode: 'steal' });
    if (!s.ok) throw new Error(s.error);
    let g = s.value.state;
    expect(stealCard(g, 'B', 'C', rng).ok).toBe(false);
    for (let i = 0; i < 2; i++) {
      const r = stealCard(g, 'A', 'B', rng);
      if (!r.ok) throw new Error(r.error);
      g = r.value.state;
    }
    expect(g.hands.A!.length).toBe(g.hands.B!.length + 4);
    expect(stealCard(g, 'A', 'B', rng).ok).toBe(false);
  });
  it('mutaforma: trasforma una carta davanti, ma non per perdere', () => {
    const s = setupGame(['A', 'B', 'C'], rng, 0, { mode: 'shapeshift' });
    if (!s.ok) throw new Error(s.error);
    const g = s.value.state;
    g.penalties.A = [{ id: 900, animal: 'rat', variant: 1 }, { id: 901, animal: 'fly', variant: 1 }, { id: 902, animal: 'fly', variant: 2 }, { id: 903, animal: 'fly', variant: 3 }];
    expect(mutateCard(g, 'A', 900, 'fly').ok).toBe(false);
    const r = mutateCard(g, 'A', 900, 'spider');
    if (!r.ok) throw new Error(r.error);
    expect(r.value.state.penalties.A![0]!.animal).toBe('spider');
  });
  it('battle royale: chi perde esce e si continua finché ne resta uno', () => {
    const s = setupGame(['A', 'B', 'C'], rng, 0, { mode: 'royale' });
    if (!s.ok) throw new Error(s.error);
    const g = s.value.state;
    const card = g.hands.A![0]!;
    g.penalties.C = [0, 1, 2].map((k) => ({ id: 800 + k, animal: card.animal, variant: 1 }));
    const o = offerCard(g, 'A', card.id, 'C', card.animal);
    if (!o.ok) throw new Error(o.error);
    const r = challenge(o.value, 'C', 'false');
    if (!r.ok) throw new Error(r.error);
    expect(r.value.resolution.outId).toBe('C');
    expect(r.value.state.turnPhase).toBe('offer');
    expect(alive(r.value.state)).toEqual(['A', 'B']);
    expect(loseCountNow(r.value.state)).toBe(5);
  });
  it('battle royale: chi vince lo scontro pesca una carta, e le carte da parte non finiscono mai', () => {
    const s = setupGame(['A', 'B', 'C'], rng, 0, { mode: 'royale' });
    if (!s.ok) throw new Error(s.error);
    const g = s.value.state;
    g.removed = [];
    const card = g.hands.A![0]!;
    const before = g.hands.A!.length;
    const o = offerCard(g, 'A', card.id, 'B', card.animal);
    if (!o.ok) throw new Error(o.error);
    const r = challenge(o.value, 'B', 'false');
    if (!r.ok) throw new Error(r.error);
    // B sbaglia: la carta la tiene B, A vince lo scontro e pesca una carta nuova
    expect(r.value.resolution.drawerId).toBe('A');
    expect(r.value.state.hands.A!.length).toBe(before);
    const ids = Object.values(r.value.state.hands).flat().map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    // chi resta senza carte quando tocca a lui ne pesca una invece di perdere
    const t = r.value.state;
    const taker = t.activePlayerId;
    t.hands[taker] = [];
    const o2 = offerCard({ ...t, activePlayerId: 'A', hands: { ...t.hands, [taker]: [] } }, 'A', t.hands.A![0]!.id, taker, t.hands.A![0]!.animal);
    if (!o2.ok) throw new Error(o2.error);
    const r2 = challenge(o2.value, taker, 'false');
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.value.state.result).toBeNull();
    expect(r2.value.state.hands[r2.value.state.activePlayerId]!.length).toBeGreaterThan(0);
  });
  it('a carte normali chi vince lo scontro non pesca', () => {
    const s = setupGame(['A', 'B', 'C'], rng, 0);
    if (!s.ok) throw new Error(s.error);
    const card = s.value.state.hands.A![0]!;
    const o = offerCard(s.value.state, 'A', card.id, 'B', card.animal);
    if (!o.ok) throw new Error(o.error);
    const r = challenge(o.value, 'B', 'false');
    if (!r.ok) throw new Error(r.error);
    expect(r.value.resolution.drawerId).toBeNull();
    expect(r.value.state.hands.A!.length).toBe(s.value.state.hands.A!.length - 1);
  });
});

describe('tempo scaduto', () => {
  it('una carta della mano va davanti e tocca a chi siede dopo, anche a turni normali', () => {
    const s = setupGame(['A', 'B', 'C'], () => 0.3, 0);
    if (!s.ok) throw new Error(s.error);
    const r = timeoutTurn(s.value.state, () => 0.1);
    if (!r.ok) throw new Error(r.error);
    expect(r.value.state.penalties.A!.length).toBe(1);
    expect(r.value.state.hands.A!.length).toBe(s.value.state.hands.A!.length - 1);
    expect(r.value.state.activePlayerId).toBe('B');
  });
  it('se doveva rispondere si prende la carta in viaggio', () => {
    const s = setupGame(['A', 'B', 'C'], () => 0.3, 0);
    if (!s.ok) throw new Error(s.error);
    const card = s.value.state.hands.A![0]!;
    const o = offerCard(s.value.state, 'A', card.id, 'B', card.animal);
    if (!o.ok) throw new Error(o.error);
    const r = timeoutTurn(o.value, () => 0.1);
    if (!r.ok) throw new Error(r.error);
    expect(r.value.state.penalties.B!.map((c) => c.id)).toEqual([card.id]);
    expect(r.value.state.activePlayerId).toBe('C');
    expect(r.value.state.transit).toBeNull();
  });
});
