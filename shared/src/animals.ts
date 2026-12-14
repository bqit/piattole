export const ANIMALS = [
  'cockroach',
  'bat',
  'toad',
  'rat',
  'fly',
  'stinkbug',
  'scorpion',
  'spider',
] as const;

export type Animal = (typeof ANIMALS)[number];

/** Nomi mostrati nell'interfaccia. */
export const ANIMAL_NAMES: Record<Animal, string> = {
  cockroach: 'Scarafaggio',
  bat: 'Pipistrello',
  toad: 'Rospo',
  rat: 'Ratto',
  fly: 'Mosca',
  stinkbug: 'Cimice',
  scorpion: 'Scorpione',
  spider: 'Ragno',
};

/** Plurale, per i contatori ("3 Ratti"). */
export const ANIMAL_PLURALS: Record<Animal, string> = {
  cockroach: 'Scarafaggi',
  bat: 'Pipistrelli',
  toad: 'Rospi',
  rat: 'Ratti',
  fly: 'Mosche',
  stinkbug: 'Cimici',
  scorpion: 'Scorpioni',
  spider: 'Ragni',
};

/** "3 Ratti", "1 Ratto" */
export function countAnimal(n: number, animal: Animal): string {
  return `${n} ${n === 1 ? ANIMAL_NAMES[animal] : ANIMAL_PLURALS[animal]}`;
}

/** Articolo indeterminativo corretto per ogni animale ("È uno Scarafaggio"). */
export const ANIMAL_ARTICLES: Record<Animal, 'un' | 'uno' | 'una'> = {
  cockroach: 'uno',
  bat: 'un',
  toad: 'un',
  rat: 'un',
  fly: 'una',
  stinkbug: 'una',
  scorpion: 'uno',
  spider: 'un',
};

/** Colore d'accento di ogni animale (per badge e UI). */
export const ANIMAL_COLORS: Record<Animal, string> = {
  cockroach: '#c9772f',
  bat: '#8f7bd6',
  toad: '#6fae4f',
  rat: '#a8a29a',
  fly: '#4fb3c9',
  stinkbug: '#b8cc45',
  scorpion: '#e0a33a',
  spider: '#d9534f',
};

export const CARDS_PER_ANIMAL = 8;

export function isAnimal(value: unknown): value is Animal {
  return typeof value === 'string' && (ANIMALS as readonly string[]).includes(value);
}

/** "È uno Scarafaggio" */
export function claimPhrase(animal: Animal): string {
  return `È ${ANIMAL_ARTICLES[animal]} ${ANIMAL_NAMES[animal]}`;
}
