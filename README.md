# Piattole

Un gioco di carte di bluff fatto tra amici, per passatempo, insieme all'IA, la UI è fortemente ispirata al videogioco Balatro e le carte sono state rigenerate tramite Gemini dal vero gioco da tavolo.
Si gioca nel browser su **https://piattole.onrender.com**, oppure con l'[app per Windows](#app-per-windows).

![Il tuo turno: scegli a chi dare la carta e cosa dire](docs/screenshots/readme/scelta.png)

## Come si gioca

Il mazzo ha otto bestiacce: **scarafaggio, pipistrello, rospo, ratto, mosca, cimice, scorpione e ragno**.
Si gioca da 2 a 8, e i posti vuoti si possono riempire con dei bot.

1. **Dai una carta.** Quando tocca a te scegli una carta della mano, la passi coperta a un altro giocatore e dici che animale è. Puoi dire la verità o bluffare.
2. **Rispondi.** Chi la riceve dice **È vero** o **Non è vero**. Se indovina, la carta torna a chi l'ha data; se sbaglia, se la tiene.
3. **Oppure passa.** Puoi guardare la carta e girarla a qualcuno che non l'ha ancora vista, con una nuova dichiarazione.
4. **Le carte prese restano scoperte davanti a te.** Chi ne accumula troppe dello stesso animale perde.

![Una carta in gioco: È vero o Non è vero?](docs/screenshots/readme/risposta.png)

## Modalità

| Modalità | Cosa cambia |
| --- | --- |
| **Classica** | Il primo che raccoglie troppe carte uguali perde. |
| **Battle Royale** | Chi perde esce dal tavolo e si gioca finché ne resta uno. Il mazzo è infinito: chi vince uno scontro pesca una carta. Ogni giocatore eliminato vale un KO. |
| **Rubacarta** | Due volte a partita puoi rubare una carta a caso dalla mano di un avversario. |
| **Veggente** | Se dici «Non è vero» devi dire anche l'animale vero; se indovini anche quello, regali una carta. |
| **Mutaforma** | Due volte a partita puoi trasformare una carta che hai davanti in un altro animale. |

Il turno può passare **a chi prende la carta** oppure **a turni**, in giro per il tavolo.

![Battle Royale: il mazzo infinito e i KO](docs/screenshots/readme/royale.png)

## La stanza

Crei una stanza, condividi il codice di quattro lettere e gli amici entrano. Chi apre la stanza sceglie modalità, carte a testa e quante carte uguali fanno perdere. Si può chattare e mandare reazioni.

![La stanza con le regole](docs/screenshots/readme/lobby.png)

## Livelli

Ogni partita dà esperienza: per aver giocato, per aver vinto, per le risposte giuste e per gli avversari fregati. Il livello si vede accanto al nome.

![Fine partita con l'esperienza guadagnata](docs/screenshots/readme/fine.png)

## App per Windows

L'app apre il gioco in una finestra tutta sua e si aggiorna da sola.
Si scarica dalle [Release](https://github.com/bqit/piattole/releases/latest) (`Piattole-Setup-x.y.z.exe`). Non è firmata, quindi la prima volta Windows può chiedere «Esegui comunque».

Il gioco è anche in inglese: la lingua si cambia dalle Opzioni.
