/**
 * Il tavolo "piatto": tutte le posizioni in pixel dello schermo (origine in alto a sinistra).
 *
 * La stessa funzione serve al canvas (dove volano le carte) e all'interfaccia HTML (sidebar,
 * fila degli avversari, barra azioni): così una carta che vola da un avversario parte esattamente
 * dal suo mazzetto. Le posizioni cambiano solo quando cambia la finestra, mai col mouse.
 */

/** Proporzione delle carte (alte 88, larghe 63). */
export const CARD_RATIO = 88 / 63;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Board {
  w: number;
  h: number;
  /** La sidebar è stretta (sotto i 1200px): la chat diventa un pulsante. */
  compact: boolean;
  sidebar: Rect;
  /** L'area di gioco a destra della sidebar. */
  play: Rect;
  /** La fascia degli avversari in alto. */
  strip: Rect;
  /** Il centro: qui compare la carta in gioco. */
  center: { x: number; y: number };
  centerCardW: number;
  /** La mia mano. */
  hand: { x0: number; x1: number; y: number; cardW: number; cardH: number };
  /** La barra a scelta (destinatario e animale), sopra la mano. */
  choice: Rect;
  /** La barra azioni fissa, sotto la mano. */
  actions: Rect;
  /** Il mazzo, a metà altezza sul lato destro. */
  deck: { x: number; y: number; cardW: number };
  /** Il mucchietto delle carte messe da parte, accanto al mazzo. */
  aside: { x: number; y: number };
}

const round = Math.round;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const ACTIONS_H = 64;
export const CHOICE_H = 100;
const MARGIN = 16;

export function computeBoard(w: number, h: number): Board {
  const compact = w < 1200;
  const sideW = compact ? 232 : round(clamp(w * 0.21, 292, 380));
  const sidebar = { x: 0, y: 0, w: sideW, h };
  const play = { x: sideW, y: 0, w: w - sideW, h };

  const stripH = round(clamp(h * 0.17, 116, 168));
  const strip = { x: play.x + MARGIN, y: MARGIN / 2, w: play.w - 2 * MARGIN, h: stripH };

  // dal basso: barra azioni, numero di carte, mano
  const actions = { x: 0, y: h - MARGIN - ACTIONS_H, w: 0, h: ACTIONS_H };
  const cardH = round(clamp(h * 0.2, 128, 212));
  const cardW = round(cardH / CARD_RATIO);
  const deckCardW = round(cardW * 0.8);

  // la mano occupa tutta l'area di gioco, centrata come la fascia degli avversari
  const handY = actions.y - 30 - round(cardH / 2);
  const handX0 = play.x + MARGIN + round(cardW / 2);
  const handX1 = play.x + play.w - MARGIN - round(cardW / 2);
  const midX = round(play.x + play.w / 2);

  // barra azioni centrata sotto la mano
  const actW = Math.min(560, handX1 - handX0 + cardW);
  actions.w = actW;
  actions.x = round(midX - actW / 2);

  // barra a scelta: sopra la mano, sopra lo spazio della carta sollevata
  const choiceW = Math.min(720, play.w - 2 * MARGIN);
  const choiceY = handY - round(cardH / 2) - round(cardH * 0.22) - 12 - CHOICE_H;
  const choice = { x: round(midX - choiceW / 2), y: choiceY, w: choiceW, h: CHOICE_H };
  if (choice.x < play.x + MARGIN) choice.x = play.x + MARGIN;

  // il centro sta tra la fascia degli avversari e la barra a scelta, sull'asse dell'area di gioco
  const top = strip.y + stripH + 12;
  const bottom = choiceY - 12;
  const centerCardW = round(clamp(((bottom - top) * 0.78) / CARD_RATIO, 80, cardW * 1.15));
  const center = { x: midX, y: round((top + bottom) / 2 + 10) };

  // mazzo a metà altezza sul lato destro; le carte messe da parte subito alla sua sinistra
  const deck = { x: play.x + play.w - MARGIN - round(deckCardW / 2) - 12, y: center.y - 10, cardW: deckCardW };
  const aside = { x: deck.x - deckCardW - 28, y: deck.y };

  return {
    w,
    h,
    compact,
    sidebar,
    play,
    strip,
    center,
    centerCardW,
    hand: { x0: handX0, x1: handX1, y: handY, cardW, cardH },
    choice,
    actions,
    deck,
    aside,
  };
}

/** I posti degli avversari nella fascia in alto, da sinistra a destra. */
export function opponentSlots(board: Board, n: number): Rect[] {
  if (n <= 0) return [];
  const gap = 12;
  const w = Math.min(210, Math.floor((board.strip.w - gap * (n - 1)) / n));
  const total = n * w + (n - 1) * gap;
  const x0 = board.strip.x + Math.floor((board.strip.w - total) / 2);
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (w + gap), y: board.strip.y, w, h: board.strip.h }));
}

/** Il punto del mazzetto di un avversario (dove arrivano e da dove partono le sue carte). */
export function slotDeckPoint(slot: Rect): { x: number; y: number } {
  return { x: slot.x + 34, y: slot.y + Math.round(slot.h / 2) };
}

export interface HandPose {
  x: number;
  y: number;
  rot: number;
  lift: number;
}

/**
 * La mano in fila leggermente curva. Le carte si sovrappongono quanto serve per stare nello spazio;
 * l'angolo in alto a sinistra con l'icona dell'animale resta sempre visibile.
 */
export function handPoses(board: Board, n: number, selected: number, hovered: number): HandPose[] {
  if (n === 0) return [];
  const { x0, x1, y, cardW, cardH } = board.hand;
  // il varco si apre attorno alla carta sotto il mouse, o resta aperto su quella scelta
  const focus = hovered >= 0 ? hovered : selected;
  const avail = x1 - x0;
  const step = n > 1 ? Math.min(cardW * 1.04, avail / (n - 1)) : 0;
  const width = step * (n - 1);
  const start = (x0 + x1) / 2 - width / 2;
  const out: HandPose[] = [];
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
    const spread = Math.min(1, width / (cardW * 6));
    let x = start + i * step;
    // all'hover le vicine si scostano un poco, così la carta si legge tutta
    if (focus >= 0 && focus !== i && step < cardW * 0.9) {
      const d = i - focus;
      const push = (cardW * 0.9 - step) * Math.exp(-(Math.abs(d) - 1) * 0.7);
      x += Math.sign(d) * Math.max(0, push) * 0.6;
      x = Math.min(x1, Math.max(x0, x)); // il varco non spinge le carte fuori dai bordi
    }
    const curve = t * t * 14 * spread;
    const lift = i === selected ? cardH * 0.22 : i === hovered ? cardH * 0.15 : 0;
    out.push({ x, y: y + curve, rot: -t * 0.09 * spread, lift });
  }
  return out;
}
