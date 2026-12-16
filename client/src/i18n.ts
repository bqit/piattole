/**
 * Lingue: italiano (quella del codice) e inglese.
 *
 * Il gioco è scritto in italiano, server compreso (registro delle mosse, errori). Invece di cambiare
 * ogni componente, in inglese un osservatore traduce i testi già a schermo: frasi fisse dal dizionario,
 * frasi con nomi e animali con le regole a schema. Quello che non conosce resta com'è (nomi, chat).
 * Le parti sotto translate="no" (codice stanza, chat dei giocatori) non si toccano.
 */
import { useSettings, type Lang } from './settings.ts';

export const LANGS: Array<{ id: Lang; label: string }> = [
  { id: 'it', label: 'Italiano' },
  { id: 'en', label: 'English' },
];

export const lang = (): Lang => useSettings.getState().lang;

// ---------- animali ----------
const SING: Record<string, string> = {
  Scarafaggio: 'Cockroach',
  Pipistrello: 'Bat',
  Rospo: 'Toad',
  Ratto: 'Rat',
  Mosca: 'Fly',
  Cimice: 'Stinkbug',
  Scorpione: 'Scorpion',
  Ragno: 'Spider',
};
const PLUR: Record<string, string> = {
  Scarafaggi: 'Cockroaches',
  Pipistrelli: 'Bats',
  Rospi: 'Toads',
  Ratti: 'Rats',
  Mosche: 'Flies',
  Cimici: 'Stinkbugs',
  Scorpioni: 'Scorpions',
  Ragni: 'Spiders',
};
const ANIMAL_WORDS: Record<string, string> = { ...SING, ...PLUR };
const ANIMAL_UP: Record<string, string> = Object.fromEntries(Object.entries(ANIMAL_WORDS).map(([k, v]) => [k.toUpperCase(), v.toUpperCase()]));
const ANIMAL_RE = Object.keys(ANIMAL_WORDS).sort((a, b) => b.length - a.length).join('|');
const ANIMAL_UP_RE = Object.keys(ANIMAL_UP).sort((a, b) => b.length - a.length).join('|');

/** «È uno Scarafaggio» → «It's a Cockroach», anche in maiuscolo. */
const claimEn = (s: string) =>
  s
    .replace(new RegExp(`È (?:un|uno|una) (${ANIMAL_RE})`, 'g'), (_, a: string) => `It's a ${ANIMAL_WORDS[a]}`)
    .replace(new RegExp(`È (?:UN|UNO|UNA) (${ANIMAL_UP_RE})`, 'g'), (_, a: string) => `IT'S A ${ANIMAL_UP[a]}`);
/** Gli animali sciolti dentro una frase. */
const animalsEn = (s: string) =>
  claimEn(s)
    .replace(new RegExp(`\\b(${ANIMAL_RE})\\b`, 'g'), (a: string) => ANIMAL_WORDS[a] ?? a)
    .replace(new RegExp(`\\b(${ANIMAL_UP_RE})\\b`, 'g'), (a: string) => ANIMAL_UP[a] ?? a);

