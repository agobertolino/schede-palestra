# DESIGN

Reading this as: strumento personale per segnare l'allenamento in sala pesi, usato con una mano tra una serie e l'altra, in stile "ghisa e gesso" (la lavagna di una palestra), dial ENERGY 2 / RHYTHM 2 / MOTION 1.

Ogni scelta ha il suo motivo accanto. Se una scelta cambia, cambia qui prima che nel codice.

## Struttura
- Niente barra in basso: in alto ci sono solo due nomi, OGGI e LA MIA. La zona del pollice resta al recupero e al pulsante della serie.
- Oggi e' la scheda che prepara Claude giorno per giorno (`programma.json`). Se per oggi non c'e', lo dice e offre "Controlla di nuovo" (o la strada per collegare il repository) e il passaggio a La mia.
- La mia si sceglie una volta al giorno: un modello (le schede di Impostazioni, all'inizio Upper, Full body, Lower) oppure "Parti da zero", scheda vuota che si riempie in palestra. Il nome della scelta sta in cima alla seduta con "Cambia". Il giorno dopo si riparte dalla scelta.
- Impostazioni in alto a destra. Dentro: Schede (i modelli di La mia), Programma (solo se collegato), Storico, Consigli, Recupero, Aspetto, Dati, Sincronizzazione, App. Sono cose che si toccano di rado.
- Lo swipe indietro di iOS risale di un livello, non esce dall'app.

## Allenamento
- Un esercizio aperto alla volta. Gli altri sono righe chiuse con nome, schema e tacche: si vede tutta la seduta senza scorrere tre schermate.
- Dentro l'esercizio aperto una sola serie e' in modifica: peso e reps con i pulsanti meno e piu' (passo del carico preso dall'attrezzo) e un unico pulsante giallo "Serie fatta". Scrivere a mano resta possibile.
- Dopo "Serie fatta" parte il recupero e si passa da soli alla serie dopo. Finito l'esercizio si apre il prossimo da fare.
- In cima il conto della seduta: serie fatte sul totale e una striscia di tacche, una per serie, raggruppate per esercizio. La striscia resta fissa sotto la testata mentre scorri (prende un filo di bordo solo quando e' attaccata), cosi' si vede dove sei in qualunque esercizio; nell'esercizio aperto le tacche vuote hanno il bordo piu' marcato.
- Se Cowork ha preparato il giorno, sotto il conto c'e' una riga calma con la sua nota ("Preparata da Claude" in Oggi, "In programma oggi" se in La mia hai scelto la stessa scheda): testo, nessun riquadro colorato. L'esercizio preparato dice "Preparato per oggi" al posto del consiglio.
- Ogni esercizio ha una nota, per te e per Claude: icona piccola a destra della testata (area di tocco 44), anche nelle righe chiuse, con una tacca piena quando c'e' del testo. La nota sta nella seduta e finisce nel repository. L'ultima volta che hai fatto l'esercizio, la sua nota compare sopra le serie come promemoria, solo se l'ultima volta ne hai scritta una. Una nota basta a salvare l'esercizio anche senza serie (saltato per un dolore).
- Gli esercizi si aggiungono dal "+" tra le righe e si tolgono dal cestino dell'esercizio aperto. In fondo alla lista non c'e' piu' il pulsante "Aggiungi esercizio": c'e' l'ultimo "+". Resta il pulsante pieno solo quando la scheda e' vuota.
- I nomi degli esercizi sono in italiano. Il nome inglese resta negli alias, cosi' una seduta gia' segnata si ritrova.
- Lo stesso esercizio conta su tutte le schede, misurato sul carico solito di ciascuna (il piu' alto dell'ultima volta). 60 kg nel full body e 110 kg nel lower sono entrambi il solito: una giornata leggera in uno non fa scrivere "sotto il tuo solito" nell'altro. I chili sul bilanciere restano quelli della scheda.
- Il consiglio tiene conto degli esercizi che nella scheda vengono prima: i muscoli stanno nel catalogo (`muscoli`, peso 1 o 0,5) e non compaiono da nessuna parte. Se la seduta e' quella di sempre non cambia nulla; cambia quando un esercizio prima e' andato storto, ne salti uno, o ne aggiungi uno.
- Il consiglio e' una riga sola sopra le serie, con "Applica". L'etichetta dice da dove viene: "Consiglio" quando parla la regola fissa, "Stima su N sedute" quando parla la stima della forza (dalla terza seduta con quell'esercizio). Dopo ogni "Serie fatta" la stima si rifa' sulle serie che restano; se la giornata si scosta dal solito la frase lo dice in testa ("Oggi sei sotto il tuo solito: ..."). Niente percentuali ne' grafici: in palestra serve un carico e un numero di reps.
- In Impostazioni, "Consigli" spiega in due frasi come nasce il consiglio e, con almeno 20 serie di confronto nello storico, dice di quante reps sbaglia la stima, di quanto sbaglierebbe senza gli esercizi fatti prima, e di quanto sbaglia chi si aspetta le reps dell'ultima volta. E' un conto fatto sul telefono con i dati di chi lo usa: se la stima non batte "come l'ultima volta", si legge li'.

## Recupero
- Fascia attaccata al bordo basso, larga quanto lo schermo: tempo grande, durata (1:30, 2:00, 3:00 a rotazione), Musica, nascondi, Salta.
- Nascosto diventa una pillola in basso a destra. A tempo scaduto la fascia si riempie di giallo e dice "Si riparte".

## Colori (token in `:root`)
- Base ghisa: nero caldo `#121110`, superfici `#1b1a18` e `#272522`. Testo gesso `#f3f0e9`, secondario `#aaa499`.
- Un solo accento: giallo segnale `#ffd21f`, sempre come riempimento con testo scuro `#16140d`. Vuol dire "fatto" oppure "il gesto che fa avanzare la seduta". Non si usa per decorare.
- Scelte neutre (tema, filtri, durata) si segnano invertendo gesso e ghisa, non col giallo.
- Rosso solo per togliere o eliminare. Niente verde: il fatto e' gia' il giallo.
- Tema chiaro su carta `#f2efe8`. Li' il giallo ha un bordo ambra `#8f7100` e le linee di accento diventano ambra `#6f5600`, perche' giallo su carta non si distingue.
- Niente gradienti, glow, blur.

## Tipografia
- Barlow Condensed (600, 700) per numeri, nomi degli esercizi, nomi delle schede e pulsante primario: cifre strette da tabellone che entrano tra due pulsanti da 52 px.
- Barlow (400, 500, 600) per il resto: stessa famiglia, leggibile da lontano.
- I file stanno in `fonts/` (licenza OFL), cosi' l'app funziona offline.
- Scala: 13 etichette, 15 secondario, 17 corpo, 22 nome esercizio, 24 schede, 34 valori della serie, 40 tempo, 52 conto della seduta.
- Maiuscolo solo su nomi delle schede, titoli di sezione e pulsante primario, senza spaziatura larga.

## Forma
- Raggi: 6 (tacche), 12 (pulsanti, campi, riquadri), 20 (foglio di ricerca), 999 per la pillola del recupero e per il tondino (vedi Pulsanti).
- Spazi su scala 4: 4, 8, 12, 16, 24, 32.
- Ombra solo sulla pillola del recupero, l'unica cosa che galleggia.
- Bersagli di tocco almeno 44 px; pulsanti meno e piu' 52 px; primario 56 px.
- Icone disegnate a tratto squadrato, coerenti con il carattere.

## Pulsanti
- Primario: giallo pieno, uno per schermata.
- Tonale: superficie `--sup2`, per le azioni di contorno.
- Testo: senza fondo, per le azioni rare. In rosso se toglie qualcosa.
- Tondino: cerchio con bordo sottile e glifo a tratto squadrato, mai pieno e mai giallo. Il "+" (28 px, area di tocco 44) sta sulla linea tra due esercizi e aggiunge un esercizio in quel punto, quindi anche in cima e in fondo alla lista. Il cestino (44 px, rosso) toglie l'esercizio aperto e chiede conferma. Il motivo: aggiungere e togliere sono gesti di contorno e si fanno nel punto in cui il cambiamento avviene, senza un pulsante con la scritta ogni volta. Il tondino e' l'unico cerchio dell'interfaccia insieme alla pillola del recupero. Compromesso noto: l'area di tocco del "+" entra di 22 px nelle due righe vicine, solo al centro (44 px di larghezza): un tocco al centro e a meno di 22 px dalla linea tra due righe aggiunge un esercizio invece di aprire la riga. Il foglio si chiude con un tocco e la riga si apre da ogni altro punto.
- Rosso pieno: solo dentro una conferma.

## Testi
Italiano, frasi brevi, infinito sui pulsanti (Aggiungi, Togli, Salta). Niente trattini lunghi, niente emoji, niente frasi motivazionali.

## Movimento
Solo funzionale: pressione dei pulsanti (scala 0.97, 90 ms), barra del recupero, riempimento della tacca. Tutto fermo con `prefers-reduced-motion`.

## Motivo identitario
La tacca: un quadratino per ogni serie. Vuota e' da fare, gialla e' fatta. Torna nel conto in cima, nelle righe degli esercizi, nel numero della serie e nello storico.
