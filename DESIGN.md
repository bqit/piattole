---
name: Piattole
description: Bluff tra amici in una bisca a 8 bit. Blocchi pieni, pulsanti che si schiacciano, numeri che saltano, vernice che gira sotto le carte.
version: 4
colors:
  night: "#141a2b"
  panel: "#1f2a3d"
  panel-deep: "#121a29"
  panel-line: "#4a5d80"
  panel-shadow: "#070b14"
  ink: "#fbf6ec"
  ink-dim: "#b9c4d8"
  ink-faint: "#8e9ab3"
  outline: "#0a0d16"
  house: "#e8692a"
  blue: "#1e88e5"
  red: "#e53935"
  orange: "#fb8c00"
  green: "#43a047"
  slate: "#4a5872"
  num-warm: "#ffb02e"
  num-danger: "#ff5a52"
  focus: "#ffe14d"
  num-good: "#7ee081"
  card-edge: "#f3ead8"
  card-shadow: "#000000"
  rule: "#26324a"
fonts:
  display: "Jersey 10 (OFL, @fontsource/jersey-10)"
  body: "Pixelify Sans 400/700 (OFL, @fontsource/pixelify-sans)"
---

# Piattole v4: bisca a 8 bit

Fonte unica dei valori: `client/src/design/tokens.css`. Questo file dice *perché* e *come*.
Sostituisce del tutto la direzione v3 ("il tavolo verde dell'osteria").

## Ispirazione, non copia

Il riferimento di stile è l'interfaccia dei roguelike di carte arcade (cartella `docs/reference/balatro/`):
pannelli a blocchi saturi, font pixel alto, numeri grandi che "esplodono", sfondo di vernice che gira, un velo CRT.
Prendiamo il **linguaggio**, non gli asset: nessun logo, nome, carta, icona o font di quel gioco.
Le carte e le icone sono quelle di Piattole; il font è open source; colori, pannelli e animazioni sono rifatti.
La nostra identità sta nell'arancio bruciato del dorso (`--house`), nei nomi da osteria e nelle bestiacce.

## Colori

- **Blocchi scuri e pieni**: `--panel` (blu notte) con bordo chiaro `--panel-line` e ombra dura `--panel-shadow`.
  Dentro, i valori stanno in "scatole" più scure (`--panel-deep`).
- **Intestazioni colorate piene**: arancio di casa per i titoli principali, ardesia per i secondari,
  verde quando tocca a te.
- **Pulsanti saturi con significato fisso**:
  - blu `#1e88e5`: l'azione principale (Offri, È vero, Passala, Rivincita);
  - rosso `#e53935`: l'azione contro (Non è vero) e le Regole;
  - arancio `#fb8c00`: l'azione laterale (Passa, Ordina, Opzioni);
  - verde `#43a047`: solo "tocca a te" ed esiti buoni;
  - ardesia: azioni neutre (Esci, Chiudi).
- **Numeri che contano**: bianchi di base, arancio (`--num-warm`) a una carta dall'avviso, rosso (`--num-danger`)
  quando si è a una carta dalla sconfitta, con un piccolo tremolio.
- **Giocatori**: otto colori pieni (`--p0`…`--p7`) usati per le intestazioni degli avversari e gli avatar, sempre con
  testo scuro sopra.
- Contrasti: `--ink` su `--panel` 14:1, `--ink-dim` 8:1, `--ink-faint` 5:1 (solo disabilitati e segnaposto).

## Tipografia

- **Jersey 10** per titoli, pulsanti, etichette brevi e numeri: alto, stretto, pixel, leggibile anche grande.
  Etichette corte in MAIUSCOLO.
- **Pixelify Sans** per il testo lungo (stato del turno, chat, mosse, regole): minuscolo, 16–18 px.
- Testo su sfondi che si muovono: contorno scuro di 2 px (`--text-outline`) o ombra dura (`--text-drop`).
- Niente anti-aliasing forzato (`-webkit-font-smoothing: none`), icone con `image-rendering: pixelated`.
  Le illustrazioni delle carte restano come sono.

## Forme

