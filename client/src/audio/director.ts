/**
 * Il "regista" dell'audio: guarda lo stato del gioco e decide
 * - quale musica suona (menu in home e lobby, partita, tensione, sting finale);
 * - i suoni di contorno che non nascono da un'animazione: giocatore che entra/esce,
 *   partita che inizia, turno di un altro, battito quando sono a una carta dalla sconfitta.
 */
import { warnCountFor, type ClientView } from '@piattole/shared';
import { useGame } from '../store.ts';
import { setMusic, sfx, sfxLoop } from './sfx.ts';

/** Il giocatore è a una carta dalla sconfitta (ha già warnCount carte dello stesso animale). */
export function atRisk(view: ClientView, playerId: string): boolean {
  const p = view.players.find((x) => x.id === playerId);
  if (!p) return false;
  const warn = (view.game?.loseCount ?? warnCountFor(view.players.length) + 1) - 1;
  const counts = new Map<string, number>();
  for (const c of p.penalties) counts.set(c.animal, (counts.get(c.animal) ?? 0) + 1);
  return [...counts.values()].some((n) => n >= warn);
}

function update(view: ClientView | null, prev: ClientView | null, over: boolean): void {
  // ---- musica ----
  if (!view || view.phase === 'lobby') setMusic('menu_loop');
  else if (view.phase === 'over' && over) setMusic('gameover_sting');
  else if (view.phase === 'playing' || view.phase === 'over') {
    // la tensione la sente solo chi è a una carta dalla sconfitta (e non è già fuori)
    const meP = view.players.find((p) => p.id === view.meId);
    // da eliminato si ascolta la colonna sonora di chi è messo peggio tra chi gioca ancora
    const tense =
      view.phase === 'playing' &&
      !!meP &&
      (meP.out ? view.players.some((p) => !p.out && atRisk(view, p.id)) : atRisk(view, view.meId));
    setMusic(tense ? 'tension_loop' : 'game_loop');
  }

  // ---- battito: io a una carta dalla sconfitta, durante la partita ----
  sfxLoop('heartbeat', !!view && view.phase === 'playing' && atRisk(view, view.meId));

  if (!view || !prev || prev.roomCode !== view.roomCode) return;

  // ---- chi entra e chi esce ----
  const before = new Set(prev.players.map((p) => p.id));
  const after = new Set(view.players.map((p) => p.id));
  if (view.players.some((p) => !before.has(p.id) && p.id !== view.meId)) sfx('player_join');
  else if (prev.players.some((p) => !after.has(p.id))) sfx('player_leave');

  // ---- la partita parte ----
  if (prev.phase === 'lobby' && view.phase === 'playing') sfx('game_start');

  // ---- turno di un altro: un tocco discreto ----
  const g = view.game;
  const pg = prev.game;
  if (g && pg && view.phase === 'playing' && g.activePlayerId !== pg.activePlayerId && g.activePlayerId !== view.meId) sfx('opponent_turn');
}

export function installAudioDirector(): void {
  let prevView: ClientView | null = null;
  update(null, null, false);
  useGame.subscribe((s, old) => {
    if (s.view === old.view && !!s.over === !!old.over) return;
    update(s.view, s.view === old.view ? null : prevView, !!s.over);
    prevView = s.view;
  });
}
