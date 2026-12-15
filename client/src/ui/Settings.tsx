import { exportCode, levelOf, loadXp, parseCode, setXp } from '../progress.ts';
import { lastName, rememberName } from '../net/socket.ts';
import { desktop } from '../desktop.ts';
import { useEffect, useRef, useState } from 'react';
import { sfx } from '../audio/sfx.ts';
import { SPEEDS, useSettings } from '../settings.ts';
import { LANGS, setLang } from '../i18n.ts';
import { useGame } from '../store.ts';

/** Interruttore con suono di accensione e spegnimento. */
function Toggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          sfx(e.target.checked ? 'ui_toggle_on' : 'ui_toggle_off');
          onChange(e.target.checked);
        }}
      />
      <span>{label}</span>
    </label>
  );
}

function Slider({ label, value, off, onChange }: { label: string; value: number; off: boolean; onChange: (v: number) => void }) {
  const pct = Math.round(value * 100);
  return (
    <label className="slider">
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={pct}
        disabled={off}
        onChange={(e) => {
          onChange(Number(e.target.value) / 100);
          sfx('ui_slider_tick');
        }}
        aria-valuetext={`${pct}%`}
      />
      <output>{off ? 'spento' : `${pct}%`}</output>
    </label>
  );
}

/** Impostazioni in un <dialog> nativo: focus intrappolato, Esc chiude, il focus torna al pulsante. */
export function SettingsDialog() {
  const open = useGame((s) => s.settingsOpen);
  const ref = useRef<HTMLDialogElement>(null);
  const s = useSettings();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => {
    if (useGame.getState().settingsOpen) sfx('ui_close');
    useGame.setState({ settingsOpen: false });
  };

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="settings-title"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="crt" aria-hidden="true" />
      <header className="dialog-head">
        <h2 id="settings-title" className="d-title">
          Opzioni
        </h2>
        <button type="button" className="btn quiet" onClick={close}>
          Chiudi
        </button>
      </header>
      <div className="dialog-scroll">

      <fieldset className="set-group">
        <legend>Lingua</legend>
        <div className="segmented" role="radiogroup" aria-label="Lingua">
          {LANGS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={s.lang === l.id}
              className="opt"
              translate="no"
              onClick={() => {
                sfx('click');
                setLang(l.id);
              }}
            >
              {l.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="set-group">
        <legend>Suono</legend>
        <Slider label="Generale" value={s.volume} off={s.muted} onChange={(v) => s.set({ volume: v })} />
        <Slider label="Effetti" value={s.sfxVolume} off={s.muted} onChange={(v) => s.set({ sfxVolume: v })} />
        <Slider label="Musica" value={s.musicVolume} off={s.muted || !s.music} onChange={(v) => s.set({ musicVolume: v })} />
        <Toggle label="Musica di sottofondo" checked={s.music} disabled={s.muted} onChange={(v) => s.set({ music: v })} />
        <Toggle label="Muto" checked={s.muted} onChange={(v) => s.set({ muted: v })} />
      </fieldset>

      <fieldset className="set-group">
        <legend>Schermo</legend>
        {desktop && <ScreenMode />}
        <Toggle label="Effetto CRT" checked={s.crt} onChange={(v) => s.set({ crt: v })} />
        <Slider label="Intensità CRT" value={s.crtIntensity} off={!s.crt} onChange={(v) => s.set({ crtIntensity: v })} />
        <Toggle label="Scorrimento lento della luminosità" checked={s.crtRoll} disabled={!s.crt} onChange={(v) => s.set({ crtRoll: v })} />
      </fieldset>

      <fieldset className="set-group">
        <legend>Animazioni</legend>
        <Toggle label="Ridotte: niente scosse né oscillazioni" checked={s.reducedMotion} onChange={(v) => s.set({ reducedMotion: v })} />
        <div className="segmented" role="radiogroup" aria-label="Velocità delle animazioni">
          {SPEEDS.map((sp) => (
            <button
              key={sp.id}
              type="button"
              role="radio"
              aria-checked={s.speed === sp.id}
              className="opt"
              onClick={() => {
                sfx('click');
                s.set({ speed: sp.id });
              }}
            >
              {sp.label}
            </button>
          ))}
        </div>
      </fieldset>

      <ProgressTransfer />
      <p className="fine">Restano salvate in questo browser.</p>
      </div>
    </dialog>
  );
}

/** Solo nell'app per Windows: finestra o schermo intero (anche con F11). */
function ScreenMode() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!desktop) return;
    void desktop.isFullscreen().then(setFull);
    return desktop.onFullscreen(setFull);
  }, []);
  const opts = [
    { id: false, label: 'Finestra' },
    { id: true, label: 'Schermo intero' },
  ];
  return (
    <div className="segmented" role="radiogroup" aria-label="Finestra o schermo intero">
        {opts.map((o) => (
          <button
            key={String(o.id)}
            type="button"
            role="radio"
            aria-checked={full === o.id}
            className="opt"
            onClick={() => {
              sfx('click');
              desktop?.setFullscreen(o.id);
            }}
          >
            {o.label}
          </button>
        ))}
    </div>
  );
}

/** Passare livello e nome tra browser e app: un codice da copiare di qua e incollare di là. */
function ProgressTransfer() {
  const [code, setCode] = useState('');
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [pending, setPending] = useState<{ xp: number; name: string } | null>(null);
  const mine = levelOf(loadXp()).level;
  return (
    <fieldset className="set-group transfer">
      <legend>Progressi</legend>
      <p className="fine">Livello ed esperienza restano in questo browser. Per portarli nell’app (o viceversa) copia il codice qui e incollalo dall’altra parte.</p>
      <div className="transfer-row">
        <button
          type="button"
          className="btn slate"
          onClick={() => {
            sfx('click');
            const c = exportCode(lastName());
            setCode(c);
            void navigator.clipboard?.writeText(c).then(
              () => setMsg({ text: 'Codice copiato.' }),
              () => setMsg({ text: 'Copia il codice qui sotto.' }),
            );
          }}
        >
          Esporta progressi
        </button>
        {code && <input className="transfer-code" readOnly value={code} onFocus={(e) => e.currentTarget.select()} aria-label="Codice dei progressi" translate="no" />}
      </div>
      <div className="transfer-row">
        <input
          className="transfer-code"
          value={paste}
          placeholder="Incolla qui il codice"
          aria-label="Codice da importare"
          translate="no"
          onChange={(e) => {
            setPaste(e.target.value);
            setPending(null);
            setMsg(null);
          }}
        />
        <button
          type="button"
          className={`btn ${pending ? 'red' : 'blue'}`}
          disabled={!paste.trim()}
          onClick={() => {
            sfx('click');
            if (pending) {
              setXp(pending.xp);
              if (pending.name) rememberName(pending.name);
              location.reload();
              return;
            }
            const p = parseCode(paste);
            if (!p) return setMsg({ text: 'Codice non valido: controlla di averlo copiato tutto.', bad: true });
            setPending(p);
            setMsg({ text: `Livello ${mine} → livello ${levelOf(p.xp).level}${p.name ? `, nome «${p.name}»` : ''}. Premi di nuovo per confermare.` });
          }}
        >
          {pending ? 'Conferma' : 'Importa'}
        </button>
      </div>
      {msg && <p className={`fine ${msg.bad ? 'is-bad' : ''}`} role="status">{msg.text}</p>}
    </fieldset>
  );
}