// ---------- frasi fisse ----------
const EXACT: Record<string, string> = {
  // animali, modalità, difficoltà
  ...ANIMAL_WORDS,
  Classica: 'Classic',
  'Battle Royale': 'Battle Royale',
  Rubacarta: 'Card Thief',
  Veggente: 'Seer',
  Mutaforma: 'Shapeshifter',
  'Chi la prende': 'Whoever takes it',
  'A turni': 'In rotation',
  Facile: 'Easy',
  Normale: 'Normal',
  Difficile: 'Hard',
  facile: 'easy',
  normale: 'normal',
  difficile: 'hard',
  'Il primo che raccoglie troppe carte uguali perde.': 'The first to collect too many matching cards loses.',
  'Chi perde esce dal tavolo; si gioca finché ne resta uno. Le regole si adattano a quanti restano.':
    'Whoever loses leaves the table; play on until one is left. The rules adapt to how many remain.',
  'Due volte a partita, nel tuo turno, puoi rubare una carta a caso dalla mano di un avversario.':
    'Twice per game, on your turn, you can steal a random card from an opponent’s hand.',
  'Se dici «Non è vero» devi dire anche l’animale vero. Se indovini anche quello, regali in più una carta dalla tua mano.':
    'If you say “Not true” you must also name the real animal. Guess that too and you give away an extra card from your hand.',
  'Due volte a partita, nel tuo turno, puoi trasformare una carta che hai davanti in un altro animale.':
    'Twice per game, on your turn, you can turn one of the cards in front of you into another animal.',
  'Dopo ogni carta inizia chi se l’è presa.': 'After each card, whoever took it starts.',
  'Dopo ogni carta tocca a chi siede dopo chi l’ha data, chiunque la prenda.': 'After each card, the player after the one who gave it goes next, whoever takes it.',
  'In Battle Royale il limite segue chi resta (5 uguali quando restate in due).': 'In Battle Royale the limit follows who is left (5 matching when two remain).',

  // home e caricamento
  'Si mescola il mazzo…': 'Shuffling the deck…',
  Caricamento: 'Loading',
  'Torni al tavolo…': 'Back to the table…',
  'Rifila le bestiacce agli altri e mentigli in faccia. Da 2 a 8, tra amici.': 'Pass the critters around and lie to their faces. 2 to 8 players, among friends.',
  Nickname: 'Nickname',
  'Come ti chiamano al bar…': 'What do they call you at the bar…',
  'Entra nella stanza': 'Join the room',
  'Crea una stanza': 'Create a room',
  oppure: 'or',
  'Hai un codice?': 'Got a code?',
  Entra: 'Join',
  'Ti aspettano nella stanza': 'They’re waiting for you in room',
  'Scrivi prima un nickname.': 'Write a nickname first.',

  // stanza
  Stanza: 'Room',
  'Copia il link': 'Copy link',
  'Copia il codice': 'Copy code',
  'Link copiato': 'Link copied',
  'Codice copiato': 'Code copied',
  'Chi apre il link si siede direttamente qui.': 'Whoever opens the link sits right here.',
  'Al tavolo': 'At the table',
  'Posto libero': 'Free seat',
  '+ Bot': '+ Bot',
  bot: 'bot',
  '(tu)': '(you)',
  pronto: 'ready',
  'non ancora pronto': 'not ready yet',
  offline: 'offline',
  'Sono pronto': 'I’m ready',
  'Non sono più pronto': 'Not ready anymore',
  Inizia: 'Start',
  'Ci siete tutti.': 'Everyone’s here.',
  'Serve almeno un altro giocatore.': 'You need at least one more player.',
  'Qualcuno è offline.': 'Someone is offline.',
  'Quando siete tutti pronti, chi ha aperto la stanza fa partire.': 'When everyone is ready, the room’s host starts the game.',
  'Esci dalla stanza': 'Leave the room',
  Regole: 'Rules',
  'Regole della partita': 'Game rules',
  Modalità: 'Mode',
  Turni: 'Turns',
  'Chi inizia il turno dopo': 'Who starts the next turn',
  'Carte a testa': 'Cards each',
  'Uguali per perdere': 'Matching to lose',
  Auto: 'Auto',
  Meno: 'Less',
  Più: 'More',
  Bot: 'Bots',
  Riempi: 'Fill',
  'Difficoltà bot': 'Bot difficulty',
  'Difficoltà dei bot': 'Bot difficulty',
  'In due non si passa.': 'With two players you can’t pass.',

  // partita: barra laterale
  'Fine partita': 'Game over',
  'Tocca a te': 'Your turn',
  Dichiarazione: 'Claim',
  'Vista da': 'Seen by',
  'Nessuna carta in gioco.': 'No card in play.',
  Giocatori: 'Players',
  'In mano': 'In hand',
  'Da parte': 'Set aside',
  'nessuna carta': 'no cards',
  'Carte infinite': 'Endless cards',
  'Guarda': 'Watch',
  "Stanze aperte": "Open rooms",
  "Le carte": "The cards",
  "Cerco le stanze…": "Looking for rooms…",
  "Nessuna stanza aperta in questo momento.": "No open rooms right now.",
  "Creane una tu: chi apre questa lista la vedrà. Le stanze chiuse non compaiono qui.": "Make one yourself: whoever opens this list will see it. Closed rooms don't show up here.",
  "Prevedi": "Predict",
  "Scegli prima l’animale.": "Pick the animal first.",
  "Aperta": "Open",
  "Chiusa": "Closed",
  "Password": "Password",
  "Password della stanza": "Room password",
  "Password (facoltativa)": "Password (optional)",
  "Salva": "Save",
  "Togli": "Remove",
  "Chi può trovare la stanza": "Who can find the room",
  "Compare tra le stanze aperte nella schermata iniziale: chiunque può entrare.": "Shows up among the open rooms on the start screen: anyone can join.",
  "Non compare nella lista. Per entrare servono il codice e la password.": "Not listed. Joining needs the code and the password.",
  "Non compare nella lista: si entra solo con il codice o il link.": "Not listed: you can only join with the code or the link.",
  "Questa stanza ha una password.": "This room has a password.",
  "Password sbagliata.": "Wrong password.",
  "La stanza ora è aperta: compare nella lista.": "The room is now open: it shows up in the list.",
  "La stanza ora è chiusa: si entra solo col codice.": "The room is now closed: join with the code only.",
  "Vai all'animale": "Jump to animal",
  "Le carte dello stesso animale contano uguali, cambia solo il disegno.": "Cards of the same animal count the same, only the drawing changes.",
  "Progressi": "Progress",
  "Livello ed esperienza restano in questo browser. Per portarli nell’app (o viceversa) copia il codice qui e incollalo dall’altra parte.": "Level and experience stay in this browser. To move them to the app (or back) copy the code here and paste it on the other side.",
  "Esporta progressi": "Export progress",
  "Codice copiato.": "Code copied.",
  "Copia il codice qui sotto.": "Copy the code below.",
  "Incolla qui il codice": "Paste the code here",
  "Importa": "Import",
  "Conferma": "Confirm",
  "Codice non valido: controlla di averlo copiato tutto.": "Invalid code: make sure you copied all of it.",
  'Esci dal gioco': 'Quit game',
  Finestra: 'Window',
  'Schermo intero': 'Fullscreen',
  'Regole ·': 'Rules ·',
  'Modalità:': 'Mode:',
  "Il primo che raccoglie troppe carte uguali perde: la partita finisce lì.": "The first to collect too many matching cards loses: the game ends there.",
  "Chi perde esce dal tavolo; si gioca finché ne resta uno solo, che vince.": "Whoever loses leaves the table; play goes on until only one is left, who wins.",
  "Non ci sono carte da parte: il mazzo è infinito.": "No cards are set aside: the deck is endless.",
  "Chi vince lo scontro pesca una carta dal mazzo infinito, dopo che la carta è stata girata.": "Whoever wins the showdown draws a card from the endless deck, after the card is turned.",
  "Se tocca a te e non hai carte, peschi invece di perdere.": "If it's your turn and you have no cards, you draw instead of losing.",
  "Le carte uguali per perdere si adattano a quanti restano.": "The matching cards needed to lose adapt to how many are left.",
  "Ogni giocatore fatto fuori vale un KO per chi ha vinto lo scontro.": "Every player knocked out earns a KO for whoever won the showdown.",
  "Se dici «Non è vero» devi dire anche l’animale vero.": "If you say “Not true” you must also name the real animal.",
  "Se indovini anche quello, regali in più una carta dalla tua mano.": "If you get that right too, you also give away a card from your hand.",
  "Il turno passa in giro a ogni giocatore, a prescindere da chi prende la carta.": "The turn goes around to each player, no matter who takes the card.",
  "Chi prende una carta comincia il turno dopo.": "Whoever takes a card starts the next turn.",

  'Sei fuori dal Battle Royale. Gli altri continuano a giocare.': "You're out of the Battle Royale. The others keep playing.",
  'Hai vinto lo scontro: peschi una carta.': 'You won the showdown: you draw a card.',
  Vinte: 'Won',
  Esci: 'Leave',
  'Sicuro? Perdi': 'Sure? You lose',
  Opzioni: 'Options',
  Tu: 'You',
  tu: 'you',
  'La tua partita': 'Your game',
  Partita: 'Game',
  Avversari: 'Opponents',
  'Le tue carte davanti': 'Your cards in front of you',
  'Carte davanti': 'Cards in front',
  nessuna: 'none',
  via: 'away',
  fuori: 'out',
  'FUORI!': 'OUT!',
  decide: 'deciding',
  sceglie: 'choosing',
  'Clicca per attivare l\'audio': 'Click to enable audio',
  'Musica: on': 'Music: on',
  'Musica: off': 'Music: off',

  // stato del turno
  'Connessione persa, riprovo…': 'Connection lost, retrying…',
  'Finita. Sei l’ultimo rimasto!': 'Over. You’re the last one standing!',
  'Finita. Hai perso tu.': 'Over. You lost.',
  'Si gira la carta…': 'Turning the card…',
  'Tocca a te. Scegli una carta da rifilare.': 'Your turn. Pick a card to pass on.',
  'Tocca a te. A chi la dai, e cosa dici?': 'Your turn. Who gets it, and what do you say?',
  'L’hai guardata. Passala a chi non l’ha vista.': 'You looked at it. Pass it to someone who hasn’t seen it.',
  'La carta è in viaggio…': 'The card is on its way…',
  'Si distribuisce…': 'Dealing…',

  // mano e azioni
  'Scegli una carta da rifilare': 'Pick a card to pass on',
  'Ordina: per animale': 'Sort: by animal',
  'Ordina: come arrivano': 'Sort: as they arrive',
  Offri: 'Offer',
  Passala: 'Pass it',
  'Prima scegli una carta.': 'Pick a card first.',
  'Scegli a chi darla.': 'Choose who gets it.',
  'Scegli a chi passarla.': 'Choose who to pass it to.',
  'Scegli cosa dire.': 'Choose what to say.',
  'Clicca su un avversario qui sopra per scegliere a chi darla.': 'Click an opponent above to choose who gets it.',
  'Dici la verità.': 'You’re telling the truth.',
  'Stai bluffando.': 'You’re bluffing.',
  'A chi la passi? Clicca un avversario qui sopra.': 'Who do you pass it to? Click an opponent above.',
  'Cosa dici?': 'What do you say?',
  'L’hanno già vista tutti: non si passa più.': 'Everyone has seen it: no more passing.',
  'Che animale è': 'Which animal it is',
  'Cosa dici': 'What you say',
  'Cos\'è secondo te': 'What you think it is',
  Dici: 'Say',
  'È un': 'It’s a',
  Annulla: 'Cancel',
  Ruba: 'Steal',
  Trasforma: 'Transform',
  'Scegli la carta e in cosa trasformarla.': 'Pick the card and what to turn it into.',
  'Quale carta': 'Which card',
  'Così perderesti: scegli un altro animale.': 'You’d lose that way: pick another animal.',
  'È già quell’animale.': 'It’s already that animal.',
  'Clicca un avversario qui sopra: gli rubi una carta a caso dalla mano.': 'Click an opponent above: you steal a random card from their hand.',
  Regala: 'Give',
  'Scegli una carta dalla mano.': 'Pick a card from your hand.',
  'Non è vero: allora cos’è? Se indovini anche l’animale, regali una carta in più.': 'Not true: so what is it? Guess the animal too and you give away an extra card.',
  'Di’ anche quale animale pensi che sia.': 'Also say which animal you think it is.',
  Indietro: 'Back',
  Rispondi: 'Answer',
  'È vero': 'True',
  'Non è vero': 'Not true',
  Passa: 'Pass',
  'Tasto V': 'Key V',
  'Tasto F': 'Key F',
  'Tasto P': 'Key P',
  Invio: 'Enter',
  Azioni: 'Actions',

  // detti e scritte
  'Passo!': 'Pass!',
  'È vero!': 'True!',
  'Non è vero!': 'Not true!',
  '«È vero»': '“True”',
  '«Non è vero»': '“Not true”',
  'TEMPO SCADUTO!': 'TIME’S UP!',
  'TRASFORMI': 'YOU TRANSFORM',
  'TI REGALA': 'GIVES YOU',
  'Hai vinto lo scontro: peschi una carta in più.': 'You won the showdown: you draw an extra card.',

  // fine partita ed esperienza
  'HAI PERSO!': 'YOU LOST!',
  'HAI VINTO!': 'YOU WON!',
  Rivincita: 'Rematch',
  'Toccava a te e non avevi più carte.': 'It was your turn and you had no cards left.',
  'Sei uscito dalla partita.': 'You left the game.',
  'Sei l’ultimo rimasto al tavolo.': 'You’re the last one at the table.',
  Esperienza: 'Experience',
  'Livello su!': 'Level up!',
  'Esperienza guadagnata': 'Experience earned',
  'Partita giocata': 'Game played',
  Vittoria: 'Victory',
  'Ultimo rimasto!': 'Last one standing!',

  // mosse e chat
  'Mosse e chat': 'Moves and chat',
  Mosse: 'Moves',
  Chat: 'Chat',
  Riduci: 'Minimize',
  'Mosse della partita': 'Game moves',
  Messaggi: 'Messages',
  'Qui finiscono le mosse.': 'Moves show up here.',
  'Nessun messaggio. Saluta il tavolo.': 'No messages. Say hi to the table.',
  'Reazioni rapide': 'Quick reactions',
  'Scrivi un messaggio': 'Write a message',
  'Scrivi al tavolo…': 'Write to the table…',
  Invia: 'Send',
  'Bugiardo!': 'Liar!',
  Fidati: 'Trust me',
  'Fidati 😇': 'Trust me 😇',
  'Mmm…': 'Hmm…',
  'Che fortuna!': 'Lucky!',
  Ops: 'Oops',
  GG: 'GG',

  // opzioni
  Chiudi: 'Close',
  Suono: 'Sound',
  Generale: 'Master',
  Effetti: 'Effects',
  Musica: 'Music',
  'Musica di sottofondo': 'Background music',
  Muto: 'Mute',
  spento: 'off',
  Schermo: 'Screen',
  'Effetto CRT': 'CRT effect',
  'Intensità CRT': 'CRT intensity',
  'Scorrimento lento della luminosità': 'Slow brightness roll',
  Animazioni: 'Animations',
  'Ridotte: niente scosse né oscillazioni': 'Reduced: no shaking or wobbling',
  'Velocità delle animazioni': 'Animation speed',
  Tasti: 'Keys',
  'scegli una carta della mano': 'pick a card from your hand',
  'scegli l’animale da dire': 'pick the animal to claim',
  'Invio, Esc': 'Enter, Esc',
  'conferma, annulla': 'confirm, cancel',
  'è vero, non è vero, passa': 'true, not true, pass',
  'Restano salvate in questo browser.': 'Saved in this browser.',
  Lingua: 'Language',
  'Piattole, partita in corso': 'Piattole, game in progress',
  '(di turno)': '(their turn)',
  'Giocatori al tavolo': 'Players at the table',
  su: 'of',
  da: 'from',
  'Musica:': 'Music:',
  'carte in mano': 'cards in hand',
  'Il server non risponde su': 'The server isn’t answering at',
  '. È acceso?': '. Is it running?',

  // regole
  'Il mazzo ha 64 carte: otto bestiacce, otto carte ciascuna. Si distribuisce tutto, qualche carta resta da parte coperta.':
    'The deck has 64 cards: eight critters, eight cards each. Everything is dealt; a few cards stay aside face down.',

  // messaggi del server e del client
  'Non sei connesso al server. Riprovo…': 'You’re not connected to the server. Retrying…',
  'Questa identità è stata aperta in un’altra scheda.': 'This identity was opened in another tab.',
  'Inserisci un nickname.': 'Enter a nickname.',
  'Sessione scaduta: la stanza non esiste più.': 'Session expired: the room no longer exists.',
  'La partita è già in corso.': 'The game is already in progress.',
  'La partita è già iniziata.': 'The game has already started.',
  'La partita in questa stanza è già iniziata.': 'The game in this room has already started.',
  'La partita è finita.': 'The game is over.',
  'La partita non è finita.': 'The game isn’t over.',
  'Nessuna partita in corso.': 'No game in progress.',
  'Non sei in una stanza.': 'You’re not in a room.',
  'Solo l’host può avviare la partita.': 'Only the host can start the game.',
  'Solo chi ha aperto la stanza può cambiarlo.': 'Only the room’s host can change this.',
  'Il messaggio è vuoto.': 'The message is empty.',
  'Messaggio non valido.': 'Invalid message.',
  'Piano: un messaggio alla volta.': 'Easy: one message at a time.',
  'Piano: una reazione alla volta.': 'Easy: one reaction at a time.',
  'Reazione non valida.': 'Invalid reaction.',
  'Bot non trovato.': 'Bot not found.',
  'Difficoltà non valida.': 'Invalid difficulty.',
  'Modalità non valida.': 'Invalid mode.',
  'Ordine dei turni non valido.': 'Invalid turn order.',
  'Non è il tuo turno.': 'It’s not your turn.',
  'Non tocca a te.': 'It’s not your turn.',
  'Quella carta non è nella tua mano.': 'That card isn’t in your hand.',
  'Non puoi dare la carta a te stesso.': 'You can’t give the card to yourself.',
  'Non puoi passarla a te stesso.': 'You can’t pass it to yourself.',
  'Giocatore non valido.': 'Invalid player.',
  'Animale non valido.': 'Invalid animal.',
  'Risposta non valida.': 'Invalid answer.',
  'Adesso non si offrono carte: c’è una carta in viaggio.': 'You can’t offer now: a card is on its way.',
  'La carta non è per te.': 'The card isn’t for you.',
  'Prima di passarla devi guardarla.': 'You must look at it before passing it.',
  'Hai guardato la carta: ora devi passarla.': 'You looked at the card: now you must pass it.',
  'Quel giocatore ha già visto la carta.': 'That player has already seen the card.',
  'Tutti gli altri hanno già visto la carta: devi accettare la sfida.': 'Everyone else has seen the card: you must take the challenge.',
  'In 2 giocatori non si può passare.': 'With 2 players you can’t pass.',
  'Non c’è nessuna carta da girare.': 'There’s no card to turn over.',
  'Non c’è nessuna carta da guardare.': 'There’s no card to look at.',
  'Non c’è nessuna carta da passare.': 'There’s no card to pass.',
  'Non c’è nessuna carta da regalare.': 'There’s no card to give.',
  'Se non è vero, non può essere l’animale dichiarato.': 'If it’s not true, it can’t be the claimed animal.',
  'In questa modalità non si ruba.': 'No stealing in this mode.',
  'In questa modalità non si trasforma.': 'No transforming in this mode.',
  'Hai già rubato tutte le volte che potevi.': 'You’ve already stolen as many times as you could.',
  'Hai già usato tutte le trasformazioni.': 'You’ve used all your transformations.',
  'Ha troppe poche carte per rubargliene una.': 'They have too few cards to steal one.',
  'Puoi rubare solo nel tuo turno.': 'You can only steal on your turn.',
  'Puoi trasformare solo nel tuo turno.': 'You can only transform on your turn.',
  'Puoi trasformare solo una carta che hai davanti.': 'You can only transform a card in front of you.',
  'Giocatori duplicati.': 'Duplicate players.',
  'Troppe carte a testa per questo mazzo.': 'Too many cards each for this deck.',
};

