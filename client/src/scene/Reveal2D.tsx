/**
 * La rivelazione al centro: la carta arriva, vibra per la suspense, si gira sull'asse X,
 * resta un attimo in vista e poi vola nelle penalità di chi la prende (un avversario in alto
 * o la mia sidebar), dove sparisce mentre il contatore fa "pop".
 */
import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BACK_KEY } from '../assets.ts';
import { cardKey } from '../assets.ts';
import { reduced } from '../settings.ts';
import { useGame, type RevealAnim } from '../store.ts';
import { REVEAL_CENTER, REVEAL_FLIP, REVEAL_FLY, REVEAL_SUSPENSE, RIFFLE, TO_PENALTY } from '../timing.ts';
import { CARD_RATIO } from './board.ts';
import { sfx } from '../audio/sfx.ts';
import { ANIMAL_COLORS, type Animal } from '@piattole/shared';
import { iconUrl } from '../assets.ts';
import { LAYER, faceMaterial, plate, plateMat, poseRegistry, shadowMat } from './Card2D.tsx';
import { playerAnchor, transitKey, type Pose2 } from './cards.ts';

const plane = new THREE.PlaneGeometry(1, 1);

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Dove finisce la carta: la casella dell'animale nella mia sidebar, o il mazzetto dell'avversario. */
function targetFor(r: RevealAnim): Pose2 {
  const s = useGame.getState();
  const view = s.view!;
  if (r.takerId === view.meId) {
    const el = document.querySelector<HTMLElement>(`[data-pen="${r.card.animal}"]`);
    if (el) {
      const b = el.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2, rot: 0, w: 30 };
    }
  }
  const a = playerAnchor(s.board, view, r.takerId);
  return { ...a, w: 36 };
}

export function Reveal2D({ r }: { r: RevealAnim }) {
  const g = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const { size } = useThree();
  const start = useRef<Pose2 | null>(null);
  const end = useRef<Pose2 | null>(null);
  if (!start.current) {
    const b = useGame.getState().board;
    start.current = poseRegistry.get(transitKey(r.serial)) ?? { x: b.center.x, y: b.center.y, rot: 0, w: b.centerCardW };
  }

  useFrame(() => {
    const grp = g.current;
    if (!grp) return;
    const b = useGame.getState().board;
    const t = (performance.now() - r.startAt) / 1000 / r.ts;
    const big: Pose2 = { x: b.center.x, y: b.center.y, rot: 0, w: Math.round(b.centerCardW * 1.15) };
    const s0 = start.current!;
    let pose: Pose2;
    let flip = 0;
    let alpha = 1;
    if (t < REVEAL_FLY) {
      const k = ease(t / REVEAL_FLY);
      pose = { x: lerp(s0.x, big.x, k), y: lerp(s0.y, big.y, k), rot: lerp(s0.rot, 0, k), w: lerp(s0.w, big.w, k) };
    } else if (t < REVEAL_CENTER) {
      pose = { ...big };
      // suspense: vibra sempre più forte, poi si gira
      const sus = (t - REVEAL_FLY) / REVEAL_SUSPENSE;
      if (sus < 1 && !reduced()) {
        const amp = 1.5 + sus * 4;
        pose.x += Math.sin(t * 90) * amp;
        pose.rot = Math.sin(t * 70) * 0.02 * sus;
      }
      const ft = (t - REVEAL_FLY - REVEAL_SUSPENSE) / REVEAL_FLIP;
      flip = ft <= 0 ? 0 : Math.min(1, ease(ft));
      // pop di scala quando si gira
      if (ft > 0 && ft < 1.6) pose.w *= 1 + Math.sin(Math.min(1, ft / 1.6) * Math.PI) * 0.08;
    } else {
      if (!end.current) end.current = targetFor(r);
      const k = ease((t - REVEAL_CENTER) / TO_PENALTY);
      const e = end.current;
      pose = { x: lerp(big.x, e.x, k), y: lerp(big.y, e.y, k) - Math.sin(k * Math.PI) * 60, rot: lerp(0, 0.3, k), w: lerp(big.w, e.w, k) };
      flip = 1;
      alpha = k > 0.92 ? 0 : 1;
    }
    grp.visible = alpha > 0;
    grp.position.set(Math.round(pose.x) - size.width / 2, size.height / 2 - Math.round(pose.y), 900);
    grp.rotation.z = -pose.rot;
    grp.scale.setScalar(pose.w);
    if (inner.current) inner.current.rotation.x = Math.PI * (1 - flip);
  });

  // sopra tutto il resto, anche mentre si gira (niente depth test: vedi Card2D)
  return (
    <group ref={g} renderOrder={5000}>
      <mesh geometry={plate} material={shadowMat} scale={[1.05, 1.035, 1]} position={[0.07, -0.09, -0.01]} renderOrder={LAYER.shadow} />
      <group ref={inner} renderOrder={5000}>
        <mesh geometry={plate} material={plateMat} scale={[1.05, 1.035, 1]} renderOrder={LAYER.plate} />
        <mesh geometry={plane} material={faceMaterial(cardKey(r.card))} scale={[1, CARD_RATIO, 1]} position={[0, 0, 0.002]} renderOrder={LAYER.face} />
        <mesh geometry={plane} material={faceMaterial(BACK_KEY)} scale={[1, CARD_RATIO, 1]} position={[0, 0, -0.002]} rotation={[Math.PI, 0, 0]} renderOrder={LAYER.back} />
      </group>
    </group>
  );
}

