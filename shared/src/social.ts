/** Colori dei giocatori, assegnati in ordine di arrivo (indice 0..7). */
export const PLAYER_COLORS = ['#d66226', '#3a86a8', '#6f9a2e', '#c99a1e', '#9256b0', '#c8434d', '#2e9e88', '#b0703e'] as const;

export function playerColor(index: number): string {
  return PLAYER_COLORS[((index % PLAYER_COLORS.length) + PLAYER_COLORS.length) % PLAYER_COLORS.length] as string;
}

/** Reazioni rapide: testo fisso, scelto da una lista chiusa. */
export const REACTIONS = [
  { id: 'liar', text: 'Bugiardo!' },
  { id: 'trust', text: 'Fidati 😇' },
  { id: 'hmm', text: 'Mmm…' },
  { id: 'lucky', text: 'Che fortuna!' },
  { id: 'oops', text: 'Ops' },
  { id: 'gg', text: 'GG' },
] as const;

export type ReactionId = (typeof REACTIONS)[number]['id'];

export function isReaction(value: unknown): value is ReactionId {
  return typeof value === 'string' && REACTIONS.some((r) => r.id === value);
}

export function reactionText(id: ReactionId): string {
  return REACTIONS.find((r) => r.id === id)?.text ?? '';
}
