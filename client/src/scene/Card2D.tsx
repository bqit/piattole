/**
 * Una carta sul tavolo piatto: un piano con fronte, dorso, bordino chiaro e ombra netta sotto.
 * Si muove con molle (scatto e piccolo rimbalzo), ondeggia in mano, si inclina verso il mouse.
 * Coordinate: pixel dello schermo convertiti in mondo con la camera ortografica (1 unità = 1 px).
 */
import { memo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { BACK_KEY, textureListeners, textures } from '../assets.ts';
import { sfx } from '../audio/sfx.ts';
import { reduced } from '../settings.ts';
import { useGame } from '../store.ts';
import { CARD_RATIO } from './board.ts';
import type { CardVisual, Pose2 } from './cards.ts';

/** Ultima posa disegnata di ogni carta: da qui parte una carta che cambia chiave (offerta, passaggio). */
export const poseRegistry = new Map<string, Pose2>();

const plane = new THREE.PlaneGeometry(1, 1);

function roundedPlate(): THREE.ShapeGeometry {
  const w = 1;
  const h = CARD_RATIO;
  const r = 0.07;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return new THREE.ShapeGeometry(s, 6);
}
/** Sagoma della carta con gli angoli stondati: bordino, ombra e mazzo la usano tutti. */
export const plate = roundedPlate();
/*
 * Niente depth test tra le carte: con l'inclinazione in hover un piano largo 80 px si sposta in
 * profondità di ±25 px, molto più dello z che separa due carte vicine, e mezza carta finiva dietro
 * la vicina. Ora tutte le parti delle carte sono "trasparenti" (stessa lista di disegno) e senza
 * depth test: l'ordine lo decide solo renderOrder del gruppo (la posizione nella mano, e la carta
 * in hover o scelta sopra tutte), poi renderOrder delle parti (ombra, bordino, dorso, fronte).
 */
export const LAYER = { shadow: 0, plate: 1, back: 2, face: 3 } as const;
/** Bordino chiaro: tiene leggibile la carta sopra lo sfondo che si muove. */
export const plateMat = new THREE.MeshBasicMaterial({ color: '#f3ead8', side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false });
/** Ombra netta e leggera, spostata in basso a destra (più chiara: sotto la mano faceva una macchia). */
export const shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.38, depthTest: false, depthWrite: false });

const matCache = new Map<string, THREE.MeshBasicMaterial>();
// un materiale nato prima della sua texture la riceve appena è caricata (es. il dorso del mazzo che si mescola)
textureListeners.add((key, tex) => {
  const m = matCache.get(key);
  if (m && m.map !== tex) {
    m.map = tex;
    m.needsUpdate = true;
  }
});

export function faceMaterial(key: string): THREE.MeshBasicMaterial {
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ map: textures.get(key) ?? null, transparent: true, opacity: 1, alphaTest: 0.5, depthTest: false, depthWrite: false });
    matCache.set(key, m);
  }
  return m;
}

/** Molla smorzata su un valore: rigida e un poco "elastica", come le carte dei giochi arcade. */
function spring(pos: number, vel: number, target: number, k: number, d: number, dt: number): [number, number] {
  const a = (target - pos) * k - vel * d;
  const v = vel + a * dt;
  return [pos + v * dt, v];
}

interface Sim {
  x: number;
  y: number;
  rot: number;
  w: number;
  flip: number;
  vx: number;
  vy: number;
  vr: number;
  vw: number;
  vf: number;
  tiltX: number;
  tiltY: number;
  visible: boolean;
  started: boolean;
  gone: boolean;
}

