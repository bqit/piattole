import { describe, expect, it } from 'vitest';
import { CHAT_HISTORY, CHAT_RATE_MS, MAX_PLAYERS } from '@piattole/shared';
import {
  addPlayer,
  cleanChatText,
  cleanName,
  createRoom,
  newPlayer,
  notReady,
  playerChat,
  removePlayer,
  rooms,
  systemChat,
  takeChatSlot,
  type Room,
} from './room.ts';

function freshRoom(): Room {
  const room = createRoom(newPlayer('Host', 's0'));
  return room;
}

describe('stanza', () => {
  it('accetta fino a 8 giocatori e rifiuta il nono', () => {
    const room = freshRoom();
    for (let i = 1; i < MAX_PLAYERS; i++) {
      const r = addPlayer(room, `P${i}`, `s${i}`);
      expect(r.ok).toBe(true);
    }
    expect(room.players).toHaveLength(8);
    const ninth = addPlayer(room, 'Nono', 's9');
    expect(ninth.ok).toBe(false);
    if (!ninth.ok) expect(ninth.error).toMatch(/piena/);
    expect(room.players).toHaveLength(8);
    rooms.delete(room.code);
  });

  it('non fa entrare nessuno a partita in corso', () => {
    const room = freshRoom();
    room.phase = 'playing';
    expect(addPlayer(room, 'Tardi', 's1').ok).toBe(false);
    rooms.delete(room.code);
  });

  it('dà a ogni giocatore un colore diverso e riusa quelli liberati', () => {
    const room = freshRoom();
    const ids = [];
    for (let i = 1; i < MAX_PLAYERS; i++) {
      const r = addPlayer(room, `P${i}`, `s${i}`);
      if (r.ok) ids.push(r.value.id);
    }
    expect(new Set(room.players.map((p) => p.color)).size).toBe(8);
    const gone = room.players[3]!;
    removePlayer(room, gone.id);
    const back = addPlayer(room, 'Nuovo', 'sx');
    expect(back.ok && back.value.color).toBe(gone.color);
    rooms.delete(room.code);
  });

  it('rende unici i nomi uguali', () => {
    const room = freshRoom();
    const r = addPlayer(room, 'host', 's1');
    expect(r.ok && r.value.name).toBe('host 2');
    rooms.delete(room.code);
  });

  it('per iniziare servono tutti pronti, host escluso', () => {
    const room = freshRoom();
    const r = addPlayer(room, 'Anna', 's1');
    expect(notReady(room).map((p) => p.name)).toEqual(['Anna']);
    if (r.ok) r.value.ready = true;
    expect(notReady(room)).toHaveLength(0);
    rooms.delete(room.code);
  });

  it('pulisce i nickname', () => {
    expect(cleanName('  Marco\u0007  ')).toBe('Marco');
    expect(cleanName('   ')).toBeNull();
    expect(cleanName(42)).toBeNull();
  });
});

describe('chat', () => {
  it('accetta solo testo semplice fino a 200 caratteri', () => {
    expect(cleanChatText('ciao')).toEqual({ ok: true, value: 'ciao' });
    expect(cleanChatText('   ').ok).toBe(false);
    expect(cleanChatText(null).ok).toBe(false);
    expect(cleanChatText('x'.repeat(200)).ok).toBe(true);
    expect(cleanChatText('x'.repeat(201)).ok).toBe(false);
    // l'HTML resta testo: lo mostra React con l'escaping
    expect(cleanChatText('<b>ciao</b>')).toEqual({ ok: true, value: '<b>ciao</b>' });
  });

  it('limita a un messaggio ogni 600 ms per giocatore', () => {
    const p = newPlayer('Anna', 's1');
    expect(takeChatSlot(p, 10_000)).toBe(true);
    expect(takeChatSlot(p, 10_000 + CHAT_RATE_MS - 1)).toBe(false);
    expect(takeChatSlot(p, 10_000 + CHAT_RATE_MS)).toBe(true);
  });

  it('conserva solo gli ultimi 100 messaggi', () => {
    const room = freshRoom();
    const p = room.players[0]!;
    for (let i = 0; i < CHAT_HISTORY + 30; i++) playerChat(room, p, `m${i}`, i);
    systemChat(room, 'fine');
    expect(room.chat).toHaveLength(CHAT_HISTORY);
    expect(room.chat.at(-1)?.text).toBe('fine');
    expect(room.chat[0]?.text).toBe('m31');
    rooms.delete(room.code);
  });

  it('le reazioni hanno il loro testo fisso', () => {
    const room = freshRoom();
    const m = playerChat(room, room.players[0]!, '', 1, 'liar');
    expect(m.text).toBe('Bugiardo!');
    expect(m.reaction).toBe('liar');
    rooms.delete(room.code);
  });
});
