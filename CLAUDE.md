# Schede palestra

PWA vanilla JS (nessun build) per segnare gli allenamenti. File: `index.html`, `style.css`, `app.js` (un'unica IIFE), `sw.js`, `schede.json`, `catalogo.json`, `fonts/` (Barlow e Barlow Condensed, licenza OFL).

## Convenzioni
- Testi dell'interfaccia e nomi di funzioni/variabili in italiano; nomi degli esercizi in inglese (i vecchi nomi restano negli `alias`).
- Dati in localStorage con chiavi `sp.*` (vedi `K` in `app.js`). Non cambiare la struttura dei dati senza migrazione.
- Ad ogni rilascio incrementare `CACHE` in `sw.js` (service worker cache-first). Ogni file nuovo va aggiunto a `FILES`, altrimenti offline manca.
- Il tasto "Aggiorna l'app" (Impostazioni) rifa il download dei `FILES` con `cache: 'reload'` e ricarica: un file nuovo va in `FILES` anche per questo. La versione mostrata e' il numero in `CACHE`.
- In `app.js` i pulsanti dentro `main` portano `data-az="nome"` e l'azione sta nella tabella `AZIONI`.
- Sincronizzazione (opzionale): i dati stanno in un repository GitHub **privato** scelto dall'utente (token fine-grained in `sp.sync`, solo sul telefono). Chiavi nuove: `sp.sync`, `sp.programma`, `sp.eliminate`. File nel repo dati: `schede.json`, `programma.json` (scritto da Cowork, l'app lo legge soltanto), `sedute/AAAA-MM.json` (unione per `id` con lapidi in `eliminate`), `LEGGIMI.md` (copia di `DATI.md`, che e' il formato per Cowork: tienilo allineato quando cambia un formato). Mai mettere dati dello storico o token in questo repo pubblico.
- `main` e' il sito pubblicato: si lavora su un branch e si fa merge su `main` solo quando l'utente chiede di pubblicare.

## UI
La direzione visiva e' in `DESIGN.md`. Per lavori su interfaccia o testi usa le skill antislop in `.claude/skills/` (modalita' "during").
