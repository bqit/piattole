import { loseCountFor, passAllowedFor, DEFAULT_RULES, type ClientView, type PublicPlayer } from '@piattole/shared';
import { alive, canPass, loseCountNow } from './game/engine.ts';
import { nameOf, type Room } from './room.ts';

/**
 * Costruisce la vista di un singolo giocatore.
 * Contiene solo ciò che quel giocatore può sapere: la sua mano, i conteggi degli altri,
 * e la carta in viaggio solo se l'ha già vista.
 */
export function buildView(room: Room, playerId: string): ClientView {
  const g = room.game;
  const players: PublicPlayer[] = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    connected: p.connected,
    isHost: p.id === room.hostId,
    ready: p.ready || p.id === room.hostId,
    color: p.color,
    handCount: g?.hands[p.id]?.length ?? 0,
    penalties: g?.penalties[p.id]?.map((c) => ({ ...c })) ?? [],
    isBot: p.isBot ?? false,
    wins: p.wins ?? 0,
    level: p.isBot ? (room.rules.botLevel === 'easy' ? 3 : room.rules.botLevel === 'normal' ? 9 : 18) : (p.level ?? 1),
    out: !!g && (g.eliminated ?? []).includes(p.id),
    powers: g?.powers?.[p.id] ?? 0,
    kills: g?.kills?.[p.id] ?? 0,
  }));

  let game: ClientView['game'] = null;
  if (g) {
    const t = g.transit;
    game = {
      turnPhase: g.turnPhase === 'respond' ? 'respond' : g.turnPhase === 'gift' ? 'gift' : 'offer',
      activePlayerId: g.activePlayerId,
      removedCount: g.removed.length,
      loseCount: loseCountNow(g),
      passAllowed: passAllowedFor(alive(g).length),
      mode: g.mode ?? 'classic',
      turnOrder: g.turnOrder ?? 'taker',
      timeLeftMs: room.deadline && g.turnPhase !== 'over' ? Math.max(0, room.deadline - Date.now()) : null,
      turnMs: room.turnMs ?? 30000,
      elapsedMs: g.startedAt ? Date.now() - g.startedAt : null,
      gift: g.gift ? { fromId: g.gift.fromId, toId: g.gift.toId } : null,
      transit: t
        ? {
            serial: t.serial,
            originalOffererId: t.originalOffererId,
            fromId: t.fromId,
            toId: t.toId,
            claim: t.claim,
            seenBy: [...t.seenBy],
            peeked: t.peeked,
            card: t.seenBy.includes(playerId) ? { ...t.card } : null,
            canPass: !t.peeked && canPass(g),
          }
        : null,
    };
  }

  return {
    roomCode: room.code,
    meId: playerId,
    hostId: room.hostId,
    phase: room.phase,
    players,
    myHand: g?.hands[playerId]?.map((c) => ({ ...c })) ?? [],
    game,
    result: room.result ? { ...room.result, loserName: room.resultName || nameOf(room, room.result.loserId) } : null,
    log: room.log.slice(-60),
    rules: { ...(room.rules ?? DEFAULT_RULES) },
    access: { open: room.open !== false, locked: !!room.password, password: playerId === room.hostId ? (room.password ?? '') : '' },
    gamesPlayed: room.gamesPlayed ?? 0,
  };
}
