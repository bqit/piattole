/**
 * Il tavolo piatto: camera ortografica in pixel (1 unità = 1 px), niente prospettiva.
 * Ordine di disegno: sfondo a vernice, mazzo, carte, rivelazione.
 * Tutto viene disegnato in una texture e poi ripassato da un leggero shader CRT
 * (curvatura minima e aberrazione cromatica ai bordi). Righe, vignettatura, grana e
 * sfarfallio stanno invece in un velo CSS sopra tutta la pagina, interfaccia compresa.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { applyAnisotropy } from '../assets.ts';
import { useSettings } from '../settings.ts';
import { useGame } from '../store.ts';
import { computeBoard } from './board.ts';
import { Card2D } from './Card2D.tsx';
import { useCards } from './cards.ts';
import { Paint } from './Paint.tsx';
import { Deck, Reveal } from './Reveal2D.tsx';

const crtFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform float uAmount;
uniform vec2 uRes;
vec3 tap(vec2 uv) { return texture2D(uTex, uv).rgb; }
void main() {
  vec2 c = vUv - 0.5;
  // niente curvatura (non combaciava con l interfaccia HTML); r2 serve solo all aberrazione ai bordi
  float r2 = dot(c, c);
  // niente curvatura: il canvas deve combaciare al pixel con l'interfaccia HTML sopra
  vec2 uv = vUv;
  // aberrazione cromatica che cresce verso i bordi
  float edge = smoothstep(0.04, 0.5, r2);
  vec2 off = c * edge * (5.0 * uAmount) / uRes * 2.0;
  vec3 col;
  col.r = texture2D(uTex, uv + off).r;
  col.g = texture2D(uTex, uv).g;
  col.b = texture2D(uTex, uv - off).b;
  // bloom leggero: solo le parti chiare "sbavano" un poco attorno
  vec2 px = 3.0 / uRes;
  vec3 glow = vec3(0.0);
  glow += max(tap(uv + vec2(px.x, 0.0)) - 0.62, 0.0);
  glow += max(tap(uv - vec2(px.x, 0.0)) - 0.62, 0.0);
  glow += max(tap(uv + vec2(0.0, px.y)) - 0.62, 0.0);
  glow += max(tap(uv - vec2(0.0, px.y)) - 0.62, 0.0);
  glow += max(tap(uv + px * 1.7) - 0.62, 0.0);
  glow += max(tap(uv - px * 1.7) - 0.62, 0.0);
  col += glow * (0.22 * uAmount);
  gl_FragColor = vec4(col, 1.0);
  // la texture è sRGB e qui la leggiamo in lineare: senza riconvertire, tutto usciva più scuro
  #include <colorspace_fragment>
}
`;
const crtVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Disegna la scena in una texture e poi la passa dal CRT (o direttamente, col CRT spento). */
function Passes() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  const target = useMemo(() => new THREE.WebGLRenderTarget(1, 1, { samples: 4, colorSpace: THREE.SRGBColorSpace }), []);
  const post = useMemo(() => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: crtVert,
      fragmentShader: crtFrag,
      uniforms: { uTex: { value: target.texture }, uAmount: { value: 0.5 }, uRes: { value: new THREE.Vector2(1, 1) } },
      depthTest: false,
      depthWrite: false,
    });
    const s = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    s.add(quad);
    return { scene: s, mat, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }, [target]);

  useEffect(() => {
    target.setSize(Math.round(size.width * dpr), Math.round(size.height * dpr));
    (post.mat.uniforms.uRes!.value as THREE.Vector2).set(size.width, size.height);
  }, [size, dpr, target, post]);

  useEffect(() => {
    applyAnisotropy(gl.capabilities.getMaxAnisotropy());
    return () => target.dispose();
  }, [gl, target]);

  useFrame(() => {
    const st = useSettings.getState();
    // scossa dello schermo dopo una rivelazione
    const since = (performance.now() - useGame.getState().shakeAt) / 1000;
    camera.position.x = 0;
    camera.position.y = 0;
    if (!st.reducedMotion && since < 0.4) {
      const a = (1 - since / 0.4) * 9;
      camera.position.x = Math.round(Math.sin(since * 70) * a);
      camera.position.y = Math.round(Math.cos(since * 53) * a * 0.6);
    }
    if (!st.crt) {
      gl.setRenderTarget(null);
      gl.render(scene, camera);
      return;
    }
    post.mat.uniforms.uAmount!.value = st.crtIntensity;
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(post.scene, post.cam);
  }, 1);
  return null;
}

/** Ricalcola le posizioni del tavolo solo quando cambia la finestra. */
function BoardSync() {
  const size = useThree((s) => s.size);
  useEffect(() => {
    useGame.setState({ board: computeBoard(size.width, size.height) });
  }, [size.width, size.height]);
  return null;
}

function Cards() {
  const cards = useCards();
  return (
    <>
      {cards.map((v) => (
        <Card2D key={v.key} v={v} />
      ))}
    </>
  );
}

export function GameCanvas() {
  return (
    <Canvas
      orthographic
      flat
      dpr={[1, 2]}
      camera={{ position: [0, 0, 2000], near: 1, far: 4000, zoom: 1 }}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      onPointerMissed={() => useGame.getState().hover(null)}
      aria-hidden="true"
    >
      <BoardSync />
      <Paint />
      <Deck />
      <Cards />
      <Reveal />
      <Passes />
    </Canvas>
  );
}