/* ---------- scoppio quando la carta si gira ---------- */
const BURST_N = 28;
const dot = new THREE.PlaneGeometry(1, 1);
const iconTex = new Map<Animal, THREE.Texture>();
function iconTexture(a: Animal): THREE.Texture {
  let t = iconTex.get(a);
  if (!t) {
    t = new THREE.TextureLoader().load(iconUrl(a));
    t.colorSpace = THREE.SRGBColorSpace;
    iconTex.set(a, t);
  }
  return t;
}
/** Direzioni e velocità fisse per carta: niente Math.random a ogni frame. */
function seeds(serial: number) {
  let x = (serial * 9301 + 49297) % 233280;
  const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: BURST_N }, (_, i) => ({
    a: (i / BURST_N) * Math.PI * 2 + rnd() * 0.4,
    v: 0.55 + rnd() * 0.75,
    s: 0.05 + rnd() * 0.06,
    spin: (rnd() - 0.5) * 8,
    light: rnd() < 0.35,
  }));
}

/** Coriandoli del colore dell'animale + l'icona che salta fuori sopra la carta, al momento del giro. */
function RevealBurst({ r }: { r: RevealAnim }) {
  const g = useRef<THREE.Group>(null);
  const icon = useRef<THREE.Mesh>(null);
  const { size } = useThree();
  const sd = useRef(seeds(r.serial)).current;
  const color = ANIMAL_COLORS[r.card.animal];
  const mats = useRef([new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false }), new THREE.MeshBasicMaterial({ color: '#fff6dc', transparent: true, depthTest: false, depthWrite: false })]).current;
  const iconMat = useRef(new THREE.MeshBasicMaterial({ map: iconTexture(r.card.animal), transparent: true, depthTest: false, depthWrite: false })).current;
  useFrame(() => {
    const grp = g.current;
    if (!grp) return;
    const b = useGame.getState().board;
    const t = (performance.now() - r.startAt) / 1000 / r.ts;
    const t0 = REVEAL_FLY + REVEAL_SUSPENSE + REVEAL_FLIP * 0.5;
    const k = (t - t0) / 0.9; // vita delle particelle
    const ki = (t - t0) / (REVEAL_CENTER - t0); // vita dell'icona
    grp.visible = k > 0 && ki < 1;
    if (!grp.visible) return;
    const w = Math.round(b.centerCardW * 1.15);
    grp.position.set(b.center.x - size.width / 2, size.height / 2 - b.center.y, 950);
    const calm = reduced() ? 0.4 : 1;
    grp.children.forEach((c, i) => {
      if (c === icon.current) return;
      const p = sd[i]!;
      const e = 1 - Math.pow(1 - Math.min(1, k), 2.2);
      const dist = w * (0.55 + p.v * 0.9 * calm) * e;
      c.visible = k < 1;
      c.position.set(Math.cos(p.a) * dist, Math.sin(p.a) * dist * 1.15 - k * k * w * 0.25, 0);
      c.rotation.z = p.spin * k;
      c.scale.setScalar(w * p.s * (1 - k * 0.6));
    });
    mats.forEach((m) => (m.opacity = Math.max(0, 1 - k)));
    if (icon.current) {
      // pop elastico, poi resta e sfuma prima che la carta voli via
      const pop = ki < 0.25 ? Math.sin((ki / 0.25) * Math.PI * 0.75) / Math.sin(Math.PI * 0.75) : 1;
      const sc = w * 0.46 * Math.max(0, pop) * (reduced() ? 1 : 1 + Math.sin(ki * 20) * 0.03 * (1 - ki));
      icon.current.scale.set(sc, sc, 1);
      icon.current.position.set(0, (b.centerCardW * 1.15 * CARD_RATIO) / 2 + sc * 0.35, 1);
      iconMat.opacity = ki > 0.8 ? (1 - ki) / 0.2 : 1;
    }
  });
  return (
    <group ref={g} renderOrder={6000}>
      {sd.map((p, i) => (
        <mesh key={i} geometry={dot} material={p.light ? mats[1] : mats[0]} renderOrder={1} />
      ))}
      <mesh ref={icon} geometry={dot} material={iconMat} renderOrder={2} />
    </group>
  );
}

