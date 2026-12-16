import { useEffect, useRef, useState } from 'react';
import { ANIMAL_PLURALS, ANIMALS, CARDS_PER_ANIMAL, MODE_NAMES, type Animal, type RoomSummary } from '@piattole/shared';
import { cardUrl, iconUrl } from '../assets.ts';
import { sfx } from '../audio/sfx.ts';
import { api } from '../net/socket.ts';

/** Le stanze aperte in attesa di giocatori: si entra con un clic. */
export function RoomsDialog({ open, onClose, onJoin, disabled }: { open: boolean; onClose: () => void; onJoin: (code: string) => void; disabled: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [err, setErr] = useState('');

  const load = async () => {
    setErr('');
    const r = await api.rooms();
    if (r.ok) setRooms(r.data);
    else setErr(r.error);
  };

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      setRooms(null);
      void load();
    }
    if (!open && d.open) d.close();
    if (!open) return;
    // la lista si aggiorna da sola finché è aperta
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dialog rooms-dialog"
      aria-labelledby="rooms-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="crt" aria-hidden="true" />
      <header className="dialog-head">
        <h2 id="rooms-title" className="d-title">
          Stanze aperte
        </h2>
        <button type="button" className="btn quiet" onClick={onClose}>
          Chiudi
        </button>
      </header>
      <div className="dialog-scroll">
        {err && (
          <p className="why warn" role="alert">
            {err}
          </p>
        )}
        {!rooms && !err && <p className="fine">Cerco le stanze…</p>}
        {rooms && rooms.length === 0 && (
          <div className="rooms-empty">
            <p>Nessuna stanza aperta in questo momento.</p>
            <p className="fine">Creane una tu: chi apre questa lista la vedrà. Le stanze chiuse non compaiono qui.</p>
          </div>
        )}
        {rooms && rooms.length > 0 && (
          <ul className="rooms-list">
            {rooms.map((r) => (
              <li key={r.code} className="room-item">
                <span className="room-code" translate="no">
                  {r.code}
                </span>
                <span className="room-info">
                  <b translate="no">{r.host}</b>
                  <small>{MODE_NAMES[r.mode]}</small>
                </span>
                <span className="room-count" aria-label={`${r.players} giocatori su ${r.max}`}>
                  {r.players}/{r.max}
                </span>
                <button
                  type="button"
                  className="btn orange"
                  disabled={disabled}
                  onClick={() => {
                    onJoin(r.code);
                  }}
                >
                  Entra
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}

/** Tutte le carte del mazzo, divise per animale. */
export function CardGallery({ onBack }: { onBack: () => void }) {
  const [zoom, setZoom] = useState<{ animal: Animal; variant: number } | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (zoom) setZoom(null);
      else onBack();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [zoom, onBack]);
  const variants = Array.from({ length: CARDS_PER_ANIMAL }, (_, i) => i + 1);
  return (
    <main className="screen gallery">
      <header className="gallery-head">
        <button
          type="button"
          className="btn slate"
          onClick={() => {
            sfx('ui_close');
            onBack();
          }}
        >
          Indietro
        </button>
        <h2 className="gallery-title">Le carte</h2>
        <nav className="gallery-jump" aria-label="Vai all'animale">
          {ANIMALS.map((a) => (
            <a key={a} href={`#g-${a}`} title={ANIMAL_PLURALS[a]}>
              <img src={iconUrl(a)} alt={ANIMAL_PLURALS[a]} width={28} height={28} />
            </a>
          ))}
        </nav>
      </header>
      <div className="gallery-scroll dialog-scroll">
        <p className="fine gallery-lead">
          {ANIMALS.length} animali, {CARDS_PER_ANIMAL} carte ciascuno: {ANIMALS.length * CARDS_PER_ANIMAL} in tutto. Le carte dello stesso animale contano uguali, cambia solo il disegno.
        </p>
        {ANIMALS.map((a) => (
          <section key={a} id={`g-${a}`} className="gallery-group blk">
            <h3 className="blk-head gallery-group-head">
              <img src={iconUrl(a)} alt="" width={28} height={28} />
              {ANIMAL_PLURALS[a]}
            </h3>
            <div className="gallery-grid">
              {variants.map((v) => (
                <button
                  key={v}
                  type="button"
                  className="gallery-card"
                  aria-label={`${ANIMAL_PLURALS[a]}, carta ${v}`}
                  onClick={() => {
                    sfx('flip');
                    setZoom({ animal: a, variant: v });
                  }}
                >
                  <img src={cardUrl({ animal: a, variant: v })} alt="" loading="lazy" width={750} height={1050} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {zoom && (
        <button type="button" className="gallery-zoom" aria-label="Chiudi" onClick={() => setZoom(null)}>
          <img src={cardUrl(zoom)} alt={`${ANIMAL_PLURALS[zoom.animal]}, carta ${zoom.variant}`} width={750} height={1050} />
        </button>
      )}
    </main>
  );
}