// ---------- frasi a schema ----------
type Rule = [RegExp, (...m: string[]) => string];
const N = '(.+?)';
const NU = '([^\\n]+?)';
const RULES: Rule[] = [
  // progressi da importare
  [/^Livello (\d+) → livello (\d+)(?:, nome «(.+)»)?\. Premi di nuovo per confermare\.$/, (_, a, b, n) => `Level ${a} → level ${b}${n ? `, name “${n}”` : ''}. Press again to confirm.`],
  // dichiarazione seguita da altro testo («È un Ratto. A chi la passi?…»)
  [new RegExp(`^(È (?:un|uno|una) (?:${ANIMAL_RE}))\\. (.+)$`), (_, a, b) => `${claimEn(a)}. ${tr(b)}`],
  // stato
  [new RegExp(`^Turno di ${N}$`), (_, a) => `${a}’s turn`],
  [new RegExp(`^Finita\\. Vince ${N}\\.$`), (_, a) => `Over. ${a} wins.`],
  [new RegExp(`^Finita\\. Ha perso ${N}\\.$`), (_, a) => `Over. ${a} lost.`],
  [new RegExp(`^Tocca a te\\. ${N} dice (${ANIMAL_RE}): ci credi\\?$`), (_, a, b) => `Your turn. ${a} says ${ANIMAL_WORDS[b]}: do you believe it?`],
  [new RegExp(`^Hai visto giusto! Regala una carta a ${N}\\.$`), (_, a) => `Spot on! Give a card to ${a}.`],
  [new RegExp(`^${N} regala una carta a ${N}\\.$`), (_, a, b) => `${a} gives a card to ${b}.`],
  [new RegExp(`^${N} deve rispondere a ${N}\\.$`), (_, a, b) => `${a} must answer ${b}.`],
  [new RegExp(`^${N} sceglie una carta\\.$`), (_, a) => `${a} picks a card.`],
  [/^(\d+) secondi per giocare$/, (_, a) => `${a} seconds to play`],
  // stanza
  [new RegExp(`^ha aperto · ${N}$`), (_, a) => `host · ${tr(a)}`],
  [/^Manca il pronto di (.+)\.$/, (_, a) => `Waiting for ${a} to be ready.`],
  [/^(\d+) su (\d+)$/, (_, a, b) => `${a} of ${b}`],
  [/^(Aperta|Chiusa|Chiusa con password) · (\d+) carte a testa · perde a (\d+) uguali(?: · (\d+) bot)?$/, (_, o, a, b, c) => `${({ Aperta: 'Open', Chiusa: 'Closed', 'Chiusa con password': 'Locked' } as Record<string, string>)[o]} · ${a} cards each · lose at ${b} matching${c ? ` · ${c} bots` : ''}`],
  [/^La stanza ([A-Z]+) è chiusa con una password\.$/, (_, c) => `Room ${c} is locked with a password.`],
  [/^(\d+) giocatori su (\d+)$/, (_, a, b) => `${a} players of ${b}`],
  [/^(\d+) animali, (\d+) carte ciascuno: (\d+) in tutto\. (.+)$/, (_, a, b, c, d) => `${a} animals, ${b} cards each: ${c} in all. ${tr(d)}`],
  [/^(.+), carta (\d+)$/, (_, a, b) => `${tr(a)}, card ${b}`],
  [/^(\d+) carte a testa · perde a (\d+) uguali(?: · (\d+) bot)?$/, (_, a, b, c) => `${a} cards each · lose at ${b} matching${c ? ` · ${c} bots` : ''}`],
  [/^(.+?) · a turni$/, (_, a) => `${tr(a)} · in rotation`],
  [
    /^(\d+) carte a testa(?:, (\d+) (?:messa|messe) da parte)?\. Perde chi ha davanti (\d+) carte uguali(\. In due non si passa)?\.(.*)$/,
    (_, a, b, c, d, e) =>
      `${a} cards each${b ? `, ${b} set aside` : ''}. Whoever has ${c} matching cards in front loses${d ? '. With two you can’t pass' : ''}.${e ? ' ' + tr(e.trim()) : ''}`,
  ],
  [/^Togli (.+)$/, (_, a) => `Remove ${a}`],
  [/^codice (.+)$/, (_, a) => `code ${a}`],
  [/^Sei al livello (\d+), (\d+)% verso il prossimo$/, (_, a, b) => `You’re level ${a}, ${b}% to the next`],
  [/^Livello (\d+)$/, (_, a) => `Level ${a}`],
  [/^(\d+) vinte$/, (_, a) => `${a} won`],
  [/^Versione (.+)$/, (_, a) => `Version ${a}`],
  [/^Il server non risponde su (.+)\. È acceso\?$/, (_, a) => `The server isn’t answering at ${a}. Is it running?`],
  // partita
  [/^Offri a (.+)$/, (_, a) => `Offer to ${a}`],
  [/^La passi a (.+)\.$/, (_, a) => `You pass it to ${a}.`],
  [/^Dalla a (.+)$/, (_, a) => `Give it to ${a}`],
  [/^Ruba \((\d+)\)$/, (_, a) => `Steal (${a})`],
  [/^Muta \((\d+)\)$/, (_, a) => `Transform (${a})`],
  [new RegExp(`^Regala (${ANIMAL_RE})$`), (_, a) => `Give ${ANIMAL_WORDS[a]}`],
  [new RegExp(`^(${ANIMAL_RE}) \\(tasto (\\d)\\)$`), (_, a, b) => `${ANIMAL_WORDS[a]} (key ${b})`],
  [/^Tasto (\d)$/, (_, a) => `Key ${a}`],
  [/^(\d+) carte in mano$/, (_, a) => `${a} cards in hand`],
  [/^L'hanno vista: (.+)$/, (_, a) => `Seen by: ${a.replace(/\btu\b/, 'you')}`],
  [/^\((\d+\+?) nuovi\)$/, (_, a) => `(${a} new)`],
  [/^(Risposte giuste|Avversari fregati|Sopravvissuto a) ×(\d+)$/, (_, a, b) => `${{ 'Risposte giuste': 'Right answers', 'Avversari fregati': 'Opponents fooled', 'Sopravvissuto a': 'Outlasted' }[a]} ×${b}`],
  [/^Ultimo rimasto: (.+)\.$/, (_, a) => `Last one standing: ${a}.`],
  [/^Toccava a (.+) e non aveva più carte\.$/, (_, a) => `It was ${a}’s turn and they had no cards left.`],
  [/^(.+) è uscito dalla partita\.$/, (_, a) => `${a} left the game.`],
  [new RegExp(`^(Hai|${N} ha) davanti (\\d+) (${ANIMAL_RE})\\.$`), (_, w, who, n, a) => `${w === 'Hai' ? 'You have' : `${who} has`} ${n} ${ANIMAL_WORDS[a]} in front.`],
  [new RegExp(`^(Hai|${N} ha) troppe carte uguali\\.$`), (_, w, who) => `${w === 'Hai' ? 'You have' : `${who} has`} too many matching cards.`],
  [/^Ha perso (.+?)\. (.+)$/, (_, a, b) => `${a} lost. ${tr(b)}`],
  [
    new RegExp(`^(Attento: hai|${N} ha) (\\d+) (${ANIMAL_RE}) davanti: ancora uno e (perdi|perde)\\.$`),
    (_, w, who, n, a) => `${w.startsWith('Attento') ? 'Careful: you have' : `${who} has`} ${n} ${ANIMAL_WORDS[a]} in front: one more and ${w.startsWith('Attento') ? 'you lose' : 'they lose'}.`,
  ],
  [/^, davanti: (.+)$/, (_, a) => `, in front: ${animalsEn(a)}`],
  [/^, nessuna carta davanti$/, () => ', no cards in front'],
  [/^: (\d+) carte in mano$/, (_, a) => `: ${a} cards in hand`],
  // scritte che esplodono al centro (maiuscole)
  [/^TI HA SCOPERTO!$/, () => 'BUSTED!'],
  [/^CI È CASCATO!$/, () => 'FELL FOR IT!'],
  [/^INDOVINATO!$/, () => 'GOT IT!'],
  [/^SBAGLIATO!$/, () => 'WRONG!'],
  [new RegExp(`^${NU} LA PRENDE$`), (_, a) => `${a} TAKES IT`],
  [new RegExp(`^${NU} HA VISTO GIUSTO!$`), (_, a) => `${a} SAW RIGHT!`],
  [new RegExp(`^${NU}: TEMPO SCADUTO$`), (_, a) => `${a}: TIME’S UP`],
  [new RegExp(`^(TI PRENDI|SI PRENDE) (${ANIMAL_UP_RE})$`), (_, a, b) => `${a === 'TI PRENDI' ? 'YOU TAKE' : 'TAKES'} ${ANIMAL_UP[b]}`],
  [new RegExp(`^${NU} TRASFORMA$`), (_, a) => `${a} TRANSFORMS`],
  [new RegExp(`^(${ANIMAL_UP_RE}) → (${ANIMAL_UP_RE})$`), (_, a, b) => `${ANIMAL_UP[a]} → ${ANIMAL_UP[b]}`],
  [new RegExp(`^${NU} (TI REGALA|REGALA A ${NU})$`), (_, a, b, c) => (b === 'TI REGALA' ? `${a} GIVES YOU` : `${a} GIVES ${c}`)],
  [/^RUBI A (.+)!$/, (_, a) => `YOU STEAL FROM ${a}!`],
  [/^(.+) TI RUBA UNA CARTA!$/, (_, a) => `${a} STEALS A CARD FROM YOU!`],
  [/^(.+) RUBA A (.+)$/, (_, a, b) => `${a} STEALS FROM ${b}`],
  [/^(.+) È FUORI!$/, (_, a) => `${a} IS OUT!`],
  [new RegExp(`^Non è vero: è (?:un|uno|una) (${ANIMAL_RE})!$`), (_, a) => `Not true: it’s a ${ANIMAL_WORDS[a]}!`],
  [new RegExp(`^«Non è vero, è (${ANIMAL_RE})»$`), (_, a) => `“Not true, it’s a ${ANIMAL_WORDS[a]}”`],
  [new RegExp(`^«(È (?:un|uno|una) (?:${ANIMAL_RE}))»$`), (_, a) => `“${claimEn(a)}”`],
  // registro delle mosse e messaggi del server
  [/^(.+) ha creato la stanza\.$/, (_, a) => `${a} created the room.`],
  [/^(.+) ha aperto la stanza ([A-Z]+)\.$/, (_, a, b) => `${a} opened room ${b}.`],
  [/^(.+) entra nella stanza\.$/, (_, a) => `${a} joins the room.`],
  [/^(.+) è entrato\.$/, (_, a) => `${a} joined.`],
  [/^(.+) è uscito\.$/, (_, a) => `${a} left.`],
  [/^(.+) è tornato\.$/, (_, a) => `${a} is back.`],
  [/^(.+) si è disconnesso\.$/, (_, a) => `${a} disconnected.`],
  [/^(.+) ha lasciato la stanza \(disconnesso\)\.$/, (_, a) => `${a} left the room (disconnected).`],
  [/^(.+) ha lasciato la stanza\.$/, (_, a) => `${a} left the room.`],
  [/^(.+) è stato tolto dalla stanza: non è tornato\.$/, (_, a) => `${a} was removed from the room: they didn’t come back.`],
  [/^(.+) ora è l'host\.$/, (_, a) => `${a} is now the host.`],
  [/^(.+) \(bot (facile|normale|difficile)\) si siede al tavolo\.$/, (_, a, b) => `${a} (${EXACT[b]} bot) sits at the table.`],
  [/^(.+) \(bot\) si alza dal tavolo\.$/, (_, a) => `${a} (bot) leaves the table.`],
  [/^(.+) \(bot\) si è seduto\.$/, (_, a) => `${a} (bot) sat down.`],
  [/^(.+) (?:chiede|vuole) la rivincita\.$/, (_, a) => `${a} wants a rematch.`],
  [/^Partita iniziata con (\d+) giocatori: (\d+) carte a testa\.$/, (_, a, b) => `Game started with ${a} players: ${b} cards each.`],
  [/^(\d+) messe da parte coperte\.$/, (_, a) => `${a} set aside face down.`],
  [/^Modalità: (.+)\.$/, (_, a) => `Mode: ${tr(a)}.`],
  [/^Modalità: (.+), a turni\.$/, (_, a) => `Mode: ${tr(a)}, in rotation.`],
  [/^Turni: (.+)\.$/, (_, a) => `Turns: ${tr(a.charAt(0).toUpperCase() + a.slice(1)).toLowerCase()}.`],
  [/^Bot: difficoltà (.+)\.$/, (_, a) => `Bots: ${tr(a)} difficulty.`],
  [/^Inizia (.+)\.$/, (_, a) => `${a} starts.`],
  [new RegExp(`^${N} dà una carta a ${N}: «(.+)»\\.$`), (_, a, b, c) => `${a} gives a card to ${b}: “${claimEn(c)}”.`],
  [new RegExp(`^${N} la passa a ${N}: «(.+)»\\.$`), (_, a, b, c) => `${a} passes it to ${b}: “${claimEn(c)}”.`],
  [/^(.+) guarda la carta per passarla\.$/, (_, a) => `${a} looks at the card to pass it.`],
  [new RegExp(`^${N} dice (.+): era (${ANIMAL_RE})\\.$`), (_, a, b, c) => `${a} says ${tr(b)}: it was a ${ANIMAL_WORDS[c]}.`],
  [/^Ha indovinato! La carta va a (.+)\.$/, (_, a) => `Right! The card goes to ${a}.`],
  [/^Ha sbagliato! La carta resta a (.+)\.$/, (_, a) => `Wrong! The card stays with ${a}.`],
  [/^Ha indovinato anche l'animale: regala una carta a (.+)\.$/, (_, a) => `Guessed the animal too: gives a card to ${a}.`],
  [/^(.+) è fuori!$/, (_, a) => `${a} is out!`],
  [/^(.+) ruba una carta a (.+)\.$/, (_, a, b) => `${a} steals a card from ${b}.`],
  [new RegExp(`^${N} trasforma (${ANIMAL_RE}) in (${ANIMAL_RE})\\.$`), (_, a, b, c) => `${a} turns a ${ANIMAL_WORDS[b]} into a ${ANIMAL_WORDS[c]}.`],
  [new RegExp(`^${N} regala (${ANIMAL_RE}) a ${N}\\.$`), (_, a, b, c) => `${a} gives a ${ANIMAL_WORDS[b]} to ${c}.`],
  [new RegExp(`^Tempo scaduto per ${N}(?:: si prende davanti (${ANIMAL_RE}))?\\.?$`), (_, a, b) => `Time’s up for ${a}${b ? `: takes a ${ANIMAL_WORDS[b]} in front` : ''}.`],
  [/^(.+) perde: deve iniziare il turno ma non ha più carte in mano\.$/, (_, a) => `${a} loses: they must start the turn but have no cards left.`],
  [/^(.+) perde: ha abbandonato la partita\.$/, (_, a) => `${a} loses: they abandoned the game.`],
  [new RegExp(`^${N} perde: ha davanti (\\d+) (${ANIMAL_RE})\\.(.*)$`), (_, a, n, b, rest) => `${a} loses: ${n} ${ANIMAL_WORDS[b]} in front.${rest ? ' ' + tr(rest.trim()) : ''}`],
  [/^(.+) perde: ha davanti troppe carte uguali\.(.*)$/, (_, a, rest) => `${a} loses: too many matching cards in front.${rest ? ' ' + tr(rest.trim()) : ''}`],
  [/^Vince (.+), l'ultimo rimasto!$/, (_, a) => `${a} wins, the last one standing!`],
  [/^La stanza (.+) non esiste\.$/, (_, a) => `Room ${a} doesn’t exist.`],
  [/^La stanza è piena: al massimo (\d+) giocatori\.$/, (_, a) => `The room is full: at most ${a} players.`],
  [/^Massimo (\d+) caratteri\.$/, (_, a) => `At most ${a} characters.`],
  [/^Servono da (\d+) a (\d+) giocatori\.$/, (_, a, b) => `You need ${a} to ${b} players.`],
  [/^Carte a testa: da (\d+) a (\d+)\.$/, (_, a, b) => `Cards each: ${a} to ${b}.`],
  [/^Carte uguali per perdere: da (\d+) a (\d+)\.$/, (_, a, b) => `Matching cards to lose: ${a} to ${b}.`],
  [/^Giocatore sconosciuto: (.+)$/, (_, a) => `Unknown player: ${a}`],
];

/** Traduce una riga; quello che non conosce lo lascia com'è. */
export function tr(line: string): string {
  if (!line) return line;
  const hit = EXACT[line];
  if (hit !== undefined) return hit;
  for (const [re, fn] of RULES) {
    const m = re.exec(line);
    if (m) return fn(...(m as unknown as string[]));
  }
  // frasi con dentro solo una dichiarazione o un animale («È UN RATTO»)
  const a = animalsEn(line);
  return a;
}

/** Traduce un testo intero: riga per riga, tenendo gli spazi attorno. */
export function translateText(text: string): string {
  if (!/[A-Za-zÀ-ù]/.test(text)) return text;
  return text
    .split('\n')
    .map((part) => {
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(part)!;
      return m[1] + tr(m[2]!) + m[3];
    })
    .join('\n');
}

// ---------- traduzione dello schermo ----------
const ATTRS = ['aria-label', 'title', 'placeholder', 'aria-valuetext', 'alt'];
const done = new WeakMap<Node, string>();

function skip(el: Element | null): boolean {
  return !!el?.closest('[translate="no"], .msg-text, script, style, textarea, input');
}

function fixText(n: Text): void {
  const v = n.nodeValue ?? '';
  if (done.get(n) === v) return;
  if (skip(n.parentElement)) return;
  const out = translateText(v);
  done.set(n, out);
  if (out !== v) n.nodeValue = out;
}

function fixAttrs(el: Element): void {
  if (skip(el.parentElement) && el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const out = translateText(v);
    if (out !== v) el.setAttribute(a, out);
  }
}

function walk(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) return fixText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  fixAttrs(root as Element);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = it.nextNode(); n; n = it.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) fixText(n as Text);
    else fixAttrs(n as Element);
  }
}

/** In inglese: traduce lo schermo e continua a tradurre quello che cambia. */
export function installTranslator(): void {
  document.documentElement.lang = lang();
  if (lang() !== 'en') return;
  document.title = 'Piattole';
  walk(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') fixText(m.target as Text);
      else if (m.type === 'attributes') fixAttrs(m.target as Element);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/** Cambia lingua: si ricarica, così tutto riparte già nella lingua giusta (la stanza resta). */
export function setLang(l: Lang): void {
  if (l === lang()) return;
  useSettings.getState().set({ lang: l });
  location.reload();
}