/** La rivelazione in corso, se c'è. */
export function Reveal() {
  const r = useGame((s) => s.reveal);
  if (!r) return null;
  return (
    <>
      <Reveal2D key={r.serial} r={r} />
      <RevealBurst key={`b${r.serial}`} r={r} />
    </>
  );
}

/** Quante carte disegna il mazzo. */
const DECK_LAYERS = 14;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOut = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

/*
 * Lo shuffle, in frazioni di RIFFLE (≈1,5 s a velocità normale):
 *   0.00–0.18  il mazzo si divide in due metà che si aprono a ventaglio;
 *   0.18–0.62  riffle: le carte cadono alternate, una per metà, sul mucchio al centro;
 *   0.62–0.86  bridge: il mucchio si inarca verso l'alto e ricade;
 *   0.86–1.00  scatto finale: il mazzo si squadra con un piccolo "pop".
 * La distribuzione parte solo dopo (dealStart in timing.ts comincia da RIFFLE).
 */
const SPLIT = 0.18;
const RIFFLE_END = 0.62;
const BRIDGE_END = 0.86;

interface DeckPose {
  x: number;
  y: number;
  rot: number;
  /** Ordine di disegno della carta (più alto = sopra). */
  order: number;
}

/** Posa (in unità di larghezza carta, y verso l'alto) della carta i durante lo shuffle a frazione p. */
export function shufflePose(i: number, p: number): DeckPose {
  const n = DECK_LAYERS;
  const half = i % 2; // 0 = metà sinistra, 1 = metà destra
  const k = Math.floor(i / 2); // posizione dentro la sua metà
  const rest = { x: i * 0.006, y: i * 0.017, rot: 0, order: i };
  if (p <= 0 || p >= 1) return rest;
  const side = half ? 1 : -1;
  // posizione dentro la metà aperta
  const open = { x: side * 0.62 + k * 0.006 * side, y: k * 0.02, rot: -side * 0.16, order: k };
  if (p < SPLIT) {
    const t = easeOut(p / SPLIT);
    return { x: rest.x + (open.x - rest.x) * t, y: rest.y + (open.y - rest.y) * t + Math.sin(t * Math.PI) * 0.08, rot: open.rot * t, order: i };
  }
  if (p < RIFFLE_END) {
    // le carte cadono dal basso di ogni metà verso l'alto, alternate: sinistra, destra, sinistra…
    const drop = (k * 2 + half) / n; // istante relativo di caduta
    const t = (p - SPLIT) / (RIFFLE_END - SPLIT);
    const fall = clamp01((t - drop * 0.9) / 0.12);
    const e = easeOut(fall);
    // mentre aspetta, la carta si piega un poco verso il centro (le metà "sfogliano")
    const bend = fall === 0 ? Math.min(1, t * 3) * 0.05 : 0;
    return {
      x: open.x + (rest.x - open.x) * e,
      y: open.y + (rest.y - open.y) * e + Math.sin(e * Math.PI) * 0.05,
      rot: open.rot * (1 - e) - side * bend,
      order: fall > 0 ? 100 + i : k,
    };
  }
  if (p < BRIDGE_END) {
    // bridge: le due metà si inarcano (centro in alto) e ricadono a cascata
    const t = (p - RIFFLE_END) / (BRIDGE_END - RIFFLE_END);
    const arch = Math.sin(easeInOut(t) * Math.PI);
    const pos = i / (n - 1) - 0.5;
    return { x: rest.x + side * 0.18 * arch, y: rest.y + arch * (0.22 - pos * pos * 0.5), rot: -side * 0.22 * arch, order: i };
  }
  // scatto: si squadra con un colpo secco
  const t = (p - BRIDGE_END) / (1 - BRIDGE_END);
  const jolt = Math.sin(clamp01(t) * Math.PI) * 0.03;
  return { x: rest.x, y: rest.y - jolt, rot: 0, order: i };
}

