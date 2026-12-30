# Schede palestra

PWA vanilla JS (nessun build) per segnare gli allenamenti. File: `index.html`, `style.css`, `app.js` (un'unica IIFE), `motore.js` (stima dei carichi), `sw.js`, `schede.json`, `catalogo.json`, `fonts/` (Barlow e Barlow Condensed, licenza OFL).

## Convenzioni
- Testi dell'interfaccia e nomi di funzioni/variabili in italiano; nomi degli esercizi in italiano (il nome inglese e i nomi vecchi restano negli `alias`).
- Dati in localStorage con chiavi `sp.*` (vedi `K` in `app.js`). Non cambiare la struttura dei dati senza migrazione.
- Nei campi di testo niente "nome" in `id`, `name`, etichetta o segnaposto: iPhone crede che sia il nome di una persona e propone i contatti (`autocomplete="off"` non basta).
- Ad ogni rilascio incrementare `CACHE` in `sw.js` (service worker cache-first). Ogni file nuovo va aggiunto a `FILES`, altrimenti offline manca.
- Il tasto "Aggiorna l'app" (Impostazioni) rifa il download dei `FILES` con `cache: 'reload'` e ricarica: un file nuovo va in `FILES` anche per questo. La versione mostrata e' il numero in `CACHE`.
- Home con due schede: `tab` e' `'oggi'` (il giorno di `programma.json`; con `esercizi` nel giorno e' la scheda virtuale id `oggi`) o `'mia'` (scelta del giorno in `sp.mia`: un modello di `schede` oppure `libera`, "da zero").
- Note per esercizio: nella bozza stanno in `sp.bozza[scheda].note[chiave]` (la chiave e' quella dell'esercizio, come `esercizi`) e `autosalva` le scrive nella seduta come `nota` dell'esercizio (max 500 caratteri; senza serie e' `serie: []`). Se cambi le chiavi degli esercizi (`modificaScheda`) rimappa anche `note`. Il formato e' in `DATI.md`.
- Nel repository dati ci sono anche `obiettivo.md`, `diario/AAAA-MM.md`, `varianti.md` e `salute/`: file per Claude, l'app non li legge. Si descrivono in `DATI.md` (che l'app copia in `LEGGIMI.md`).
- `oggi()` e' il giorno di allenamento e cambia alle 4 di notte; per l'ora vera si usa `new Date()`. Se il giorno cambia con la pagina aperta ci pensa `giornoCambiato()`.
- Dopo ogni gesto che ridisegna la seduta chiama `tieniSerieAttiva()` (o `portaInVista()` se cambia l'esercizio aperto): "Serie fatta" non deve mai finire sotto la fascia del recupero.
- Esercizi cambiati o tolti oggi: `sp.bozza[scheda].aggiunti[].posto` (chiave di quello sostituito) e `rimossi`. `autosalva` li scrive nella seduta come `alPostoDi` e `saltato`.
- In `app.js` i pulsanti dentro `main` portano `data-az="nome"` e l'azione sta nella tabella `AZIONI`.
- `motore.js` contiene solo conti (niente DOM, niente localStorage) e si prova con `node --test` dalla cartella del progetto (test in `test/`, serve solo Node). `app.js` lo usa in `consiglio()`: sotto le tre sedute con un esercizio, a corpo libero o se `window.Motore` manca valgono le regole di `suggerimento()`. `catalogo.json` ha anche `muscoli` (peso 1 o 0,5): lo usa solo il motore, non si mostra. La forza di un esercizio e' una sola, in frazione del carico solito della scheda (il piu' alto dell'ultima seduta): contano le sedute di tutte le schede, i chili consigliati restano quelli di quella scheda. I numeri in `PARAMETRI` sono ipotesi: se cambiano, i test con gli atleti finti dicono se il consiglio peggiora.
- Sincronizzazione (opzionale): i dati stanno in un repository GitHub **privato** scelto dall'utente (token fine-grained in `sp.sync`, solo sul telefono). Chiavi nuove: `sp.sync`, `sp.programma`, `sp.eliminate`. File nel repo dati: `schede.json`, `programma.json` (scritto da Cowork, l'app lo legge soltanto), `sedute/AAAA-MM.json` (unione per `id` con lapidi in `eliminate`), `LEGGIMI.md` (copia di `DATI.md`, che e' il formato per Cowork: tienilo allineato quando cambia un formato). Mai mettere dati dello storico o token in questo repo pubblico.
- `main` e' il sito pubblicato: si lavora su un branch e si fa merge su `main` solo quando l'utente chiede di pubblicare.
- Dopo il push su `main` la pubblicazione non e' immediata: e' fatta quando il numero di `CACHE` in `sw.js` online e' quello nuovo.

## UI
La direzione visiva e' in `DESIGN.md`. Per lavori su interfaccia o testi usa le skill antislop in `.claude/skills/` (modalita' "during").
