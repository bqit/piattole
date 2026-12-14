/**
 * Lo sfondo: vernice liquida che gira piano (fBm con domain warping), leggermente pixelata.
 * Tre colori che cambiano col contesto in circa un secondo:
 * tappeto verde nel turno normale, il colore dell'animale dichiarato durante una dichiarazione,
 * rosso a fine partita. Dopo una rivelazione lampeggia del colore dell'esito.
 */
import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ANIMAL_COLORS } from '@piattole/shared';
import { reduced } from '../settings.ts';
import { useGame } from '../store.ts';

const vert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform vec2 uRes;
uniform float uPix;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform vec3 uFlashColor;
uniform float uFlash;

// hash senza sin(): stabile anche con coordinate grandi (il vecchio sin(x)*43758 perdeva precisione)
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = r * p * 2.03; a *= 0.5; }
  return v;
}
void main() {
  // pixelatura: si campiona a blocchi di uPix pixel
  vec2 px = floor(vUv * uRes / uPix) * uPix / uRes.y;
  vec2 c = px - vec2(0.5 * uRes.x / uRes.y, 0.5);
  float t = uTime * 0.045;
  // un vortice lento al centro
  float ang = 0.6 * exp(-dot(c, c) * 1.6) * sin(t * 1.3);
  c = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * c;
  vec2 p = c * 2.2;
  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3 - t)));
  vec2 r = vec2(fbm(p + 3.5 * q + vec2(1.7, 9.2) + t * 0.6), fbm(p + 3.5 * q + vec2(8.3, 2.8) - t * 0.5));
  float f = fbm(p + 3.0 * r);
  // bande a gradini, come vernice a pochi colori
  float b = floor(f * 7.0) / 6.0;
  vec3 col = mix(uA, uB, smoothstep(0.25, 0.65, b));
  col = mix(col, uC, smoothstep(0.62, 0.92, b) * 0.85);
  col = mix(col, uFlashColor, uFlash * 0.55);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Palette per contesto: [fondo, medio, riflesso]. */
const FELT: [string, string, string] = ['#0f4a33', '#1d7048', '#3a9a5e'];
const OVER: [string, string, string] = ['#4a1016', '#8a1d26', '#d0404a'];

function shades(hex: string): [THREE.Color, THREE.Color, THREE.Color] {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return [
    new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.1 + 0.1), 0.17),
    new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.1 + 0.1), 0.3),
    new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.1 + 0.15), 0.46),
  ];
}

const GOOD = new THREE.Color('#43a047');
const BAD = new THREE.Color('#e53935');

export function Paint() {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        depthWrite: false,
        depthTest: false,
        uniforms: {
          uTime: { value: 0 },
          uRes: { value: new THREE.Vector2(1, 1) },
          uPix: { value: 4 },
          uA: { value: new THREE.Color(FELT[0]) },
          uB: { value: new THREE.Color(FELT[1]) },
          uC: { value: new THREE.Color(FELT[2]) },
          uFlashColor: { value: new THREE.Color() },
          uFlash: { value: 0 },
        },
      }),
    [],
  );
  const time = useRef(Math.random() * 100);

  useFrame((_, delta) => {
    const s = useGame.getState();
    const u = mat.uniforms;
    // il tempo gira in tondo ogni ora: nello shader resta piccolo e preciso anche dopo ore di gioco
    if (!reduced()) time.current = (time.current + Math.min(delta, 0.1)) % 3600;
    u.uTime!.value = time.current;
    (u.uRes!.value as THREE.Vector2).set(size.width * dpr, size.height * dpr);
    u.uPix!.value = Math.max(2, Math.round(3 * dpr));

    const claim = s.view?.game?.transit?.claim;
    const target =
      s.view?.phase === 'over'
        ? OVER.map((h) => new THREE.Color(h))
        : claim && !s.reveal
          ? shades(ANIMAL_COLORS[claim])
          : s.reveal
            ? shades(ANIMAL_COLORS[s.reveal.claim])
            : FELT.map((h) => new THREE.Color(h));
    // circa un secondo per arrivare al nuovo colore
    const k = 1 - Math.exp(-delta * 3.2);
    (u.uA!.value as THREE.Color).lerp(target[0]!, k);
    (u.uB!.value as THREE.Color).lerp(target[1]!, k);
    (u.uC!.value as THREE.Color).lerp(target[2]!, k);

    const f = s.flash;
    const since = f ? (performance.now() - f.at) / 1000 : 99;
    u.uFlash!.value = since < 0.7 ? Math.pow(1 - since / 0.7, 2) : 0;
    if (f) (u.uFlashColor!.value as THREE.Color).copy(f.color === 'good' ? GOOD : BAD);
  });

  return (
    <mesh frustumCulled={false} renderOrder={-1000} material={mat}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}
