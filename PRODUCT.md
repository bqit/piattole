# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Gruppi di amici italiani, da 2 a 8 persone, che giocano online la sera, spesso mentre sono in chiamata vocale tra loro.
Sono giocatori occasionali, non gamer: aprono un link, scrivono un nome e vogliono essere al tavolo in pochi secondi.
Durante la partita parlano tra loro più che leggere lo schermo.

## Product Purpose

Piattole è un gioco di carte di bluff nel browser: rifili agli altri carte di animali schifosi dichiarando cosa sono, e chi riceve deve dire se è vero, se non è vero, oppure passarla a qualcun altro.
Lo scopo è bluffare e smascherare gli altri. Il divertimento sta nelle facce e nelle accuse, non nell'interfaccia.
La partita riesce quando nessuno deve chiedere «cosa devo fare adesso?» e tutti guardano le carte e gli altri giocatori, non i pannelli.

## Positioning

Una bisca tra amici nel browser: carte illustrate a mano, sporche e cattive, su un tavolo vero in 3D. Le carte sono le protagoniste; l'interfaccia è un tavolo pulito con poche scritte attorno.

## Operating Context

- Si entra con un link d'invito (`?room=CODICE`) o con un codice di 4 lettere; la stanza ha da 2 a 8 posti e un host che fa partire la partita.
- Si gioca in finestra del browser su PC, spesso con la chiamata vocale aperta accanto; a volte da telefono in orizzontale.
- Il server è autoritativo: regole, mazzo e chat stanno sul server; ogni scheda del browser è un giocatore diverso (identità in sessionStorage).

## Capabilities and Constraints

- Regole, server, eventi di rete, test e audio sono già funzionanti e non vanno toccati.
- Da 2 a 8 giocatori; distribuzione `floor(64/n)` carte a testa, il resto coperto da parte (10 in due giocatori).
- Azioni: offrire una carta dichiarando un animale; rispondere «È vero», «Non è vero» o «Passa» (si guarda la carta e la si gira a chi non l'ha vista); in due non si passa.
- Chat con reazioni rapide, registro delle mosse, impostazioni salvate nel browser.
- Gerarchia di ciò che conta, in ordine: le carte e il tavolo; la decisione da prendere adesso; chi sta facendo cosa; tutto il resto.

## Brand Commitments

- Nome: Piattole.
- Asset intoccabili: le carte illustrate, il dorso e le icone degli animali in `client/public/assets/` (le uniche icone di animali ammesse).
- Tono: da osteria, sarcastico, un po' sporco come le illustrazioni. Mai tenero, mai «corporate», mai da landing page SaaS.
- Copy in italiano parlato, breve e diretto.

## Evidence on Hand

- 64 carte illustrate (8 animali × 8 illustrazioni), il dorso e 8 icone: `client/public/assets/`.
- Nessuna recensione, statistica o testimonianza: non inventarne.

## Product Principles

1. L'interfaccia deve quasi sparire: meno pannelli, meno riquadri, meno testo.
2. Le carte si leggono sempre: niente luce, effetto o pannello che le copra o le affoghi.
3. Una sola decisione alla volta, sempre nello stesso posto dello schermo.
4. Chi sta facendo cosa si capisce dal tavolo, non da un elenco.
5. Il gioco parla come al bar: frasi corte, niente gergo da app.

## Accessibility & Inclusion

Contrasto almeno WCAG AA ovunque, tutto usabile da tastiera (scorciatoie 1–8, Invio, Esc, V/F/P), focus visibile, bersagli di almeno 44×44 px, animazioni ridotte rispettate (sistema e impostazione).
