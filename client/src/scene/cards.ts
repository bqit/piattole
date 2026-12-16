/**
 * Dalla vista del server alle carte da disegnare sul tavolo piatto, in pixel dello schermo.
 * Le carte degli avversari non stanno sul tavolo: sono i mazzetti HTML nella fascia in alto.
 * Sul canvas volano solo le carte che si muovono (distribuzione, offerta, rivelazione) e la mia mano.
 */
import { useMemo } from 'react';
import type { ClientView } from '@piattole/shared';
import { cardKey } from '../assets.ts';
import { canPickCard, sortHand, useGame, type DealAnim } from '../store.ts';
import { DEAL_FLIGHT, OFFER_FLIGHT, asideStart, dealStart } from '../timing.ts';
import { CARD_RATIO, handPoses, opponentSlots, slotDeckPoint, type Board } from './board.ts';

export interface Pose2 {
  x: number;
  y: number;
  rot: number;
  /** Larghezza della carta in pixel. */
  w: number;
}

export interface Spawn2 {
  /** Da dove parte: una posa, o la chiave di un'altra carta (si parte da dove è disegnata ora). */
  from?: Pose2;
  fromKey?: string;
  /** performance.now() in cui parte il volo; prima la carta è nascosta. */
  at?: number;
  /** Durata indicativa del volo in secondi (regola la molla). */
  duration: number;
}

export interface CardVisual {
  key: string;
  /** Chiave della texture del fronte; null = la carta è coperta per me. */
  face: string | null;
  pose: Pose2;
  /** Sollevamento verso l'alto in pixel (carta scelta o sotto il mouse). */
  lift?: number;
  /** La carta è girata col fronte in vista. */
  faceUp: boolean;
  z: number;
  spawn?: Spawn2;
  /** Sparisce quando arriva (le carte che vanno nei mazzetti degli avversari). */
  vanish?: boolean;
  /** Carta della mia mano: ondeggia e risponde al mouse. */
  hand?: { cardId: number; index: number; interactive: boolean };
}

export const transitKey = (serial: number) => `t-${serial}`;

/** La posizione della carta in gioco al centro: un poco spostata verso chi deve rispondere. */
export function transitPose(board: Board, view: ClientView, toId: string): Pose2 {
  const others = view.players.filter((p) => p.id !== view.meId);
  const slots = opponentSlots(board, others.length);
  const i = others.findIndex((p) => p.id === toId);
  const c = board.center;
  if (i < 0) return { x: c.x, y: c.y + 14, rot: 0, w: board.centerCardW };
  const s = slots[i]!;
  const sx = s.x + s.w / 2;
  return { x: Math.round(c.x + (sx - c.x) * 0.18), y: c.y - 6, rot: (sx - c.x) / board.play.w * 0.12, w: board.centerCardW };
}

export function deckPose(board: Board): Pose2 {
  return { x: board.deck.x, y: board.deck.y, rot: 0, w: board.deck.cardW };
}

/** Dove sta il mazzetto di un giocatore (per me: la mia mano). */
export function playerAnchor(board: Board, view: ClientView, id: string): Pose2 {
  if (id === view.meId) return { x: (board.hand.x0 + board.hand.x1) / 2, y: board.hand.y, rot: 0, w: board.hand.cardW };
  const others = view.players.filter((p) => p.id !== view.meId);
  const i = others.findIndex((p) => p.id === id);
  const slot = opponentSlots(board, others.length)[Math.max(0, i)]!;
  const p = slotDeckPoint(slot);
  return { x: p.x, y: p.y, rot: 0, w: 44 };
}

