'use strict';
// Motore dei carichi: stima la forza su un esercizio dalle serie segnate e propone carico e ripetizioni.
// Qui ci sono solo conti: niente pagina, niente localStorage. Cosi' si prova con Node (cartella test/).
(function (radice) {
  // I valori sono ipotesi ragionevoli, da correggere quando ci sono abbastanza sedute reali per misurarli.
  const PARAMETRI = {
    curva: 30,            // Epley: massimale = kg × (1 + reps a cedimento / 30)
    riserva: 1.5,         // ripetizioni che di solito restano nelle braccia a fine serie
    sigmaSerie: 0.05,     // scarto tra una serie e l'altra, in frazione del carico (una rep vale circa il 2,5%)
    sigmaGiorno: 0.035,   // giornata buona o storta
    derivaForza: 0.006,   // quanto puo' spostarsi la forza vera in un giorno (cresce con la radice dei giorni)
    faticaIniziale: 0.03, // quanto si perde a ogni serie dopo la prima
    sigmaFatica: 0.03,
    derivaFatica: 0.002,
    sigmaIniziale: 0.3,
    seduteMinime: 3,      // sedute con dati utili prima che la stima sostituisca le regole
    probSalita: 0.5,      // per alzare: probabilita' di arrivare al minimo nella prima serie col carico nuovo
    probSalitaFissa: 0.4, // lo stesso con un numero fisso di reps. Mai sotto probDiscesa, o si sale per riscendere subito
    probDiscesa: 0.4,     // sotto questa probabilita' di arrivare al minimo nella prima serie si scende
    probObiettivo: 0.4,   // le reps proposte sono le piu' alte che hanno almeno questa probabilita' di riuscire
    // Esercizi fatti prima nella stessa seduta (servono i muscoli di ogni esercizio, vedi catalogo.json).
    giornoGenerale: 0.25, // quanta parte della giornata buona o storta vale per qualunque esercizio
    giornoMuscoli: 0.35,  // quanta parte vale in proporzione ai muscoli in comune. Il resto e' dell'esercizio e basta
    faticaPrima: 0.01     // quanto toglie ogni serie fatta prima con gli stessi muscoli (meta' se in comune a meta')
  };

  const mezzo = (x) => Math.round(x * 2) / 2;
  // Probabilita' che una normale standard stia sotto z (Abramowitz e Stegun 7.1.26, errore sotto 1e-7).
  function sotto(z) {
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * x);
    const coda = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
    return z >= 0 ? 1 - coda / 2 : coda / 2;
  }

  // ---------- Muscoli ----------
  // Ogni esercizio ha i suoi muscoli con un peso: 1 il principale, 0.5 il secondario ({ 'Petto alto': 1, 'Tricipiti': 0.5 }).
  // Quanto due esercizi usano gli stessi muscoli, da 0 (nessuno in comune) a 1 (gli stessi con gli stessi pesi).
  // Senza muscoli (esercizio fuori catalogo, cardio) vale 0: quell'esercizio non entra nei conti degli altri.
  function sovrapposizione(a, b) {
    if (!a || !b) return 0;
    let insieme = 0, na = 0, nb = 0;
    for (const k in a) { insieme += a[k] * (b[k] || 0); na += a[k] * a[k]; }
    if (insieme === 0) return 0; // nessun muscolo in comune: il caso piu' frequente
    for (const k in b) nb += b[k] * b[k];
    const base = Math.sqrt(na) * Math.sqrt(nb);
    return base > 0 ? Math.min(1, insieme / base) : 0;
  }
  // Serie fatte prima, pesate per i muscoli in comune: 3 serie di un esercizio uguale a meta' valgono 1,5.
  const carico = (muscoli, prima, quante) => (prima || []).reduce((t, x) => t + quante(x) * sovrapposizione(muscoli, x.muscoli), 0);

  // Risolve A x = b (A simmetrica e piccola: una riga per ogni esercizio gia' fatto oggi).
  function risolvi(A, b) {
    const n = b.length;
    const m = A.map((riga, i) => riga.concat(b[i]));
    for (let i = 0; i < n; i++) {
      let r = i;
      for (let k = i + 1; k < n; k++) if (Math.abs(m[k][i]) > Math.abs(m[r][i])) r = k;
      [m[i], m[r]] = [m[r], m[i]];
      for (let k = i + 1; k < n; k++) {
        const f = m[k][i] / m[i][i];
        for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j];
      }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let t = m[i][n];
      for (let j = i + 1; j < n; j++) t -= m[i][j] * x[j];
      x[i] = t / m[i][i];
    }
    return x;
  }

  // La forma del giorno attesa su un esercizio, prima della sua prima serie, da come sono andati quelli gia' fatti.
  // Lo scarto di oggi di ogni esercizio e' fatto di tre parti: una vale per tutti (sonno, stanchezza), una segue
  // i muscoli in comune, una e' solo sua. Da qui la parentela tra due esercizi diversi:
  //   giornoGenerale + giornoMuscoli × sovrapposizione
  // misure: [{ id, muscoli, media, varianza }], lo scarto di oggi stimato su ogni esercizio fatto, ciascuno per conto
  // suo. Piu' una misura e' incerta meno conta. Ritorna { media, varianza } oppure null se non c'e' niente da dire.
  function forma(muscoli, misure, p) {
    const s2 = p.sigmaGiorno * p.sigmaGiorno;
    const utili = muscoli ? misure.filter((u) => u.muscoli && u.varianza < s2 * (1 - 1e-6)) : [];
    if (!utili.length) return null;
    const parentela = (a, b) => p.giornoGenerale + p.giornoMuscoli * sovrapposizione(a, b);
    // Ogni misura torna a essere "scarto vero + rumore": il rumore e' quello che la separa dall'attesa di partenza.
    const rumore = utili.map((u) => s2 * u.varianza / (s2 - u.varianza));
    const letta = utili.map((u) => u.media * s2 / (s2 - u.varianza));
    const c = utili.map((u) => s2 * parentela(muscoli, u.muscoli));
    // Una misura sola (il secondo esercizio della seduta): niente matrici.
    const K = utili.length === 1 ? null : utili.map((a, i) => utili.map((b, j) => s2 * (a.id === b.id ? 1 : parentela(a.muscoli, b.muscoli)) + (i === j ? rumore[i] : 0)));
    const peso = K ? risolvi(K, c) : [c[0] / (s2 + rumore[0])];
    return {
      media: peso.reduce((t, w, i) => t + w * letta[i], 0),
      varianza: Math.max(s2 * 1e-6, s2 - peso.reduce((t, w, i) => t + w * c[i], 0))
    };
  }

  // ---------- Stima ----------
  // Filtro di Kalman a tre stati, aggiornato serie dopo serie. Ogni serie e' una misura del massimale di quel momento:
  //   ln(kg × (1 + (reps + riserva) / 30)) = forza − fatica × posizione + scarto di oggi − faticaPrima × serie fatte prima + rumore
  // forza: logaritmo del massimale alla prima serie, cambia piano tra una seduta e l'altra.
  // fatica: quanto si perde a ogni serie successiva.
  // scarto di oggi: riparte da zero a ogni seduta, ed e' cio' che corregge le serie che restano dopo la prima.
  // serie fatte prima: quelle degli esercizi precedenti nella seduta, pesate per i muscoli in comune. Non si stima,
  // e' un numero fisso: se la seduta e' sempre la stessa finisce dentro la forza e non cambia niente, conta solo
  // quando la seduta e' diversa dal solito.
  function nuovoStato() {
    return { media: [0, 0, 0], cov: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], scostamenti: {}, avviato: false, sedute: 0, serie: 0, ultima: null, vuota: true };
  }
  const copiaStato = (st) => Object.assign({}, st, { media: st.media.slice(), cov: st.cov.map((riga) => riga.slice()), scostamenti: Object.assign({}, st.scostamenti) });
  // Quante volte il carico solito vale questa serie, in logaritmo. 0,19 vuol dire circa il 21% sopra il solito.
  function normalizza(kg, reps, solito, p) {
    const a = reps + 0.5 + (p || PARAMETRI).riserva;
    return Math.log(kg * (1 + a / (p || PARAMETRI).curva)) - Math.log(solito);
  }
  // Il rapporto col carico solito, a passi del 5%: 22 kg su 28 kg finiscono con 28 kg, non con un altro esercizio.
  function chiaveCarico(kg, solito) {
    return solito > 0 && kg > 0 ? String(Math.round((kg / solito) * 20) / 20) : null;
  }
  // Fa partire lo scarto di oggi da quello che dicono gli esercizi gia' fatti, invece che da zero.
  function parteDa(st, giorno) {
    if (!giorno || !st.avviato) return;
    st.media[2] = giorno.media;
    st.cov[2][2] = giorno.varianza;
  }

  function apriSeduta(st, quando, p) {
    if (st.avviato) {
      const giorni = Math.max(0, (quando - st.ultima) / 86400000);
      st.cov[0][0] += p.derivaForza * p.derivaForza * giorni;
      st.cov[1][1] += p.derivaFatica * p.derivaFatica * giorni;
      st.media[2] = 0;
      for (let i = 0; i < 3; i++) { st.cov[i][2] = 0; st.cov[2][i] = 0; }
      st.cov[2][2] = p.sigmaGiorno * p.sigmaGiorno;
    }
    st.ultima = quando;
    st.vuota = true;
  }

  // limite: la serie si e' fermata al massimo dell'intervallo, quindi dice solo "almeno questo".
  // Conta se supera la stima, altrimenti non insegna nulla.
  // prima: le serie fatte prima con gli stessi muscoli (vedi carico): la serie vale come se fosse stata fatta da freschi.
  function osserva(st, x, posizione, limite, p, prima, solito) {
    if (!x || !(x.kg > 0) || !(x.reps >= 1)) return false;
    const aCedimento = x.reps + 0.5 + p.riserva; // +0,5: chi segna 8 reps ne aveva tra 8 e 9
    if (aCedimento > 40) return false;
    if (st.vuota) { st.sedute++; st.vuota = false; }
    const yGrezzo = Math.log(x.kg * (1 + aCedimento / p.curva)) + p.faticaPrima * (prima || 0);
    // Con il carico solito la forza e' un rapporto, uguale a 60 kg e a 110 kg se le reps sono le stesse.
    const y = solito > 0 ? yGrezzo - Math.log(solito) : yGrezzo;
    if (!st.avviato) {
      st.media = [y + p.faticaIniziale * posizione, p.faticaIniziale, 0];
      st.cov = [[p.sigmaIniziale * p.sigmaIniziale, 0, 0], [0, p.sigmaFatica * p.sigmaFatica, 0], [0, 0, p.sigmaGiorno * p.sigmaGiorno]];
      st.avviato = true;
    }
    const h1 = -posizione; // la serie e' h = [1, -posizione, 1]
    const m = st.media, [c0, c1, c2] = st.cov;
    const ph0 = c0[0] + c0[1] * h1 + c0[2], ph1 = c1[0] + c1[1] * h1 + c1[2], ph2 = c2[0] + c2[1] * h1 + c2[2];
    const hph = ph0 + ph1 * h1 + ph2;
    const previsto = m[0] + m[1] * h1 + m[2];
    // Lo scostamento di questo carico (la parte che la formula sbaglia sempre, a parita' di chili) non entra nella forza.
    const chiave = chiaveCarico(x.kg, solito);
    const scostamento = chiave ? (st.scostamenti[chiave] || 0) : 0;
    // Il carico solito (rapporto 1) sta gia' nella forza. Lo scostamento vale per gli altri chili.
    let usato = scostamento;
    if (chiave && chiave !== '1' && st.serie >= 3) {
      const z0 = (y - scostamento - previsto) / Math.sqrt(hph + p.sigmaSerie * p.sigmaSerie);
      if (Math.abs(z0) < 2) {
        usato = scostamento * 0.5 + (y - previsto) * 0.5;
        st.scostamenti[chiave] = usato;
      }
    }
    const scarto = y - usato - previsto;
    if (limite && scarto <= 0) return true;
    // Oltre le 12 ripetizioni la curva di Epley e' meno affidabile.
    let sigma = p.sigmaSerie * (1 + Math.max(0, aCedimento - 12) / 12);
    let s = hph + sigma * sigma;
    if (st.serie >= 3) {
      // Una serie molto sotto la stima di solito non era vicina al cedimento (riscaldamento, scarico);
      // una molto sopra e' piu' spesso un errore di battitura che un miracolo. Contano poco.
      const z = scarto / Math.sqrt(s);
      // Con i carichi normalizzati una serie molto sotto, a meta' delle altre schede, e' una giornata storta:
      // non deve abbassare la forza che le altre schede usano.
      if (z < (solito > 0 ? -1.6 : -2.5) || z > 4) { sigma *= 5; s = hph + sigma * sigma; }
    }
    const g0 = ph0 / s, g1 = ph1 / s, g2 = ph2 / s;
    m[0] += g0 * scarto; m[1] += g1 * scarto; m[2] += g2 * scarto;
    c0[0] -= g0 * ph0; c0[1] -= g0 * ph1; c0[2] -= g0 * ph2;
    c1[0] -= g1 * ph0; c1[1] -= g1 * ph1; c1[2] -= g1 * ph2;
    c2[0] -= g2 * ph0; c2[1] -= g2 * ph1; c2[2] -= g2 * ph2;
    c0[1] = c1[0] = (c0[1] + c1[0]) / 2; // la matrice resta simmetrica
    c0[2] = c2[0] = (c0[2] + c2[0]) / 2;
    c1[2] = c2[1] = (c1[2] + c2[1]) / 2;
    st.serie++;
    return true;
  }

  function capacita(st, posizione, p) {
    const h1 = -posizione, m = st.media, [c0, c1, c2] = st.cov;
    const ph0 = c0[0] + c0[1] * h1 + c0[2], ph1 = c1[0] + c1[1] * h1 + c1[2], ph2 = c2[0] + c2[1] * h1 + c2[2];
    return { media: m[0] + m[1] * h1 + m[2], sigma: Math.sqrt(ph0 + ph1 * h1 + ph2 + p.sigmaSerie * p.sigmaSerie) };
  }
  // Il logaritmo del massimale: la forza stimata, piu' il carico solito, piu' lo scostamento di quel carico.
  function livello(st, posizione, kg, solito, p) {
    const c = capacita(st, posizione, p);
    const chiave = chiaveCarico(kg, solito);
    const extra = chiave ? (st.scostamenti[chiave] || 0) : 0;
    return { media: c.media + (solito > 0 ? Math.log(solito) : 0) + extra, sigma: c.sigma };
  }
  // Ripetizioni attese a quel carico in quella posizione. Numero reale: 8,4 vuol dire "8, forse 9".
  // pesoReale e' il carico sul bilanciere quando kg e' stato appesantito dalla fatica degli esercizi prima.
  function previsione(st, kg, posizione, p, solito, pesoReale) {
    const media = livello(st, posizione, pesoReale || kg, solito, p).media;
    return p.curva * (Math.exp(media) / kg - 1) - p.riserva - 0.5;
  }
  const attese = (st, kg, posizione, p, solito, pesoReale) => Math.floor(previsione(st, kg, posizione, p, solito, pesoReale) + 0.5);
  // Probabilita' di fare almeno quelle ripetizioni.
  const probabilitaA = (c, reps, kg, p) => sotto((c.media - Math.log(kg * (1 + (reps + p.riserva) / p.curva))) / c.sigma);
  const probabilita = (st, reps, kg, posizione, p, solito, pesoReale) => probabilitaA(livello(st, posizione, pesoReale || kg, solito, p), reps, kg, p);

  // Le reps a cui puntare: le piu' alte con una probabilita' ragionevole. Un po' sopra quelle attese,
  // perche' un obiettivo sotto l'ultima volta non spinge nessuno.
  // La stima (livello) non dipende dalle reps e la probabilita' cala quando salgono: si calcola una volta
  // e si cerca a meta' tra 0 e 40.
  function obiettivo(st, kg, posizione, p, solito, pesoReale) {
    const c = livello(st, posizione, pesoReale || kg, solito, p);
    let da = 0, a = 40;
    while (da < a) {
      const reps = (da + a + 1) >> 1;
      if (probabilitaA(c, reps, kg, p) >= p.probObiettivo) da = reps; else a = reps - 1;
    }
    return da;
  }

  // ---------- Gruppi ----------
  // Le serie vicine che l'ultima volta avevano lo stesso carico fanno gruppo: la forma della seduta la decide
  // chi si allena, e il gruppo dice quanti chili consigliare. Con il carico solito la forza e' una sola e vale
  // anche per la serie di scarico: 28 kg × 9 e 22 kg × 11 misurano lo stesso esercizio.
  // L'intervallo del gruppo e' quello della sua prima serie. Con uno schema come "2x7-9 + 1x10-12" su quattro
  // serie a 28, 28, 28 e 22 kg, la terza e' una serie pesante: giudicarla sul 10-12 vorrebbe dire farla scendere.
  // Un gruppo piu' leggero di uno che viene dopo e' di avvicinamento (55 kg prima dei 60): non e' tirato vicino
  // al cedimento, quindi non misura la forza. Resta com'era l'ultima volta e la stima non lo guarda.
  const alMassimo = (g, x) => !!x && x.reps === g.massimo;
  const inOrdine = (storia) => storia.slice().sort((a, b) => a.data - b.data);
  // Le sedute prima di adesso, in ordine di data. Di solito lo sono gia' tutte: allora e' la lista ricevuta.
  const passateDi = (storia, ora) => (storia.every((x, i) => x.data < ora && (!i || storia[i - 1].data <= x.data))
    ? storia : inOrdine(storia).filter((x) => x.data < ora));

  function raggruppa(riferimento, n, intervallo) {
    const pesi = riferimento.map((x) => (x ? x.kg : null)).filter((k) => k > 0);
    if (!pesi.length) return [];
    const gruppi = [];
    let scorso = Math.max(...pesi);
    for (let j = 0; j < n; j++) {
      if (riferimento[j] && riferimento[j].kg > 0) scorso = riferimento[j].kg;
      const g = gruppi[gruppi.length - 1];
      if (g && g.scorso === scorso) g.posti.push(j);
      else { const [minimo, massimo] = intervallo(j); gruppi.push({ scorso, prima: j, posti: [j], minimo, massimo }); }
    }
    let dopo = 0; // il piu' pesante dei gruppi che vengono dopo
    for (let i = gruppi.length - 1; i >= 0; i--) { gruppi[i].avvicinamento = dopo > gruppi[i].scorso; dopo = Math.max(dopo, gruppi[i].scorso); }
    return gruppi;
  }
  function osservaSeduta(st, g, seduta, p, prima, solito) {
    apriSeduta(st, seduta.data, p);
    const base = solito || seduta.solito;
    g.posti.forEach((j) => osserva(st, seduta.serie[j], j - g.prima, alMassimo(g, seduta.serie[j]), p, prima, base));
  }
  // Tutti i gruppi di lavoro della seduta, in un'unica stima. La posizione e' quella nella seduta:
  // la serie da 22 kg dopo tre serie da 28 e' la quarta, non la prima di un altro esercizio.
  function osservaSedutaUnita(st, seduta, intervallo, p, prima, solito) {
    apriSeduta(st, seduta.data, p);
    const base = solito || seduta.solito;
    raggruppa(seduta.serie, seduta.serie.length, intervallo).filter((g) => !g.avvicinamento).forEach((g) => {
      g.posti.forEach((j) => osserva(st, seduta.serie[j], j, alMassimo(g, seduta.serie[j]), p, prima, base));
    });
  }
  const contaSerie = (serie) => (serie || []).filter((x) => x && x.reps >= 1).length;
  const contaFatte = (righe) => (righe || []).filter((x) => x && x.fatta).length;

  // ---------- Scelta del carico ----------
  // Doppia progressione guidata dalla stima. Il metro e' sempre la prima serie del gruppo: che le altre calino e' normale.
  // - Si sale di un gradino quando il massimo dell'intervallo e' stato raggiunto in tutte le serie l'ultima volta
  //   (pieno) oppure e' atteso in tutte quelle che restano, purche' col carico nuovo la prima arrivi al minimo.
  //   Se non ci arriva si resta, e si chiede di andare oltre il massimo: chi si ferma al massimo non dice quanto
  //   margine ha, e senza saperlo il salto non si puo' giudicare.
  //   Si sale solo a gruppo non ancora cominciato: a meta' si tiene il carico montato, come nella doppia
  //   progressione, e la serie buona di oggi conta per la prossima volta.
  // - Se la prima serie non arriva al minimo si scende, fino a quattro gradini.
  // Con un numero fisso di reps (8, non 8-12) non c'e' un massimo da superare: per salire basta che il carico
  // nuovo non sia da scendere subito.
  // pesa: quanto pesa oggi un carico dopo le serie fatte prima con gli stessi muscoli (un fattore, 1 se nessuna).
  function scegli(st, g, kg, daFare, pieno, cominciato, passo, p, pesa, solito, pos0) {
    const { minimo, massimo } = g;
    const pos = (j) => (pos0 === undefined ? j - g.prima : pos0 + (j - g.prima));
    const arriva = (w) => probabilita(st, minimo, w * pesa, pos(g.prima), p, solito, w);
    if (!cominciato && (pieno || daFare.every((j) => attese(st, kg * pesa, pos(j), p, solito, kg) >= massimo))) {
      const sopra = mezzo(kg + passo(kg));
      if (arriva(sopra) >= (massimo > minimo ? p.probSalita : p.probSalitaFissa)) return { kg: sopra, oltre: false };
      return { kg, oltre: massimo > minimo };
    }
    let scelto = kg;
    for (let gradino = 0; gradino < 4 && arriva(scelto) < p.probDiscesa; gradino++) {
      const giu = mezzo(scelto - passo(scelto - 0.01));
      if (!(giu > 0)) break;
      scelto = giu;
    }
    return { kg: scelto, oltre: false };
  }

  // Lo scarto di oggi misurato su ognuno degli esercizi gia' fatti, ciascuno con la sua storia e per conto suo
  // (e' forma a metterli insieme). Contano solo quelli con una stima e almeno una serie fatta oggi.
  function misureDi(prima, ora, p) {
    const misure = [];
    (prima || []).forEach((x, k) => {
      if (!x.muscoli || !x.storia || !x.intervallo || !x.riferimento || !contaFatte(x.righe)) return;
      const passate = passateDi(x.storia, ora);
      const oggi = carico(x.muscoli, prima.slice(0, k), (y) => contaFatte(y.righe));
      // Basta il primo gruppo con una serie fatta: gli altri dello stesso esercizio misurano la stessa giornata.
      raggruppa(x.riferimento, x.righe.length, x.intervallo).filter((g) => !g.avvicinamento).some((g) => {
        const st = nuovoStato();
        passate.forEach((y) => osservaSeduta(st, g, y, p, carico(x.muscoli, y.prima, (z) => z.serie || 0), y.solito || x.solito));
        if (!st.avviato) return false;
        apriSeduta(st, ora, p);
        let vista = false;
        g.posti.forEach((j) => { if (x.righe[j] && x.righe[j].fatta && osserva(st, x.righe[j], j - g.prima, alMassimo(g, x.righe[j]), p, oggi, x.solito)) vista = true; });
        if (!vista) return false;
        misure.push({ id: k, muscoli: x.muscoli, media: st.media[2], varianza: st.cov[2][2] });
        return true;
      });
    });
    return misure;
  }

  // Propone carico e ripetizioni per le serie che restano da fare oggi.
  //   storia:      sedute passate con questo esercizio [{ data (ms), serie: [{ kg, reps }] }]
  //   intervallo:  (j) => [minimo, massimo] di reps per la serie j (di ogni gruppo conta quello della prima serie)
  //   passo:       (kg) => gradino di carico dell'attrezzo a quel peso
  //   riferimento: le serie dell'ultima volta, da cui partono i carichi
  //   righe:       le serie di oggi [{ kg, reps, fatta }]
  //   ora:         adesso, in millisecondi
  // Per tenere conto degli esercizi fatti prima nella seduta (facoltativo: senza, ogni esercizio fa per se'):
  //   muscoli:     i muscoli di questo esercizio
  //   prima:       gli esercizi che oggi vengono prima, nell'ordine della scheda: [{ muscoli, righe }], e per quelli
  //                con una stima anche { storia, intervallo, riferimento } come sopra
  //   storia[i].prima: gli esercizi salvati prima di questo in quella seduta: [{ muscoli, serie: quante }]
  // Ritorna null se la stima non e' ancora possibile (poche sedute, esercizio senza carico): valgono le regole.
  // Altrimenti { tipo: 'su' | 'giu' | 'resta', kg, reps, oltre, scarto, sedute, piano }.
  // tipo, kg, reps e oltre parlano del primo gruppo stimato con serie ancora da fare (kg null se non ce ne sono).
  // piano[j] e' { kg, reps } per ogni serie da fare, null per quelle fatte.
  // scarto e' quanto oggi sei sopra o sotto il solito (-0.03 = 3% sotto), zero finche' non c'e' una serie fatta
  // ne' qui ne' in un esercizio prima.
  // sedute e' il numero di sedute passate su cui poggia la stima.
  function consiglia(r) {
    const p = r.parametri || PARAMETRI;
    const passate = passateDi(r.storia, r.ora);
    const piano = r.righe.map(() => null);
    // Finche' questo esercizio non e' cominciato si da' per fatto tutto quello che viene prima, come da scheda;
    // da li' in poi contano solo le serie fatte davvero.
    const cominciatoOggi = contaFatte(r.righe) > 0;
    const primaOggi = carico(r.muscoli, r.prima, (x) => (cominciatoOggi ? contaFatte(x.righe) : (x.righe || []).length));
    const pesa = Math.exp(p.faticaPrima * primaOggi);
    const primaAllora = new Map(passate.map((x) => [x, carico(r.muscoli, x.prima, (y) => y.serie || 0)]));
    const daPrima = forma(r.muscoli, misureDi(r.prima, r.ora, p), p);
    const esito = { tipo: 'resta', kg: null, reps: [], oltre: false, scarto: 0, sedute: 0, piano };
    // Con il carico solito c'e' una stima sola per l'esercizio, condivisa fra i chili e fra le schede.
    const unito = r.solito > 0;
    let statoUnito = null;
    let seduteUnito = 0;
    if (unito) {
      statoUnito = nuovoStato();
      passate.forEach((x) => osservaSedutaUnita(statoUnito, x, r.intervallo, p, primaAllora.get(x), x.solito || r.solito));
      seduteUnito = statoUnito.sedute;
      apriSeduta(statoUnito, r.ora, p);
      parteDa(statoUnito, daPrima);
    }
    let giornata = null; // lo scarto di oggi misurato sulle serie gia' fatte: vale anche per i gruppi dopo
    let primo = true;
    const comeUltimaVolta = (g, kg, j) => {
      const scorse = r.riferimento[j] ? r.riferimento[j].reps : null;
      return { kg, reps: Math.min(g.massimo, Math.max(g.minimo, scorse === null || scorse === undefined ? g.minimo : scorse)) };
    };
    for (const g of raggruppa(r.riferimento, r.righe.length, r.intervallo)) {
      if (g.avvicinamento) {
        const fatte = g.posti.filter((j) => r.righe[j].fatta && r.righe[j].kg > 0);
        const kg = fatte.length ? r.righe[fatte[fatte.length - 1]].kg : g.scorso;
        g.posti.forEach((j) => { if (!r.righe[j].fatta) piano[j] = comeUltimaVolta(g, kg, j); });
        continue;
      }
      const st = statoUnito || nuovoStato();
      if (!unito) passate.forEach((x) => osservaSeduta(st, g, x, p, primaAllora.get(x)));
      const sedute = unito ? seduteUnito : st.sedute;
      if (!unito) { apriSeduta(st, r.ora, p); parteDa(st, giornata || daPrima); }
      // "L'ultima volta eri al massimo" vale finche' oggi non c'e' una serie, qui o prima, a dire che la giornata e' storta.
      const storta = (giornata || daPrima) && (giornata || daPrima).media < -0.015;
      const pieno = !giornata && !storta && g.posti.every((j) => !r.righe[j].fatta && r.riferimento[j] && r.riferimento[j].reps >= g.massimo);
      // Si parte dal carico dell'ultima volta. Se pero' oggi una serie del gruppo e' gia' stata fatta
      // con un altro carico si parte da quello, che e' il peso montato adesso.
      let kg = g.scorso;
      let cominciato = false;
      const daFare = [];
      g.posti.forEach((j) => {
        const x = r.righe[j];
        if (!x.fatta) { daFare.push(j); return; }
        cominciato = true;
        if (x.kg > 0) kg = x.kg;
        if (osserva(st, x, unito ? j : j - g.prima, alMassimo(g, x), p, primaOggi, unito ? r.solito : null)) giornata = { media: st.media[2], varianza: st.cov[2][2] };
      });
      if (!daFare.length) continue;
      if (sedute < p.seduteMinime) {
        if (primo) return null;
        // Un gruppo senza abbastanza storia in mezzo a una stima gia' partita: resta com'era.
        daFare.forEach((j) => { piano[j] = comeUltimaVolta(g, kg, j); });
        continue;
      }
      const scelta = scegli(st, g, kg, daFare, pieno, cominciato, r.passo, p, pesa, unito ? r.solito : null, unito ? g.prima : undefined);
      const reps = daFare.map((j) => {
        const reps = obiettivo(st, scelta.kg * pesa, unito ? j : j - g.prima, p, unito ? r.solito : null, scelta.kg);
        return scelta.oltre ? Math.max(g.massimo + 1, reps) : Math.min(g.massimo, Math.max(g.minimo, reps));
      });
      daFare.forEach((j, k) => { piano[j] = { kg: scelta.kg, reps: reps[k] }; });
      if (primo) {
        Object.assign(esito, {
          tipo: scelta.kg > kg ? 'su' : scelta.kg < kg ? 'giu' : 'resta',
          kg: scelta.kg, reps, oltre: scelta.oltre, scarto: giornata || daPrima ? st.media[2] : 0, sedute
        });
        primo = false;
      }
    }
    // Senza un solo carico nell'ultima volta (corpo libero) non ci sono gruppi: valgono le regole.
    return primo && r.righe.some((x, j) => !x.fatta && !piano[j]) ? null : esito;
  }

  // Ripercorre lo storico di una scheda e, a ogni seduta, chiede alla stima quante ripetizioni si aspetta in ogni
  // serie usando solo le sedute precedenti e, della seduta stessa, gli esercizi che vengono prima.
  //   sedute: [{ data (ms), esercizi: [{ chiave, muscoli, serie: [{ kg, reps }], intervallo }] }], esercizi nell'ordine
  //           salvato. chiave dice qual e' l'esercizio; senza intervallo l'esercizio non si verifica ma conta per gli altri.
  // Ritorna gli errori in ripetizioni, serie per serie: [{ stima, sola, ultimaVolta }].
  //   stima:       la stima com'e', con gli esercizi fatti prima
  //   sola:        la stima che guarda solo l'esercizio (quella di consiglia senza muscoli)
  //   ultimaVolta: "come l'ultima volta", le reps della stessa serie nella seduta prima, corrette con la curva
  //                di Epley se il carico e' cambiato
  // Una serie ferma al massimo dell'intervallo dice solo "almeno queste": li' una previsione piu' alta non e'
  // un errore, per nessuno. I gruppi sono quelli dell'ultima seduta, come per il consiglio di domani.
  function verifica(sedute, parametri) {
    const p = parametri || PARAMETRI;
    const ordinate = inOrdine(sedute);
    const gruppi = new Map();
    ordinate.forEach((seduta) => seduta.esercizi.forEach((e) => { if (e.intervallo) gruppi.set(e.chiave, e); }));
    gruppi.forEach((e, chiave) => {
      const unito = e.solito > 0;
      const stato = nuovoStato();
      gruppi.set(chiave, raggruppa(e.serie, e.serie.length, e.intervallo).filter((g) => !g.avvicinamento)
        .map((g, i) => Object.assign(g, {
          con: unito ? stato : nuovoStato(), senza: nuovoStato(), scorse: {}, unito, apre: !unito || i === 0
        })));
    });
    const esiti = [];
    ordinate.forEach((seduta) => {
      const fatti = [];
      const misure = [];
      const visti = new Set();
      seduta.esercizi.forEach((e, k) => {
        const miei = e.intervallo && !visti.has(e.chiave) ? gruppi.get(e.chiave) : null;
        visti.add(e.chiave);
        if (miei && miei.length) { // senza pesi l'ultima volta non ci sono gruppi da misurare
          const prima = carico(e.muscoli, fatti, (x) => x.serie);
          const pesa = Math.exp(p.faticaPrima * prima);
          const daPrima = forma(e.muscoli, misure, p);
          const seduteCon = miei[0].con.sedute;
          miei.forEach((g) => {
            const pos = (j) => (g.unito ? j : j - g.prima);
            const solito = g.unito ? e.solito : null;
            const pronta = (g.unito ? seduteCon : g.con.sedute) >= p.seduteMinime;
            if (g.apre) apriSeduta(g.con, seduta.data, p);
            apriSeduta(g.senza, seduta.data, p);
            if (g.apre) parteDa(g.con, daPrima);
            const oggi = copiaStato(g.con);
            const attesa = g.posti.map((j) => {
              const x = e.serie[j];
              return pronta && x && x.kg > 0 ? { con: previsione(oggi, x.kg * pesa, pos(j), p, solito, x.kg), senza: previsione(g.senza, x.kg, pos(j), p, solito, x.kg) } : null;
            });
            let vista = false;
            g.posti.forEach((j, i) => {
              const x = e.serie[j];
              const limite = alMassimo(g, x);
              osserva(g.senza, x, pos(j), limite, p, 0, solito);
              if (!osserva(g.con, x, pos(j), limite, p, prima, solito)) return;
              vista = true;
              const errore = (previste) => (limite ? Math.max(0, x.reps - previste) : Math.abs(previste - x.reps));
              const y = g.scorse[j];
              if (attesa[i] && y) {
                const massimale = y.kg * (1 + (y.reps + 0.5 + p.riserva) / p.curva);
                esiti.push({ stima: errore(attesa[i].con), sola: errore(attesa[i].senza), ultimaVolta: errore(p.curva * (massimale / x.kg - 1) - p.riserva - 0.5) });
              }
              g.scorse[j] = x;
            });
            if (vista && !misure.some((m) => m.id === k)) misure.push({ id: k, muscoli: e.muscoli, media: g.con.media[2], varianza: g.con.cov[2][2] });
          });
        }
        fatti.push({ muscoli: e.muscoli, serie: contaSerie(e.serie) });
      });
    });
    return esiti;
  }

  const Motore = { PARAMETRI, consiglia, verifica, sovrapposizione, normalizza };
  if (typeof module === 'object' && module.exports) module.exports = Motore;
  else radice.Motore = Motore;
})(typeof self !== 'undefined' ? self : this);
