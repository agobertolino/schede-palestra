# Dati di Schede palestra

Questo repository contiene i dati dell'app Schede palestra. L'app sul telefono e Cowork leggono e scrivono gli stessi file: qui sotto trovi il formato e le regole per non pestarsi i piedi.

Il file `LEGGIMI.md` di questo repository è una copia di questo testo, scritta dall'app. Non modificarlo: si aggiorna da solo.

## File

| File | Chi lo scrive | Contenuto |
| --- | --- | --- |
| `schede.json` | telefono e Cowork | le schede di allenamento |
| `programma.json` | Cowork | cosa fare nei prossimi giorni |
| `sedute/AAAA-MM.json` | telefono, e Cowork per correggere | le sedute svolte, un file per mese |
| `LEGGIMI.md` | l'app | questo testo |
| `obiettivo.md` | Claude (e l'utente) | l'obiettivo dell'allenamento e le decisioni prese, una riga per decisione |
| `diario/AAAA-MM.md` | Claude | due frasi per ogni giorno di allenamento |
| `varianti.md` | Claude (e l'utente) | le varianti di serie e tecniche, con quando usarle, evidenze e fonti |
| `salute/` | Claude (`sintesi.md`) | la sintesi dei dati di Apple Salute |

I file `.md` qui sopra sono per Claude e per l'utente: l'app non li legge e non li scrive.

Si lavora sul branch predefinito. Un commit per modifica, con un messaggio breve.

## schede.json

```json
{
  "schede": [
    {
      "id": "upper",
      "nome": "Upper",
      "nota": "",
      "esercizi": [
        {
          "nome": "Panca inclinata con manubri",
          "serie": 4,
          "reps": "2x7-9 + 1x10-12",
          "nota": "",
          "ultimo": [28, 28, 28, 22],
          "ultimoReps": [9, 8, 7, 11],
          "alias": ["Incline Dumbbell Press"]
        }
      ]
    }
  ]
}
```

- Da 1 a 7 schede. `id` è unico e non cambia mai (lo storico e il programma lo usano). Una scheda nuova prende un `id` nuovo, in minuscolo e senza spazi.
- `nome` della scheda: al massimo 24 caratteri.
- Esercizi: nomi in italiano. Il nome inglese sta per primo in `alias`, insieme ai nomi vecchi. Una seduta gia' segnata col nome inglese, e una chiave di `carichi` scritta cosi', restano collegate.
- `serie` è un numero da 1 a 12. `reps` è testo: `"8-12"`, `"2x7-9 + 1x10-12"`, oppure secondi con le virgolette, `"30\""`, per le tenute a tempo.
- `ultimo` (kg) e `ultimoReps` sono gli ultimi carichi noti, serie per serie, usati finché non c'è una seduta nello storico. Si possono omettere.
- Il telefono applica le schede nuove quando non è in corso un allenamento. Se stai preparando una modifica grossa, falla in un commit solo.
- Se modifichi `schede.json` mentre il telefono ha modifiche non inviate, vince il repository.

## programma.json

```json
{
  "giorni": [
    {
      "data": "2026-12-03",
      "scheda": "upper",
      "nota": "Settimana di scarico: tieni 2 reps in riserva.",
      "carichi": {
        "Panca inclinata con manubri": [
          { "kg": 26, "reps": 9 },
          { "kg": 26, "reps": 9 },
          { "kg": 26, "reps": 8 },
          { "kg": 20, "reps": 12 }
        ]
      }
    }
  ]
}
```

- `data` è il giorno, `AAAA-MM-GG`, nel fuso del telefono. `scheda` è l'`id` di una scheda (va bene anche il nome).
- Al posto di `scheda` il giorno può portare i suoi esercizi: `"esercizi": [{ "nome": "Pressa", "serie": 4, "reps": "8-12", "nota": "", "alternaCon": "" }]`, stesso formato di `schede.json` (servono solo `nome`; `serie` e `reps` se mancano vengono dalla scheda che ha quell'esercizio). Facoltativo `"nome"` del giorno, al massimo 24 caratteri, altrimenti si chiama "Oggi". Con `esercizi` la scheda vale solo quel giorno e non tocca `schede.json`; le sedute si salvano con `"scheda": "oggi"`.
- `alternaCon` è facoltativo: il nome dell'esercizio con cui fare una serie a testa. I due devono essere vicini in lista e indicarsi a vicenda. Dopo ogni serie l'app apre l'altro. Vale anche una nota che contiene "Alternato al ..." con l'inizio del nome (per esempio "Alternato al push down"), sempre in tutti e due.
- `nota` è facoltativa: una riga che l'app mostra in alto quel giorno.
- `carichi` è facoltativo. Chiave = nome dell'esercizio (o un suo alias). Ogni voce è una serie, nell'ordine: l'app le inserisce già compilate e il numero di serie di quel giorno segue la lista. Gli esercizi senza voce restano com'è.
- Il giorno preparato compare nella scheda Oggi dell'app, che quel giorno si apre da sola se non ti sei ancora allenato. L'altra scheda, La mia, è per gli allenamenti scelti a mano.
- Tieni solo i giorni futuri e quelli recenti: il file va riscritto per intero.

## sedute/AAAA-MM.json

```json
{
  "sedute": [
    {
      "id": "m4k2x9ab1",
      "data": "2026-12-01T17:32:10.000Z",
      "aggiornata": "2026-12-01T18:41:55.000Z",
      "scheda": "upper",
      "nomeScheda": "Upper",
      "esercizi": [
        {
          "nome": "Trazioni alla sbarra",
          "serie": [
            { "n": 1, "kg": null, "reps": 8 },
            { "n": 2, "kg": null, "reps": 6 }
          ]
        }
      ]
    }
  ],
  "eliminate": []
}
```

- Un file per mese, scelto con i primi 7 caratteri di `data` (UTC). Le date sono ISO 8601 in UTC.
- `id`: lettere, cifre, `-` e `_`, unico. Per una seduta scritta da Cowork va bene qualcosa come `cw-20261201-upper`.
- `aggiornata` è l'ultima modifica. **Se correggi una seduta, aggiorna `aggiornata` all'ora attuale**, altrimenti la versione del telefono, più recente, la sovrascrive.
- `kg` e `reps` sono numeri oppure `null`. `n` parte da 1.
- Un esercizio può avere `nota`: il testo che l'utente ha scritto con il pulsante Nota (fino a 500 caratteri), per esempio un fastidio, una regolazione o la tecnica usata (drop set, rest-pause). Se un esercizio ha una nota ma nessuna serie (saltato per un dolore), `serie` è `[]`. La `nota` della seduta non è la `nota` della scheda o del programma: quelle le scrivi tu, questa l'utente. Se correggi una seduta, lasciala com'è.
- `alPostoDi`: l'utente ha usato "Cambia esercizio". Contiene il nome dell'esercizio preparato che questo sostituisce. Se le serie erano già iniziate, nella seduta ci sono tutti e due.
- `saltato: true` con `serie: []`: l'utente ha tolto di proposito dalla seduta un esercizio previsto. Un esercizio previsto che nella seduta non c'è proprio vale lo stesso come saltato: 0 serie, senza chiedere. Se è stato recuperato un altro giorno, le serie sono nella seduta di quel giorno.
- Il giorno di allenamento finisce alle 4 di notte (ora del telefono): una seduta iniziata la sera e finita dopo mezzanotte è una sola, con la `data` della prima serie. Fino alle 4 vale il giorno di `programma.json` della sera prima.
- `nome` e' quello dell'esercizio come stava in scheda quel giorno. Un nome vecchio, anche inglese, vale se e' negli `alias`.
- Per cancellare una seduta: toglila da `sedute` e aggiungi il suo `id` a `eliminate` nello stesso file. Senza questo passaggio il telefono la rimanda su.
- Una seduta con campi mancanti o sbagliati blocca la sincronizzazione di quel mese (l'app dice quale file): non viene mai cancellata, ma va corretta.

## Obiettivo, diario, varianti e salute

Sono file di testo per orientarsi. Si leggono prima di preparare un giorno.

- `obiettivo.md`: l'obiettivo, i vincoli e il registro delle decisioni. Ogni decisione presa (cambio di volume, un esercizio tolto, uno scarico, una tecnica introdotta) è una riga datata in fondo, con il motivo e il livello di evidenza. Quando cambia l'obiettivo si riscrive la parte in alto e si aggiunge la riga.
- `diario/AAAA-MM.md`: un file per mese, un blocco per giorno di allenamento: `## 2026-12-05 Upper ven 5/12` e sotto due frasi (cosa è andato bene o male, cosa si cambia). Si scrive dalle sedute, dalle note degli esercizi e dalla salute.
- `varianti.md`: nome, spiegazione e quando usare ogni variante. Serve per scegliere, non è obbligatorio usarle.
- `salute/`: l'utente allega lo zip di Apple Salute a Claude in chat (pesa circa 35 MB, il sito GitHub accetta caricamenti fino a 25 MB). Claude scrive i numeri che servono in `salute/sintesi.md` (frequenza a riposo, HRV, sonno, corse). Mai l'`export.xml` né lo zip, se non sotto i 25 MB e solo se l'utente lo vuole.

## Regole per Cowork

0. Prima di tutto: `obiettivo.md`, gli ultimi giorni di `diario/`, le note degli esercizi nelle ultime sedute, e in quelle sedute `saltato` e `alPostoDi`.
1. Leggi il file, cambia solo quello che serve, riscrivilo intero e valido (JSON, non commenti).
2. Non cambiare mai un `id` di scheda o di seduta.
3. Per capire come procede l'allenamento leggi gli ultimi due o tre file in `sedute/`.
4. Per preparare i prossimi giorni scrivi `programma.json` basandoti sullo storico: `kg` e `reps` delle ultime sedute, il range di reps della scheda e la doppia progressione (quando in tutte le serie col carico più alto raggiungi il massimo del range, alza il carico e riparti dal minimo).
5. Il telefono sincronizza all'apertura, quando torna in primo piano e dopo ogni salvataggio. Una tua modifica arriva al telefono alla prossima apertura dell'app.
