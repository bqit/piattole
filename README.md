# Piattole

> Un gioco nato per passatempo, fatto tra amici e costruito insieme all'IA. Si gioca nel browser su https://piattole.onrender.com

## Com'è il gioco

Piattole è un gioco di carte di bluff per **2–8 giocatori**. Il mazzo ha otto bestiacce: scarafaggio, pipistrello, rospo, ratto, mosca, cimice, scorpione e ragno, e il tavolo è in stile bisca a 8 bit, con un leggero effetto CRT.

- Quando tocca a te passi una carta coperta a un altro giocatore e dichiari che animale è: puoi dire la verità o bluffare.
- Chi la riceve risponde **È vero** o **Non è vero**, oppure la guarda e la **passa** a qualcun altro con una nuova dichiarazione.
- Chi sbaglia si tiene la carta scoperta davanti a sé. Chi accumula troppe carte dello stesso animale perde.
- Modalità: **Classica**, **Battle Royale** (si resta in gioco finché ne rimane uno, con il mazzo infinito e i KO), **Rubacarta**, **Veggente** e **Mutaforma**.
- Stanze con codice, bot di tre livelli, chat con reazioni, livelli ed esperienza, italiano e inglese.

| Lobby | In partita |
| --- | --- |
| ![Lobby con le regole](docs/screenshots/readme/lobby.png) | ![Una carta in gioco](docs/screenshots/readme/risposta.png) |
| ![Battle Royale](docs/screenshots/readme/royale.png) | ![Fine partita](docs/screenshots/readme/fine.png) |


### App per Windows

