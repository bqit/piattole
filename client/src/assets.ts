import * as THREE from 'three';
import { ANIMALS, CARDS_PER_ANIMAL, type Animal, type Card } from '@piattole/shared';

const BASE = import.meta.env.BASE_URL;

export const BACK_KEY = 'back';
export const cardKey = (c: Pick<Card, 'animal' | 'variant'>) => `${c.animal}_${c.variant}`;
export const cardUrl = (c: Pick<Card, 'animal' | 'variant'>) => `${BASE}assets/cards/${c.animal}/${cardKey(c)}.webp`;
export const iconUrl = (a: Animal) => `${BASE}assets/icons/${a}.png`;
export const backUrl = `${BASE}assets/back.webp`;

/** Tutte le texture delle carte, indicizzate per chiave ("rat_3", "back"). */
export const textures = new Map<string, THREE.Texture>();
/** Chi vuole sapere quando arriva una texture (i materiali creati prima che fosse caricata). */
export const textureListeners = new Set<(key: string, tex: THREE.Texture) => void>();

function allTextureJobs(): Array<{ key: string; url: string }> {
  const jobs = [{ key: BACK_KEY, url: backUrl }];
  for (const animal of ANIMALS) {
    for (let v = 1; v <= CARDS_PER_ANIMAL; v++) jobs.push({ key: cardKey({ animal, variant: v }), url: cardUrl({ animal, variant: v }) });
  }
  return jobs;
}

function loadImage(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Impossibile caricare ${url}`));
    img.src = url;
  });
}

/** Precarica le 65 texture delle carte e le 8 icone. */
export async function preloadAssets(onProgress: (done: number, total: number) => void): Promise<void> {
  const loader = new THREE.TextureLoader();
  const jobs = allTextureJobs();
  const icons = ANIMALS.map(iconUrl);
  const total = jobs.length + icons.length;
  let done = 0;
  const tick = () => onProgress(++done, total);

  await Promise.all([
    ...jobs.map(
      ({ key, url }) =>
        new Promise<void>((resolve, reject) => {
          loader.load(
            url,
            (tex) => {
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.anisotropy = 8;
              tex.generateMipmaps = true;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
              textures.set(key, tex);
              for (const fn of textureListeners) fn(key, tex);
              tick();
              resolve();
            },
            undefined,
            () => reject(new Error(`Impossibile caricare ${url}`)),
          );
        }),
    ),
    ...icons.map((u) => loadImage(u).then(tick)),
  ]);
}

/** Da chiamare quando il renderer è pronto: usa l'anisotropia massima disponibile. */
export function applyAnisotropy(max: number): void {
  for (const t of textures.values()) {
    if (t.anisotropy !== max) {
      t.anisotropy = max;
      t.needsUpdate = true;
    }
  }
}
