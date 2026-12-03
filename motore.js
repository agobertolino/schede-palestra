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
    probObiettivo: 0.4    // le reps proposte sono le piu' alte che hanno almeno questa probabilita' di riuscire
  };

  const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const prodotto = (m, v) => m.map((riga) => punto(riga, v));
  const mezzo = (x) => Math.round(x * 2) / 2;
  // Probabilita' che una normale standard stia sotto z (Abramowitz e Stegun 7.1.26, errore sotto 1e-7).
  function sotto(z) {
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * x);
    const coda = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
    return z >= 0 ? 1 - coda / 2 : coda / 2;
  }

  // ---------- Stima ----------
  // Filtro di Kalman a tre stati, aggiornato serie dopo serie. Ogni serie e' una misura del massimale di quel momento:
  //   ln(kg × (1 + (reps + riserva) / 30)) = forza − fatica × posizione + scarto di oggi + rumore
  // forza: logaritmo del massimale alla prima serie, cambia piano tra una seduta e l'altra.
  // fatica: quanto si perde a ogni serie successiva.
  // scarto di oggi: riparte da zero a ogni seduta, ed e' cio' che corregge le serie che restano dopo la prima.
  function nuovoStato() {
    return { media: [0, 0, 0], cov: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], avviato: false, sedute: 0, serie: 0, ultima: null, vuota: true };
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
  function osserva(st, x, posizione, limite, p) {
    if (!x || !(x.kg > 0) || !(x.reps >= 1)) return false;
    const aCedimento = x.reps + 0.5 + p.riserva; // +0,5: chi segna 8 reps ne aveva tra 8 e 9
    if (aCedimento > 40) return false;
    if (st.vuota) { st.sedute++; st.vuota = false; }
    const y = Math.log(x.kg * (1 + aCedimento / p.curva));
    const h = [1, -posizione, 1];
    if (!st.avviato) {
      st.media = [y + p.faticaIniziale * posizione, p.faticaIniziale, 0];
      st.cov = [[p.sigmaIniziale * p.sigmaIniziale, 0, 0], [0, p.sigmaFatica * p.sigmaFatica, 0], [0, 0, p.sigmaGiorno * p.sigmaGiorno]];
      st.avviato = true;
    }
    const ph = prodotto(st.cov, h);
    const scarto = y - punto(h, st.media);
    if (limite && scarto <= 0) return true;
    // Oltre le 12 ripetizioni la curva di Epley e' meno affidabile.
    let sigma = p.sigmaSerie * (1 + Math.max(0, aCedimento - 12) / 12);
    let s = punto(h, ph) + sigma * sigma;
    if (st.serie >= 3) {
      // Una serie molto sotto la stima di solito non era vicina al cedimento (riscaldamento, scarico);
      // una molto sopra e' piu' spesso un errore di battitura che un miracolo. Contano poco.
      const z = scarto / Math.sqrt(s);
      if (z < -2.5 || z > 4) { sigma *= 5; s = punto(h, ph) + sigma * sigma; }
    }
    const guadagno = ph.map((v) => v / s);
    for (let i = 0; i < 3; i++) st.media[i] += guadagno[i] * scarto;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) st.cov[i][j] -= guadagno[i] * ph[j];
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) st.cov[i][j] = st.cov[j][i] = (st.cov[i][j] + st.cov[j][i]) / 2;
    st.serie++;
    return true;
  }

  function capacita(st, posizione, p) {
    const h = [1, -posizione, 1];
    return { media: punto(h, st.media), sigma: Math.sqrt(punto(h, prodotto(st.cov, h)) + p.sigmaSerie * p.sigmaSerie) };
  }
  // Ripetizioni attese a quel carico in quella posizione. Numero reale: 8,4 vuol dire "8, forse 9".
  function previsione(st, kg, posizione, p) {
    return p.curva * (Math.exp(capacita(st, posizione, p).media) / kg - 1) - p.riserva - 0.5;
  }
  const attese = (st, kg, posizione, p) => Math.floor(previsione(st, kg, posizione, p) + 0.5);
  // Probabilita' di fare almeno quelle ripetizioni.
  function probabilita(st, reps, kg, posizione, p) {
    const c = capacita(st, posizione, p);
    return sotto((c.media - Math.log(kg * (1 + (reps + p.riserva) / p.curva))) / c.sigma);
  }

  // Le reps a cui puntare: le piu' alte con una probabilita' ragionevole. Un po' sopra quelle attese,
  // perche' un obiettivo sotto l'ultima volta non spinge nessuno.
  function obiettivo(st, kg, posizione, p) {
    let reps = 0;
    while (reps < 40 && probabilita(st, reps + 1, kg, posizione, p) >= p.probObiettivo) reps++;
    return reps;
  }

  // ---------- Gruppi ----------
  // Le serie vicine che l'ultima volta avevano lo stesso carico fanno gruppo: la forma della seduta la decide
  // chi si allena. Ogni gruppo ha la sua stima, fatta sulle serie che occupavano gli stessi posti nelle sedute
  // passate. Cosi' la curva di Epley serve solo per piccoli spostamenti di carico: tra le serie pesanti e quella
  // di scarico, 28 kg × 9 e 22 kg × 11, non regge.
  // L'intervallo del gruppo e' quello della sua prima serie. Con uno schema come "2x7-9 + 1x10-12" su quattro
  // serie a 28, 28, 28 e 22 kg, la terza e' una serie pesante: giudicarla sul 10-12 vorrebbe dire farla scendere.
  // Un gruppo piu' leggero di uno che viene dopo e' di avvicinamento (55 kg prima dei 60): non e' tirato vicino
  // al cedimento, quindi non misura la forza. Resta com'era l'ultima volta e la stima non lo guarda.
  const alMassimo = (g, x) => !!x && x.reps === g.massimo;
  const inOrdine = (storia) => storia.slice().sort((a, b) => a.data - b.data);

  function raggruppa(riferimento, n, intervallo) {
    const pesi = riferimento.map((x) => (x ? x.kg : null)).filter((k) => k > 0);
    if (!pesi.length) return [];
    const gruppi = [];
    let scorso = Math.max(...pesi);
    for (let j = 0; j < n; j++) {
      if (riferimento[j] && riferimento[j].kg > 0) scorso = riferimento[j].kg;
      const g = gruppi[gruppi.length - 1];
      if (g && g.scorso === scorso) g.posti.push(j);
      else gruppi.push({ scorso, prima: j, posti: [j], minimo: intervallo(j)[0], massimo: intervallo(j)[1] });
    }
    gruppi.forEach((g, i) => { g.avvicinamento = gruppi.slice(i + 1).some((x) => x.scorso > g.scorso); });
    return gruppi;
  }
  function osservaSeduta(st, g, seduta, p) {
    apriSeduta(st, seduta.data, p);
    g.posti.forEach((j) => osserva(st, seduta.serie[j], j - g.prima, alMassimo(g, seduta.serie[j]), p));
  }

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
  function scegli(st, g, kg, daFare, pieno, cominciato, passo, p) {
    const { minimo, massimo } = g;
    const arriva = (w) => probabilita(st, minimo, w, 0, p);
    if (!cominciato && (pieno || daFare.every((j) => attese(st, kg, j - g.prima, p) >= massimo))) {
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

  // Propone carico e ripetizioni per le serie che restano da fare oggi.
  //   storia:      sedute passate con questo esercizio [{ data (ms), serie: [{ kg, reps }] }]
  //   intervallo:  (j) => [minimo, massimo] di reps per la serie j (di ogni gruppo conta quello della prima serie)
  //   passo:       (kg) => gradino di carico dell'attrezzo a quel peso
  //   riferimento: le serie dell'ultima volta, da cui partono i carichi
  //   righe:       le serie di oggi [{ kg, reps, fatta }]
  //   ora:         adesso, in millisecondi
  // Ritorna null se la stima non e' ancora possibile (poche sedute, esercizio senza carico): valgono le regole.
  // Altrimenti { tipo: 'su' | 'giu' | 'resta', kg, reps, oltre, scarto, sedute, piano }.
  // tipo, kg, reps e oltre parlano del primo gruppo stimato con serie ancora da fare (kg null se non ce ne sono).
  // piano[j] e' { kg, reps } per ogni serie da fare, null per quelle fatte.
  // scarto e' quanto oggi sei sopra o sotto il solito (-0.03 = 3% sotto), zero finche' non c'e' una serie fatta.
  // sedute e' il numero di sedute passate su cui poggia la stima.
  function consiglia(r) {
    const p = r.parametri || PARAMETRI;
    const passate = inOrdine(r.storia).filter((x) => x.data < r.ora);
    const piano = r.righe.map(() => null);
    const esito = { tipo: 'resta', kg: null, reps: [], oltre: false, scarto: 0, sedute: 0, piano };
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
      const st = nuovoStato();
      passate.forEach((x) => osservaSeduta(st, g, x, p));
      const sedute = st.sedute;
      apriSeduta(st, r.ora, p);
      if (giornata && st.avviato) { st.media[2] = giornata.media; st.cov[2][2] = giornata.varianza; }
      // "L'ultima volta eri al massimo" vale finche' oggi non c'e' ancora una serie a dire come va la giornata.
      const pieno = !giornata && g.posti.every((j) => !r.righe[j].fatta && r.riferimento[j] && r.riferimento[j].reps >= g.massimo);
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
        if (osserva(st, x, j - g.prima, alMassimo(g, x), p)) giornata = { media: st.media[2], varianza: st.cov[2][2] };
      });
      if (!daFare.length) continue;
      if (sedute < p.seduteMinime) {
        if (primo) return null;
        // Un gruppo senza abbastanza storia in mezzo a una stima gia' partita: resta com'era.
        daFare.forEach((j) => { piano[j] = comeUltimaVolta(g, kg, j); });
        continue;
      }
      const scelta = scegli(st, g, kg, daFare, pieno, cominciato, r.passo, p);
      const reps = daFare.map((j) => {
        const reps = obiettivo(st, scelta.kg, j - g.prima, p);
        return scelta.oltre ? Math.max(g.massimo + 1, reps) : Math.min(g.massimo, Math.max(g.minimo, reps));
      });
      daFare.forEach((j, k) => { piano[j] = { kg: scelta.kg, reps: reps[k] }; });
      if (primo) {
        Object.assign(esito, {
          tipo: scelta.kg > kg ? 'su' : scelta.kg < kg ? 'giu' : 'resta',
          kg: scelta.kg, reps, oltre: scelta.oltre, scarto: giornata ? st.media[2] : 0, sedute
        });
        primo = false;
      }
    }
    // Senza un solo carico nell'ultima volta (corpo libero) non ci sono gruppi: valgono le regole.
    return primo && r.righe.some((x, j) => !x.fatta && !piano[j]) ? null : esito;
  }

  // Ripercorre lo storico di un esercizio e, a ogni seduta, chiede alla stima quante ripetizioni si aspetta
  // in ogni serie usando solo le sedute precedenti. Il termine di confronto e' "come l'ultima volta": le reps
  // della stessa serie nella seduta prima, corrette con la curva di Epley se il carico e' cambiato.
  // Ritorna gli errori in ripetizioni, serie per serie: [{ stima, ultimaVolta }].
  // Una serie ferma al massimo dell'intervallo dice solo "almeno queste": li' una previsione piu' alta non e'
  // un errore, per nessuno dei due. I gruppi sono quelli dell'ultima seduta, come per il consiglio di domani.
  function verifica(storia, intervallo, parametri) {
    const p = parametri || PARAMETRI;
    const sedute = inOrdine(storia);
    if (!sedute.length) return [];
    const ultima = sedute[sedute.length - 1].serie;
    const esiti = [];
    raggruppa(ultima, ultima.length, intervallo).filter((g) => !g.avvicinamento).forEach((g) => {
      const st = nuovoStato();
      const scorse = {};
      sedute.forEach((seduta) => {
        const pronta = st.sedute >= p.seduteMinime;
        apriSeduta(st, seduta.data, p);
        const attesa = g.posti.map((j) => (pronta && seduta.serie[j] && seduta.serie[j].kg > 0 ? previsione(st, seduta.serie[j].kg, j - g.prima, p) : null));
        g.posti.forEach((j, k) => {
          const x = seduta.serie[j];
          const limite = alMassimo(g, x);
          if (!osserva(st, x, j - g.prima, limite, p)) return;
          const errore = (previste) => (limite ? Math.max(0, x.reps - previste) : Math.abs(previste - x.reps));
          const y = scorse[j];
          if (attesa[k] !== null && y) {
            const massimale = y.kg * (1 + (y.reps + 0.5 + p.riserva) / p.curva);
            esiti.push({ stima: errore(attesa[k]), ultimaVolta: errore(p.curva * (massimale / x.kg - 1) - p.riserva - 0.5) });
          }
          scorse[j] = x;
        });
      });
    });
    return esiti;
  }

  const Motore = { PARAMETRI, consiglia, verifica };
  if (typeof module === 'object' && module.exports) module.exports = Motore;
  else radice.Motore = Motore;
})(typeof self !== 'undefined' ? self : this);