export function build(view: ClientView, board: Board, deal: DealAnim | null, hovered: number | null, selected: number | null): CardVisual[] {
  const game = view.game;
  const out: CardVisual[] = [];
  if (!game) return out;
  const me = view.meId;
  const deck = deckPose(board);

  // Distribuzione: per ogni giocatore, gli indici globali delle sue carte nell'ordine di uscita.
  const dealIdx = new Map<string, number[]>();
  deal?.order.forEach((pid, k) => {
    const arr = dealIdx.get(pid) ?? [];
    arr.push(k);
    dealIdx.set(pid, arr);
  });
  const dealSpawn = (pid: string, j: number): Spawn2 | undefined => {
    const k = dealIdx.get(pid)?.[j];
    if (!deal || k === undefined) return undefined;
    return { from: deck, at: deal.startAt + dealStart(deal.removedCount, k) * deal.ts * 1000, duration: DEAL_FLIGHT * deal.ts };
  };

  // Carte messe da parte: un mucchietto coperto accanto al mazzo.
  for (let i = 0; i < (game.mode === 'royale' ? 0 : game.removedCount); i++) {
    out.push({
      key: `aside-${i}`,
      face: null,
      faceUp: false,
      z: 10 + i,
      pose: { x: board.aside.x + ((i * 7) % 5) - 2, y: board.aside.y - i * 1.5, rot: (((i * 13) % 7) - 3) * 0.02, w: board.deck.cardW },
      spawn: deal ? { from: deck, at: deal.startAt + asideStart(i) * deal.ts * 1000, duration: 0.4 * deal.ts } : undefined,
    });
  }

  // Durante la distribuzione volano anche le carte degli avversari, che spariscono nei loro mazzetti.
  if (deal) {
    for (const p of view.players) {
      if (p.id === me) continue;
      const anchor = playerAnchor(board, view, p.id);
      const n = dealIdx.get(p.id)?.length ?? 0;
      for (let j = 0; j < n; j++) {
        out.push({ key: `deal-${p.id}-${j}`, face: null, faceUp: false, z: 200 + j, pose: { ...anchor, w: board.deck.cardW * 0.55 }, spawn: dealSpawn(p.id, j), vanish: true });
      }
    }
  }

  // Battle royale: il mazzo infinito al posto del mazzo, da cui pesca chi vince lo scontro.
  const draw = useGame.getState().draw;
  if (game.mode === 'royale') {
    if (draw && draw.playerId !== me) {
      out.push({
        key: `draw-${draw.at}`,
        face: null,
        faceUp: false,
        z: 1150,
        pose: { ...playerAnchor(board, view, draw.playerId), w: board.deck.cardW * 0.55 },
        spawn: { from: deck, at: draw.at, duration: 0.6 },
        vanish: true,
      });
    }
  }

  // Sono uscito: la mia ultima mano resta sul tavolo, ferma, finché non scelgo di guardare.
  const st = useGame.getState();
  if (st.outScreen === 'shown' || (st.ghostHand.length && st.outScreen === null && view.phase === 'playing')) {
    const gh = st.ghostHand;
    const gp = handPoses(board, gh.length, -1, -1);
    gh.forEach((c, i) => {
      const hp = gp[i]!;
      out.push({ key: `c${c.id}`, face: cardKey(c), faceUp: true, z: 400 + i, pose: { x: hp.x, y: hp.y, rot: hp.rot, w: board.hand.cardW }, lift: hp.lift });
    });
  }

  const steal = useGame.getState().steal;
  // La mia mano.
  // la carta pescata non è ancora in mano finché non parte dal mazzo: niente buco anticipato
  const waiting = draw && draw.playerId === me && !draw.landed ? draw.cardId : undefined;
  const myHand = waiting === undefined ? view.myHand : view.myHand.filter((c) => c.id !== waiting);
  const arrival = new Map(myHand.map((c, j) => [c.id, j]));
  const hand = deal ? myHand.slice() : sortHand(myHand);
  const hIdx = hovered === null ? -1 : hand.findIndex((c) => c.id === hovered);
  const sIdx = selected === null ? -1 : hand.findIndex((c) => c.id === selected);
  const poses = handPoses(board, hand.length, sIdx, hIdx);
  const canPick = canPickCard(view) && !deal;
  hand.forEach((c, i) => {
    const hp = poses[i]!;
    out.push({
      key: `c${c.id}`,
      face: cardKey(c),
      faceUp: true,
      // la carta in hover o scelta sta sopra tutte le altre (e un poco più avanti)
      z: c.id === hovered || c.id === selected ? 1000 + (c.id === selected ? 1 : 0) : 400 + i,
      pose: { x: hp.x, y: hp.y, rot: hp.rot, w: board.hand.cardW },
      lift: hp.lift,
      spawn:
        steal?.gained?.cardId === c.id
          ? { from: { ...playerAnchor(board, view, steal.gained.fromId), w: board.deck.cardW * 0.55, rot: -0.6 }, duration: 0.8 }
          : draw?.cardId === c.id && draw.playerId === me
            ? { from: deck, duration: 0.65 }
            : dealSpawn(me, arrival.get(c.id) ?? 0),
      hand: { cardId: c.id, index: i, interactive: canPick },
    });
  });

  // Furto: la carta rubata arriva coperta dal mazzetto dell'avversario e si gira in mano;
  // quella che mi rubano si gira e vola via fino al ladro.
  if (steal?.lost) {
    const c = steal.lost.card;
    out.push({
      key: `stolen-${c.id}`,
      face: cardKey(c),
      faceUp: false,
      z: 1200,
      pose: { ...playerAnchor(board, view, steal.lost.toId), w: board.deck.cardW * 0.55 },
      spawn: { fromKey: `c${c.id}`, duration: 0.75 },
      vanish: true,
    });
  }

  // La carta in gioco al centro. Il fronte lo vede solo chi l'ha guardata.
  const t = game.transit;
  const reveal = useGame.getState().reveal;
  if (t && !(reveal && reveal.serial === t.serial)) {
    const firstHop = t.fromId === t.originalOffererId;
    const ts = useGame.getState().move?.ts ?? 1;
    const peekingMe = t.toId === me && t.peeked && !!t.card;
    const spawn: Spawn2 =
      firstHop && t.originalOffererId === me && t.card
        ? { fromKey: `c${t.card.id}`, duration: OFFER_FLIGHT * ts }
        : firstHop
          ? { from: playerAnchor(board, view, t.originalOffererId), duration: OFFER_FLIGHT * ts }
          : { fromKey: transitKey(t.serial), duration: OFFER_FLIGHT * ts };
    out.push({
      key: transitKey(t.serial),
      face: t.card ? cardKey(t.card) : null,
      faceUp: peekingMe,
      z: 700,
      pose: transitPose(board, view, t.toId),
      spawn,
    });
  }
  return out;
}

export function useCards(): CardVisual[] {
  const view = useGame((s) => s.view);
  const board = useGame((s) => s.board);
  const deal = useGame((s) => s.deal);
  const reveal = useGame((s) => s.reveal);
  const hovered = useGame((s) => s.hoveredCardId);
  const steal = useGame((s) => s.steal);
  const selected = useGame((s) => s.selectedCardId);
  const sort = useGame((s) => s.handSort);
  const draw = useGame((s) => s.draw);
  const outScreen = useGame((s) => s.outScreen);
  const ghost = useGame((s) => s.ghostHand);
  return useMemo(
    () => (view ? build(view, board, deal, hovered, selected) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, board, deal, reveal, hovered, selected, sort, steal, draw, outScreen, ghost],
  );
}

export const cardHeight = (w: number) => w * CARD_RATIO;