C'è anche un'app per Windows (cartella `desktop/`, Electron): apre il gioco online in una finestra tutta sua e si aggiorna da sola.
Si scarica dalle [Release](https://github.com/bqit/piattole/releases/latest) (`Piattole Setup x.y.z.exe`). Non è firmata, quindi la prima volta Windows può chiedere «Esegui comunque».

---

Gioco di carte di bluff multigiocatore, **da 2 a 8 giocatori**, in stile bisca a 8 bit: tavolo piatto, font pixel,
sfondo di vernice che gira e un leggero effetto CRT.
Stack: React 19 + Vite + three.js (@react-three/fiber, camera ortografica) + zustand per il client, Node + Socket.IO per il server, TypeScript strict ovunque.
Suoni: file generati con ElevenLabs Sound Effects (vedi sezione 7); se mancano, suoni procedurali ZzFX.

## 1. Struttura del progetto

```
piattole/
  package.json            workspaces npm; "dev" avvia server e client insieme
  scripts/bots.mjs        giocatori finti per provare i tavoli affollati (npm run bots)
  scripts/screens.mjs     prova end-to-end con screenshot (npm run screens)
  scripts/generate-audio.ts genera effetti e musica con ElevenLabs (npm run generate:audio)
  docs/screenshots/v4/    gli screenshot prodotti dalla prova (1366×768 e 1920×1080)
  docs/reference/balatro/ riferimenti di stile (solo da studiare, nessun asset usato)
  PRODUCT.md              per chi è il gioco, tono, gerarchia, vincoli
  DESIGN.md               design system: colori, tipografia, forme, componenti (fonte unica dei valori)
  .claude/skills/         skill di progetto (taste-skill, web-design-guidelines, react best practices)

  shared/src/
    animals.ts            gli 8 animali, nomi italiani, plurali, articoli
    rules.ts              regole: 2–8 giocatori, carte a testa, carte messe da parte, limiti della chat
    social.ts             colori dei giocatori e reazioni rapide
    types.ts              Card, ClientView (vista personalizzata), ChatMessage, risultati, log
    protocol.ts           eventi Socket.IO tipizzati; GameEvent viaggia insieme alla vista

  server/src/
    game/engine.ts        le regole come funzioni pure (setupGame, offerCard, peekCard, passCard, challenge)
    game/engine.test.ts   test delle regole e della distribuzione da 2 a 8
    room.ts               stanze, posti, colori, «pronto», chat (pulizia testo, limite, storico)
    room.test.ts          test di stanze e chat
    view.ts               la vista di ciascun giocatore (le informazioni segrete restano sul server)
    index.ts              server HTTP + Socket.IO: validazione, eventi, riconnessione, chat

  client/src/
    design/tokens.css     token CSS (gli stessi valori di DESIGN.md)
    App.tsx, main.tsx     schermate e caricamento dei font
    store.ts              stato del client: vista mostrata, animazioni, toast, chat, fumetti
    anim/queue.ts         coda degli eventi: un'animazione alla volta, salto allo stato finale a scheda nascosta
    audio/manifest.ts     i 18 suoni: file, volume, variazione d'altezza, voci, durata e prompt ElevenLabs
    audio/sfx.ts          riproduzione dei file (Web Audio), riserva ZzFX, volumi, musica facoltativa
    settings.ts           impostazioni salvate in localStorage
    timing.ts             durate delle animazioni
    net/socket.ts         socket tipizzato, sessione in sessionStorage, chiamate con ack
    scene/
      Scene.tsx           Canvas ortografico in pixel, scossa dello schermo, passaggio CRT (curvatura e aberrazione)
      Paint.tsx           sfondo a vernice liquida (fBm + domain warping) che cambia colore col contesto
      board.ts            tutte le posizioni in pixel (sidebar, avversari, centro, mano, barre, mazzo)
      board.test.ts       a 1366×768, 1920×1080 e sotto i 1200 px nulla esce o si sovrappone; da 1 a 7 avversari
      cards.ts            dalla vista del server alle carte da disegnare
      Card2D.tsx          la carta: piano con bordino e ombra, molle, ondeggiamento, inclinazione verso il mouse
      Reveal2D.tsx        rivelazione (suspense, giro, volo alle penalità) e mazzo
    ui/
      Game.tsx            sidebar, fila degli avversari, scritte al centro, barra a scelta, barra azioni, regole
                          home, lobby, chat, opzioni, fine partita negli altri file
```

Il server è autoritativo: mescola, distribuisce, valida ogni mossa e decide chi perde.
Il client manda solo intenzioni e disegna ciò che riceve.
Ogni giocatore riceve solo la propria mano; degli altri vede il numero di carte. La carta in viaggio è visibile solo a chi l'ha vista.

## 2. Installazione e avvio

Serve Node 20 o più recente.

```powershell
cd piattole
npm install
npm run dev
```

- Client (Vite): http://localhost:5300 (non 5173: su questo PC Windows riserva le porte 5147–5246)
- Server (Socket.IO): porta 3001

Altri comandi:

```powershell
npm test                        # test di regole, stanze, chat e layout 3D (Vitest)
npm run build                   # typecheck di tutto + build di server e client
npm start                       # dopo la build: un solo server sulla 3001 che serve anche il client
npm run bots -- ABCD 3          # 3 bot entrano nella stanza ABCD e giocano
npm run bots -- ABCD 7 --idle   # 7 bot fermi: per vedere il tavolo a 8
npm run screens                 # con "npm run dev" acceso: 9 stati a 1366×768 e 1920×1080 in docs/screenshots/v3
```

`npm run screens` usa Chrome o Edge già installati (scegli con `BROWSER=chrome` o `BROWSER=msedge`). Controlla anche che i pannelli non si spostino col mouse e che nessuna carta finisca sotto il piano del tavolo; esce con errore se trova un problema.

Per puntare a un server diverso: `VITE_SERVER_URL=http://indirizzo:3001`. Per cambiare la porta del server: `SERVER_PORT`.

## 3. Regole della distribuzione

Ognuno riceve `floor(64 / n)` carte; le restanti `64 % n` vanno coperte nel mucchietto scarti sul bordo del tavolo.
In 2 giocatori se ne tolgono 10 e se ne danno 27 a testa.

| Giocatori | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|
| Carte a testa | 27 | 21 | 16 | 12 | 10 | 9 | 8 |
| Messe da parte | 10 | 1 | 0 | 4 | 4 | 1 | 0 |

Si perde con 4 carte uguali davanti (5 in due giocatori). In due non si può passare.

## 4. Provare il multigiocatore in solitario

### Due browser affiancati
1. `npm run dev` e aspetta `VITE ... ready` e `[piattole] server su http://0.0.0.0:3001`.
2. Apri http://localhost:5300 in Chrome e in Edge (o una finestra normale e una in incognito). Affiancale con `Win + ←` e `Win + →`.
3. Nel primo scrivi un nickname e premi **Crea una stanza**. Premi **Copia il link**.
4. Incolla il link nel secondo browser: si apre direttamente l'invito alla stanza. Scrivi un nickname, **Entra nella stanza**, poi **Sono pronto**.
5. Nel primo (chi ha aperto la stanza) premi **Inizia**.

Cosa guardare:
- il riffle del mazzo, le carte che volano una alla volta, le 10 carte coperte che vanno nel mucchietto scarti;
- la riga in alto che dice cosa fare («Tocca a te. Scegli una carta da rifilare.», «Anna sceglie una carta.»);
- il pannello di decisione, sempre nello stesso posto sopra la mano: non si muove col mouse; tasti: ← → per la carta, 1–8 per l'animale, Invio conferma, Esc annulla (sono nel tooltip dei pulsanti e nelle impostazioni);
- nell'altra finestra la carta che scivola sul panno con la dichiarazione scritta accanto, e i tre pulsanti (V = È vero, F = Non è vero, P = Passa);
- la rivelazione: la carta vola al centro, trema, si gira; scossa se si sbaglia; poi vola tra le penalità;
- a una carta dalla sconfitta il numero della penalità diventa rosso e il badge dice «a un passo».

### Da 3 a 8 giocatori
- **Con le schede**: apri schede nuove (non «Duplica scheda», che copia anche l'identità) e incolla il link d'invito. Ogni scheda è un giocatore diverso.
- **Con i bot**: con la stanza aperta lancia in un altro terminale `npm run bots -- CODICE 2` (3 giocatori) fino a `npm run bots -- CODICE 7` (8 giocatori). I bot si dichiarano pronti e giocano da soli.

Cosa guardare:
- **Passa** (da 3 giocatori in su): premi P; la carta si gira solo per te, gli altri vedono solo una carta sollevata e coperta. Scegli a chi passarla (solo chi non l'ha vista) e cosa dichiarare. Quando l'hanno vista tutti, «Passa» si disattiva con la spiegazione.
- **Distribuzione equa**: la riga nella lobby e il registro mosse dicono quante carte a testa e quante messe da parte; ognuno ha lo stesso numero di carte.
- **Tavolo a 8**: sette ventagli intorno al tavolo, il badge di ognuno dietro le sue carte, tu sempre in basso.

### Chat, reazioni e non letti
- Il pannello in basso a sinistra ha le schede **Mosse** e **Chat**. Scrivi e premi Invio. Mentre scrivi, le scorciatoie di gioco sono disattivate.
- Dall'altra finestra manda una reazione rapida («Bugiardo!»): compare per 2 secondi sopra il badge di chi l'ha mandata, e se stai guardando le Mosse la scheda Chat mostra il numero di non letti.
- Il pannello si riduce col pulsante «Riduci».
- Il testo è sempre solo testo: prova a scrivere `<b>ciao</b>`.

### Riconnessione
Ricarica una scheda (F5) in qualsiasi momento: rientri nella stessa stanza con la tua mano e la chat recente (ultimi 100 messaggi). Gli altri vedono «X si è disconnesso» e poi «X è tornato».

### Telefono o altro PC sulla stessa rete
1. Trova l'IP del PC: in PowerShell `ipconfig`, voce «Indirizzo IPv4» della scheda in uso (es. `192.168.1.20`). Vite lo mostra anche alla riga `Network`.
2. Dall'altro dispositivo apri `http://192.168.1.20:5300` (o il link d'invito con quell'indirizzo al posto di `localhost`).
3. Se non si apre, consenti Node.js sulle reti private quando Windows lo chiede, o apri le porte 5300 e 3001 nel firewall.
4. Sul telefono gioca in orizzontale.

## 5. Impostazioni

«Opzioni» (pulsante arancio): volume generale, effetti, musica (spenta di default), muto; effetto CRT acceso/spento e intensità;
animazioni ridotte; velocità delle animazioni da 1× a 3×; elenco dei tasti.
Restano salvate in questo browser. Le animazioni ridotte partono attive se il sistema chiede `prefers-reduced-motion`.

## 6. Limiti noti e possibili miglioramenti

- Le stanze vivono in memoria: se il server si riavvia, le partite si perdono.
- Chi chiude la pagina a metà partita viene aspettato senza limite di tempo.
- Chi preme «Esci» durante la partita perde per abbandono.
- Il bundle del client pesa circa 1,25 MB (350 KB compressi), quasi tutto three.js.
- Su telefono in verticale il tavolo è piccolo.
- Possibili aggiunte: spettatori, statistiche di fine partita, scelta del posto in lobby, timeout per chi non risponde.

## 7. Suoni (ElevenLabs)

I 18 suoni stanno in `client/public/assets/sfx/<nome>.mp3`. Nomi, durate, prompt, volumi, variazione d'altezza e
numero massimo di voci sono in `client/src/audio/manifest.ts`. Se un file manca si sente il suono procedurale ZzFX
corrispondente, quindi il gioco funziona anche senza.

Per generarli serve una chiave ElevenLabs con accesso a Sound Effects:

```powershell
$env:ELEVENLABS_API_KEY="la-tua-chiave"; npm run generate:audio -- --music
```

- salta i file che esistono già; `--force` li rigenera, `npm run generate:audio -- card_deal` un suono con tutte le varianti, `-- card_deal_2 --force` una sola variante, `-- menu_loop --force` una sola traccia;
- `--music` genera anche le 4 tracce in client/public/assets/music/ (serve ElevenLabs Music; senza accesso il gioco resta muto di musica, senza errori);
- per cambiare un suono: modifica il prompt nel manifest, cancella il suo file e rilancia lo script.

## 8. Metterlo online

Un solo processo Node serve sia il gioco sia il server multigiocatore (Socket.IO), sulla porta indicata da `PORT`.

```
npm ci
npm run build
npm start
```

Su un hosting Node (Render, Railway, Fly.io, una VPS…):

- **Build command:** `npm ci && npm run build`
- **Start command:** `npm start`
- Serve un servizio che resti acceso e supporti i WebSocket. Le stanze stanno in memoria: un riavvio le chiude.
- Non servono variabili d'ambiente. `PORT` la imposta l'hosting; `VITE_SERVER_URL` serve solo se il client sta su un dominio diverso dal server.

La chiave di ElevenLabs serve solo per rigenerare i suoni (`npm run generate:audio`) e non va mai messa nel repository.
