/**
 * In basso a sinistra: "Mosse" e "Chat". Non letti sulla scheda Chat, scroll automatico
 * (se non sto leggendo più su), riducibile. I messaggi sono solo testo: React fa l'escaping.
 * Le reazioni rapide sono parole, senza emoji.
 */
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { CHAT_MAX_LENGTH, REACTIONS, type ChatMessage, type LogEntry } from '@piattole/shared';
import { sfx } from '../audio/sfx.ts';
import { api } from '../net/socket.ts';
import { useGame } from '../store.ts';
import { REACTION_LABELS, seatColor } from './common.tsx';

type Tab = 'moves' | 'chat';
const time = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' });

/** Scorre in fondo quando arriva qualcosa, a meno che non si stia leggendo più su. */
function useStickyScroll(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    stick.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 28;
  };
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [dep]);
  return { ref, onScroll };
}

function Moves({ log: all }: { log: LogEntry[] }) {
  // durante la suspense della rivelazione non anticipiamo l'esito
  const hideFrom = useGame((s) => (s.reveal?.active ? s.reveal.logFrom : Infinity));
  const log = all.filter((e) => e.seq < hideFrom);
  const { ref, onScroll } = useStickyScroll(log.length);
  return (
    <div className="dock-scroll" ref={ref} onScroll={onScroll} tabIndex={0} aria-label="Mosse della partita">
      {log.length === 0 ? (
        <p className="empty">Qui finiscono le mosse.</p>
      ) : (
        <ol className="moves">
          {log.map((e) => (
            <li key={e.seq}>{e.text}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Messages({ chat, meId }: { chat: ChatMessage[]; meId: string }) {
  const { ref, onScroll } = useStickyScroll(chat.length);
  return (
    <div className="dock-scroll" ref={ref} onScroll={onScroll} tabIndex={0} aria-label="Messaggi">
      {chat.length === 0 ? (
        <p className="empty">Nessun messaggio. Saluta il tavolo.</p>
      ) : (
        <ol className="messages" aria-live="polite" aria-relevant="additions">
          {chat.map((m) =>
            m.kind === 'system' ? (
              <li key={m.id} className="msg system">
                {m.text}
              </li>
            ) : (
              <li key={m.id} className="msg">
                <b className="msg-name" style={{ color: seatColor(m.color ?? 0) }}>
                  {m.playerId === meId ? 'Tu' : m.name}
                </b>{' '}
                {m.reaction ? <span className="msg-reaction">{REACTION_LABELS[m.reaction]}</span> : <span className="msg-text" translate="no">{m.text}</span>}
                <time className="msg-time">{time.format(m.at)}</time>
              </li>
            ),
          )}
        </ol>
      )}
    </div>
  );
}

export function ChatDock() {
  const view = useGame((s) => s.view);
  const chat = useGame((s) => s.chat);
  const unread = useGame((s) => s.unread);
  const setChatVisible = useGame((s) => s.setChatVisible);
  const inLobby = view?.phase === 'lobby';
  const [tab, setTab] = useState<Tab>(inLobby ? 'chat' : 'moves');
  const [open, setOpen] = useState(true);
  const [closing, setClosing] = useState(false);
  // si richiude con l'animazione, poi sparisce davvero
  const close = () => {
    setClosing(true);
    setTimeout(() => {
      setClosing(false);
      setOpen(false);
    }, 170);
  };
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setChatVisible(open && tab === 'chat');
    return () => setChatVisible(false);
  }, [open, tab, setChatVisible]);

  // In lobby si chiacchiera a pannello aperto; in partita il tavolo viene prima: il pannello si chiude
  // e resta un pulsante con i messaggi non letti.
  useEffect(() => {
    setTab(inLobby ? 'chat' : 'moves');
    setOpen(inLobby);
  }, [inLobby]);

  if (!view) return null;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    const r = await api.say(t);
    setSending(false);
    if (r.ok) setText('');
    input.current?.focus();
  };

  if (!open) {
    return (
      <button
        type="button"
        className="btn dock-open"
        onClick={() => {
          sfx('ui_open');
          setOpen(true);
          if (unread) setTab('chat');
        }}
      >
        Mosse e chat{unread > 0 ? ` (${unread > 9 ? '9+' : unread} nuovi)` : ''}
      </button>
    );
  }

  const left = CHAT_MAX_LENGTH - [...text].length;

  return (
    <section className={`dock ${closing ? 'is-closing' : ''}`} aria-label="Mosse e chat">
      <div className="dock-head">
        <div
          role="tablist"
          aria-label="Mosse e chat"
          className="tabs"
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next: Tab = tab === 'moves' ? 'chat' : 'moves';
            setTab(next);
            document.getElementById(next === 'chat' ? 'tab-chat' : 'tab-moves')?.focus();
          }}
        >
          <button type="button" role="tab" id="tab-moves" aria-controls="panel-dock" aria-selected={tab === 'moves'} tabIndex={tab === 'moves' ? 0 : -1} className="tab" onClick={() => { sfx('ui_tab'); setTab('moves'); }}>
            Mosse
          </button>
          <button type="button" role="tab" id="tab-chat" aria-controls="panel-dock" aria-selected={tab === 'chat'} tabIndex={tab === 'chat' ? 0 : -1} className="tab" onClick={() => { sfx('ui_tab'); setTab('chat'); }}>
            Chat
            {unread > 0 && tab !== 'chat' && <span className="unread"> {unread > 9 ? '9+' : unread}</span>}
          </button>
        </div>
        <button type="button" className="btn quiet" onClick={() => { sfx('ui_close'); close(); }}>
          Riduci
        </button>
      </div>
      <div id="panel-dock" role="tabpanel" aria-labelledby={tab === 'chat' ? 'tab-chat' : 'tab-moves'} className="dock-body">
        {tab === 'moves' ? <Moves log={view.log} /> : <Messages chat={chat} meId={view.meId} />}
      </div>
      {tab === 'chat' && (
        <div className="dock-foot">
          <div className="reactions" role="group" aria-label="Reazioni rapide">
            {REACTIONS.map((r) => (
              <button
                key={r.id}
                type="button"
                className="reaction"
                onClick={() => {
                  sfx('click');
                  void api.react(r.id);
                }}
              >
                {REACTION_LABELS[r.id]}
              </button>
            ))}
          </div>
          <form className="say" onSubmit={send}>
            <label htmlFor="chat-input" className="sr-only">
              Scrivi un messaggio
            </label>
            <input
              id="chat-input"
              name="chat"
              ref={input}
              type="text"
              value={text}
              maxLength={CHAT_MAX_LENGTH}
              placeholder="Scrivi al tavolo…"
              autoComplete="off"
              enterKeyHint="send"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.blur();
              }}
            />
            {left <= 40 && (
              <span className="count" aria-live="polite">
                {left}
              </span>
            )}
            <button type="submit" className="btn" disabled={!text.trim() || sending}>
              Invia
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