function Card2DImpl({ v }: { v: CardVisual }) {
  const outer = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const hoverAt = useRef(0);
  const { size } = useThree();

  const sim = useRef<Sim | null>(null);
  if (!sim.current) {
    const from = v.spawn?.fromKey ? poseRegistry.get(v.spawn.fromKey) : v.spawn?.from;
    const p = from ?? v.pose;
    sim.current = {
      x: p.x,
      y: p.y,
      rot: p.rot,
      w: p.w,
      flip: from && v.spawn ? 0 : v.faceUp ? 0 : Math.PI,
      vx: 0,
      vy: 0,
      vr: 0,
      vw: 0,
      vf: 0,
      tiltX: 0,
      tiltY: 0,
      visible: !v.spawn?.at,
      started: !v.spawn?.at,
      gone: false,
    };
    // chi parte dal mazzo parte coperto
    if (v.spawn) sim.current.flip = Math.PI;
  }

  useFrame((state, delta) => {
    const s = sim.current!;
    const g = outer.current;
    if (!g) return;
    const dt = Math.min(delta, 1 / 30);
    const now = performance.now();
    const snap = now < useGame.getState().snapUntil;

    if (!s.started) {
      if (v.spawn?.at && now < v.spawn.at && !snap) {
        g.visible = false;
        return;
      }
      s.started = true;
      s.visible = true;
      // ogni carta distribuita parte con il suo "fruscio" (al massimo 3 insieme, dal manifest)
      if (v.spawn?.at && !snap && now - v.spawn.at < 250) sfx('deal', { volume: v.vanish ? 0.45 : 1 });
    }

    const lift = v.lift ?? 0;
    const tx = v.pose.x;
    const ty = v.pose.y - lift;
    const tw = v.pose.w;
    const tf = v.faceUp ? 0 : Math.PI;
    // molla più morbida per i voli lunghi, scattante in mano
    const dur = v.spawn?.duration ?? 0.4;
    const k = snap ? 4000 : v.hand ? 260 : Math.max(60, 150 / Math.max(0.3, dur));
    const d = snap ? 120 : v.hand ? 24 : 2 * Math.sqrt(k) * 0.82;

    [s.x, s.vx] = spring(s.x, s.vx, tx, k, d, dt);
    [s.y, s.vy] = spring(s.y, s.vy, ty, k, d, dt);
    [s.w, s.vw] = spring(s.w, s.vw, tw, k, d, dt);
    [s.rot, s.vr] = spring(s.rot, s.vr, v.pose.rot, k, d, dt);
    [s.flip, s.vf] = spring(s.flip, s.vf, tf, 220, 26, dt);
    if (snap) {
      s.x = tx;
      s.y = ty;
      s.w = tw;
      s.rot = v.pose.rot;
      s.flip = tf;
    }

    // in mano: ondeggiano sfasate da ferme; sotto il mouse si inclinano verso il puntatore
    let sway = 0;
    let swayR = 0;
    let tiltTX = 0;
    let tiltTY = 0;
    if (v.hand && !reduced()) {
      const t = state.clock.elapsedTime;
      sway = Math.sin(t * 1.3 + v.hand.index * 0.8) * 2.2;
      swayR = Math.sin(t * 0.9 + v.hand.index * 1.3) * 0.012;
      if (pointer.current) {
        tiltTY = pointer.current.x * 0.35;
        tiltTX = -pointer.current.y * 0.3;
        // piccolo "wiggle" appena arriva il mouse, che si spegne in un quarto di secondo
        const since = (performance.now() - hoverAt.current) / 1000;
        swayR += Math.sin(since * 34) * 0.05 * Math.exp(-since * 9);
      }
    }
    s.tiltX += (tiltTX - s.tiltX) * Math.min(1, dt * 12);
    s.tiltY += (tiltTY - s.tiltY) * Math.min(1, dt * 12);

    const arrived = Math.abs(s.x - tx) + Math.abs(s.y - ty) < 3;
    if (v.vanish && arrived) {
      s.gone = true;
    }
    g.visible = s.visible && !s.gone;

    g.position.set(Math.round(s.x) - size.width / 2, size.height / 2 - Math.round(s.y + sway), v.z);
    g.renderOrder = v.z;
    g.rotation.z = -(s.rot + swayR);
    g.scale.setScalar(s.w);
    if (inner.current) {
      inner.current.rotation.y = s.flip + s.tiltY;
      inner.current.rotation.x = s.tiltX;
    }
    if (shadow.current) {
      // l'ombra si allontana un poco quando la carta si alza
      // ombra netta: spostamento fisso e piccolo, cresce appena quando la carta si alza
      const off = 0.035 + Math.min(0.03, (lift / Math.max(1, s.w)) * 0.08);
      shadow.current.position.set(off, -off * 1.3, -2 / Math.max(1, s.w));
    }
    poseRegistry.set(v.key, { x: s.x, y: s.y, rot: s.rot, w: s.w });
  });

  const front = v.face ? faceMaterial(v.face) : faceMaterial(BACK_KEY);
  const back = faceMaterial(BACK_KEY);

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (!v.hand || !e.uv) return;
    pointer.current = { x: e.uv.x * 2 - 1, y: e.uv.y * 2 - 1 };
  };
  const onOver = (e: ThreeEvent<PointerEvent>) => {
    if (!v.hand) return;
    e.stopPropagation();
    const g = useGame.getState();
    if (g.hoveredCardId !== v.hand.cardId) {
      sfx('hover');
      hoverAt.current = performance.now();
    }
    g.hover(v.hand.cardId);
    document.body.style.cursor = v.hand.interactive ? 'pointer' : '';
  };
  const onOut = () => {
    if (!v.hand) return;
    pointer.current = null;
    const g = useGame.getState();
    if (g.hoveredCardId === v.hand.cardId) g.hover(null);
    document.body.style.cursor = '';
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!v.hand?.interactive) return;
    e.stopPropagation();
    const g = useGame.getState();
    const id = v.hand.cardId;
    sfx('select');
    g.select(g.selectedCardId === id ? null : id);
  };

  return (
    <group ref={outer} visible={sim.current.visible} renderOrder={v.z}>
      {/* nel mucchio "da parte" solo la carta in fondo fa ombra: ombre impilate si sommavano in una macchia */}
      {!(v.key.startsWith('aside-') && v.key !== 'aside-0') && <mesh ref={shadow} geometry={plate} material={shadowMat} scale={[1.05, 1.035, 1]} renderOrder={LAYER.shadow} />}
      {/* un gruppo annidato reimposta l'ordine di disegno: deve avere lo stesso della carta, o le ombre delle
          carte vicine finiscono sopra la faccia */}
      <group ref={inner} renderOrder={v.z}>
        <mesh geometry={plate} material={plateMat} scale={[1.05, 1.035, 1]} renderOrder={LAYER.plate} />
        <mesh
          renderOrder={LAYER.face}
          geometry={plane}
          material={front}
          scale={[1, CARD_RATIO, 1]}
          position={[0, 0, 0.002]}
          onPointerOver={onOver}
          onPointerMove={onMove}
          onPointerOut={onOut}
          onClick={onClick}
        />
        <mesh geometry={plane} material={back} scale={[1, CARD_RATIO, 1]} position={[0, 0, -0.002]} rotation={[0, Math.PI, 0]} renderOrder={LAYER.back} />
      </group>
    </group>
  );
}

export const Card2D = memo(Card2DImpl, (a, b) => {
  const x = a.v;
  const y = b.v;
  return (
    x.key === y.key &&
    x.face === y.face &&
    x.faceUp === y.faceUp &&
    x.z === y.z &&
    x.lift === y.lift &&
    x.pose.x === y.pose.x &&
    x.pose.y === y.pose.y &&
    x.pose.rot === y.pose.rot &&
    x.pose.w === y.pose.w &&
    x.hand?.interactive === y.hand?.interactive &&
    x.hand?.index === y.hand?.index
  );
});