/** Il mazzo in basso a destra: si mescola davvero a inizio partita, poi si consuma durante la distribuzione. */
export function Deck() {
  const view = useGame((s) => s.view);
  const deal = useGame((s) => s.deal);
  const board = useGame((s) => s.board);
  const { size } = useThree();
  const g = useRef<THREE.Group>(null);
  /** Lo shuffle di quale distribuzione ha già suonato (startAt). */
  const played = useRef(0);
  const total = deal ? deal.order.length + deal.removedCount : 0;
  useFrame(() => {
    const grp = g.current;
    if (!grp) return;
    const w = board.deck.cardW;
    let left = total || 52;
    let p = 1;
    let pop = 1;
    if (deal) {
      const t = (performance.now() - deal.startAt) / 1000 / deal.ts;
      p = clamp01(t / RIFFLE);
      // il suono parte dall'animazione stessa, nel frame in cui lo shuffle comincia davvero
      if (t >= 0 && t < RIFFLE && played.current !== deal.startAt) {
        played.current = deal.startAt;
        sfx('shuffle');
      }
      if (p >= BRIDGE_END && p < 1) pop = 1 + Math.sin(((p - BRIDGE_END) / (1 - BRIDGE_END)) * Math.PI) * 0.06;
      // dopo lo shuffle il mazzo si svuota mentre partono le carte
      const dealing = Math.max(0, t - RIFFLE);
      left = Math.max(0, Math.round(total * (1 - dealing / Math.max(0.1, total * 0.075 + 0.2))));
    } else if (view?.game) left = 0;
    // Battle Royale: le carte sono infinite, il mazzo resta pieno per tutta la partita
    const endless = view?.game?.mode === 'royale';
    const layers = endless ? DECK_LAYERS : deal ? Math.min(DECK_LAYERS, Math.ceil(left / 4)) : 0;
    grp.visible = layers > 0;
    grp.scale.setScalar(pop);
    grp.children.forEach((c, i) => {
      c.visible = i < layers || (p < 1 && i < DECK_LAYERS);
      const ps = shufflePose(i, p);
      c.position.set(ps.x * w, ps.y * w, 0);
      c.rotation.z = ps.rot;
      c.renderOrder = ps.order;
      if (c.children[0]) c.children[0].renderOrder = ps.order;
    });
  });
  if (!view?.game) return null;
  const w = board.deck.cardW;
  return (
    <group ref={g} position={[board.deck.x - size.width / 2, size.height / 2 - board.deck.y, 5]} renderOrder={5}>
      {Array.from({ length: DECK_LAYERS }, (_, i) => (
        <group key={i} renderOrder={i}>
          <group scale={w} renderOrder={i}>
            {/* un'ombra per metà mazzo: 14 ombre sovrapposte farebbero una macchia nera */}
            {/* una sola ombra, sotto la carta più in basso: più ombre sovrapposte facevano un alone nero */}
            {i === 0 && <mesh geometry={plate} material={shadowMat} scale={[1.05, 1.035, 1]} position={[0.05, -0.06, 0]} renderOrder={LAYER.shadow} />}
            <mesh geometry={plate} material={plateMat} scale={[1.05, 1.035, 1]} renderOrder={LAYER.plate} />
            <mesh geometry={plane} material={faceMaterial(BACK_KEY)} scale={[1, CARD_RATIO, 1]} position={[0, 0, 0.002]} renderOrder={LAYER.face} />
          </group>
        </group>
      ))}
    </group>
  );
}
