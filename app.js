'use strict';
(() => {
  // ---------- Archiviazione (localStorage con try/catch ovunque) ----------
  const K = {
    sessioni: 'sp.sessioni', bozza: 'sp.bozza', durata: 'sp.durata',
    timer: 'sp.timer', tab: 'sp.tab', schede: 'sp.schede', ridotto: 'sp.ridotto', catalogo: 'sp.catalogo',
    schedeUtente: 'sp.schedeUtente', tema: 'sp.tema', suono: 'sp.suono', aggiornamento: 'sp.aggiornamento',
    sync: 'sp.sync', programma: 'sp.programma', eliminate: 'sp.eliminate', mia: 'sp.mia'
  };
  function leggi(k, def) {
    try {
      const v = localStorage.getItem(k);
      return v === null ? def : JSON.parse(v);
    } catch (e) {
      console.warn('Lettura non riuscita', k, e);
      return def;
    }
  }
  function scrivi(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch (e) {
      console.warn('Scrittura non riuscita', k, e);
      toast('Impossibile salvare sul telefono');
      return false;
    }
  }

  // ---------- Utilità ----------
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => {
    if (v === null || v === undefined) return null;
    const s = String(v).trim().replace(',', '.');
    if (s === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };
  const fmtNum = (n) => (n === null || n === undefined || n === '' ? '' : String(n).replace('.', ','));
  const pad = (n) => String(n).padStart(2, '0');
  const maiuscola = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const migliaia = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); // 2340 -> 2.340
  // Creare un formattatore costa: con toLocaleDateString lo Storico ne creava due per ogni seduta.
  const formatoData = (opzioni) => {
    const f = new Intl.DateTimeFormat('it-IT', opzioni);
    return (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? 'Invalid Date' : f.format(d); };
  };
  const fmtDataBreve = formatoData({ day: 'numeric', month: 'short' });
  const fmtGiornoSett = formatoData({ weekday: 'short' });
  const fmtMese = formatoData({ month: 'long', year: 'numeric' });
  const fmtGiornoEsteso = formatoData({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmtDataLunga = (iso) => maiuscola(fmtGiornoEsteso(iso));
  const oraBreve = formatoData({ hour: '2-digit', minute: '2-digit' });
  const dataCsv = (iso) => {
    const d = new Date(iso);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  };
  const mmss = (s) => Math.floor(s / 60) + ':' + pad(s % 60);
  const plurale = (n, uno, molti) => n + ' ' + (n === 1 ? uno : molti);

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, Math.max(2600, msg.length * 90)); // le frasi lunghe restano di piu'
  }

  const ICONA = {
    avanti: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    su: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15l7-7 7 7"/></svg>',
    giu: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg>',
    piu: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    meno: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
    spunta: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    nota: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14v16H5zM8.5 9h7M8.5 13h4.5"/></svg>',
    cestino: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>'
  };

  // ---------- Stato ----------
  const main = $('#main');
  const Motore = window.Motore || null; // manca se in cache c'e' ancora la pagina di prima: si resta alle regole
  let schede = [];
  let catalogo = []; // dataset di tutti gli esercizi noti (catalogo.json)
  let schedeBase = []; // schede originali di schede.json (per "Ripristina")
  let tab = leggi(K.tab, null); // 'oggi' (preparata da Claude) | 'mia' (da zero o da un modello)
  let vista = 'scheda'; // 'scheda' | 'storico' | 'dettaglio' | 'impostazioni' | 'modifica'
  let sessioni = leggi(K.sessioni, []);
  if (!Array.isArray(sessioni)) sessioni = [];
  let bozza = leggi(K.bozza, {});
  if (!bozza || typeof bozza !== 'object' || Array.isArray(bozza)) bozza = {};
  let durata = leggi(K.durata, 120);
  if (![90, 120, 180].includes(durata)) durata = 120;
  let timer = leggi(K.timer, null);
  if (!timer || typeof timer.fine !== 'number') timer = null;
  let ridotto = leggi(K.ridotto, false) === true;
  let suono = leggi(K.suono, true) !== false;
  const sessioneAudio = 'audioSession' in navigator && navigator.audioSession;
  let tema = leggi(K.tema, 'scuro');
  if (!['scuro', 'chiaro', 'auto'].includes(tema)) tema = 'scuro';
  // Collegamento al repository privato dei dati (vedi "Sincronizzazione"). Null = non collegato.
  let coll = leggi(K.sync, null);
  if (!coll || typeof coll.repo !== 'string' || typeof coll.token !== 'string' || !coll.token) coll = null;
  else { coll.mesi = coll.mesi && typeof coll.mesi === 'object' ? coll.mesi : {}; coll.schede = coll.schede || {}; }
  // Giorni preparati da Cowork: [{ data: 'AAAA-MM-GG', scheda, nota?, carichi? }]. Copia dell'ultimo programma letto.
  let programma = leggi(K.programma, { giorni: [] }).giorni;
  if (!Array.isArray(programma)) programma = [];
  // Sedute eliminate: id -> mese ('AAAA-MM'). Servono a non far risorgere una seduta dal repository.
  // Scelta di oggi in "La mia": { giorno: 'AAAA-MM-GG', scheda: id di un modello | 'libera' }. Vale un giorno.
  let mia = leggi(K.mia, null);
  if (!mia || typeof mia.giorno !== 'string' || typeof mia.scheda !== 'string') mia = null;
  let eliminate = leggi(K.eliminate, {});
  if (!eliminate || typeof eliminate !== 'object' || Array.isArray(eliminate)) eliminate = {};

  // Stato della sola interfaccia (non si salva): cosa e' aperto e quali conferme sono in sospeso.
  const aperto = {};          // per scheda: chiave dell'esercizio aperto ('' = tutti chiusi, assente = il primo da fare)
  let serieAttiva = null;     // serie in modifica nell'esercizio aperto (null = la prima da fare)
  let confermaTogli = null;   // chiave dell'esercizio di cui si chiede conferma di rimozione
  let notaAperta = null;      // chiave dell'esercizio con il campo della nota aperto
  let modificaId = null;      // scheda aperta nell'editor
  let edAperto = -1;          // esercizio aperto nell'editor
  let confermaEd = -1;        // esercizio dell'editor in attesa di conferma di rimozione
  let confermaElimina = false; // conferma "Elimina scheda" nell'editor
  let confermaReset = false;  // conferma "Ripristina le schede originali"
  let importAttesa = null;    // backup letto, in attesa di conferma
  let dettaglioId = null;
  let confermaSeduta = false; // conferma "Elimina seduta"
  let confermaScollega = false; // conferma "Scollega"
  let bozzaColl = { repo: '', token: '' }; // campi del collegamento mentre li scrivi (il token resta solo in memoria)
  let erroreColl = '';        // messaggio del collegamento
  let campoColl = 'token';    // campo a cui si riferisce: 'repo' | 'token'
  let collegando = false;
  let filtroStorico = '';

  // Tema: scuro (predefinito), chiaro o automatico (segue il telefono). Il primo disegno lo imposta index.html.
  function applicaTema() {
    const chiaro = tema === 'chiaro' || (tema === 'auto' && window.matchMedia('(prefers-color-scheme: light)').matches);
    document.documentElement.dataset.tema = tema;
    document.documentElement.dataset.luce = chiaro ? 'chiaro' : 'scuro';
    const m = $('#tc');
    if (m) m.setAttribute('content', chiaro ? '#f2efe8' : '#121110');
  }

  // Scheda "Giornaliera": sempre disponibile, parte vuota ogni giorno e la costruisci in palestra
  // aggiungendo gli esercizi uno alla volta. I carichi "ultima volta" arrivano da tutto lo storico.
  const GIORNALIERA = { id: 'libera', nome: 'Da zero', nota: '', esercizi: [], libera: true };
  const tutte = () => schede.concat(GIORNALIERA);
  // La home ha due schede: "Oggi" (quella che prepara Claude) e "La mia" (da zero o da un modello).
  // Null quando non c'e' ancora niente da mostrare: Oggi senza programma, La mia senza una scelta.
  const corrente = () => (tab === 'oggi' ? schedaOggi() : sceltaMia());
  function sceltaMia() {
    if (!mia || mia.giorno !== oggi()) {
      // Seduta gia' iniziata oggi su un modello (anche da prima di questa versione): resta quella.
      const prog = schedaOggi();
      const s = tutte().find((x) => x !== prog && bozza[x.id] && bozza[x.id].giorno === oggi() && bozza[x.id].sedutaId);
      if (!s) return null;
      mia = { giorno: oggi(), scheda: s.id };
      scrivi(K.mia, mia);
    }
    return tutte().find((x) => x.id === mia.scheda) || null;
  }
  function scegliMia(id) {
    mia = { giorno: oggi(), scheda: id };
    scrivi(K.mia, mia);
    serieAttiva = null;
    confermaTogli = null;
    notaAperta = null;
    render();
    window.scrollTo(0, 0);
  }
  const ordinate = () => [...sessioni].sort((a, b) => String(b.data).localeCompare(String(a.data)));
  // La risposta di "cosa" sulla seduta piu' recente che ne da' una (null compreso), senza riordinare lo storico:
  // e' una domanda che si rifa' decine di volte a ogni tocco. A parita' di data vale la prima della lista.
  function piuRecente(cosa) {
    let data = null, esito;
    for (let i = sessioni.length - 1; i >= 0; i--) { // le nuove stanno in fondo: le altre si scartano sulla data
      const d = String(sessioni[i].data);
      if (data !== null && d < data) continue;
      const v = cosa(sessioni[i]);
      if (v !== undefined) { data = d; esito = v; }
    }
    return esito;
  }
  const chiave = (i, ex) => i + '|' + ex.nome;
  // Elenco degli esercizi di oggi: quelli della scheda + quelli aggiunti a mano - quelli tolti.
  // Le modifiche valgono solo per la seduta di oggi (sono nella bozza), la scheda resta com'è.
  function elenco(s) {
    const rim = bozzaDi(s.id).rimossi || [];
    return elencoIntero(s).filter((x) => !rim.includes(x.key));
  }
  function elencoIntero(s) {
    const b = bozzaDi(s.id);
    const v = s.esercizi.map((ex, i) => ({ key: chiave(i, ex), ex }));
    (b.aggiunti || []).forEach((a) => {
      let pos = 0;
      if (a.dopo) { const k = v.findIndex((x) => x.key === a.dopo); pos = k < 0 ? v.length : k + 1; }
      v.splice(pos, 0, { key: 'x' + a.id + '|' + a.ex.nome, ex: a.ex });
    });
    return v;
  }
  // Sostituzioni di oggi: l'esercizio aggiunto ricorda la chiave di quello di cui prende il posto (a.posto).
  const chiaveAggiunto = (a) => 'x' + a.id + '|' + a.ex.nome;
  const aggiunto = (s, key) => (bozzaDi(s.id).aggiunti || []).find((a) => chiaveAggiunto(a) === key);
  function alPosto(s, key) {
    const a = aggiunto(s, key);
    const v = a && a.posto ? elencoIntero(s).find((x) => x.key === a.posto) : null;
    return v ? v.ex.nome : '';
  }
  // Esercizi a turno: li indica Claude, con "alternaCon" oppure scrivendo "Alternato al ..." nella nota di tutti e due.
  // Vale solo tra vicini e solo se il richiamo e' reciproco: una frase sola non basta a far saltare la seduta.
  function richiama(s, a, vb) {
    const posto = alPosto(s, vb.key); // un esercizio cambiato oggi risponde anche al nome di quello che sostituisce
    if (a.alternaCon) return a.alternaCon === posto || stessoEsercizio({ nome: a.alternaCon }, vb.ex);
    const m = /\balternat[oaie]\s+(?:al|allo|alla|all'|ai|agli|alle|con)\s*([^.,;:]+)/i.exec(String(a.nota || ''));
    const parole = m ? norm(m[1]).split(' ').filter(Boolean) : [];
    return !!parole.length && [vb.ex.nome, posto].some((n) => norm(n).split(' ')[0] === parole[0]);
  }
  function compagno(s, key, lista) {
    if (bozzaDi(s.id).unoAllaVolta) return null;
    const i = lista.findIndex((v) => v.key === key);
    return i < 0 ? null : [lista[i - 1], lista[i + 1]].find((v) => v && richiama(s, lista[i].ex, v) && richiama(s, v.ex, lista[i])) || null;
  }
  // Tolti oggi e non sostituiti: si vedono in fondo e si possono rimettere.
  function saltati(s) {
    const b = bozzaDi(s.id);
    const rim = b.rimossi || [];
    const coperti = (b.aggiunti || []).filter((a) => a.posto && !rim.includes(chiaveAggiunto(a))).map((a) => a.posto);
    return elencoIntero(s).filter((x) => rim.includes(x.key) && !coperti.includes(x.key));
  }
  const voce = (s, key) => elenco(s).find((v) => v.key === key);
  // Stesso esercizio anche se rinominato: "alias" in schede.json elenca i nomi precedenti.
  const stessoEsercizio = (x, ex) => x.nome === ex.nome || (Array.isArray(ex.alias) && ex.alias.includes(x.nome));
  const nSerie = (ex) => Math.max(1, parseInt(ex.serie, 10) || 1);
  // Il giorno di allenamento finisce alle 4 di notte: una seduta iniziata la sera e finita dopo mezzanotte resta una sola.
  const oggi = () => dataCsv(new Date(Date.now() - 4 * 3600000).toISOString()).slice(0, 10);
  // Tenute a tempo (plank e simili): le "reps" sono secondi.
  const aTempo = (ex) => /["”″']/.test(String(ex.reps ?? ''));

  // Seduta in corso per scheda: valida solo nel giorno in cui è iniziata.
  // Il giorno dopo si riparte con una seduta nuova, precompilata dalla precedente.
  function bozzaDi(id) {
    let b = bozza[id];
    if (!b || b.giorno !== oggi() || !b.esercizi || typeof b.esercizi !== 'object') {
      b = bozza[id] = { giorno: oggi(), sedutaId: null, esercizi: {} };
    }
    return b;
  }
  const inCorso = (scheda) => {
    const b = bozza[scheda.id];
    return b && b.giorno === oggi() ? b.sedutaId : null;
  };

  // Una seduta e' "in corso" appena oggi c'e' una serie segnata o una modifica agli esercizi: da li' in poi
  // le schede non vanno cambiate sotto i piedi (le chiavi della bozza dipendono da posizione e nome).
  function allenamentoInCorso() {
    return Object.values(bozza).some((b) => b && b.giorno === oggi() && (b.sedutaId ||
      (b.aggiunti || []).length || (b.rimossi || []).length ||
      Object.values(b.esercizi || {}).some((righe) => Array.isArray(righe) && righe.some((r) => r.fatta || r.toccata))));
  }

  // ---------- Programma (preparato da Cowork) ----------
  // Un giorno puo' indicare una scheda (id o nome) oppure portare i suoi esercizi: allora e' una scheda a se'.
  const conEsercizi = (g) => Array.isArray(g.esercizi) && g.esercizi.some((e) => e && typeof e.nome === 'string' && e.nome.trim());
  const schedaDelGiorno = (g) => typeof g.scheda !== 'string' || !g.scheda ? null
    : tutte().find((s) => s.id === g.scheda) || tutte().find((s) => norm(s.nome) === norm(g.scheda)) || null;
  const giornoOggi = () => programma.find((x) => x.data === oggi()) || null;
  // La scheda di oggi preparata da Claude. Con gli esercizi nel programma e' la scheda "oggi"; una volta
  // iniziata la seduta la lista resta quella (le chiavi della bozza dipendono da posizione e nome).
  function schedaOggi() {
    const g = giornoOggi();
    if (!g) return null;
    if (!conEsercizi(g)) return schedaDelGiorno(g);
    const b = bozza.oggi;
    const fissa = b && b.giorno === oggi() && Array.isArray(b.fissa) ? b.fissa : null;
    const esercizi = fissa || g.esercizi.filter((e) => e && typeof e.nome === 'string' && e.nome.trim()).slice(0, 20).map((e) => {
      const t = modelloScheda(e.nome.trim());
      return {
        nome: e.nome.trim(),
        serie: Math.min(12, Math.max(1, parseInt(e.serie, 10) || (t ? nSerie(t) : 3))),
        reps: e.reps !== undefined && e.reps !== null && String(e.reps).trim() ? String(e.reps).trim() : (t && t.reps) || '8-12',
        nota: typeof e.nota === 'string' ? e.nota : '',
        alternaCon: typeof e.alternaCon === 'string' ? e.alternaCon.trim() : '',
        alias: [...new Set([...(Array.isArray(e.alias) ? e.alias : []), ...(t ? [t.nome].concat(t.alias || []) : [])])]
          .filter((x) => typeof x === 'string' && x !== e.nome.trim())
      };
    });
    return { id: 'oggi', nome: typeof g.nome === 'string' && g.nome.trim() ? g.nome.trim().slice(0, 24) : 'Oggi', nota: '', esercizi, libera: true };
  }
  // Il giorno di oggi del programma, se riguarda questa scheda.
  function giornoDi(scheda) {
    const g = giornoOggi();
    if (!g) return null;
    if (conEsercizi(g)) return scheda.id === 'oggi' ? g : null;
    return schedaDelGiorno(g) === scheda ? g : null;
  }
  // Serie preparate per un esercizio oggi: [{ kg, reps }] oppure null.
  function righeProgramma(scheda, ex) {
    const g = giornoDi(scheda);
    if (!g || !g.carichi || typeof g.carichi !== 'object') return null;
    const k = Object.keys(g.carichi).find((n) => stessoEsercizio({ nome: n }, ex));
    const a = k ? g.carichi[k] : null;
    return Array.isArray(a) && a.length ? a.filter((r) => r && typeof r === 'object').slice(0, 12) : null;
  }
  function pianoGiorno(scheda, ex, j) {
    const r = (righeProgramma(scheda, ex) || [])[j];
    return r && (num(r.kg) !== null || num(r.reps) !== null) ? { kg: num(r.kg), reps: num(r.reps) } : null;
  }
  const nRighe = (scheda, ex) => { const r = righeProgramma(scheda, ex); return r && r.length ? r.length : nSerie(ex); };
  // La prima volta che oggi arriva un programma, si apre "Oggi" (se non ti sei gia' allenato altrove).
  function scegliSchedaDelGiorno() {
    if (!coll || coll.giornoVisto === oggi()) return false;
    if (!schedaOggi()) return false;
    coll.giornoVisto = oggi();
    scriviColl();
    if (allenamentoInCorso() || tab === 'oggi') return false;
    tab = 'oggi';
    scrivi(K.tab, tab);
    return true;
  }

  // ---------- Schede ----------
  const MAX_SCHEDE = 7;
  function validaSchede(d) {
    if (!d || !Array.isArray(d.schede) || !d.schede.length) throw new Error('formato non valido');
    d.schede.forEach((s) => {
      if (!s.id || !s.nome || !Array.isArray(s.esercizi)) throw new Error('scheda non valida');
    });
  }
  const copia = (x) => JSON.parse(JSON.stringify(x));
  function salvaSchede() {
    scrivi(K.schedeUtente, schede);
    if (coll) { coll.schedeSporche = true; coll.schedeVer = (coll.schedeVer || 0) + 1; scriviColl(); pianificaSync(); }
  }

  // Applica una modifica alla scheda (aggiungi/togli/sposta/rinomina esercizi) tenendo allineati
  // i dati già inseriti oggi: le chiavi della bozza dipendono dalla posizione e dal nome.
  function modificaScheda(s, fn) {
    const prima = s.esercizi.map((ex, i) => ({ ex, key: chiave(i, ex) }));
    fn();
    const b = bozza[s.id];
    if (b && b.giorno === oggi() && b.esercizi && typeof b.esercizi === 'object') {
      const mappa = new Map();
      s.esercizi.forEach((ex, j) => { const p = prima.find((x) => x.ex === ex); if (p) mappa.set(p.key, chiave(j, ex)); });
      const originale = (k) => prima.some((x) => x.key === k);
      const nuovi = {};
      Object.keys(b.esercizi).forEach((k) => {
        if (mappa.has(k)) nuovi[mappa.get(k)] = b.esercizi[k];
        else if (!originale(k)) nuovi[k] = b.esercizi[k]; // esercizio aggiunto a mano oggi
      });
      b.esercizi = nuovi;
      if (b.note && typeof b.note === 'object') {
        const note = {};
        Object.keys(b.note).forEach((k) => {
          if (mappa.has(k)) note[mappa.get(k)] = b.note[k];
          else if (!originale(k)) note[k] = b.note[k];
        });
        b.note = note;
      }
      b.rimossi = (b.rimossi || []).filter((k) => mappa.has(k) || !originale(k)).map((k) => mappa.get(k) || k);
      (b.aggiunti || []).forEach((x) => { if (x.dopo && !mappa.has(x.dopo) && originale(x.dopo)) x.dopo = ''; else if (mappa.has(x.dopo)) x.dopo = mappa.get(x.dopo); if (mappa.has(x.posto)) x.posto = mappa.get(x.posto); });
      if (b.sedutaId) autosalva(s); else scrivi(K.bozza, bozza);
    }
    delete aperto[s.id];
    salvaSchede();
  }
  function nuovaScheda() {
    let k = schede.length + 1;
    while (schede.some((s) => s.nome === 'Scheda ' + k)) k++;
    return { id: 's' + Date.now().toString(36), nome: 'Scheda ' + k, nota: '', esercizi: [] };
  }

  async function caricaSchede() {
    try {
      const r = await fetch('schede.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      validaSchede(d);
      scrivi(K.schede, d);
      return d;
    } catch (e) {
      const d = leggi(K.schede, null);
      if (d) return d;
      throw e;
    }
  }

  async function caricaCatalogo() {
    let d = null;
    try {
      const r = await fetch('catalogo.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      d = await r.json();
      if (!d || !Array.isArray(d.esercizi)) throw new Error('formato non valido');
      scrivi(K.catalogo, d);
    } catch (e) {
      d = leggi(K.catalogo, null);
    }
    catalogo = d && Array.isArray(d.esercizi) ? d.esercizi.filter((c) => c && typeof c.nome === 'string') : [];
    indiceCatalogo = null;
  }

  // Valori dell'ultima volta: seduta più recente di questa scheda con quell'esercizio,
  // altrimenti i carichi "ultimo" di schede.json.
  function precedente(scheda, ex) {
    const escludi = inCorso(scheda);
    const trovata = piuRecente((s) => {
      if ((!scheda.libera && s.scheda !== scheda.id) || s.id === escludi || !Array.isArray(s.esercizi)) return undefined;
      const e = s.esercizi.find((x) => stessoEsercizio(x, ex));
      return e && Array.isArray(e.serie) && e.serie.length ? { data: s.data, serie: e.serie } : undefined;
    });
    if (trovata) return trovata;
    const kg = Array.isArray(ex.ultimo) ? ex.ultimo : [];
    const reps = Array.isArray(ex.ultimoReps) ? ex.ultimoReps : [];
    const n = Math.max(kg.length, reps.length);
    if (!n) return null;
    return { data: null, serie: Array.from({ length: n }, (_, j) => ({ n: j + 1, kg: num(kg[j]), reps: num(reps[j]) })) };
  }

  const NOTA_MAX = 500;
  // La nota dell'utente su un esercizio di oggi sta nella bozza (b.note) e finisce nella seduta come "nota".
  const notaDi = (s, key) => { const n = bozzaDi(s.id).note; return n && typeof n[key] === 'string' ? n[key] : ''; };
  // La nota lasciata l'ultima volta che hai fatto questo esercizio (su qualunque scheda). Se l'ultima volta
  // non ne hai scritta una, niente: una nota vecchia di mesi non e' piu' un promemoria.
  function ultimaNota(scheda, ex) {
    const escludi = inCorso(scheda);
    return piuRecente((x) => {
      if (x.id === escludi || !Array.isArray(x.esercizi)) return undefined;
      const e = x.esercizi.find((y) => stessoEsercizio(y, ex));
      if (!e || e.saltato) return undefined;
      const t = typeof e.nota === 'string' ? e.nota.trim() : '';
      return t ? { data: x.data, testo: t.slice(0, NOTA_MAX) } : null;
    }) || null;
  }

  function schema(ex) {
    const reps = String(ex.reps ?? '').trim();
    if (!reps) return plurale(nSerie(ex), 'serie', 'serie');
    if (/\dx\d/i.test(reps)) return ex.serie + ' serie · ' + reps;
    return ex.serie + ' × ' + reps;
  }

  // ---------- Progressione intelligente ----------
  // Doppia progressione: finché non raggiungi il massimo del range di reps su tutte le serie
  // col carico più alto, resta a quel peso e aggiungi ripetizioni; poi alza il peso e riparti dal minimo.
  function intervalliReps(ex) {
    const txt = String(ex.reps ?? '');
    if (!txt.trim() || aTempo(ex)) return null; // tenute a tempo: nessun suggerimento
    const segs = [];
    txt.split('+').forEach((p) => {
      const m = p.match(/(?:(\d+)(?:\s*-\s*\d+)?\s*x\s*)?(\d+)(?:\s*-\s*(\d+))?/i);
      if (!m) return;
      const lo = parseInt(m[2], 10), hi = m[3] ? parseInt(m[3], 10) : lo;
      segs.push({ cnt: m[1] ? parseInt(m[1], 10) : null, lo: Math.min(lo, hi), hi: Math.max(lo, hi) });
    });
    if (!segs.length) return null;
    return (j) => {
      let resto = j;
      for (const sg of segs) {
        if (sg.cnt === null || resto < sg.cnt) return [sg.lo, sg.hi];
        resto -= sg.cnt;
      }
      const u = segs[segs.length - 1];
      return [u.lo, u.hi];
    };
  }
  // Di quanto alzare il carico, in base all'attrezzo (dal catalogo) e al peso attuale.
  function passoCarico(ex, kg) {
    const c = delCatalogo(ex.nome);
    const att = c ? c.attrezzo : '';
    if (att === 'Manubri') return 2;
    if (kg < 10) return 1;
    if (att === 'Macchina') return 5;
    return 2.5;
  }
  const mezzo = (x) => Math.round(x * 2) / 2;

  function suggerimento(scheda, ex) {
    const prev = precedente(scheda, ex);
    const rng = intervalliReps(ex);
    if (!prev || !rng) return null;
    const serie = prev.serie.map((x, j) => ({ j, kg: num(x.kg), reps: num(x.reps) })).filter((x) => x.reps !== null);
    if (!serie.length) return null;
    const kgs = serie.map((x) => x.kg).filter((k) => k !== null);
    const conPeso = kgs.length > 0;
    const kgTop = conPeso ? Math.max(...kgs) : null;
    const top = serie.filter((x) => !conPeso || x.kg === kgTop);
    const alMax = top.every((x) => x.reps >= rng(x.j)[1]);
    const sotto = conPeso && top.every((x) => x.reps < rng(x.j)[0]);
    const ultimoDato = serie[serie.length - 1];
    const dellaSerie = (j) => serie.find((x) => x.j === j) || ultimoDato;
    const kgTxt = (k) => fmtNum(k) + ' kg';
    if (alMax) {
      const nuovo = conPeso ? mezzo(kgTop + passoCarico(ex, kgTop)) : 2.5;
      return {
        tipo: 'su',
        testo: conPeso
          ? 'Alza a ' + kgTxt(nuovo) + ' e riparti da ' + rng(0)[0] + ' reps'
          : 'Massimo del range raggiunto: aggiungi zavorra (' + kgTxt(nuovo) + ') e riparti da ' + rng(0)[0] + ' reps',
        piano: (j) => ({ kg: nuovo, reps: rng(j)[0] })
      };
    }
    if (sotto) {
      const nuovo = Math.max(0, mezzo(kgTop - passoCarico(ex, kgTop))); // un gradino sotto: i carichi reali sono a scatti
      return {
        tipo: 'giu',
        testo: 'Troppo pesante: scendi a ' + kgTxt(nuovo) + ' e punta a ' + rng(0)[0] + ' reps',
        piano: (j) => ({ kg: nuovo, reps: rng(j)[0] })
      };
    }
    const obiettivo = (j) => Math.min(rng(j)[1], dellaSerie(j).reps + 1);
    return {
      tipo: 'reps',
      testo: (conPeso ? 'Resta a ' + kgTxt(kgTop) + ': ' : 'Obiettivo: ') + '+1 rep per serie (fino a ' + rng(0)[1] + ')',
      piano: (j) => ({ kg: conPeso ? (dellaSerie(j).kg ?? kgTop) : null, reps: obiettivo(j) })
    };
  }

  // ---------- Stima dei carichi (motore.js) ----------
  // Dopo tre sedute con un esercizio il consiglio non viene piu' dalla regola qui sopra ma da una stima della
  // forza, fatta su tutte le schede in cui c'e' quell'esercizio. Ogni scheda e' misurata sul suo carico solito,
  // cosi' 60 kg e 110 kg restano i chili di quella scheda. Si corregge dopo ogni serie fatta oggi e dopo gli
  // esercizi che nella scheda vengono prima.
  // A corpo libero i kg segnati sono solo la zavorra, non il carico vero: li' restano le regole.
  // I muscoli stanno nel catalogo e non si mostrano: servono solo a dire quanto due esercizi si somigliano.
  function serieDa(e) {
    const serie = [];
    (e.serie || []).forEach((x, i) => { serie[x.n >= 1 ? x.n - 1 : i] = { kg: num(x.kg), reps: num(x.reps) }; });
    return Array.from(serie, (x) => x || null);
  }
  const muscoliDi = (nome) => (delCatalogo(nome) || {}).muscoli || null;
  function storiaDi(scheda, ex) {
    const escludi = inCorso(scheda);
    const storia = [];
    sessioni.forEach((s) => {
      const data = Date.parse(s.data);
      if (s.id === escludi || !Array.isArray(s.esercizi) || !Number.isFinite(data)) return;
      const i = s.esercizi.findIndex((x) => stessoEsercizio(x, ex));
      const e = i >= 0 ? s.esercizi[i] : null;
      if (!e || !Array.isArray(e.serie) || !e.serie.length) return;
      // Ogni serie al suo posto (n): se una e' stata saltata, le altre non scalano.
      // "prima" sono gli esercizi salvati prima di questo: l'ordine della scheda.
      const prima = s.esercizi.slice(0, i).filter((x) => Array.isArray(x.serie)).map((x) => ({
        muscoli: muscoliDi(x.nome), serie: x.serie.filter((r) => num(r.reps) >= 1).length
      }));
      storia.push({ data, schedaId: s.scheda, serie: serieDa(e), prima });
    });
    storia.sort((a, b) => a.data - b.data);
    // Il carico solito di una scheda e' il piu' alto dell'ultima seduta, e vale per tutto il suo storico:
    // cosi' una salita di carico si vede, e 60 kg non vengono letti come una giornata scarsa rispetto a 110.
    const soliti = new Map();
    storia.forEach((s) => {
      const kg = s.serie.reduce((m, x) => (x && x.kg > m ? x.kg : m), 0);
      if (!(kg > 0)) return;
      const prec = soliti.get(s.schedaId);
      if (!prec || s.data >= prec.data) soliti.set(s.schedaId, kg);
    });
    storia.forEach((s) => { const kg = soliti.get(s.schedaId); if (kg > 0) s.solito = kg; });
    return storia;
  }
  // L'ultima seduta di questo esercizio in questa scheda: i chili da consigliare partono da li'.
  function ultimeDi(storia, scheda) {
    // Da zero e la scheda di Claude non hanno un passato proprio: vale l'ultima seduta, di qualunque scheda.
    const mie = scheda.libera ? storia : storia.filter((s) => s.schedaId === scheda.id);
    return mie.length ? mie[mie.length - 1] : null;
  }
  // Gli esercizi che oggi vengono prima di questo, nell'ordine della scheda (piu' quelli aggiunti a mano).
  function primaOggi(scheda, ex) {
    const lista = elenco(scheda);
    const io = lista.findIndex((v) => stessoEsercizio(v.ex, ex));
    if (io <= 0) return [];
    return lista.slice(0, io).map((v) => {
      const voce = {
        muscoli: muscoliDi(v.ex.nome),
        righe: righeDi(scheda, v.key, v.ex, false).map((r) => ({ kg: num(r.kg), reps: num(r.reps), fatta: !!r.fatta }))
      };
      if (!conStima(v.ex)) return voce;
      const storia = storiaDi(scheda, v.ex);
      const ultima = ultimeDi(storia, scheda);
      if (!ultima) return voce;
      return Object.assign(voce, { storia, intervallo: intervalliReps(v.ex), riferimento: ultima.serie, solito: ultima.solito });
    });
  }
  const conStima = (ex) => !!Motore && !!intervalliReps(ex) && (delCatalogo(ex.nome) || {}).attrezzo !== 'Corpo libero';
  function stima(scheda, ex, righe) {
    if (!conStima(ex)) return null;
    const storia = storiaDi(scheda, ex);
    const ultima = ultimeDi(storia, scheda);
    if (!ultima) return null;
    return Motore.consiglia({
      storia,
      intervallo: intervalliReps(ex),
      passo: (kg) => passoCarico(ex, kg),
      riferimento: ultima.serie,
      righe: righe.map((r) => ({ kg: num(r.kg), reps: num(r.reps), fatta: !!r.fatta })),
      ora: Date.now(),
      muscoli: muscoliDi(ex.nome),
      prima: primaOggi(scheda, ex),
      solito: ultima.solito
    });
  }
  // Il consiglio per le serie che restano: dalla stima quando c'e', altrimenti dalle regole.
  function consiglio(scheda, ex, righe) {
    const m = stima(scheda, ex, righe);
    if (!m) return suggerimento(scheda, ex);
    if (m.kg === null) return null; // tutte le serie sono fatte
    const kgTxt = (k) => fmtNum(k) + '\u00a0kg'; // spazio che non va a capo: "22" e "kg" restano insieme
    // Con "oltre" le reps escono apposta dall'intervallo: il carico dopo e' ancora troppo, e lo si dice.
    let testo = (m.tipo === 'su' ? 'Alza a ' : m.tipo === 'giu' ? 'Scendi a ' : 'Resta a ') + kgTxt(m.kg) +
      ' e punta a ' + (m.reps.every((x) => x === m.reps[0]) ? m.reps[0] : m.reps.join(', ')) + '\u00a0reps' +
      (m.oltre ? ', per ' + kgTxt(mezzo(m.kg + passoCarico(ex, m.kg))) + ' è presto' : '');
    // Dopo la prima serie la stima sa come va la giornata, e lo dice quando si scosta dal solito
    // (1,5% di scarto stimato vuol dire una serie finita circa tre reps lontano dal previsto).
    if (Math.abs(m.scarto) > 0.015) {
      testo = 'Oggi sei ' + (m.scarto < 0 ? 'sotto' : 'sopra') + ' il tuo solito: ' + testo.charAt(0).toLowerCase() + testo.slice(1);
    }
    return { tipo: m.tipo, eti: 'Stima su ' + m.sedute + ' sedute', testo, piano: (j) => m.piano[j] };
  }
  // Le sedute di una scheda, esercizi nell'ordine salvato, per misurare la stima su tutto lo storico.
  function seduteStima(scheda) {
    const escludi = inCorso(scheda);
    const sedute = [];
    sessioni.forEach((s) => {
      const data = Date.parse(s.data);
      if ((!scheda.libera && s.scheda !== scheda.id) || s.id === escludi || !Array.isArray(s.esercizi) || !Number.isFinite(data)) return;
      const esercizi = [];
      s.esercizi.forEach((e) => {
        if (!Array.isArray(e.serie) || !e.serie.length) return;
        const voce = delCatalogo(e.nome) || {};
        const nome = voce.nome || e.nome;
        const inScheda = scheda.esercizi.find((x) => stessoEsercizio(x, e) || stessoEsercizio(e, x));
        const intervallo = voce.attrezzo === 'Corpo libero' ? null : intervalliReps(inScheda || {});
        esercizi.push({ chiave: norm(nome), muscoli: voce.muscoli || null, serie: serieDa(e), intervallo: intervallo || undefined });
      });
      if (esercizi.length) sedute.push({ data, esercizi });
    });
    const soliti = new Map();
    sedute.forEach((sed) => sed.esercizi.forEach((e) => {
      const kg = e.serie.reduce((m, x) => (x && x.kg > m ? x.kg : m), 0);
      if (!(kg > 0)) return;
      const prec = soliti.get(e.chiave);
      if (!prec || sed.data >= prec.data) soliti.set(e.chiave, kg);
    }));
    sedute.forEach((sed) => sed.esercizi.forEach((e) => { const kg = soliti.get(e.chiave); if (kg > 0) e.solito = kg; }));
    return sedute;
  }
  // Quanto ci prende la stima sullo storico delle schede: errore medio in reps per serie,
  // con e senza gli esercizi fatti prima, accanto a chi si aspetta le reps dell'ultima volta.
  function provaStima() {
    let n = 0, errStima = 0, errSola = 0, errUltima = 0;
    const tutte = [];
    schede.forEach((s) => { if (!s.libera) seduteStima(s).forEach((x) => tutte.push(x)); });
    Motore.verifica(tutte).forEach((e) => { n++; errStima += e.stima; errSola += e.sola; errUltima += e.ultimaVolta; });
    return n ? { n, stima: errStima / n, sola: errSola / n, ultima: errUltima / n } : null;
  }

  // Precompila la serie j con la seduta più recente che la contiene, altrimenti con schede.json.
  function precedenteSerie(scheda, ex, j) {
    const escludi = inCorso(scheda);
    const trovata = piuRecente((s) => {
      if ((!scheda.libera && s.scheda !== scheda.id) || s.id === escludi || !Array.isArray(s.esercizi)) return undefined;
      const e = s.esercizi.find((x) => stessoEsercizio(x, ex));
      return (e && Array.isArray(e.serie) && e.serie.find((x) => x.n === j + 1)) || undefined;
    });
    if (trovata) return trovata;
    const kg = Array.isArray(ex.ultimo) ? num(ex.ultimo[j]) : null;
    const reps = Array.isArray(ex.ultimoReps) ? num(ex.ultimoReps[j]) : null;
    return kg !== null || reps !== null ? { kg, reps } : null;
  }

  function valore(scheda, ex, key, j) {
    const b = bozzaDi(scheda.id).esercizi[key];
    if (b && b[j]) return { kg: b[j].kg ?? '', reps: b[j].reps ?? '', fatta: !!b[j].fatta, toccata: !!b[j].toccata };
    const p = pianoGiorno(scheda, ex, j) || precedenteSerie(scheda, ex, j); // prima il programma, poi l'ultima volta
    return { kg: p ? fmtNum(num(p.kg)) : '', reps: p ? fmtNum(num(p.reps)) : '', fatta: false, toccata: false };
  }

  // ---------- Catalogo esercizi ----------
  // Confronto senza maiuscole, accenti e punteggiatura: "Stacco rumeno" = "stacco  rumeno".
  const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();

  // Catalogo + esercizi presenti nelle schede o nello storico ma non nel catalogo (gruppo "Altri").
  function voci() {
    const noti = new Set();
    catalogo.forEach((c) => { noti.add(norm(c.nome)); (c.alias || []).forEach((x) => noti.add(norm(x))); });
    const extra = [];
    const aggiungi = (nome) => {
      const n = norm(nome);
      if (n && !noti.has(n)) { noti.add(n); extra.push({ nome, gruppo: 'Altri', attrezzo: '', alias: [] }); }
    };
    schede.forEach((s) => s.esercizi.forEach((x) => aggiungi(x.nome)));
    sessioni.forEach((x) => (x.esercizi || []).forEach((y) => aggiungi(y.nome)));
    return catalogo.concat(extra);
  }
  // Voce di catalogo.json con quel nome o alias. L'indice serve perche' muscoli, attrezzo e passo del carico
  // si chiedono centinaia di volte per disegnare una seduta. Si rifa' solo quando si ricarica il catalogo.
  let indiceCatalogo = null;
  function delCatalogo(nome) {
    if (!indiceCatalogo) {
      indiceCatalogo = new Map();
      const metti = (n, c) => { const k = norm(n); if (k && !indiceCatalogo.has(k)) indiceCatalogo.set(k, c); };
      catalogo.forEach((c) => metti(c.nome, c)); // il nome di un esercizio vince sugli alias degli altri
      catalogo.forEach((c) => (c.alias || []).forEach((a) => metti(a, c)));
    }
    return indiceCatalogo.get(norm(nome)) || null;
  }
  // Come sopra, ma vale anche un esercizio che sta solo nelle schede o nello storico (stesso esercizio, comunque lo si scriva).
  function trova(nome) {
    const n = norm(nome);
    if (!n) return null;
    return delCatalogo(nome) || voci().find((c) => norm(c.nome) === n) || null;
  }
  // Esercizio già presente in una scheda con quel nome: serve per serie, reps e ultimi carichi.
  function modelloScheda(nome) {
    const n = norm(nome);
    for (const s of schede) {
      const t = s.esercizi.find((x) => norm(x.nome) === n || (x.alias || []).some((y) => norm(y) === n));
      if (t) return t;
    }
    return null;
  }
  function cerca(q, gruppo) {
    const toks = norm(q).split(' ').filter(Boolean);
    const nq = norm(q);
    const ris = [];
    voci().forEach((c) => {
      if (gruppo && c.gruppo !== gruppo) return;
      const nome = norm(c.nome);
      const hay = nome + ' ' + (c.alias || []).map(norm).join(' ') + ' ' + norm(c.gruppo) + ' ' + norm(c.attrezzo);
      if (!toks.every((t) => hay.includes(t))) return;
      const punti = !toks.length ? 0 : nome === nq ? 0 : nome.startsWith(nq) ? 1 : nome.includes(nq) ? 2 : 3;
      ris.push({ c, punti });
    });
    ris.sort((x, y) => x.punti - y.punti || x.c.nome.localeCompare(y.c.nome));
    return ris.map((r) => r.c);
  }
  // Range di reps di partenza per un esercizio nuovo (serve al tracker per consigliare quando alzare).
  function repsPredefinite(c) {
    if (c.gruppo === 'Cardio') return '';
    if (/tavola|tenuta|sospensione|sedia al muro|camminata|corde ondulatorie/i.test(c.nome)) return '30"';
    return '8-12';
  }

  // ---------- Seduta di oggi ----------
  // Righe (serie) di un esercizio nella seduta di oggi. Finche' non le tocchi restano calcolate
  // dall'ultima volta; con crea = true entrano nella bozza e da li' in poi si modificano.
  function righeDi(s, key, ex, crea) {
    const b = bozzaDi(s.id);
    const r = b.esercizi[key];
    if (Array.isArray(r) && r.length) return r;
    const nuove = Array.from({ length: nRighe(s, ex) }, (_, j) => {
      const v = valore(s, ex, key, j);
      return { kg: v.kg, reps: v.reps, fatta: false, toccata: false };
    });
    if (crea) b.esercizi[key] = nuove;
    return nuove;
  }
  function statoSeduta(s) {
    return elenco(s).map(({ key, ex }) => {
      const righe = righeDi(s, key, ex, false);
      const fatte = righe.filter((r) => r.fatta).length;
      return { key, ex, righe, fatte, completo: fatte === righe.length };
    });
  }
  function chiaveAperta(s, lista) {
    const a = aperto[s.id];
    if (a === '') return '';
    if (a && lista.some((x) => x.key === a)) return a;
    const primo = lista.find((x) => !x.completo);
    return primo ? primo.key : '';
  }
  function indiceAttivo(v) {
    if (serieAttiva !== null && serieAttiva < v.righe.length) return serieAttiva;
    return v.righe.findIndex((r) => !r.fatta);
  }

  // Aggiorna (o crea) la seduta di oggi con le serie fatte.
  function autosalva(s) {
    const b = bozzaDi(s.id);
    if (s.id === 'oggi' && !b.fissa) b.fissa = copia(s.esercizi);
    const esercizi = [];
    elenco(s).forEach(({ key, ex }) => {
      const righe = b.esercizi[key];
      const serie = (Array.isArray(righe) ? righe : [])
        .map((r, j) => ({ n: j + 1, kg: num(r.kg), reps: num(r.reps), fatta: !!r.fatta, toccata: !!r.toccata }))
        .filter((r) => r.fatta || (r.toccata && (r.kg !== null || r.reps !== null)))
        .map((r) => ({ n: r.n, kg: r.kg, reps: r.reps }));
      // Una nota basta per salvare l'esercizio, anche senza serie (saltato per un dolore, per esempio).
      const nota = notaDi(s, key).trim().slice(0, NOTA_MAX);
      const alPostoDi = alPosto(s, key);
      if (serie.length || nota) esercizi.push(Object.assign({ nome: ex.nome, serie }, nota ? { nota } : {}, alPostoDi ? { alPostoDi } : {}));
    });
    // Gli esercizi della scheda tolti di proposito restano nella seduta come "saltato": senza, per Claude sarebbero
    // uguali a quelli dimenticati. Da soli non bastano a creare una seduta.
    if (esercizi.length) {
      saltati(s).filter((v) => !v.key.startsWith('x')).forEach(({ key, ex }) => {
        const nota = notaDi(s, key).trim().slice(0, NOTA_MAX);
        esercizi.push(Object.assign({ nome: ex.nome, serie: [], saltato: true }, nota ? { nota } : {}));
      });
    }
    const ora = new Date().toISOString();
    const idx = b.sedutaId ? sessioni.findIndex((x) => x.id === b.sedutaId) : -1;
    if (!esercizi.length) {
      if (idx >= 0) { segnaEliminata(sessioni[idx]); sessioni.splice(idx, 1); }
      b.sedutaId = null;
    } else if (idx >= 0) {
      sessioni[idx].esercizi = esercizi;
      sessioni[idx].aggiornata = ora;
    } else {
      const seduta = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        data: ora, aggiornata: ora, scheda: s.id, nomeScheda: s.nome, esercizi
      };
      sessioni.push(seduta);
      b.sedutaId = seduta.id;
    }
    if (!(scrivi(K.sessioni, sessioni) && scrivi(K.bozza, bozza))) toast('Salvataggio non riuscito');
    pianificaSync();
  }

  // Numeri di una seduta salvata: esercizi, serie, minuti e kg sollevati (peso × reps).
  function numeriSeduta(x) {
    let serie = 0, volume = 0;
    (x.esercizi || []).forEach((e) => (e.serie || []).forEach((r) => {
      serie++;
      const k = num(r.kg), p = num(r.reps);
      if (k !== null && p !== null) volume += k * p;
    }));
    const min = x.aggiornata && x.data ? Math.max(0, Math.round((Date.parse(x.aggiornata) - Date.parse(x.data)) / 60000)) : 0;
    // Oltre 4 ore non e' la durata: la seduta e' stata corretta piu' tardi (di solito da Claude). Meglio nessun numero.
    const minuti = min > 240 ? 0 : min;
    return { es: (x.esercizi || []).filter((e) => (e.serie || []).length).length, serie, volume, min: minuti };
  }
  // "65×10" nelle righe compatte.
  function breveSerie(x) {
    const kg = num(x.kg), reps = num(x.reps);
    if (kg !== null && reps !== null) return fmtNum(kg) + '×' + fmtNum(reps);
    if (kg !== null) return fmtNum(kg) + ' kg';
    if (reps !== null) return fmtNum(reps);
    return '-';
  }
  // "65 kg × 10" nelle righe grandi.
  function htmlValore(x, tempo) {
    const kg = num(x.kg), reps = num(x.reps);
    const u = tempo ? 'sec' : 'reps';
    if (kg !== null && reps !== null) return '<span class="serie-val">' + esc(fmtNum(kg)) + '<small>kg ×</small>' + esc(fmtNum(reps)) + (tempo ? '<small>sec</small>' : '') + '</span>';
    if (kg !== null) return '<span class="serie-val">' + esc(fmtNum(kg)) + '<small>kg</small></span>';
    if (reps !== null) return '<span class="serie-val">' + esc(fmtNum(reps)) + '<small>' + u + '</small></span>';
    return '<span class="serie-val vuota">Da compilare</span>';
  }

  // ---------- Navigazione ----------
  // Cronologia: ogni livello (Impostazioni, Storico, Seduta) e' una voce, cosi' lo swipe indietro di iOS torna al livello sopra.
  const PROFONDITA = { scheda: 0, impostazioni: 1, storico: 2, modifica: 2, dettaglio: 3 };
  const GENITORE = { impostazioni: 'scheda', storico: 'impostazioni', modifica: 'impostazioni', dettaglio: 'storico' };
  const TITOLO = { impostazioni: 'Impostazioni', storico: 'Storico', modifica: 'Modifica scheda', dettaglio: 'Seduta' };
  const TORNA = { impostazioni: 'Torna all\'allenamento', storico: 'Torna alle impostazioni', modifica: 'Torna alle impostazioni', dettaglio: 'Torna allo storico' };
  let profondita = 0;
  let ignoraPop = false;
  function sincronizzaStoria() {
    const t = PROFONDITA[vista] ?? 0;
    try {
      if (t > profondita) { for (let d = profondita + 1; d <= t; d++) history.pushState({ d }, ''); profondita = t; }
      else if (t < profondita) { ignoraPop = true; const delta = t - profondita; profondita = t; history.go(delta); }
    } catch (e) { profondita = t; }
  }
  function azzeraConferme() {
    confermaTogli = null; confermaEd = -1; confermaElimina = false; confermaReset = false; confermaSeduta = false; importAttesa = null; confermaScollega = false;
  }
  function vai(v) {
    azzeraConferme();
    vista = v;
    render();
    window.scrollTo(0, 0);
  }
  function indietro() { vai(GENITORE[vista] || 'scheda'); }
  function mantieniScroll(fn) {
    const y = window.scrollY;
    fn();
    window.scrollTo(0, y);
  }

  function renderNav() {
    const nav = $('#schede-nav');
    nav.innerHTML = [['oggi', 'Oggi'], ['mia', 'La mia']].map(([id, nome]) =>
      '<button type="button" class="tab" data-tab="' + id + '"' +
      (id === tab ? ' aria-current="page"' : '') + '>' + nome + '</button>').join('');
    const att = nav.querySelector('[aria-current="page"]');
    if (att) nav.scrollLeft = Math.max(0, att.offsetLeft - 24);
    aggiornaFade();
  }
  function aggiornaFade() {
    const t = $('#schede-nav');
    t.classList.toggle('fade-dx', t.scrollWidth > t.clientWidth + 2 && t.scrollLeft + t.clientWidth < t.scrollWidth - 2);
  }

  // Se la pagina e' rimasta aperta da ieri, quello che si vede non e' piu' la seduta di oggi: si ridisegna e lo si dice,
  // invece di lasciare pulsanti che non salvano. Vero se il giorno e' cambiato.
  let giornoMostrato = oggi();
  function giornoCambiato() {
    if (giornoMostrato === oggi()) return false;
    Object.keys(aperto).forEach((k) => delete aperto[k]);
    serieAttiva = null; confermaTogli = null; notaAperta = null;
    if (dlg.open) chiudiAggiungi();
    fermaTimer();
    scegliSchedaDelGiorno();
    render();
    window.scrollTo(0, 0);
    toast('Nuovo giorno. La seduta di prima è nello storico.');
    return true;
  }
  function render() {
    giornoMostrato = oggi();
    const s = corrente();
    sincronizzaStoria();
    const inScheda = vista === 'scheda';
    const titolo = $('#titolo');
    $('#schede-nav').hidden = !inScheda;
    $('#btn-impostazioni').hidden = !inScheda;
    $('#btn-indietro').hidden = inScheda;
    $('#btn-indietro').setAttribute('aria-label', TORNA[vista] || 'Indietro');
    titolo.classList.toggle('sr-only', inScheda);
    const nomeTab = tab === 'oggi' ? 'Oggi' : 'La mia';
    titolo.textContent = inScheda ? 'Allenamento: ' + (s ? s.nome : nomeTab) : TITOLO[vista];
    document.title = (inScheda ? (s ? s.nome : nomeTab) : TITOLO[vista]) + ' · Schede palestra';
    try {
      if (inScheda) {
        renderNav();
        if (s) renderAllenamento(s); else if (tab === 'oggi') renderOggiVuoto(); else renderScelta();
      }
      else if (vista === 'storico') renderStorico();
      else if (vista === 'impostazioni') renderImpostazioni();
      else if (vista === 'modifica') renderModifica();
      else renderDettaglio();
    } catch (e) {
      // Una vista che non si disegna non deve bloccare l'app: si vede l'errore e si puo' tornare indietro.
      console.error(e);
      main.innerHTML = '<div class="errore" role="alert"><p>Questa pagina non si apre (' + esc(e && e.message ? e.message : String(e)) +
        '). Torna indietro e riprova, o riapri l\'app.</p><button type="button" class="btn btn-tonale" data-az="riprova">Riapri l\'app</button></div>';
    }
  }

  // ---------- Vista: allenamento ----------
  function htmlRiepilogo(s, lista) {
    const tot = lista.reduce((t, v) => t + v.righe.length, 0);
    const fatte = lista.reduce((t, v) => t + v.fatte, 0);
    const esFatti = lista.filter((v) => v.completo).length;
    const sed = sessioni.find((x) => x.id === inCorso(s));
    let riga1, riga2 = '';
    if (fatte === tot) {
      const n = sed ? numeriSeduta(sed) : null;
      riga1 = 'Seduta completa';
      riga2 = [n && n.min > 0 ? n.min + ' min' : '', n && n.volume > 0 ? migliaia(n.volume) + ' kg sollevati' : ''].filter(Boolean).join(' · ');
    } else if (fatte > 0) {
      riga1 = esFatti + ' di ' + plurale(lista.length, 'esercizio', 'esercizi');
      riga2 = sed ? 'Iniziata alle ' + oraBreve(sed.data) : '';
    } else {
      const ultima = ordinate().find((x) => x.scheda === s.id);
      riga1 = plurale(lista.length, 'esercizio', 'esercizi');
      riga2 = ultima ? 'Ultima seduta: ' + fmtDataBreve(ultima.data) : 'Prima seduta';
    }
    const g = giornoDi(s);
    const eti = tab === 'oggi' ? 'Preparata da Claude' + (s.nome !== 'Oggi' ? ': ' + s.nome : '') : 'In programma oggi';
    // A seduta iniziata la nota del giorno si accorcia a una riga; un tocco la apre o la richiude.
    const chiusa = !progAperta;
    const prog = !g ? '' : g.nota && fatte > 0
      ? '<button type="button" class="riep-prog da-claude' + (chiusa ? ' chiusa' : '') + '" data-az="prog" aria-expanded="' + !chiusa + '"><b>' + esc(eti) + '</b><span>' + esc(String(g.nota)) + '</span></button>'
      : '<p class="riep-prog da-claude"><b>' + esc(eti) + '</b>' + (g.nota ? esc(String(g.nota)) : '') + '</p>';
    // In "La mia" il nome dice da dove si e' partiti, e si puo' cambiare.
    const testa = tab === 'mia' ? htmlTestaMia(s) : '';
    return '<section class="riepilogo" aria-label="Avanzamento della seduta">' + testa + '<div class="riep-riga">' +
      '<p class="riep-num">' + fatte + '<span>/' + tot + '</span><small>serie fatte</small></p>' +
      '<p class="riep-info"><strong>' + esc(riga1) + '</strong>' + esc(riga2) + '</p></div>' + prog + '</section>';
  }
  // La striscia delle tacche (una per serie, raggruppate per esercizio) resta fissa sotto la testata mentre scorri.
  // L'esercizio aperto ha le tacche vuote piu' marcate, cosi' si vede dove sei.
  function htmlStriscia(lista, kA) {
    return '<div class="striscia-fissa" aria-hidden="true"><div class="striscia">' + lista.map((v) =>
      '<span class="gr' + (v.key === kA ? ' qui' : '') + '" style="flex:' + v.righe.length + '">' +
      v.righe.map((r) => '<i' + (r.fatta ? ' class="piena"' : '') + '></i>').join('') + '</span>').join('') + '</div></div>';
  }
  // La striscia fissa prende un filo di bordo solo quando e' attaccata alla testata.
  function aggiornaFissa() {
    const th = $('.top').offsetHeight;
    document.documentElement.style.setProperty('--top-h', th + 'px');
    const el = main.querySelector('.striscia-fissa');
    if (el) el.classList.toggle('fissa', el.getBoundingClientRect().top <= th + 1);
  }
  window.addEventListener('scroll', aggiornaFissa, { passive: true });
  window.addEventListener('resize', aggiornaFissa);

  function htmlConsiglio(s, v) {
    if (righeProgramma(s, v.ex)) {
      return ''; // carichi e reps preparati sono gia' nelle serie, e la nota di Claude e' sopra
    }
    const sug = consiglio(s, v.ex, v.righe);
    if (!sug) return '';
    const daFare = v.righe.map((r, j) => ({ r, j })).filter((x) => !x.r.fatta);
    const applicato = daFare.length > 0 && daFare.every(({ r, j }) => {
      const p = sug.piano(j);
      return (p.kg === null || num(r.kg) === p.kg) && num(r.reps) === p.reps;
    });
    return '<div class="consiglio da-claude"><p><b>' + esc(sug.eti || 'Consiglio') + '</b>' + esc(sug.testo) + '</p>' +
      (!daFare.length ? '' : applicato ? '<span class="applicato">Applicato</span>'
        : '<button type="button" class="btn" data-az="applica">Applica</button>') + '</div>';
  }

  // Corpo libero (trazioni, flessioni): il peso e' una zavorra, non un carico. La riga resta nascosta finche' non serve.
  const corpoLibero = (ex) => { const c = delCatalogo(ex.nome); return !!c && c.attrezzo === 'Corpo libero' && !/zavorr/i.test(ex.nome); };
  const zavorra = {};          // chiavi degli esercizi con la riga del peso aperta a mano
  const conPeso = (v, prev) => !corpoLibero(v.ex) || !!zavorra[v.key] ||
    v.righe.some((r) => (num(r.kg) || 0) > 0) || !!(prev && prev.serie.some((x) => (num(x.kg) || 0) > 0));
  let progAperta = false;      // nota del giorno (di Claude) letta per intero

  function htmlPasso(campo, eti, unita, val, cosa) {
    return '<div class="passo"><label for="in-' + campo + '">' + eti + (unita ? '<small>' + unita + '</small>' : '') + '</label>' +
      '<button type="button" class="passo-btn" data-az="passo" data-campo="' + campo + '" data-d="-1" aria-label="Diminuisci ' + cosa + '">' + ICONA.meno + '</button>' +
      '<input id="in-' + campo + '" name="' + campo + '" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="-" value="' + esc(val) + '">' +
      '<button type="button" class="passo-btn" data-az="passo" data-campo="' + campo + '" data-d="1" aria-label="Aumenta ' + cosa + '">' + ICONA.piu + '</button></div>';
  }

  function htmlEsercizio(s, v, apertoOra, primo, lista) {
    const { key, ex, righe, fatte, completo } = v;
    const n = righe.length;
    const tempo = aTempo(ex);
    const nota = notaDi(s, key).trim();
    const sotto = (completo ? righe.map(breveSerie).join(' · ') : schema(ex) + (n !== nSerie(ex) ? ' · oggi ' + n + ' serie' : '')) + (nota && !apertoOra ? ' · con nota' : '');
    const aggiungiQui = (dopo, quale, su) => '<button type="button" class="piu' + (su ? ' su' : '') + '" data-az="aggiungi-ex" data-dopo="' + esc(dopo) + '" aria-label="' + esc(quale) + '"><span class="piu-c">' + ICONA.piu + '</span></button>';
    let h = '<li class="es' + (apertoOra ? ' aperto' : '') + (completo ? ' completo' : fatte ? ' corso' : '') + '" data-key="' + esc(key) + '">' +
      (primo ? aggiungiQui('', 'Aggiungi un esercizio all\'inizio', true) : '') +
      '<h2 class="es-h"><button type="button" class="es-testa" data-az="apri" aria-expanded="' + apertoOra + '">' +
      '<span class="es-nome">' + esc(ex.nome) + '</span>' +
      (completo && !apertoOra ? '<span class="es-spunta" aria-hidden="true">' + ICONA.spunta + '</span>'
        : '<span class="tacche" aria-hidden="true">' + righe.map((r) => '<i' + (r.fatta ? ' class="piena"' : '') + '></i>').join('') + '</span>') +
      '<span class="es-sotto">' + esc(sotto) + '</span>' +
      '<span class="sr-only">, ' + fatte + ' di ' + n + ' serie fatte</span></button>' +
      '<button type="button" class="nota-btn' + (nota ? ' piena' : '') + '" data-az="nota" aria-expanded="' + (notaAperta === key) + '" aria-label="' + (nota ? 'Nota su ' : 'Aggiungi una nota su ') + esc(ex.nome) + '">' +
      ICONA.nota + (nota ? '<i class="nota-segno" aria-hidden="true"></i>' : '') + '</button></h2>';
    const dopoQui = aggiungiQui(key, 'Aggiungi un esercizio dopo ' + ex.nome);
    if (!apertoOra) return h + dopoQui + '</li>';

    const prev = precedente(s, ex);
    h += '<div class="es-corpo">';
    const posto = alPosto(s, key);
    if (posto) h += '<p class="es-posto">Al posto di <b>' + esc(posto) + '</b></p>';
    if (ex.nota) h += '<p class="es-nota' + (s.id === 'oggi' ? ' da-claude' : '') + '">' + (posto ? 'Nota per ' + esc(posto) + ': ' : '') + esc(ex.nota) + '</p>';
    h += '<p class="es-ultima"><span>' + (prev && prev.data ? 'Ultima volta, ' + esc(fmtDataBreve(prev.data)) : 'Ultima volta') + '</span>' +
      '<b>' + (prev ? esc(prev.serie.map(breveSerie).join(' · ')) : 'nessun dato') + '</b></p>';
    const pn = ultimaNota(s, ex);
    if (pn) h += '<p class="nota-prec"><span>Nota, ' + esc(fmtDataBreve(pn.data)) + '</span>' + esc(pn.testo) + '</p>';
    if (notaAperta === key) {
      h += '<div class="nota-campo"><label for="in-nota">Nota di oggi<small>per te e per Claude</small></label>' +
        '<textarea id="in-nota" rows="3" maxlength="' + NOTA_MAX + '" autocomplete="off" placeholder="Come è andata, fastidi, regolazioni, una tecnica usata">' + esc(notaDi(s, key)) + '</textarea></div>';
    } else if (nota) {
      h += '<p class="nota-oggi"><span>Nota di oggi</span>' + esc(nota) + '</p>';
    }
    h += htmlConsiglio(s, v);
    const altro = compagno(s, key, lista);
    if (altro && !altro.completo && !completo) {
      h += '<div class="es-turno"><p>A turno con <b>' + esc(altro.ex.nome) + '</b></p><button type="button" class="btn-testo" data-az="uno-alla-volta">Uno alla volta</button></div>';
    }

    const att = indiceAttivo(v);
    const mostraPeso = conPeso(v, prev);
    h += '<ol class="serie-lista">';
    righe.forEach((r, j) => {
      if (j === att) {
        h += '<li class="serie-attiva" data-j="' + j + '">' +
          '<p class="ed-titolo"><span class="tacca-n' + (r.fatta ? ' piena' : '') + '" aria-hidden="true">' + (j + 1) + '</span>' +
          '<span>Serie ' + (j + 1) + ' di ' + n + '</span>' + (r.fatta ? '<span class="ed-stato">fatta</span>' : '') +
          (mostraPeso ? '' : '<button type="button" class="btn-testo zavorra" data-az="zavorra">' + ICONA.piu + 'Zavorra</button>') + '</p>' +
          (mostraPeso ? htmlPasso('kg', 'Peso', 'kg', r.kg, 'il peso') : '') +
          htmlPasso('reps', tempo ? 'Tempo' : 'Reps', tempo ? 'sec' : '', r.reps, tempo ? 'il tempo' : 'le ripetizioni') +
          (r.fatta
            ? '<button type="button" class="btn btn-tonale piena" data-az="corretta">Chiudi</button>' +
              '<button type="button" class="btn-testo piena" data-az="non-fatta">Segna da fare</button>'
            : '<button type="button" class="btn btn-pri piena" data-az="fatta">Serie fatta<span class="sr-only">, serie ' + (j + 1) + ' di ' + n + '</span></button>') + '</li>';
      } else {
        h += '<li><button type="button" class="serie-riga' + (r.fatta ? ' fatta' : '') + '" data-az="serie" data-j="' + j + '">' +
          '<span class="tacca-n' + (r.fatta ? ' piena' : '') + '"><span class="sr-only">Serie </span>' + (j + 1) + '</span>' +
          htmlValore(r, tempo) +
          (r.fatta ? ICONA.spunta + '<span class="sr-only">fatta, tocca per correggere</span>' : '<span class="sr-only">da fare, tocca per modificare</span>') +
          '</button></li>';
      }
    });
    h += '</ol>';

    h += '<div class="es-azioni">' +
      '<button type="button" class="btn btn-tonale" data-az="meno-serie"' + (n <= 1 || completo ? ' disabled' : '') + '>Togli serie</button>' +
      '<button type="button" class="btn btn-tonale" data-az="piu-serie"' + (n >= 12 ? ' disabled' : '') + '>Aggiungi serie</button></div>';
    if (confermaTogli === key) {
      h += '<div class="conferma" role="alert"><p>Togliere ' + esc(ex.nome) + ' dalla seduta di oggi?' +
        (fatte ? ' ' + (fatte === 1 ? 'La serie già fatta viene cancellata.' : 'Le ' + fatte + ' serie già fatte vengono cancellate.') : '') +
        ' La scheda non cambia.</p><div class="conferma-azioni">' +
        '<button type="button" class="btn btn-tonale" data-az="togli-annulla">Annulla</button>' +
        '<button type="button" class="btn btn-rosso" data-az="togli-ok">Togli</button></div></div>';
    } else {
      h += '<div class="es-piede"><button type="button" class="btn btn-tonale" data-az="cambia-ex">Cambia esercizio</button><button type="button" class="tondino rosso" data-az="togli-ex" aria-label="Togli ' + esc(ex.nome) + ' dalla seduta di oggi" title="Togli l\'esercizio">' + ICONA.cestino + '</button></div>';
    }
    return h + '</div>' + dopoQui + '</li>';
  }

  function htmlTestaMia(s) {
    return '<div class="riep-testa"><p class="riep-nome">' + esc(s.nome) + '</p>' +
      '<button type="button" class="btn-testo" data-az="cambia">Cambia</button></div>';
  }
  function htmlSaltati(s) {
    const via = saltati(s);
    if (!via.length) return '';
    return '<section class="saltati"><h2 class="eti">Tolti da oggi</h2><ul class="lista">' + via.map((v) =>
      '<li><span>' + esc(v.ex.nome) + '</span><button type="button" class="btn-testo" data-az="rimetti" data-k="' + esc(v.key) + '" aria-label="Rimetti ' + esc(v.ex.nome) + '">Rimetti</button></li>').join('') + '</ul></section>';
  }
  function renderAllenamento(s) {
    const lista = statoSeduta(s);
    if (!lista.length) {
      main.innerHTML = (tab === 'mia' ? '<div class="riepilogo">' + htmlTestaMia(s) + '</div>' : '') + '<div class="stato-vuoto"><p>' +
        (saltati(s).length ? 'Hai tolto tutti gli esercizi di oggi.' : s.id === 'libera' ? 'Scheda vuota, vale solo per oggi. Aggiungi gli esercizi mentre ti alleni.' : 'Questa scheda non ha ancora esercizi.') +
        '</p><button type="button" class="btn btn-pri piena" data-az="aggiungi-ex" data-dopo="">Aggiungi esercizio</button></div>' + htmlSaltati(s);
      return;
    }
    const kA = chiaveAperta(s, lista);
    main.innerHTML = htmlRiepilogo(s, lista) + htmlStriscia(lista, kA) +
      '<ol class="esercizi">' + lista.map((v, i) => htmlEsercizio(s, v, v.key === kA, i === 0, lista)).join('') + '</ol>' + htmlSaltati(s);
    aggiornaFissa();
    requestAnimationFrame(aggiornaFissa);
  }
  // "La mia" senza una scelta per oggi: un modello oppure una scheda vuota.
  function renderScelta() {
    main.innerHTML = '<h2 class="sez">Parti da un modello</h2>' +
      (schede.length
        ? '<ul class="lista">' + schede.map((s) => {
          const ultima = ordinate().find((x) => x.scheda === s.id);
          return rigaNav('scegli', s.id, s.nome, plurale(s.esercizi.length, 'esercizio', 'esercizi') +
            (ultima ? ' · ultima volta ' + fmtDataBreve(ultima.data) : ''));
        }).join('') + '</ul>'
        : '<p class="aiuto">Nessun modello. Li crei in Impostazioni.</p>') +
      '<h2 class="sez">Oppure da zero</h2>' +
      '<p class="aiuto">Una scheda vuota: aggiungi gli esercizi mentre ti alleni.</p>' +
      '<button type="button" class="btn btn-tonale piena" data-az="scegli" data-id="libera">' + ICONA.piu + 'Parti da zero</button>' +
      '<p class="aiuto">La scelta vale per oggi. Domani riparti da qui.</p>';
  }
  // "Oggi" quando Claude non ha preparato niente per oggi.
  let controllaOggi = false;
  function renderOggiVuoto() {
    const prossimo = programma.find((g) => g.data > oggi());
    const quale = (g) => { const s = schedaDelGiorno(g); return conEsercizi(g) ? 'scheda di Claude' : s ? s.nome : g.scheda; };
    let h = '<div class="stato-vuoto">';
    if (!coll) {
      h += '<p>La scheda di oggi la prepara Claude nel tuo repository dei dati. Collegalo in Impostazioni, alla voce Sincronizzazione.</p>' +
        '<button type="button" class="btn btn-tonale piena" data-az="vai-sync">Apri Sincronizzazione</button>';
    } else {
      const corso = controllaOggi || stato.fase === 'corso';
      h += '<p>' + (corso ? 'Controllo se Claude ha preparato la scheda di oggi…'
        : stato.fase === 'rete' ? 'Sei offline: non riesco a vedere se Claude ha preparato la scheda di oggi.'
          : 'Claude non ha ancora preparato la scheda di oggi.') + '</p>' +
        (prossimo ? '<p>Prossima preparata: ' + esc(etichettaGiorno(prossimo.data)) + ', ' + esc(quale(prossimo)) + '.</p>' : '') +
        '<button type="button" class="btn btn-pri piena" data-az="vai-mia">Allenati con La mia</button>' +
        '<p class="rientro"><button type="button" class="btn-testo" data-az="controlla-oggi"' + (corso ? ' disabled aria-busy="true"' : '') + '>' +
        (corso ? 'Controllo…' : 'Controlla di nuovo') + '</button></p>';
    }
    h += (coll ? '' : '<p class="rientro"><button type="button" class="btn-testo" data-az="vai-mia">Allenati con La mia</button></p>') + '</div>';
    main.innerHTML = h;
  }
  // Ridisegna la seduta. Il fuoco (tastiera, Controllo interruttori, VoiceOver) torna sullo stesso controllo dello stesso esercizio.
  function ridisegna() {
    const f = document.activeElement;
    const t = f && main.contains(f) ? f.closest('[data-az]') : null;
    const es = t && t.closest('.es');
    const az = t && t.dataset.az, key = es ? es.dataset.key : null;
    mantieniScroll(() => { const s = corrente(); if (s) renderAllenamento(s); else render(); });
    if (!t) return;
    const li = key === null ? null : [...main.querySelectorAll('.es')].find((x) => x.dataset.key === key);
    const el = (li && (li.querySelector('[data-az="' + az + '"]') || li.querySelector('.es-testa'))) || main.querySelector('.es.aperto .es-testa');
    if (el) el.focus({ preventScroll: true });
  }
  // Voce per chi non guarda lo schermo: una frase dopo i gesti che cambiano solo un numero o una tacca.
  function annuncia(testo) { const a = $('#annuncio'); if (a) a.textContent = testo; }

  const riduciMovimento = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  // Quanto spazio libero c'e' in basso: sopra la fascia del recupero, sopra la pillola, oppure il bordo dello schermo
  // (meno l'area sicura di iPhone). E' la riga sotto cui il pulsante della serie non deve mai finire.
  let sondaBasso = null;
  function areaSicuraBasso() {
    if (!sondaBasso) {
      sondaBasso = document.createElement('div');
      sondaBasso.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none';
      document.body.appendChild(sondaBasso);
    }
    return sondaBasso.offsetHeight;
  }
  function limiteBasso() {
    if (!elDock.hidden) return elDock.getBoundingClientRect().top;
    if (!elPillola.hidden) return elPillola.getBoundingClientRect().top;
    return window.innerHeight - areaSicuraBasso();
  }
  const MARGINE_PULSANTE = 12;
  // Di quanto scorrere (in px, positivo = verso il basso) perche' il pulsante della serie attiva stia sopra la fascia
  // e sotto la striscia fissa. 0 se e' gia' al suo posto. "gia" e' lo scorrimento che verra' applicato prima (default 0).
  function scartoSerieAttiva(gia) {
    const b = main.querySelector('.serie-attiva .btn');
    if (!b) return 0;
    const r = b.getBoundingClientRect();
    const top = r.top - (gia || 0), bottom = r.bottom - (gia || 0);
    const limite = limiteBasso() - MARGINE_PULSANTE;
    if (bottom > limite) return bottom - limite;
    const st = main.querySelector('.striscia-fissa');
    const alto = (st ? st.getBoundingClientRect().bottom : $('.top').offsetHeight) + 8;
    if (top < alto) return top - alto;
    return 0;
  }
  // Scorrimento minimo e istantaneo: il pulsante "Serie fatta" non e' mai coperto dalla fascia e non si muove sotto il pollice.
  function tieniSerieAttiva() {
    const d = scartoSerieAttiva(0);
    if (Math.abs(d) > 1) window.scrollTo(0, Math.max(0, window.scrollY + d));
  }
  // Porta l'esercizio appena aperto sotto la testata, se e' finito fuori vista; poi tiene il pulsante sopra la fascia.
  function portaInVista(subito) {
    const el = main.querySelector('.es.aperto');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const st = main.querySelector('.striscia-fissa');
    const testa = $('.top').offsetHeight + (st ? st.offsetHeight : 0);
    const sotto = elDock.hidden ? 0 : elDock.offsetHeight;
    let sposta = 0;
    const aria = 26; // il "+" sopra la scheda resta intero
    if (r.top < testa + aria || r.top > (window.innerHeight - sotto) * 0.5) sposta = r.top - testa - aria;
    // Il pulsante vince sul nome: se la scheda e' alta, il nome puo' uscire in alto ma "Serie fatta" resta toccabile.
    const extra = scartoSerieAttiva(sposta);
    if (extra > 0) sposta += extra;
    if (Math.abs(sposta) > 1) window.scrollTo({ top: Math.max(0, window.scrollY + sposta), behavior: subito || riduciMovimento.matches ? 'auto' : 'smooth' });
  }

  function apriEsercizio(key) {
    const s = corrente();
    const era = chiaveAperta(s, statoSeduta(s));
    aperto[s.id] = era === key ? '' : key;
    serieAttiva = null;
    confermaTogli = null;
    notaAperta = null;
    ridisegna();
    if (era !== key) portaInVista(); else tieniSerieAttiva();
  }

  let ultimaFatta = 0;
  function segna(key, j, fatta) {
    const s = corrente();
    const v = voce(s, key);
    if (!v) return;
    const righe = righeDi(s, key, v.ex, true);
    if (!righe[j]) return;
    righe[j].fatta = fatta;
    autosalva(s);
    confermaTogli = null;
    if (!fatta) { serieAttiva = j; ridisegna(); tieniSerieAttiva(); return; }
    // Le serie dopo, se hanno ancora un campo vuoto (esercizio nuovo, niente storico), partono da questa.
    righe.slice(j + 1).forEach((r) => {
      if (r.fatta) return;
      if (num(r.kg) === null) r.kg = righe[j].kg;
      if (num(r.reps) === null) r.reps = righe[j].reps;
    });
    scrivi(K.bozza, bozza);
    sblocca();
    serieAttiva = null;
    const lista = statoSeduta(s);
    const io = lista.findIndex((x) => x.key === key);
    const finita = lista.every((x) => x.completo);
    let cambia = false;
    if (lista[io].completo) {
      const prossimo = lista.slice(io + 1).find((x) => !x.completo) || lista.find((x) => !x.completo);
      aperto[s.id] = prossimo ? prossimo.key : '';
      cambia = true;
    }
    const altro = compagno(s, key, lista);
    if (altro && !altro.completo) { aperto[s.id] = altro.key; cambia = true; }
    if (finita) fermaTimer(); else avviaTimer();
    annuncia('Serie ' + (j + 1) + ' di ' + righe.length + ' fatta. ' + (finita ? 'Seduta completa.' : 'Recupero ' + mmss(durata) + '.'));
    ridisegna();
    if (finita) window.scrollTo({ top: 0, behavior: riduciMovimento.matches ? 'auto' : 'smooth' });
    else if (cambia) portaInVista(true);
    else tieniSerieAttiva();
    const b = main.querySelector('[data-az="fatta"]');
    if (b) b.focus({ preventScroll: true });
  }

  // Pulsanti meno e piu': il peso si muove del passo dell'attrezzo, le reps di 1 (i secondi di 5).
  function passo(key, j, campo, d) {
    const s = corrente();
    const v = voce(s, key);
    if (!v) return;
    const r = righeDi(s, key, v.ex, true)[j];
    if (!r) return;
    const ora = num(r[campo]);
    let nuovo;
    if (campo === 'kg') {
      if (ora === null && d < 0) return;
      const base = ora ?? 0;
      nuovo = Math.max(0, mezzo(base + d * passoCarico(v.ex, d > 0 ? base : base - 0.01)));
    } else {
      nuovo = Math.max(0, Math.round((ora ?? 0) + d * (aTempo(v.ex) ? 5 : 1)));
    }
    r[campo] = fmtNum(nuovo);
    autosalva(s);
    const campoEl = main.querySelector('#in-' + campo);
    if (campoEl) campoEl.value = r[campo];
    annuncia(campo === 'kg' ? 'Peso ' + r[campo] + ' chili' : r[campo] + (aTempo(v.ex) ? ' secondi' : ' ripetizioni'));
  }

  function applicaConsiglio(key) {
    const s = corrente();
    const v = statoSeduta(s).find((x) => x.key === key);
    const sug = v && consiglio(s, v.ex, v.righe);
    if (!sug) return;
    righeDi(s, key, v.ex, true).forEach((r, j) => {
      if (r.fatta) return;
      const p = sug.piano(j);
      if (p.kg !== null) r.kg = fmtNum(p.kg);
      r.reps = fmtNum(p.reps);
    });
    autosalva(s);
    ridisegna();
    tieniSerieAttiva();
  }

  // Aggiunge (d = 1) o toglie (d = -1) l'ultima serie di un esercizio, solo per la seduta di oggi.
  function cambiaSerie(key, d) {
    const s = corrente();
    const v = voce(s, key);
    if (!v) return;
    const righe = righeDi(s, key, v.ex, true);
    if (d > 0 && righe.length < 12) {
      const p = precedenteSerie(s, v.ex, righe.length);
      const u = righe[righe.length - 1] || {};
      righe.push(p ? { kg: fmtNum(num(p.kg)), reps: fmtNum(num(p.reps)), fatta: false, toccata: false }
        : { kg: u.kg ?? '', reps: u.reps ?? '', fatta: false, toccata: false });
    } else if (d < 0 && righe.length > 1 && righe.some((x) => !x.fatta)) {
      // Se ne va l'ultima ancora da fare: una serie gia' fatta non si perde con un tocco (si corregge aprendola).
      righe.splice(righe.map((x) => !x.fatta).lastIndexOf(true), 1);
    } else return;
    serieAttiva = null;
    autosalva(s);
    ridisegna();
    tieniSerieAttiva();
  }

  function togliEsercizio(key) {
    const s = corrente();
    const io = elenco(s).findIndex((v) => v.key === key);
    if (io < 0) return;
    const b = bozzaDi(s.id);
    b.rimossi = (b.rimossi || []).concat(key);
    delete b.esercizi[key];
    if (notaAperta === key) notaAperta = null;
    confermaTogli = null;
    serieAttiva = null;
    // Si va avanti da dov'eri, non al primo esercizio lasciato indietro.
    const lista = statoSeduta(s);
    const poi = lista.slice(io).find((v) => !v.completo) || lista.find((v) => !v.completo);
    aperto[s.id] = poi ? poi.key : '';
    autosalva(s);
    ridisegna();
    portaInVista();
  }
  function rimettiEsercizio(key) {
    const s = corrente();
    const b = s && bozzaDi(s.id);
    if (!b || !(b.rimossi || []).includes(key)) return;
    b.rimossi = b.rimossi.filter((k) => k !== key);
    aperto[s.id] = key;
    serieAttiva = null;
    autosalva(s);
    ridisegna();
    portaInVista();
  }

  // ---------- Foglio "Aggiungi esercizio" ----------
  const dlg = $('#dlg-ex');
  let dlgDopo = '';
  let dlgModo = 'seduta'; // 'seduta' (solo oggi) | 'scheda' (modifica la scheda)
  let dlgGruppo = '';
  let dlgGruppoMio = false; // gruppo scelto a mano nel foglio
  let dlgPosto = null;     // esercizio che si sta cambiando (modo 'cambia')
  let dlgScelto = null;    // risultato toccato: sta qui e non nel campo, cosi' la lista cercata resta e si puo' correggere
  function renderGruppi() {
    const gruppi = [...new Set(voci().map((c) => c.gruppo))];
    $('#dlg-gruppi').innerHTML = ['', ...gruppi].map((g) =>
      '<button type="button" class="chip" data-g="' + esc(g) + '" aria-pressed="' + (g === dlgGruppo) + '">' + esc(g || 'Tutti') + '</button>').join('');
  }
  // Per "Cambia esercizio": prima quelli che allenano gli stessi muscoli e, a pari merito, con un altro attrezzo
  // (di solito si cambia perche' quello e' occupato). Restano fuori quelli gia' in seduta.
  function perSomiglianza(ris, ex, ordina) {
    const c = trova(ex.nome);
    const inSeduta = elenco(corrente()).map((v) => (trova(v.ex.nome) || v.ex).nome);
    const lista = ris.filter((x) => !inSeduta.includes(x.nome));
    if (!ordina || !c || !c.muscoli) return lista;
    const voto = (x) => {
      const m = x.muscoli || {};
      const chiavi = new Set([...Object.keys(m), ...Object.keys(c.muscoli)]);
      let diff = 0;
      chiavi.forEach((k) => { diff += Math.abs((m[k] || 0) - (c.muscoli[k] || 0)); });
      return diff + (x.attrezzo === c.attrezzo ? 0.1 : 0);
    };
    return lista.map((x) => ({ x, v: voto(x) })).sort((a, b) => a.v - b.v || a.x.nome.localeCompare(b.x.nome)).map((o) => o.x);
  }
  function renderRisultati() {
    const q = $('#dlg-cerca').value;
    const scelto = trova(dlgScelto || q);
    let ris = cerca(q, dlgGruppo);
    if (dlgPosto) ris = perSomiglianza(ris, dlgPosto.ex, !q.trim());
    ris = ris.slice(0, 60);
    let h = '';
    if (q.trim() && !scelto) {
      h += '<li><button type="button" class="ris" data-nome="' + esc(q.trim()) + '" aria-pressed="' + (!dlgScelto || dlgScelto === q.trim()) + '"><span><b>Usa "' + esc(q.trim()) + '"</b>' +
        '<small>Esercizio nuovo, non in elenco</small></span>' + ICONA.spunta + '</button></li>';
    }
    h += ris.map((c) => '<li><button type="button" class="ris" data-nome="' + esc(c.nome) + '" aria-pressed="' + (scelto === c) + '"><span><b>' + esc(c.nome) + '</b>' +
      '<small>' + esc([c.gruppo, c.attrezzo].filter(Boolean).join(' · ')) + '</small></span>' + ICONA.spunta + '</button></li>').join('');
    if (!h) h = '<li class="stato">Nessun esercizio in questo gruppo.</li>';
    $('#dlg-risultati').innerHTML = h;
    $('#dlg-conteggio').textContent = plurale(ris.length, 'risultato', 'risultati');
    $('#dlg-pulisci').hidden = !q;
    suggerisciSerie(scelto);
  }
  // Serie e reps proposte nei due campi per l'esercizio scelto.
  function suggerisciSerie(scelto) {
    const t = scelto ? modelloScheda(scelto.nome) : null;
    $('#dlg-serie').placeholder = t ? String(nSerie(t)) : '3';
    $('#dlg-reps').placeholder = t && t.reps ? String(t.reps) : (scelto ? repsPredefinite(scelto) || '8-12' : '8-12');
  }
  function apriAggiungi(dopo, modo) {
    dlgDopo = dopo;
    dlgModo = modo || 'seduta';
    // "Cambia esercizio": parte dal gruppo di quello che si lascia, finche' non si scrive qualcosa.
    dlgPosto = dlgModo === 'cambia' ? voce(corrente(), dopo) : null;
    const cPosto = dlgPosto && trova(dlgPosto.ex.nome);
    dlgGruppo = cPosto && cPosto.gruppo !== 'Altri' ? cPosto.gruppo : '';
    dlgGruppoMio = false;
    $('#dlg-form').reset();
    $('#dlg-errore').hidden = true;
    dlgScelto = null;
    $('#dlg-titolo').textContent = dlgPosto ? 'Al posto di ' + dlgPosto.ex.nome : dlgModo === 'scheda' ? 'Aggiungi alla scheda' : 'Aggiungi esercizio';
    dlg.classList.toggle('cambia', !!dlgPosto);
    renderGruppi();
    renderRisultati();
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    adattaFoglio();
    $('#dlg-risultati').scrollTop = 0;
    if (dlgPosto) $('#dlg-annulla').focus(); else $('#dlg-cerca').focus(); // le alternative si leggono senza tastiera davanti
  }
  // Con la tastiera aperta lo schermo visibile si riduce: il foglio lo segue, cosi' "Aggiungi" resta raggiungibile.
  function adattaFoglio() {
    const vv = window.visualViewport;
    if (!vv || window.innerWidth >= 700) { dlg.style.top = ''; dlg.style.height = ''; return; }
    // Il bordo alto e' il piu' basso tra quello visibile e l'isola (o la barra di stato); il basso resta quello visibile.
    const sopra = 'max(' + vv.offsetTop + 'px, env(safe-area-inset-top, 0px))';
    dlg.style.top = 'calc(' + sopra + ' + 12px)';
    dlg.style.height = 'max(240px, calc(' + (vv.offsetTop + vv.height - 12) + 'px - ' + sopra + '))';
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => { if (dlg.open) adattaFoglio(); });
    window.visualViewport.addEventListener('scroll', () => { if (dlg.open) adattaFoglio(); });
  }
  function chiudiAggiungi() {
    if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open');
  }
  function confermaAggiungi() {
    const scritto = dlgScelto || $('#dlg-cerca').value.trim();
    if (!scritto) { $('#dlg-errore').hidden = false; $('#dlg-cerca').focus(); return; }
    const s = corrente();
    const c = trova(scritto);
    const nome = c ? c.nome : scritto;      // nome ufficiale del catalogo, così si ritrovano gli stessi esercizi
    const t = modelloScheda(nome);
    const serie = parseInt($('#dlg-serie').value, 10);
    const reps = $('#dlg-reps').value.trim();
    const alias = [...new Set([...(c && c.alias ? c.alias : []), ...(t && t.alias ? t.alias : []), ...(t && t.nome !== nome ? [t.nome] : [])])]
      .filter((x) => x !== nome);
    const ex = {
      nome, serie: serie > 0 ? Math.min(12, serie) : (t ? nSerie(t) : 3), reps: reps || (t ? t.reps : '') || repsPredefinite(c || { nome, gruppo: '' }), nota: '',
      ultimo: t && Array.isArray(t.ultimo) ? t.ultimo : [],
      ultimoReps: t && Array.isArray(t.ultimoReps) ? t.ultimoReps : [],
      alias
    };
    if (dlgPosto) { sostituisci(dlgPosto, ex); return; }
    if (dlgModo === 'scheda') {
      const sc = schede.find((x) => x.id === modificaId);
      if (sc) { modificaScheda(sc, () => sc.esercizi.splice(dlgDopo + 1, 0, ex)); edAperto = dlgDopo + 1; }
      chiudiAggiungi();
      mantieniScroll(renderModifica);
      return;
    }
    const b = bozzaDi(s.id);
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    b.aggiunti = (b.aggiunti || []).concat({ id, dopo: dlgDopo, ex });
    scrivi(K.bozza, bozza);
    aperto[s.id] = 'x' + id + '|' + ex.nome;
    serieAttiva = null;
    confermaTogli = null;
    chiudiAggiungi();
    ridisegna();
    portaInVista();
  }

  // ---------- Vista: impostazioni ----------
  // Riga di elenco toccabile. La freccia c'e' solo quando porta a un'altra pagina.
  function rigaNav(az, id, titolo, sotto, extra, azione, disabilitata) {
    return '<li><button type="button" class="riga-nav" data-az="' + az + '"' + (id ? ' data-id="' + esc(id) + '"' : '') +
      (disabilitata ? ' disabled aria-busy="true"' : '') + '>' + (extra || '') +
      '<span class="riga-testo"><strong>' + esc(titolo) + '</strong><small>' + esc(sotto) + '</small></span>' + (azione ? '' : ICONA.avanti) + '</button></li>';
  }
  function htmlConferma(testo, azAnnulla, azOk, etiOk) {
    return '<div class="conferma" role="alert"><p>' + esc(testo) + '</p><div class="conferma-azioni">' +
      '<button type="button" class="btn btn-tonale" data-az="' + azAnnulla + '">Annulla</button>' +
      '<button type="button" class="btn btn-rosso" data-az="' + azOk + '">' + etiOk + '</button></div></div>';
  }
  function renderImpostazioni() {
    const seg = (az, v, txt, attivo) => '<button type="button" data-az="' + az + '" data-v="' + v + '" aria-pressed="' + attivo + '">' + txt + '</button>';
    const ultima = ordinate()[0];
    let h = '<h2 class="sez">Schede</h2><p class="aiuto">Sono i modelli tra cui scegli in La mia.</p><ul class="lista">' +
      schede.map((s) => rigaNav('apri-scheda', s.id, s.nome, plurale(s.esercizi.length, 'esercizio', 'esercizi'))).join('') + '</ul>';
    h += schede.length < MAX_SCHEDE
      ? '<button type="button" class="btn btn-tonale piena" data-az="nuova-scheda">' + ICONA.piu + 'Nuova scheda</button>'
      : '<p class="aiuto">Hai raggiunto il massimo di ' + MAX_SCHEDE + ' schede.</p>';
    h += confermaReset
      ? htmlConferma('Ripristinare le schede originali? Le modifiche che hai fatto alle schede vanno perse. Lo storico resta.', 'reset-annulla', 'reset-ok', 'Ripristina')
      : '<p class="rientro"><button type="button" class="btn-testo" data-az="reset">Ripristina le schede originali</button></p>';

    if (coll) {
      const prossimi = programma.filter((g) => g.data >= oggi()).slice(0, 7);
      h += '<h2 class="sez">Programma</h2>';
      h += prossimi.length
        ? '<ul class="lista">' + prossimi.map((g) => {
          const s = schedaDelGiorno(g);
          const nome = conEsercizi(g) ? (typeof g.nome === 'string' && g.nome.trim() ? g.nome.trim() : 'Scheda di Claude') + ', ' +
            plurale(g.esercizi.length, 'esercizio', 'esercizi') : s ? s.nome : g.scheda + ' (scheda non trovata)';
          return '<li class="riga-fissa"><span class="riga-testo"><strong>' + esc(etichettaGiorno(g.data)) + '</strong><small>' +
            esc(nome + (g.nota ? ' · ' + g.nota : '')) + '</small></span></li>';
        }).join('') + '</ul>'
        : '<p class="aiuto">Nessun giorno preparato. Li prepara Claude.</p>';
    }

    h += '<h2 class="sez">Storico</h2><ul class="lista">' +
      rigaNav('apri-storico', '', 'Sedute salvate', sessioni.length
        ? plurale(sessioni.length, 'seduta', 'sedute') + ', ultima il ' + fmtDataBreve(ultima.data)
        : 'Ancora nessuna') + '</ul>';

    if (Motore) {
      // La prova rifa' la stima su tutto lo storico: costa, quindi si fa dopo aver mostrato la pagina.
      h += '<h2 class="sez">Consigli</h2><p class="aiuto">Dopo tre sedute con un esercizio il consiglio viene da una stima della tua forza, calcolata sulle serie che hai segnato. Prima segue la regola fissa: al massimo dell\'intervallo in tutte le serie si alza il carico.</p>' +
        '<p class="aiuto" id="prova-stima" aria-live="polite">' + esc(testoProva(provaFatta === chiaveProva() ? provaCache : undefined)) + '</p>';
    }

    h += '<h2 class="sez">Recupero</h2><p class="eti" id="eti-durata">Durata tra una serie e l\'altra</p>' +
      '<div class="segmentato" role="group" aria-labelledby="eti-durata">' +
      [90, 120, 180].map((d) => seg('durata', d, mmss(d), durata === d)).join('') + '</div>' +
      '<label class="interruttore"><span class="riga-testo"><strong>Suono a fine recupero</strong>' +
      '<small>' + (sessioneAudio ? 'Tre bip, anche con l\'iPhone in silenzioso.'
        : 'Tre bip. Su iPhone non suona in modalità silenziosa.') + '</small></span>' +
      '<input type="checkbox" role="switch" id="imp-suono"' + (suono ? ' checked' : '') + '></label>';

    h += '<h2 class="sez">Aspetto</h2><div class="segmentato" role="group" aria-label="Tema">' +
      seg('tema', 'scuro', 'Scuro', tema === 'scuro') + seg('tema', 'chiaro', 'Chiaro', tema === 'chiaro') + seg('tema', 'auto', 'Automatico', tema === 'auto') + '</div>';

    h += '<h2 class="sez" id="sez-dati">Dati</h2>';
    if (importAttesa) {
      h += htmlConferma('Ripristinare ' + plurale(importAttesa.lista.length, 'seduta', 'sedute') + ' dal backup? Lo storico attuale (' +
        plurale(sessioni.length, 'seduta', 'sedute') + ') viene sostituito.', 'importa-annulla', 'importa-ok', 'Sostituisci');
    } else {
      h += '<ul class="lista">' +
        rigaNav('csv', '', 'Copia lo storico in CSV', 'Da incollare in un foglio di calcolo', '', true) +
        rigaNav('json', '', 'Scarica un backup', 'Un file con tutte le sedute', '', true) +
        rigaNav('importa', '', 'Ripristina da un backup', 'Sostituisce lo storico attuale', '', true) + '</ul>';
    }
    h += '<p class="aiuto">' + (coll ? 'Le sedute sono anche nel repository collegato.' : 'Tutto resta salvato solo su questo telefono.') + ' Scarica un backup ogni tanto.</p>';

    h += '<h2 class="sez" id="sez-sync">Sincronizzazione</h2>';
    if (!coll) {
      const errAttr = (c) => (erroreColl && campoColl === c ? ' aria-invalid="true" aria-describedby="sync-errore"' : '');
      const errTesto = (c) => (erroreColl && campoColl === c ? '<p class="errore-campo" id="sync-errore" role="alert">' + esc(erroreColl) + '</p>' : '');
      h += '<p class="aiuto">Collega un repository GitHub privato: Claude può leggere lo storico, cambiare le schede e preparare i prossimi giorni. Il token resta solo su questo telefono.</p>' +
        '<div class="campo"><label for="sync-repo">Repository dei dati<small>utente/nome</small></label>' +
        '<input id="sync-repo" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="mario/schede-palestra-dati" value="' + esc(bozzaColl.repo) + '"' + errAttr('repo') + '>' + errTesto('repo') + '</div>' +
        '<div class="campo"><label for="sync-token">Token di accesso</label>' +
        '<input id="sync-token" type="password" autocomplete="off" autocapitalize="none" spellcheck="false"' + errAttr('token') + '>' + errTesto('token') +
        '<p class="aiuto">Su GitHub: token fine-grained, solo per quel repository, con il permesso Contents in lettura e scrittura.</p></div>' +
        '<button type="button" class="btn btn-pri piena" data-az="collega"' + (collegando ? ' disabled aria-busy="true"' : '') + '>' + (collegando ? 'Collego…' : 'Collega') + '</button>';
    } else {
      const incorso = stato.fase === 'corso';
      h += '<ul class="lista">' + rigaNav('sync-ora', '', incorso ? 'Sincronizzo…' : 'Sincronizza ora', testoStato(), '', true, incorso) + '</ul>' +
        '<p class="aiuto">Repository: ' + esc(coll.repo) + '</p>';
      h += confermaScollega
        ? htmlConferma('Scollegare ' + coll.repo + '? Il token viene tolto da questo telefono. Storico e schede restano qui e nel repository.', 'scollega-annulla', 'scollega-ok', 'Scollega')
        : '<p class="rientro"><button type="button" class="btn-testo" data-az="scollega">Scollega</button></p>';
    }

    h += '<h2 class="sez">App</h2><ul class="lista">' +
      rigaNav('aggiorna', '', aggiornando ? 'Controllo in corso…' : 'Aggiorna l\'app',
        aggiornando ? 'Sto scaricando i file nuovi.'
          : (versione !== null ? 'Versione ' + versione + '. ' : '') + 'Scarica l\'ultima e riapre l\'app.', '', true, aggiornando) + '</ul>';
    main.innerHTML = h;
    if (Motore && provaFatta !== chiaveProva()) setTimeout(aggiornaProva, 50);
    const campoToken = $('#sync-token');
    if (campoToken) campoToken.value = bozzaColl.token; // a parte, cosi' il token non finisce nel testo della pagina
  }
  // Risultato della prova della stima, tenuto finche' storico e schede non cambiano.
  let provaCache = null, provaFatta = '';
  const chiaveProva = () => sessioni.length + '|' + sessioni.reduce((m, x) => (String(x.aggiornata || x.data) > m ? String(x.aggiornata || x.data) : m), '') + '|' + JSON.stringify(schede).length;
  function testoProva(prova) {
    if (prova === undefined) return 'Sto misurando la stima sul tuo storico…';
    return prova && prova.n >= 20
      ? 'Messa alla prova su ' + prova.n + ' serie dello storico, la stima sbaglia di ' + fmtNum(prova.stima.toFixed(1)) +
        ' reps. Senza gli esercizi fatti prima: ' + fmtNum(prova.sola.toFixed(1)) +
        '. Come l\'ultima volta: ' + fmtNum(prova.ultima.toFixed(1)) + '.'
      : prova === false ? 'Non sono riuscito a misurare la stima sul tuo storico.' : 'Servono più sedute per dire quanto ci prende.';
  }
  function aggiornaProva() {
    if (vista !== 'impostazioni') return;
    const k = chiaveProva();
    try { provaCache = provaStima(); } catch (e) { console.warn('Prova della stima non riuscita', e); provaCache = false; }
    provaFatta = k;
    const el = $('#prova-stima');
    if (el) el.textContent = testoProva(provaCache);
  }
  // "Oggi, giovedì 3 dicembre" / "Domani, ..." / "Venerdì 4 dicembre"
  function etichettaGiorno(data) {
    const base = new Date(data + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
    const dom = new Date(oggi() + 'T12:00:00');
    dom.setDate(dom.getDate() + 1);
    const domani = dom.getFullYear() + '-' + pad(dom.getMonth() + 1) + '-' + pad(dom.getDate());
    return data === oggi() ? 'Oggi, ' + base : data === domani ? 'Domani, ' + base : maiuscola(base);
  }

  // ---------- Vista: editor della scheda ----------
  function renderModifica() {
    const s = schede.find((x) => x.id === modificaId);
    if (!s) { vista = 'impostazioni'; render(); return; }
    const n = s.esercizi.length;
    let h = '<div class="campo"><label for="ed-titolo">Titolo</label>' +
      '<input id="ed-titolo" type="text" maxlength="24" autocomplete="off" value="' + esc(s.nome) + '"></div>' +
      '<div class="campo"><label for="ed-nota">Nota<small>facoltativa</small></label>' +
      '<input id="ed-nota" type="text" autocomplete="off" value="' + esc(s.nota || '') + '"></div>' +
      '<h2 class="sez">Esercizi</h2>';
    if (!n) h += '<p class="stato">Nessun esercizio. Aggiungi il primo.</p>';
    else {
      h += '<ol class="ed-lista">' + s.esercizi.map((ex, i) => {
        const ap = i === edAperto;
        let c = '<li class="ed-es' + (ap ? ' aperto' : '') + '" data-i="' + i + '">' +
          '<h3 class="es-h"><button type="button" class="ed-testa" data-az="ed-apri" aria-expanded="' + ap + '">' +
          '<span class="ed-n" aria-hidden="true">' + (i + 1) + '</span><span class="es-nome">' + esc(ex.nome) + '</span>' +
          (ap ? ICONA.su : ICONA.giu) + '<span class="es-sotto">' + esc(schema(ex)) + '</span></button></h3>';
        if (!ap) return c + '</li>';
        c += '<div class="campo"><label for="ex-esercizio">Esercizio</label><input id="ex-esercizio" data-campo="nome" type="text" autocomplete="off" value="' + esc(ex.nome) + '"></div>' +
          '<div class="due"><div class="campo"><label for="ex-serie">Serie</label><input id="ex-serie" data-campo="serie" type="text" inputmode="numeric" maxlength="2" autocomplete="off" value="' + esc(ex.serie) + '"></div>' +
          '<div class="campo"><label for="ex-reps">Reps</label><input id="ex-reps" data-campo="reps" type="text" autocomplete="off" aria-describedby="ex-reps-aiuto" value="' + esc(ex.reps ?? '') + '">' +
          '<p class="aiuto" id="ex-reps-aiuto">Per esempio 8-12, oppure 30" per i secondi.</p></div></div>' +
          '<div class="campo"><label for="ex-nota">Nota<small>facoltativa</small></label><input id="ex-nota" data-campo="nota" type="text" autocomplete="off" value="' + esc(ex.nota ?? '') + '"></div>';
        if (confermaEd === i) {
          c += htmlConferma('Togliere ' + ex.nome + ' dalla scheda? Lo storico resta.', 'ed-togli-annulla', 'ed-togli-ok', 'Togli');
        } else {
          c += '<div class="es-azioni">' +
            '<button type="button" class="btn btn-tonale" data-az="ed-su"' + (i === 0 ? ' disabled' : '') + '>' + ICONA.su + 'Sposta su</button>' +
            '<button type="button" class="btn btn-tonale" data-az="ed-giu"' + (i === n - 1 ? ' disabled' : '') + '>' + ICONA.giu + 'Sposta giù</button></div>' +
            '<div class="es-piede"><button type="button" class="btn-testo" data-az="ed-aggiungi" data-idx="' + i + '">Aggiungi esercizio dopo</button>' +
            '<button type="button" class="btn-testo rosso" data-az="ed-togli">Togli dalla scheda</button></div>';
        }
        return c + '</li>';
      }).join('') + '</ol>';
    }
    h += '<button type="button" class="btn btn-tonale piena" data-az="ed-aggiungi" data-idx="' + (n - 1) + '">' + ICONA.piu + 'Aggiungi esercizio</button>';
    if (confermaElimina) {
      h += htmlConferma('Eliminare la scheda ' + s.nome + ' con ' + plurale(n, 'esercizio', 'esercizi') + '? Le sedute già salvate restano nello storico.', 'ed-elimina-annulla', 'ed-elimina-ok', 'Elimina');
    } else if (schede.length > 1) {
      h += '<p class="elimina"><button type="button" class="btn-testo rosso" data-az="ed-elimina">Elimina questa scheda</button></p>';
    }
    main.innerHTML = h;
  }

  // ---------- Vista: storico ----------
  function renderStorico() {
    const tutteLe = ordinate();
    const nomi = new Map();
    tutteLe.forEach((x) => { if (!nomi.has(x.scheda)) nomi.set(x.scheda, x.scheda === 'oggi' ? 'Di Claude' : x.nomeScheda || x.scheda); });
    if (filtroStorico && !nomi.has(filtroStorico)) filtroStorico = '';
    const lista = tutteLe.filter((x) => !filtroStorico || x.scheda === filtroStorico);
    let h = '';
    if (!tutteLe.length) {
      main.innerHTML = '<div class="stato-vuoto"><p>Ancora nessuna seduta. Si salva da sola quando segni la prima serie.</p>' +
        '<button type="button" class="btn btn-tonale piena" data-az="vai-allenamento">Vai all\'allenamento</button></div>';
      return;
    }
    if (nomi.size > 1) {
      h += '<div class="chips" role="group" aria-label="Filtra per scheda">' +
        [['', 'Tutte'], ...nomi].map(([id, nome]) =>
          '<button type="button" class="chip" data-az="filtro" data-id="' + esc(id) + '" aria-pressed="' + (id === filtroStorico) + '">' + esc(nome) + '</button>').join('') + '</div>';
    }
    let mese = '';
    lista.forEach((x) => {
      const d = new Date(x.data);
      const m = maiuscola(fmtMese(x.data));
      if (m !== mese) { h += (mese ? '</ul>' : '') + '<h2 class="sez">' + esc(m) + '</h2><ul class="lista">'; mese = m; }
      const n = numeriSeduta(x);
      h += rigaNav('apri-seduta', x.id, x.nomeScheda || x.scheda,
        [plurale(n.es, 'esercizio', 'esercizi'), plurale(n.serie, 'serie', 'serie'), n.min > 0 ? n.min + ' min' : ''].filter(Boolean).join(' · '),
        '<span class="giorno"><b>' + d.getDate() + '</b><small>' + esc(fmtGiornoSett(x.data)) + '</small></span>');
    });
    main.innerHTML = h + '</ul>';
  }

  function renderDettaglio() {
    const x = sessioni.find((y) => y.id === dettaglioId);
    if (!x) { vista = 'storico'; render(); return; }
    $('#titolo').textContent = x.nomeScheda || x.scheda;
    const n = numeriSeduta(x);
    let h = '<p class="det-data">' + esc(fmtDataLunga(x.data)) + ', ore ' + esc(oraBreve(x.data)) + '</p>' +
      '<div class="numeri"><p><b>' + n.serie + '</b><span>serie</span></p>' +
      '<p><b>' + (n.min > 0 ? n.min : '-') + '</b><span>minuti</span></p>' +
      '<p><b>' + (n.volume > 0 ? migliaia(n.volume) : '-') + '</b><span>kg sollevati</span></p></div>';
    (x.esercizi || []).forEach((e) => {
      const tempo = aTempo(modelloScheda(e.nome) || {});
      const nt = typeof e.nota === 'string' ? e.nota.trim() : '';
      h += '<section class="det-es"><h2>' + esc(e.nome) + '</h2>' +
        (e.alPostoDi ? '<p class="det-nota">Al posto di ' + esc(e.alPostoDi) + '</p>' : '') +
        (e.saltato ? '<p class="det-nota">Saltato</p>' : '') + (nt ? '<p class="det-nota">' + esc(nt) + '</p>' : '') + '<ol class="det-serie">' +
        (e.serie || []).map((r) => '<li><span class="tacca-n piena"><span class="sr-only">Serie </span>' + esc(r.n) + '</span>' + htmlValore(r, tempo) + '</li>').join('') +
        '</ol></section>';
    });
    h += confermaSeduta
      ? htmlConferma('Eliminare questa seduta dallo storico? Non si può annullare.', 'seduta-annulla', 'seduta-ok', 'Elimina')
      : '<p class="elimina"><button type="button" class="btn-testo rosso" data-az="seduta-elimina">Elimina questa seduta</button></p>';
    main.innerHTML = h;
  }
  function eliminaSeduta(id) {
    const i = sessioni.findIndex((x) => x.id === id);
    if (i < 0) return;
    segnaEliminata(sessioni[i]);
    sessioni.splice(i, 1);
    // Se era la seduta di oggi, si azzera anche la bozza: altrimenti rinascerebbe alla prossima serie.
    Object.keys(bozza).forEach((k) => { if (bozza[k] && bozza[k].sedutaId === id) delete bozza[k]; });
    scrivi(K.sessioni, sessioni);
    scrivi(K.bozza, bozza);
    pianificaSync();
    vai('storico');
    toast('Seduta eliminata');
  }

  // ---------- Recupero ----------
  const elDock = $('#timer');
  const elTempo = $('#timer-tempo');
  const elBarra = $('#timer-barra');
  const elPillola = $('#timer-pillola');
  let tick = null;

  // Schermo acceso mentre il recupero corre (se il telefono lo permette): altrimenti il conto alla rovescia si ferma.
  let wake = null;
  async function tieniAcceso(si) {
    try {
      if (si && !wake && 'wakeLock' in navigator && !document.hidden) {
        wake = await navigator.wakeLock.request('screen');
        wake.addEventListener('release', () => { wake = null; });
      } else if (!si && wake) { const w = wake; wake = null; await w.release(); }
    } catch (e) { wake = null; /* non supportato o negato */ }
  }
  // Suono di fine recupero: il contesto audio si sblocca col primo tocco su "Serie fatta".
  let audio = null;
  function sblocca() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !suono) return;
      if (!audio) audio = new AC();
      if (audio.state !== 'running') { const p = audio.resume(); if (p) p.catch(() => {}); } // su iPhone anche 'interrupted'
    } catch (e) { audio = null; }
  }
  // iPhone: di norma il Web Audio tace col tasto silenzioso. Per i tre bip la pagina passa alla
  // categoria "playback" (suona anche in silenzioso, non apre alcuna app) e subito dopo torna a
  // "auto", cosi' il resto del tempo non tocca la musica o il podcast in cuffia.
  let ripristinaSessione = 0;
  function categoriaAudio(tipo) {
    try { if (sessioneAudio) sessioneAudio.type = tipo; } catch (e) { /* non supportata */ }
  }
  function suona() {
    try {
      if (!audio || !suono) return;
      categoriaAudio('playback');
      clearTimeout(ripristinaSessione);
      ripristinaSessione = setTimeout(() => categoriaAudio('auto'), 1500);
      [0, 0.28, 0.56].forEach((t, i) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = 'sine'; o.frequency.value = i === 2 ? 1175 : 880;
        const t0 = audio.currentTime + t;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
        o.connect(g); g.connect(audio.destination);
        o.start(t0); o.stop(t0 + 0.25);
      });
    } catch (e) { /* audio non disponibile */ }
  }

  function avviaTimer() {
    const ora = Date.now();
    timer = { inizio: ora, fine: ora + durata * 1000, avvisato: false };
    scrivi(K.timer, timer);
    mostraTimer();
  }
  function fermaTimer() {
    timer = null;
    scrivi(K.timer, null);
    mostraTimer();
  }
  function impostaDurata(d) {
    durata = d;
    scrivi(K.durata, durata);
    if (timer) {
      timer.fine = timer.inizio + durata * 1000;
      timer.avvisato = timer.fine <= Date.now() ? timer.avvisato : false;
      scrivi(K.timer, timer);
    }
    mostraTimer();
  }
  function mostraTimer() {
    const btn = $('#timer-durata');
    btn.querySelector('b').textContent = mmss(durata);
    btn.setAttribute('aria-label', 'Durata del recupero ' + mmss(durata) + ', tocca per cambiarla');
    document.body.classList.toggle('con-dock', !!timer && !ridotto);
    document.body.classList.toggle('con-pillola', !!timer && ridotto);
    if (!timer) {
      elDock.hidden = true;
      elPillola.hidden = true;
      clearInterval(tick); tick = null;
      tieniAcceso(false);
      return;
    }
    elDock.hidden = ridotto;
    elPillola.hidden = !ridotto;
    // La barra si svuota in modo fluido con una animazione CSS sincronizzata sul tempo reale.
    const tot = Math.max(1, (timer.fine - timer.inizio) / 1000);
    const trascorso = Math.max(0, (Date.now() - timer.inizio) / 1000);
    elBarra.style.animation = 'none';
    void elBarra.offsetWidth;
    elBarra.style.animation = 'scarica ' + tot + 's linear ' + (-trascorso) + 's forwards';
    aggiornaTimer();
    if (!tick && timer.fine > Date.now()) tick = setInterval(aggiornaTimer, 250);
    tieniAcceso(timer.fine > Date.now());
  }
  const AVVISO_ENTRO = 10000; // ms dopo la fine del recupero entro cui si suona ancora
  function aggiornaTimer() {
    if (!timer) return;
    const resto = Math.ceil((timer.fine - Date.now()) / 1000);
    const finito = resto <= 0;
    elDock.classList.toggle('finito', finito);
    elPillola.classList.toggle('finito', finito);
    const testo = finito ? 'Si riparte' : mmss(resto);
    if (elTempo.textContent !== testo) {
      elTempo.textContent = testo;
      $('#timer-pillola-tempo').textContent = testo;
      $('#timer-eti').textContent = finito ? 'Recupero finito' : 'Recupero';
      $('#timer-salta').textContent = finito ? 'Chiudi' : 'Salta';
    }
    if (!finito) {
      if (riduciMovimento.matches) elBarra.style.transform = 'scaleX(' + Math.max(0, Math.min(1, (timer.fine - Date.now()) / Math.max(1, timer.fine - timer.inizio))) + ')';
      return;
    }
    clearInterval(tick); tick = null;
    tieniAcceso(false);
    if (!timer.avvisato) {
      timer.avvisato = true;
      scrivi(K.timer, timer);
      // Se il telefono era bloccato ci si arriva anche molti minuti dopo: a quel punto il bip non serve piu'
      // e abbasserebbe la musica per niente.
      if (Date.now() - timer.fine < AVVISO_ENTRO) {
        try { if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 400]); } catch (e) { /* non supportata */ }
        suona();
      }
      $('#timer-annuncio').textContent = 'Recupero finito, si riparte.';
      setTimeout(() => { $('#timer-annuncio').textContent = ''; }, 3000);
    }
  }

  // ---------- Esporta / importa ----------
  function generaCsv() {
    const q = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const righe = [['data', 'scheda', 'esercizio', 'serie', 'kg', 'reps']];
    [...sessioni].sort((a, b) => String(a.data).localeCompare(String(b.data))).forEach((x) =>
      (x.esercizi || []).forEach((e) => (e.serie || []).forEach((r) =>
        righe.push([dataCsv(x.data), x.nomeScheda || x.scheda, e.nome, r.n, r.kg, r.reps]))));
    return righe.map((r) => r.map(q).join(',')).join('\n');
  }
  async function copiaCsv() {
    if (!sessioni.length) { toast('Lo storico è vuoto'); return; }
    const testo = generaCsv();
    try {
      await navigator.clipboard.writeText(testo);
      toast('CSV copiato negli appunti');
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = testo;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, testo.length);
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
      toast(ok ? 'CSV copiato negli appunti' : 'Copia non riuscita');
    }
  }
  async function scaricaJson() {
    const nome = 'schede-palestra-' + oggi() + '.json';
    const dati = { app: 'schede-palestra', versione: 1, esportato: new Date().toISOString(), durataRecupero: durata, sessioni };
    const blob = new Blob([JSON.stringify(dati, null, 2)], { type: 'application/json' });
    // Su iPhone il foglio di condivisione permette "Salva su File"; altrimenti download classico.
    try {
      const file = new File([blob], nome, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
        await navigator.share({ files: [file], title: nome });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('Backup scaricato');
  }
  function sedutaValida(x) {
    return x && typeof x.id === 'string' && typeof x.data === 'string' && !isNaN(Date.parse(x.data)) &&
      typeof x.scheda === 'string' && Array.isArray(x.esercizi) &&
      x.esercizi.every((e) => e && typeof e.nome === 'string' && Array.isArray(e.serie));
  }
  // Legge il file e chiede conferma dentro la pagina: lo storico attuale viene sostituito solo dopo "Sostituisci".
  async function leggiBackup(file) {
    let d;
    try { d = JSON.parse(await file.text()); } catch (e) { toast('Il file non è un backup leggibile'); return; }
    const lista = Array.isArray(d) ? d : d && d.sessioni;
    if (!Array.isArray(lista) || !lista.every(sedutaValida)) { toast('Il file non è un backup di questa app'); return; }
    importAttesa = { lista, durata: d && [90, 120, 180].includes(d.durataRecupero) ? d.durataRecupero : null };
    renderImpostazioni();
    const sez = $('#sez-dati');
    if (sez) sez.scrollIntoView({ block: 'start' });
  }
  function confermaImporta() {
    if (!importAttesa) return;
    const vecchie = sessioni;
    sessioni = importAttesa.lista;
    if (!scrivi(K.sessioni, sessioni)) { sessioni = vecchie; return; }
    // Le sedute che il backup non ha vanno tolte anche dal repository; quelle che ha tornano valide.
    sessioni.forEach((x) => { delete eliminate[x.id]; });
    vecchie.filter((x) => !sessioni.some((y) => y.id === x.id)).forEach(segnaEliminata);
    scrivi(K.eliminate, eliminate);
    pianificaSync();
    if (importAttesa.durata) impostaDurata(importAttesa.durata);
    importAttesa = null;
    mantieniScroll(renderImpostazioni);
    toast('Storico ripristinato');
  }

  // ---------- Aggiornamento dell'app ----------
  // Il service worker rinnova la cache in background, ma la versione nuova si vede solo alla riapertura dopo.
  // Il tasto la scarica subito e ricarica la pagina. L'allenamento in corso e il recupero sono gia' in localStorage.
  let versione = null;      // numero letto dal nome della cache (schede-palestra-vN)
  let aggiornando = false;
  async function versioneApp() {
    try {
      const n = (await caches.keys()).map((k) => /^schede-palestra-v(\d+)$/.exec(k)).filter(Boolean).map((m) => Number(m[1]));
      return n.length ? Math.max(...n) : null;
    } catch (e) { return null; /* niente Cache API */ }
  }
  // Un'attesa che non si blocca mai: dopo "ms" l'operazione conta come fallita.
  const entro = (promessa, ms) => Promise.race([promessa,
    new Promise((ok, no) => setTimeout(() => no(new Error('tempo scaduto')), ms))]);
  function attivato(sw) {
    return new Promise((ok) => {
      if (sw.state === 'activated') { ok(); return; }
      sw.addEventListener('statechange', () => { if (sw.state === 'activated') ok(); });
    });
  }
  function chiediAggiornamento(sw) {
    return new Promise((ok, no) => {
      const canale = new MessageChannel();
      canale.port1.onmessage = (e) => (e.data && e.data.ok ? ok() : no(new Error('download non riuscito')));
      sw.postMessage({ tipo: 'aggiorna' }, [canale.port2]);
    });
  }
  async function aggiornaApp() {
    if (aggiornando) return;
    aggiornando = true;
    if (vista === 'impostazioni') mantieniScroll(renderImpostazioni);
    try {
      if (coll) await entro(sincronizza({ manuale: true }), 15000).catch(() => false); // prima i dati, poi il codice
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg) {
        let trovato = false;
        const segna = () => { trovato = true; };
        reg.addEventListener('updatefound', segna);
        try {
          await entro(reg.update(), 10000); // cerca un sw.js nuovo (fallisce se sei offline)
          // update() a volte risponde un attimo prima che il worker nuovo compaia: si aspetta fino a 2 secondi.
          for (let i = 0; i < 10 && !trovato && !reg.installing && !reg.waiting; i++) await new Promise((ok) => setTimeout(ok, 200));
        } finally { reg.removeEventListener('updatefound', segna); }
        const nuovo = reg.installing || reg.waiting;
        const sw = nuovo || reg.active;
        if (sw) await entro(attivato(sw), 15000);
        // Uno nuovo, installandosi, ha gia' scaricato tutto: il download si chiede solo a quello di prima.
        if (!nuovo && reg.active) await entro(chiediAggiornamento(reg.active), 15000);
      }
      scrivi(K.aggiornamento, { prima: versione });
      location.reload();
    } catch (e) {
      aggiornando = false;
      toast('Aggiornamento non riuscito. Controlla la connessione.');
      if (vista === 'impostazioni') mantieniScroll(renderImpostazioni);
    }
  }

  // ---------- Sincronizzazione con il repository privato ----------
  // I dati stanno in un repository GitHub privato: schede.json, programma.json, sedute/AAAA-MM.json, LEGGIMI.md.
  // L'app usa la Contents API col token dell'utente; Cowork usa il suo connettore GitHub sugli stessi file.
  // Senza collegamento niente cambia: l'app resta tutta sul telefono.
  const API = 'https://api.github.com/repos/';
  const RE_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
  const RE_MESE = /^\d{4}-\d{2}$/;
  const RE_ID = /^[A-Za-z0-9_-]{1,64}$/;
  const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
  class ErroreSync extends Error { constructor(tipo, msg) { super(msg || tipo); this.tipo = tipo; } }
  let stato = { fase: coll ? 'mai' : 'spento', msg: '' }; // spento | mai | corso | ok | rete | token | repo | permesso | limite | dati | errore
  let inSync = false;
  let daRifare = false;
  let timerSync = null;
  let ultimoTentativo = 0;
  let schedeInAttesa = false;

  function scriviColl() { if (coll) scrivi(K.sync, coll); }
  // Mette un esercizio al posto di un altro, solo per oggi: stessa posizione, serie rimaste, reps e nota.
  // Le serie gia' fatte restano all'esercizio con cui le hai fatte.
  function sostituisci(v, ex) {
    const s = corrente();
    const b = bozzaDi(s.id);
    const righe = righeDi(s, v.key, v.ex, true);
    const fatte = righe.filter((x) => x.fatta);
    const vecchio = aggiunto(s, v.key);
    const nuovo = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      dopo: v.key,
      posto: vecchio ? vecchio.posto || '' : v.key,
      ex: Object.assign(ex, { serie: righe.length - fatte.length || nSerie(v.ex), reps: v.ex.reps, nota: v.ex.nota || '', alternaCon: v.ex.alternaCon || '' })
    };
    const key = chiaveAggiunto(nuovo);
    if (fatte.length) {
      b.esercizi[v.key] = fatte;
    } else {
      delete b.esercizi[v.key];
      if (b.note && b.note[v.key]) { b.note[key] = b.note[v.key]; delete b.note[v.key]; }
      if (vecchio) {
        // Era gia' un'aggiunta di oggi: sparisce, e chi stava dopo di lei segue quella nuova.
        nuovo.dopo = vecchio.dopo;
        b.aggiunti = b.aggiunti.filter((a) => a !== vecchio);
        b.aggiunti.forEach((a) => { if (a.dopo === v.key) a.dopo = key; });
      } else b.rimossi = (b.rimossi || []).concat(v.key);
    }
    b.aggiunti = (b.aggiunti || []).concat(nuovo);
    // Senza storico le reps partono da quelle previste per l'esercizio lasciato; i chili no, valgono per un altro attrezzo.
    const previste = righe.filter((x) => !x.fatta).map((x) => x.reps);
    righeDi(s, key, nuovo.ex, true).forEach((x, j) => { if (num(x.reps) === null && previste[j] !== undefined) x.reps = previste[j]; });
    aperto[s.id] = key;
    serieAttiva = null; confermaTogli = null; notaAperta = null;
    autosalva(s);
    scrivi(K.bozza, bozza);
    chiudiAggiungi();
    ridisegna();
    portaInVista();
  }
  function segnaEliminata(x) {
    if (!x || !RE_ID.test(String(x.id))) return;
    eliminate[x.id] = String(x.data).slice(0, 7);
    scrivi(K.eliminate, eliminate);
  }
  const eliminata = (id) => Object.prototype.hasOwnProperty.call(eliminate, id);

  // Impronta (cyrb53) di un testo: serve a capire se due contenuti sono uguali senza tenerne una copia.
  function impronta(testo) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < testo.length; i++) {
      const c = testo.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  // JSON con le chiavi in ordine: stesso contenuto, stessa stringa, comunque l'abbia scritto chi l'ha scritto.
  function canonico(x) {
    if (Array.isArray(x)) return '[' + x.map(canonico).join(',') + ']';
    if (x && typeof x === 'object') {
      return '{' + Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonico(x[k])).join(',') + '}';
    }
    return JSON.stringify(x === undefined ? null : x);
  }
  const improntaDi = (x) => impronta(canonico(x));
  const testoJson = (x) => JSON.stringify(x, null, 2) + '\n';
  function inBase64(testo) {
    const b = new TextEncoder().encode(testo);
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
    return btoa(s);
  }
  function daBase64(b64) {
    const s = atob(String(b64).replace(/\s/g, ''));
    return new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
  }

  // Una chiamata alla API. Gli errori diventano ErroreSync con testi fissi: nessun testo di GitHub finisce a schermo.
  async function gh(cred, percorso, opz) {
    if (!cred) throw new ErroreSync('annullato');
    const o = opz || {};
    let r;
    try {
      r = await fetch(API + cred.repo + percorso, {
        method: o.metodo || 'GET', cache: 'no-store',
        headers: Object.assign({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + cred.token },
          o.corpo ? { 'Content-Type': 'application/json' } : {}),
        body: o.corpo ? JSON.stringify(o.corpo) : undefined
      });
    } catch (e) { throw new ErroreSync('rete'); }
    let dati = null;
    try { dati = await r.json(); } catch (e) { /* risposta senza corpo */ }
    if (r.ok) return dati;
    const msg = dati && dati.message ? String(dati.message) : '';
    if (r.status === 401) throw new ErroreSync('token');
    if (r.status === 409 || (r.status === 422 && /sha/i.test(msg))) throw new ErroreSync('conflitto');
    if (r.status === 404) throw new ErroreSync('404');
    if (r.status === 429 || (r.status === 403 && /rate limit|abuse/i.test(msg))) throw new ErroreSync('limite');
    if (r.status === 403) throw new ErroreSync('permesso');
    throw new ErroreSync('errore', 'GitHub ha risposto ' + r.status);
  }
  // File di una cartella con il loro sha. Cartella assente o repository vuoto: elenco vuoto.
  async function elenca(percorso) {
    try {
      const d = await gh(coll, '/contents' + percorso);
      return Array.isArray(d) ? d.filter((f) => f && f.type === 'file') : [];
    } catch (e) { if (e.tipo === '404') return []; throw e; }
  }
  async function leggiFile(percorso) {
    try {
      const d = await gh(coll, '/contents/' + percorso);
      if (!d || Array.isArray(d) || d.encoding !== 'base64') throw new ErroreSync('dati', percorso + ' è troppo grande o non è un file.');
      return { sha: d.sha, testo: daBase64(d.content) };
    } catch (e) { if (e.tipo === '404') return null; throw e; }
  }
  async function scriviFile(percorso, testo, sha, messaggio) {
    const d = await gh(coll, '/contents/' + percorso, { metodo: 'PUT', corpo: Object.assign({ message: messaggio, content: inBase64(testo) }, sha ? { sha } : {}) });
    return d && d.content ? d.content.sha : null;
  }
  // Se un file e' cambiato mentre lo scrivevi (conflitto) si rilegge lo sha attuale e si rifa il passo, una volta sola.
  async function conRiprova(percorso, shaIniziale, fn) {
    let sha = shaIniziale;
    for (let t = 0; ; t++) {
      try { return await fn(sha); } catch (e) {
        if (e.tipo !== 'conflitto' || t) throw e;
        const f = await leggiFile(percorso);
        sha = f ? f.sha : null;
      }
    }
  }

  // --- Sedute: un file per mese, unione per id ---
  const meseDi = (x) => String(x.data).slice(0, 7);
  const ordineSedute = (a, b) => String(a.data).localeCompare(String(b.data)) || String(a.id).localeCompare(String(b.id));
  function contenutoMese(mese) {
    return {
      sedute: sessioni.filter((x) => meseDi(x) === mese).sort(ordineSedute),
      eliminate: Object.keys(eliminate).filter((id) => eliminate[id] === mese).sort()
    };
  }
  // Mette nel locale quello che c'e' nel file del repository. Ritorna true se le sedute locali sono cambiate.
  function unisciMese(mese, remoto) {
    let cambiato = false;
    (Array.isArray(remoto.eliminate) ? remoto.eliminate : []).forEach((id) => {
      if (typeof id === 'string' && RE_ID.test(id) && !eliminata(id)) { eliminate[id] = mese; }
    });
    const prima = sessioni.length;
    sessioni = sessioni.filter((x) => !eliminata(x.id));
    if (sessioni.length !== prima) cambiato = true;
    (Array.isArray(remoto.sedute) ? remoto.sedute : []).forEach((r) => {
      if (!sedutaValida(r) || !RE_ID.test(r.id) || eliminata(r.id)) return;
      const i = sessioni.findIndex((x) => x.id === r.id);
      if (i < 0) { sessioni.push(r); cambiato = true; }
      else if (String(r.aggiornata || r.data) > String(sessioni[i].aggiornata || sessioni[i].data)) { sessioni[i] = r; cambiato = true; }
    });
    return cambiato;
  }
  async function passoMese(mese, shaRemoto, problemi) {
    const percorso = 'sedute/' + mese + '.json';
    const nota = coll.mesi[mese] || {};
    let cambiato = false;
    let sha = shaRemoto;
    let improntaRemoto = nota.impronta || null;
    if (shaRemoto && shaRemoto !== nota.sha) {
      const f = await leggiFile(percorso);
      if (f) {
        let d = null;
        try { d = JSON.parse(f.testo); } catch (e) { d = null; }
        if (!d || typeof d !== 'object' || Array.isArray(d)) { problemi.push(percorso + ' non è un JSON valido.'); return false; }
        const invalide = (Array.isArray(d.sedute) ? d.sedute : []).filter((r) => !sedutaValida(r) || !RE_ID.test(String(r.id)));
        cambiato = unisciMese(mese, d);
        sha = f.sha;
        if (invalide.length) { problemi.push(percorso + ' ha ' + plurale(invalide.length, 'seduta non valida', 'sedute non valide') + '.'); return cambiato; }
        const validi = (Array.isArray(d.sedute) ? d.sedute : []).slice().sort(ordineSedute);
        const tombe = (Array.isArray(d.eliminate) ? d.eliminate : []).filter((id) => typeof id === 'string' && RE_ID.test(id)).sort();
        improntaRemoto = improntaDi({ sedute: validi, eliminate: tombe });
      } else { sha = null; improntaRemoto = null; }
    }
    const mio = contenutoMese(mese);
    if (!mio.sedute.length && !mio.eliminate.length && !sha) return cambiato;
    const mia = improntaDi(mio);
    if (mia !== improntaRemoto) sha = await scriviFile(percorso, testoJson(mio), sha, 'Sedute ' + mese);
    coll.mesi[mese] = { sha, impronta: mia };
    return cambiato;
  }
  async function passoSedute(cartella) {
    const remoti = {};
    cartella.forEach((f) => { const m = /^(\d{4}-\d{2})\.json$/.exec(f.name); if (m) remoti[m[1]] = f.sha; });
    const mesi = new Set(Object.keys(remoti));
    sessioni.forEach((x) => mesi.add(meseDi(x)));
    Object.values(eliminate).forEach((m) => mesi.add(m));
    const problemi = [];
    let cambiato = false;
    for (const mese of [...mesi].filter((m) => RE_MESE.test(m)).sort()) {
      const c = await conRiprova('sedute/' + mese + '.json', remoti[mese] || null, (sha) => passoMese(mese, sha, problemi));
      cambiato = c || cambiato;
    }
    if (problemi.length) { const e = new ErroreSync('dati', problemi[0] + ' Non l\'ho toccato.'); e.cambiato = cambiato; throw e; }
    return cambiato;
  }

  // --- Schede: il repository e' la fonte, l'ultima scrittura vince ---
  function applicaSchede(nuove) {
    schede = copia(nuove);
    scrivi(K.schedeUtente, schede);
    Object.keys(aperto).forEach((k) => delete aperto[k]);
    if (modificaId && !schede.some((x) => x.id === modificaId)) modificaId = null;
  }
  async function passoSchede(shaRemoto, manuale) {
    const mie = { schede };
    const versione0 = coll.schedeVer || 0;
    if (!shaRemoto) { // nel repository non ci sono ancora: si caricano quelle del telefono
      const sha = await scriviFile('schede.json', testoJson(mie), null, 'Schede');
      coll.schede = { sha, impronta: improntaDi(mie) };
      if ((coll.schedeVer || 0) === versione0) coll.schedeSporche = false;
      return false;
    }
    if (shaRemoto !== coll.schede.sha) {
      const f = await leggiFile('schede.json');
      if (!f) return false;
      let nuove;
      try {
        const d = JSON.parse(f.testo);
        validaSchede(d);
        if (new Set(d.schede.map((x) => x.id)).size !== d.schede.length) throw new Error('id doppi');
        nuove = d.schede.slice(0, MAX_SCHEDE);
      } catch (e) { throw new ErroreSync('dati', 'schede.json nel repository non è valido.'); }
      const uguali = canonico({ schede: nuove }) === canonico(mie);
      if (!uguali) {
        if (!manuale && (allenamentoInCorso() || vista === 'modifica')) { schedeInAttesa = true; return false; }
        const perse = coll.schedeSporche && coll.schede.sha;
        applicaSchede(nuove);
        toast(perse ? 'Le schede sono cambiate nel repository: ho preso quelle.' : 'Schede aggiornate dal repository.');
      }
      coll.schede = { sha: f.sha, impronta: improntaDi({ schede: nuove }) };
      coll.schedeSporche = false;
      return !uguali;
    }
    if (coll.schedeSporche) {
      const sha = await scriviFile('schede.json', testoJson(mie), shaRemoto, 'Schede aggiornate dal telefono');
      coll.schede = { sha, impronta: improntaDi(mie) };
      if ((coll.schedeVer || 0) === versione0) coll.schedeSporche = false;
    }
    return false;
  }

  // --- Programma: lo scrive Cowork, l'app lo legge soltanto ---
  async function passoProgramma(shaRemoto) {
    if (!shaRemoto) {
      const c = programma.length > 0;
      programma = [];
      coll.programmaSha = null;
      return c;
    }
    if (shaRemoto === coll.programmaSha) return false;
    const f = await leggiFile('programma.json');
    if (!f) return false;
    let d;
    try { d = JSON.parse(f.testo); } catch (e) { d = null; }
    if (!d || !Array.isArray(d.giorni)) throw new ErroreSync('dati', 'programma.json nel repository non è valido.');
    programma = d.giorni
      .filter((g) => g && typeof g === 'object' && RE_DATA.test(String(g.data)) && ((typeof g.scheda === 'string' && g.scheda) || conEsercizi(g)))
      .sort((a, b) => a.data.localeCompare(b.data));
    coll.programmaSha = f.sha;
    return true;
  }

  // --- LEGGIMI.md: le istruzioni per Cowork, copiate da DATI.md ---
  async function passoLeggimi(shaRemoto) {
    let testo;
    try {
      const r = await fetch('DATI.md', { cache: 'no-cache' });
      if (!r.ok) return false;
      testo = await r.text();
    } catch (e) { return false; }
    const h = impronta(testo);
    if (shaRemoto && coll.leggimi === h) return false;
    await scriviFile('LEGGIMI.md', testo, shaRemoto, 'Istruzioni per Cowork');
    coll.leggimi = h;
    return false;
  }

  async function ciclo(manuale) {
    const radice = await elenca('');
    const cartella = await elenca('/sedute');
    const sha = (nome) => (radice.find((f) => f.name === nome) || {}).sha || null;
    const mod = { schede: false, programma: false, sedute: false };
    try {
      mod.schede = await conRiprova('schede.json', sha('schede.json'), (s) => passoSchede(s, manuale));
      mod.programma = await conRiprova('programma.json', sha('programma.json'), passoProgramma);
      try { mod.sedute = await passoSedute(cartella); } catch (e) { if (e.cambiato) mod.sedute = true; throw e; }
      await conRiprova('LEGGIMI.md', sha('LEGGIMI.md'), passoLeggimi);
    } catch (e) { if (e && typeof e === 'object') e.mod = mod; throw e; } // quel che e' arrivato prima dell'errore si mostra lo stesso
    return mod;
  }

  function statoDaErrore(e) {
    if (!(e instanceof ErroreSync)) { console.warn('Sincronizzazione', e); return { fase: 'errore', msg: '' }; }
    const nota = ['rete', 'token', 'permesso', 'limite', 'dati'].includes(e.tipo) ? e.tipo : e.tipo === '404' ? 'repo' : 'errore';
    return { fase: nota, msg: e.tipo === 'dati' ? e.message : '' };
  }
  function quando(iso) {
    const g = dataCsv(iso).slice(0, 10) === dataCsv(new Date().toISOString()).slice(0, 10);
    return (g ? 'alle ' : 'il ' + fmtDataBreve(iso) + ' alle ') + oraBreve(iso);
  }
  function testoStato() {
    if (!coll) return '';
    switch (stato.fase) {
      case 'corso': return 'Sincronizzo…';
      case 'ok': return 'Sincronizzato ' + quando(coll.ultimo) + '.' + (schedeInAttesa ? ' Ci sono schede nuove: le applico a fine allenamento.' : '');
      case 'rete': return 'Non sincronizzato: sei offline. Riprovo appena torna la rete.';
      case 'token': return 'Il token non è valido o è scaduto. Scollega e collega di nuovo con un token nuovo.';
      case 'repo': return 'Non trovo il repository, oppure il token non ha più accesso.';
      case 'permesso': return 'Il token non ha il permesso di scrivere in questo repository.';
      case 'limite': return 'GitHub ha fermato le richieste per un po\'. Riprova tra qualche minuto.';
      case 'dati': return stato.msg;
      case 'mai': return coll.ultimo ? 'Ultima sincronizzazione ' + quando(coll.ultimo) + '.' : 'Ancora da sincronizzare.';
      default: return 'Sincronizzazione non riuscita. Riprova tra poco.';
    }
  }

  const digitando = () => { const a = document.activeElement; return !!(a && main.contains(a) && a.matches('input, textarea')); };
  function aggiornaImpostazioni() { if (vista === 'impostazioni' && !digitando()) mantieniScroll(renderImpostazioni); }
  // Dopo una sincronizzazione il telefono mostra le novita', ma mai mentre stai scrivendo in un campo.
  function applicaNovita(mod) {
    const cambioScheda = scegliSchedaDelGiorno();
    if ((mod.schede || mod.programma || mod.sedute || cambioScheda) && !digitando()) mantieniScroll(render);
    else aggiornaImpostazioni();
  }

  // Una sincronizzazione alla volta. Ritorna true se e' andata a buon fine.
  async function sincronizza(opz) {
    if (!coll) return false;
    if (inSync) { daRifare = true; return false; }
    inSync = true;
    clearTimeout(timerSync);
    timerSync = null;
    ultimoTentativo = Date.now();
    stato = { fase: 'corso', msg: '' };
    schedeInAttesa = false;
    aggiornaImpostazioni();
    let mod = null;
    try {
      mod = await ciclo(!!(opz && opz.manuale));
      if (coll) coll.ultimo = new Date().toISOString();
      stato = { fase: 'ok', msg: '' };
    } catch (e) {
      mod = e && e.mod ? e.mod : null;
      stato = statoDaErrore(e);
    }
    inSync = false;
    if (!coll) return false; // scollegato mentre sincronizzava
    scrivi(K.sessioni, sessioni);
    scrivi(K.eliminate, eliminate);
    scrivi(K.programma, { giorni: programma });
    scriviColl();
    if (mod) applicaNovita(mod); else aggiornaImpostazioni();
    if (daRifare) { daRifare = false; pianificaSync(); }
    return stato.fase === 'ok';
  }
  // Dopo ogni salvataggio: si sincronizza tra 30 secondi (una volta sola, anche se salvi di continuo).
  function pianificaSync() {
    if (!coll) return;
    if (inSync) { daRifare = true; return; }
    if (timerSync) return;
    timerSync = setTimeout(() => { timerSync = null; sincronizza(); }, 30000);
  }

  // --- Collegare e scollegare ---
  async function collega() {
    if (collegando || coll) return;
    const repo = bozzaColl.repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    const token = bozzaColl.token.trim();
    erroreColl = '';
    campoColl = RE_REPO.test(repo) ? 'token' : 'repo';
    if (!RE_REPO.test(repo)) erroreColl = 'Scrivi il repository come utente/nome, per esempio mario/schede-palestra-dati.';
    else if (!token) erroreColl = 'Incolla il token di accesso.';
    if (erroreColl) {
      mantieniScroll(renderImpostazioni);
      const c = $(RE_REPO.test(repo) ? '#sync-token' : '#sync-repo');
      if (c) c.focus({ preventScroll: true });
      return;
    }
    collegando = true;
    mantieniScroll(renderImpostazioni);
    try {
      const info = await gh({ repo, token }, '');
      if (info && info.private === false) throw new ErroreSync('pubblico');
      if (info && info.permissions && info.permissions.push === false) throw new ErroreSync('permesso');
      coll = { repo, token, mesi: {}, schede: {}, ultimo: null };
      scriviColl();
      bozzaColl = { repo: '', token: '' };
      stato = { fase: 'mai', msg: '' };
    } catch (e) {
      erroreColl = ({
        token: 'Il token non è valido o è scaduto.',
        '404': 'Non trovo quel repository, oppure il token non ha accesso a quel repository.',
        permesso: 'Il token non ha il permesso di scrivere. Serve Contents in lettura e scrittura.',
        pubblico: 'Quel repository è pubblico: lo storico sarebbe visibile a tutti. Usa un repository privato.',
        rete: 'Non riesco a raggiungere GitHub. Controlla la connessione.',
        limite: 'GitHub ha fermato le richieste per un po\'. Riprova tra qualche minuto.'
      })[e && e.tipo] || 'Collegamento non riuscito. Riprova tra poco.';
      campoColl = e && ['404', 'pubblico'].includes(e.tipo) ? 'repo' : 'token';
    }
    collegando = false;
    mantieniScroll(renderImpostazioni);
    if (!coll) { const c = $('#sync-errore'); if (c) c.scrollIntoView({ block: 'center' }); return; }
    const ok = await sincronizza({ manuale: true });
    toast(ok ? 'Collegato e sincronizzato' : 'Collegato. ' + (stato.fase === 'rete' ? 'Sei offline: sincronizzo appena puoi.' : 'La sincronizzazione non è riuscita.'));
  }
  function scollega() {
    coll = null;
    programma = [];
    clearTimeout(timerSync);
    timerSync = null;
    daRifare = false;
    stato = { fase: 'spento', msg: '' };
    try { localStorage.removeItem(K.sync); localStorage.removeItem(K.programma); } catch (e) { /* si rifara' al prossimo avvio */ }
    confermaScollega = false;
    if (vista === 'impostazioni') mantieniScroll(renderImpostazioni);
    toast('Scollegato');
  }

  // ---------- Eventi ----------
  const AZIONI = {
    // Allenamento
    'apri': (t, key) => apriEsercizio(key),
    'serie': (t) => { serieAttiva = Number(t.dataset.j); confermaTogli = null; ridisegna(); tieniSerieAttiva(); const i = main.querySelector('.serie-attiva .btn'); if (i) i.focus({ preventScroll: true }); },
    'passo': (t, key) => passo(key, Number(t.closest('.serie-attiva').dataset.j), t.dataset.campo, Number(t.dataset.d)),
    'fatta': (t, key) => {
      // Il pulsante della serie dopo compare nello stesso punto: un doppio tocco non deve segnarne due.
      const ora = Date.now();
      if (ora - ultimaFatta >= 0 && ora - ultimaFatta < 700) return;
      ultimaFatta = ora;
      segna(key, Number(t.closest('.serie-attiva').dataset.j), true);
    },
    'corretta': (t, key) => {
      const s = corrente();
      serieAttiva = null;
      const lista = statoSeduta(s);
      const io = lista.findIndex((v) => v.key === key);
      if (lista[io] && lista[io].completo) {
        const poi = lista.slice(io).find((v) => !v.completo) || lista.find((v) => !v.completo);
        aperto[s.id] = poi ? poi.key : '';
        ridisegna(); portaInVista();
      } else { ridisegna(); tieniSerieAttiva(); }
    },
    'non-fatta': (t, key) => segna(key, Number(t.closest('.serie-attiva').dataset.j), false),
    'applica': (t, key) => applicaConsiglio(key),
    'zavorra': (t, key) => { zavorra[key] = true; ridisegna(); tieniSerieAttiva(); },
    'prog': () => { progAperta = !progAperta; ridisegna(); },
    'nota': (t, key) => {
      const s = corrente();
      const apri = notaAperta !== key;
      notaAperta = apri ? key : null;
      if (apri) { aperto[s.id] = key; serieAttiva = null; confermaTogli = null; }
      ridisegna();
      if (apri) { const c = $('#in-nota'); if (c) c.focus({ preventScroll: true }); portaInVista(); }
    },
    'piu-serie': (t, key) => cambiaSerie(key, 1),
    'meno-serie': (t, key) => cambiaSerie(key, -1),
    'uno-alla-volta': () => { bozzaDi(corrente().id).unoAllaVolta = true; scrivi(K.bozza, bozza); ridisegna(); },
    'cambia-ex': (t, key) => apriAggiungi(key, 'cambia'),
    'togli-ex': (t, key) => {
      // Senza serie fatte non si perde niente e si puo' rimettere: nessuna domanda.
      const s = corrente();
      if (!righeDi(s, key, voce(s, key).ex, false).some((x) => x.fatta)) { togliEsercizio(key); return; }
      confermaTogli = key; ridisegna(); const a = main.querySelector('[data-az="togli-annulla"]'); if (a) a.focus({ preventScroll: true });
    },
    'rimetti': (t) => rimettiEsercizio(t.dataset.k),
    'togli-annulla': () => { confermaTogli = null; ridisegna(); },
    'togli-ok': (t, key) => togliEsercizio(key),
    'aggiungi-ex': (t) => apriAggiungi(t.dataset.dopo),
    'riprova': () => location.reload(),
    'vai-allenamento': () => vai('scheda'),
    // Home
    'scegli': (t) => scegliMia(t.dataset.id),
    'cambia': () => { mia = { giorno: oggi(), scheda: '' }; scrivi(K.mia, mia); serieAttiva = null; confermaTogli = null; notaAperta = null; render(); window.scrollTo(0, 0); },
    'vai-mia': () => { tab = 'mia'; scrivi(K.tab, tab); notaAperta = null; render(); window.scrollTo(0, 0); },
    'vai-sync': () => { vai('impostazioni'); const x = $('#sez-sync'); if (x) x.scrollIntoView(); },
    'controlla-oggi': async () => {
      controllaOggi = true;
      render();
      await sincronizza({ manuale: true });
      controllaOggi = false;
      if (vista === 'scheda') { scegliSchedaDelGiorno(); render(); }
    },
    // Impostazioni
    'apri-scheda': (t) => { modificaId = t.dataset.id; edAperto = -1; vai('modifica'); },
    'nuova-scheda': () => {
      if (schede.length >= MAX_SCHEDE) return;
      const s = nuovaScheda();
      schede.push(s); salvaSchede();
      modificaId = s.id; edAperto = -1; vai('modifica');
    },
    'reset': () => { confermaReset = true; mantieniScroll(renderImpostazioni); },
    'reset-annulla': () => { confermaReset = false; mantieniScroll(renderImpostazioni); },
    'reset-ok': () => {
      schede = copia(schedeBase); confermaReset = false; salvaSchede();
      Object.keys(aperto).forEach((k) => delete aperto[k]);
      mantieniScroll(renderImpostazioni);
      toast('Schede originali ripristinate');
    },
    'apri-storico': () => vai('storico'),
    'durata': (t) => { impostaDurata(Number(t.dataset.v)); mantieniScroll(renderImpostazioni); },
    'tema': (t) => { tema = t.dataset.v; scrivi(K.tema, tema); applicaTema(); mantieniScroll(renderImpostazioni); },
    'aggiorna': () => aggiornaApp(),
    'csv': () => copiaCsv(),
    'json': () => scaricaJson(),
    'importa': () => $('#file-import').click(),
    'importa-annulla': () => { importAttesa = null; mantieniScroll(renderImpostazioni); },
    'importa-ok': () => confermaImporta(),
    'collega': () => collega(),
    'sync-ora': async () => {
      const ok = await sincronizza({ manuale: true });
      if (ok) toast('Sincronizzato');
      else if (stato.fase === 'rete') toast('Sei offline');
      else if (stato.fase !== 'spento') toast('Sincronizzazione non riuscita');
    },
    'scollega': () => { confermaScollega = true; mantieniScroll(renderImpostazioni); },
    'scollega-annulla': () => { confermaScollega = false; mantieniScroll(renderImpostazioni); },
    'scollega-ok': () => scollega(),
    // Editor della scheda
    'ed-apri': (t) => { const i = Number(t.closest('.ed-es').dataset.i); edAperto = edAperto === i ? -1 : i; confermaEd = -1; mantieniScroll(renderModifica); },
    'ed-su': (t) => spostaEsercizio(Number(t.closest('.ed-es').dataset.i), -1),
    'ed-giu': (t) => spostaEsercizio(Number(t.closest('.ed-es').dataset.i), 1),
    'ed-togli': (t) => { confermaEd = Number(t.closest('.ed-es').dataset.i); mantieniScroll(renderModifica); },
    'ed-togli-annulla': () => { confermaEd = -1; mantieniScroll(renderModifica); },
    'ed-togli-ok': (t) => {
      const s = schede.find((x) => x.id === modificaId);
      const i = Number(t.closest('.ed-es').dataset.i);
      confermaEd = -1; edAperto = -1;
      if (s && s.esercizi[i]) modificaScheda(s, () => s.esercizi.splice(i, 1));
      mantieniScroll(renderModifica);
    },
    'ed-aggiungi': (t) => apriAggiungi(Number(t.dataset.idx), 'scheda'),
    'ed-elimina': () => { confermaElimina = true; renderModifica(); const a = main.querySelector('[data-az="ed-elimina-annulla"]'); if (a) a.scrollIntoView({ block: 'center' }); },
    'ed-elimina-annulla': () => { confermaElimina = false; mantieniScroll(renderModifica); },
    'ed-elimina-ok': () => {
      if (schede.length <= 1) return;
      const nome = (schede.find((x) => x.id === modificaId) || {}).nome;
      schede = schede.filter((x) => x.id !== modificaId);
      salvaSchede();
      vai('impostazioni');
      toast('Scheda ' + nome + ' eliminata');
    },
    // Storico
    'filtro': (t) => { filtroStorico = t.dataset.id; renderStorico(); window.scrollTo(0, 0); },
    'apri-seduta': (t) => { dettaglioId = t.dataset.id; vai('dettaglio'); },
    'seduta-elimina': () => { confermaSeduta = true; mantieniScroll(renderDettaglio); },
    'seduta-annulla': () => { confermaSeduta = false; mantieniScroll(renderDettaglio); },
    'seduta-ok': () => eliminaSeduta(dettaglioId)
  };
  function spostaEsercizio(i, d) {
    const s = schede.find((x) => x.id === modificaId);
    const j = i + d;
    if (!s || j < 0 || j >= s.esercizi.length) return;
    modificaScheda(s, () => { const [x] = s.esercizi.splice(i, 1); s.esercizi.splice(j, 0, x); });
    edAperto = j;
    mantieniScroll(renderModifica);
    const b = main.querySelector('.ed-es.aperto [data-az="' + (d < 0 ? 'ed-su' : 'ed-giu') + '"]:not(:disabled)') || main.querySelector('.ed-es.aperto .ed-testa');
    if (b) b.focus({ preventScroll: true });
  }

  main.addEventListener('click', (e) => {
    const t = e.target.closest('[data-az]');
    if (!t || t.disabled) return;
    const fn = AZIONI[t.dataset.az];
    if (!fn) return;
    if (vista === 'scheda' && giornoCambiato()) return;
    const es = t.closest('.es');
    fn(t, es ? es.dataset.key : null);
  });
  // Scrivere a mano nei campi della serie in modifica.
  main.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'sync-repo') { bozzaColl.repo = t.value; return; }
    if (t.id === 'sync-token') { bozzaColl.token = t.value; return; }
    if (vista === 'scheda' && giornoCambiato()) return;
    if (t.id === 'in-nota') {
      const s = corrente();
      const key = t.closest('.es').dataset.key;
      if (!s || !voce(s, key)) return;
      const b = bozzaDi(s.id);
      if (!b.note || typeof b.note !== 'object') b.note = {};
      if (t.value.trim()) b.note[key] = t.value.slice(0, NOTA_MAX); else delete b.note[key];
      autosalva(s);
      return;
    }
    const riga = t.closest('.serie-attiva');
    if (!riga || !t.matches('input')) return;
    const s = corrente();
    const key = t.closest('.es').dataset.key;
    const v = voce(s, key);
    if (!v) return;
    const r = righeDi(s, key, v.ex, true)[Number(riga.dataset.j)];
    if (!r) return;
    r[t.name] = t.value;
    autosalva(s);
  });
  main.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input[type="text"]')) e.target.blur();
  });
  main.addEventListener('focusin', (e) => {
    // Seleziona il valore per sovrascriverlo, ma solo se il fuoco e' ancora li' (select() altrimenti se lo riprende).
    const campo = e.target;
    if (campo.matches('.passo input')) setTimeout(() => { try { if (document.activeElement === campo) campo.select(); } catch (x) { /* non selezionabile */ } }, 0);
  });
  main.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'imp-suono') { suono = t.checked; scrivi(K.suono, suono); return; }
    if (vista !== 'modifica') return;
    const s = schede.find((x) => x.id === modificaId);
    if (!s) return;
    if (t.id === 'ed-titolo') {
      const nome = t.value.trim();
      if (!nome) { t.value = s.nome; return; }
      s.nome = nome; salvaSchede();
    } else if (t.id === 'ed-nota') { s.nota = t.value.trim(); salvaSchede(); }
    else if (t.dataset.campo) {
      const ex = s.esercizi[Number(t.closest('.ed-es').dataset.i)];
      if (!ex) return;
      const campo = t.dataset.campo;
      if (campo === 'nome') {
        const nome = t.value.trim();
        if (!nome) { t.value = ex.nome; return; }
        if (nome !== ex.nome) {
          const vecchio = ex.nome;
          modificaScheda(s, () => {
            ex.alias = [...new Set([...(ex.alias || []), vecchio])].filter((x) => x !== nome); // lo storico resta collegato
            ex.nome = nome;
          });
        }
      } else if (campo === 'serie') {
        const v = parseInt(t.value, 10);
        if (v > 0) { ex.serie = Math.min(12, v); t.value = ex.serie; modificaScheda(s, () => {}); } else t.value = ex.serie;
      } else { ex[campo] = t.value.trim(); salvaSchede(); }
      // Il titolo della riga segue i campi senza ridisegnare (il fuoco resta dov'e').
      const testa = t.closest('.ed-es').querySelector('.ed-testa');
      testa.querySelector('.es-nome').textContent = ex.nome;
      testa.querySelector('.es-sotto').textContent = schema(ex);
    }
  });
  $('#file-import').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) leggiBackup(f);
    e.target.value = '';
  });

  $('#schede-nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b || b.dataset.tab === tab) return;
    tab = b.dataset.tab;
    scrivi(K.tab, tab);
    serieAttiva = null;
    confermaTogli = null;
    notaAperta = null;
    render();
    window.scrollTo(0, 0);
  });
  $('#schede-nav').addEventListener('scroll', aggiornaFade, { passive: true });
  window.addEventListener('resize', aggiornaFade);
  $('#btn-impostazioni').addEventListener('click', () => {
    vai('impostazioni');
    // Alla primissima apertura la cache nasce dopo l'avvio: si rilegge la versione per mostrarla.
    versioneApp().then((v) => { if (v !== versione) { versione = v; if (vista === 'impostazioni') mantieniScroll(renderImpostazioni); } });
  });
  $('#btn-indietro').addEventListener('click', indietro);
  // Swipe indietro di iOS o tasto indietro: si sale di un livello invece di uscire dall'app.
  window.addEventListener('popstate', (e) => {
    if (ignoraPop) { ignoraPop = false; return; }
    const d = e.state && typeof e.state.d === 'number' ? e.state.d : 0;
    profondita = d;
    while ((PROFONDITA[vista] ?? 0) > d) vista = GENITORE[vista] || 'scheda';
    azzeraConferme();
    render();
    window.scrollTo(0, 0);
  });

  $('#timer-durata').addEventListener('click', () => impostaDurata(durata === 90 ? 120 : durata === 120 ? 180 : 90));
  $('#timer-riduci').addEventListener('click', () => { ridotto = true; scrivi(K.ridotto, true); mostraTimer(); elPillola.focus({ preventScroll: true }); });
  $('#timer-salta').addEventListener('click', fermaTimer);
  elPillola.addEventListener('click', () => {
    if (elPillola.classList.contains('finito')) { fermaTimer(); return; }
    ridotto = false; scrivi(K.ridotto, false); mostraTimer();
    tieniSerieAttiva();
    $('#timer-riduci').focus({ preventScroll: true });
  });

  $('#dlg-cerca').addEventListener('input', () => {
    $('#dlg-errore').hidden = true;
    dlgScelto = null;
    // Nel cambio il gruppo e' gia' scelto da noi: appena si scrive un nome si cerca ovunque.
    if (dlgPosto && !dlgGruppoMio && dlgGruppo) { dlgGruppo = ''; renderGruppi(); }
    renderRisultati();
  });
  // "Cerca" sulla tastiera la chiude e lascia vedere i risultati: aggiungere e' solo del pulsante, se no "Curl" diventava un esercizio.
  $('#dlg-cerca').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  $('#dlg-gruppi').addEventListener('click', (e) => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    dlgGruppo = b.dataset.g;
    dlgGruppoMio = true;
    dlgScelto = null; // con un altro gruppo la scelta potrebbe non vedersi piu'
    renderGruppi();
    renderRisultati();
    $('#dlg-risultati').scrollTop = 0;
  });
  $('#dlg-risultati').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nome]');
    if (!b) return;
    dlgScelto = b.dataset.nome;
    if (dlgPosto) { confermaAggiungi(); return; } // cambiare e' un tocco solo
    $('#dlg-errore').hidden = true;
    $('#dlg-risultati').querySelectorAll('[data-nome]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    suggerisciSerie(trova(dlgScelto));
    // La tastiera si chiude, cosi' serie, reps e "Aggiungi" tornano visibili.
    $('#dlg-form').querySelector('button[type="submit"]').focus();
  });
  $('#dlg-pulisci').addEventListener('click', () => {
    const c = $('#dlg-cerca');
    c.value = '';
    dlgScelto = null;
    renderRisultati();
    c.focus();
  });
  $('#dlg-form').addEventListener('submit', (e) => { e.preventDefault(); confermaAggiungi(); });
  $('#dlg-annulla').addEventListener('click', chiudiAggiungi);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) chiudiAggiungi(); });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && vista === 'scheda') giornoCambiato();
    if (!document.hidden && timer) mostraTimer();
    if (!coll) return;
    if (document.hidden) { if (timerSync) sincronizza(); } // c'e' qualcosa da inviare: meglio subito
    // Al rientro: se l'invio e' rimasto a meta' o la rete e' caduta passando a un'altra app, si riprova subito.
    else if (inSync || stato.fase === 'rete' || Date.now() - ultimoTentativo > 60000) sincronizza();
  });
  window.addEventListener('online', () => { if (coll && stato.fase === 'rete') sincronizza(); });
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    if (mq.addEventListener) mq.addEventListener('change', () => { if (tema === 'auto') applicaTema(); });
  }

  // Le schede salvate sul telefono possono avere ancora il nome inglese. Si passa all'italiano del catalogo,
  // e il nome vecchio resta negli alias: le sedute gia' segnate si ritrovano. Una volta sola, poi i nomi coincidono.
  function rinominaSchede() {
    let cambiato = false;
    schede.forEach((sc) => (sc.esercizi || []).forEach((ex) => {
      const c = delCatalogo(ex.nome);
      if (!c || c.nome === ex.nome) return;
      const vecchio = ex.nome;
      ex.nome = c.nome;
      ex.alias = [vecchio].concat(ex.alias || []).filter((x, i, a) => x && x !== c.nome && a.indexOf(x) === i);
      cambiato = true;
    }));
    if (cambiato) scrivi(K.schedeUtente, schede);
  }

  // ---------- Avvio ----------
  applicaTema();
  async function avvio() {
    try {
      const d = await caricaSchede();
      schedeBase = d.schede;
      schede = copia(d.schede);
      const u = leggi(K.schedeUtente, null);
      try { validaSchede({ schede: u }); if (u.length <= MAX_SCHEDE) schede = u; } catch (e) { /* si usano quelle originali */ }
      await caricaCatalogo();
      rinominaSchede();
    } catch (e) {
      main.innerHTML = '<div class="errore" role="alert"><p>Non riesco a caricare le schede (' + esc(e.message) +
        '). Apri l\'app una volta con internet attivo.</p><button type="button" class="btn btn-tonale" data-az="riprova">Riprova</button></div>';
      $('#btn-impostazioni').hidden = true;
      return;
    }
    if (tab !== 'oggi' && tab !== 'mia') {
      // Prima di questa versione qui c'era l'id di una scheda: se e' quella di oggi, resta la scelta di oggi.
      const vecchia = tutte().find((s) => s.id === tab);
      if (vecchia && bozza[vecchia.id] && bozza[vecchia.id].giorno === oggi() && vecchia !== schedaOggi()) { mia = { giorno: oggi(), scheda: vecchia.id }; scrivi(K.mia, mia); }
      tab = schedaOggi() && !(mia && mia.giorno === oggi()) ? 'oggi' : 'mia';
      scrivi(K.tab, tab);
    }
    scegliSchedaDelGiorno();
    try { history.replaceState({ d: 0 }, ''); } catch (e) { /* cronologia non disponibile */ }
    versione = await versioneApp();
    render();
    mostraTimer();
    // All'apertura: se la serie da segnare e' finita sotto il bordo (schermi bassi) o sotto la fascia, si scorre il minimo.
    tieniSerieAttiva();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (window.scrollY === 0 || timer) tieniSerieAttiva(); });
    if (coll) sincronizza();
    // Dopo "Aggiorna l'app" la pagina si e' ricaricata: dice come e' andata.
    const ag = leggi(K.aggiornamento, null);
    if (ag) {
      try { localStorage.removeItem(K.aggiornamento); } catch (e) { /* si riprova al prossimo avvio */ }
      toast(versione !== null && ag.prima !== versione ? 'Aggiornata alla versione ' + versione + '.' : 'Hai già l\'ultima versione.');
    }
  }
  avvio();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker non registrato', e));
    });
  }
})();