- Raggio 6 px per blocchi e pulsanti, 4 px per le scatole interne. Bordo 3 px.
- **Ombre dure, mai sfocate.** I pulsanti hanno 5 px di ombra del loro colore scuro; premuti scendono e l'ombra si
  riduce a 1 px. In hover si alzano di 1 px e crescono del 3%.
- Le carte hanno un bordino crema (`#f3ead8`) che le stacca dallo sfondo che si muove, e un'ombra netta scura.

## Composizione (posti fissi)

Tutte le posizioni vengono da `client/src/scene/board.ts`, ricalcolate solo quando cambia la finestra.

- **Sidebar a sinistra** (292–380 px; 232 px sotto i 1200 px di larghezza): turno, dichiarazione con chi l'ha vista,
  le mie 8 penalità `x/4` (`x/5` in due), info partita, Regole e Opzioni, Mosse e Chat in fondo.
  Su schermi bassi il pannello Mosse/Chat aperto si appoggia accanto alla sidebar.
- **Fascia degli avversari in alto**, uno accanto all'altro (da 1 a 7): mazzetto con il numero di carte, nome sul colore
  del giocatore, penalità in mini icone, cartellino giallo "decide/sceglie" su chi deve muovere.
- **Centro**: la carta in gioco, grande e coperta; la dichiarazione esplode sopra; la rivelazione si gira qui.
- **In basso**: la mia mano in fila appena curva, il numero di carte sotto, la **barra azioni fissa** sotto ancora.
  La **barra a scelta** (a chi, cosa dici) sta sopra la mano. Le barre non si spostano mai.
- **In basso a destra**: il mazzo e il mucchietto messo da parte con il suo contatore.

## Sfondo e CRT

- **Vernice liquida** (`scene/Paint.tsx`): fBm a 5 ottave con domain warping, bande a gradini, pixel da 3 px.
  Tre colori per contesto, con passaggio di circa 1 s: panno verde nel turno normale, il colore dell'animale
  dichiarato durante una dichiarazione, rosso a fine partita. Lampo del colore dell'esito alla rivelazione.
- **CRT** in due strati, regolabile (Opzioni → Schermo, on/off e intensità):
  1. sul canvas: curvatura minima (al massimo ~3 px ai bordi, così le scritte HTML restano allineate alle carte) e
     aberrazione cromatica solo verso i bordi;
  2. su tutta la pagina, interfaccia compresa (`.crt`, solo CSS, non intercetta i click): righe sottili, vignettatura,
     grana e un raro sfarfallio. Con le animazioni ridotte grana e sfarfallio si fermano.
- Regola: il testo deve restare perfettamente leggibile all'intensità predefinita (50%).

## Movimento

- Carte su molle (scatto e piccolo rimbalzo). In mano ondeggiano sfasate; sotto il mouse si alzano con un piccolo
  "wiggle" e si inclinano verso il puntatore; la carta scelta sale di più.
- Distribuzione dal mazzo una carta alla volta, con un fruscio per carta (al massimo 3 suoni insieme).
- Scritte che esplodono (dichiarazione, INDOVINATO!/SBAGLIATO!): scala con overshoot, un poco di rotazione.
  I contatori che cambiano fanno "pop".
- Rivelazione: suspense con vibrazione crescente, giro sull'asse X, scossa dello schermo, lampo, volo verso le
  penalità di chi la prende.
- Velocità globale 1×, 1,5×, 2×, 3×. Animazioni ridotte: niente scosse, ondeggiamenti, sfarfallio; restano le
  transizioni essenziali (la carta che si sposta, la scritta dell'esito).

## Eccezioni volute ai controlli automatici

Questa direzione usa di proposito schemi che i rilevatori di "AI slop" segnalano. Sono scelte di stile, non sviste:

- colori saturi pieni e più accenti (blu, rosso, arancio, verde) con significati fissi;
- ombre dure sotto i pulsanti e i blocchi;
- etichette corte in maiuscolo e font pixel/monospazio;
- testo con contorno;
- easing con overshoot (`--ease-pop`) per le scritte e i contatori che "esplodono": è il carattere "juicy" richiesto.

Restano obbligatori: contrasto, niente testo tagliato o coperto, niente overflow, nessun errore JavaScript,
bersagli di almeno 44 px, focus visibile, tastiera completa.
