import { MAX_PLAYERS, MODE_NAMES } from '@piattole/shared';
import { desktop, type Presence } from './desktop.ts';
import { useGame } from './store.ts';

/**
 * Solo nell'app: tiene aggiornata la Rich Presence di Discord con quello che sto facendo.
 * Manda solo quando cambia qualcosa, e mai codici di stanza o nomi degli altri.
 */
export function installPresence(): void {
  const set = desktop?.setPresence;
  if (!set) return;
  let last = '';
  let since = Date.now();
  let phaseKey = '';
  const update = () => {
    const { view } = useGame.getState();
    let p: Presence;
    let key: string;
    if (!view) {
      key = 'home';
      p = { details: 'Nel menu' };
    } else if (view.phase === 'lobby') {
      key = `lobby:${view.roomCode}`;
      p = { details: 'In attesa nella stanza', state: MODE_NAMES[view.rules.mode], partySize: view.players.length, partyMax: MAX_PLAYERS };
    } else {
      const me = view.players.find((x) => x.id === view.meId);
      const alive = view.players.filter((x) => !x.out).length;
      key = `game:${view.roomCode}:${view.gamesPlayed}`;
      p = {
        details: `${MODE_NAMES[view.rules.mode]} · ${view.players.length} giocatori`,
        state: view.phase === 'over' ? 'Partita finita' : me?.out ? 'Fuori: guarda gli altri' : view.rules.mode === 'royale' ? `Restano in ${alive}` : 'In partita',
      };
    }
    if (key !== phaseKey) {
      phaseKey = key;
      since = Date.now();
    }
    p.startTimestamp = since;
    const s = JSON.stringify(p);
    if (s === last) return;
    last = s;
    set(p);
  };
  update();
  useGame.subscribe(update);
}
