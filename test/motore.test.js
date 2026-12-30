'use strict';
// Si lancia dalla cartella del progetto con: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const Motore = require('../motore.js');

const GIORNO = 86400000;
const INIZIO = Date.UTC(2026, 0, 5);
const mezzo = (x) => Math.round(x * 2) / 2;
const PASSO = { manubri: () => 2, bilanciere: (kg) => (kg < 10 ? 1 : 2.5), macchina: (kg) => (kg < 10 ? 1 : 5) };
const sempre = (minimo, massimo) => () => [minimo, massimo];
const serie = (kg, reps) => reps.map((r, j) => ({ kg: Array.isArray(kg) ? kg[j] : kg, reps: r }));

// Sedute ogni tre o quattro giorni.
function storia(sedute) {
  return sedute.map(([kg, reps], i) => ({ data: INIZIO + i * 3.5 * GIORNO, serie: serie(kg, reps) }));
}
// La richiesta di una seduta nuova, con le righe ancora da fare e precompilate come l'ultima volta.
function richiesta(passate, intervallo, passo, fatte) {
  const ultima = passate[passate.length - 1];
  const righe = ultima.serie.map((x, j) => (fatte && fatte[j] ? Object.assign({ fatta: true }, fatte[j]) : { kg: x ? x.kg : null, reps: x ? x.reps : null, fatta: false }));
  return { storia: passate, intervallo, passo, riferimento: ultima.serie, righe, ora: ultima.data + 4 * GIORNO };
}

const catalogo = require('../catalogo.json');
const VOCABOLARIO = ['Petto alto', 'Petto basso', 'Dorsali', 'Alta schiena', 'Trapezio alto', 'Lombari', 'Deltoidi anteriori', 'Deltoidi laterali', 'Deltoidi posteriori', 'Cuffia dei rotatori', 'Bicipiti', 'Tricipiti', 'Avambracci', 'Addominali', 'Obliqui', 'Quadricipiti', 'Femorali', 'Glutei', 'Adduttori', 'Polpacci', 'Tibiali'];
// I muscoli principali ammessi per il gruppo del catalogo: la mappa e' scritta a mano e questo la tiene onesta.
const PRINCIPALI = {
  Petto: ['Petto alto', 'Petto basso'],
  Schiena: ['Dorsali', 'Alta schiena', 'Trapezio alto', 'Lombari'],
  Spalle: ['Deltoidi anteriori', 'Deltoidi laterali', 'Deltoidi posteriori', 'Cuffia dei rotatori'],
  Bicipiti: ['Bicipiti'], Tricipiti: ['Tricipiti'], Quadricipiti: ['Quadricipiti'], Femorali: ['Femorali'],
  Glutei: ['Glutei', 'Adduttori'], Polpacci: ['Polpacci', 'Tibiali'],
  Core: ['Addominali', 'Obliqui', 'Lombari'], Avambracci: ['Avambracci']
};
test('la mappa dei muscoli copre il catalogo e resta nel vocabolario', () => {
  assert.equal(catalogo.esercizi.length, 195);
  catalogo.esercizi.forEach((e) => {
    if (e.gruppo === 'Cardio') { assert.equal(e.muscoli, undefined, e.nome); return; }
    const nomi = Object.keys(e.muscoli);
    assert.ok(nomi.length, e.nome);
    nomi.forEach((m) => {
      assert.ok(VOCABOLARIO.includes(m), e.nome + ' ' + m);
      assert.ok(e.muscoli[m] === 1 || e.muscoli[m] === 0.5, e.nome);
    });
    const principali = nomi.filter((m) => e.muscoli[m] === 1);
    assert.ok(principali.length, e.nome);
    // Almeno un muscolo principale deve essere del gruppo del catalogo: gli altri possono esserlo (lo squat e' anche glutei).
    if (PRINCIPALI[e.gruppo]) assert.ok(principali.some((m) => PRINCIPALI[e.gruppo].includes(m)), e.nome + ' ' + principali.join(', '));
  });
});

const DI = (nome) => catalogo.esercizi.find((e) => e.nome === nome || (e.alias || []).includes(nome)).muscoli;
test('la sovrapposizione vale 1 per lo stesso esercizio, 0 senza muscoli in comune', () => {
  const panca = DI('Barbell Bench Press'), inclinata = DI('Incline Dumbbell Press'), spinta = DI('Rope Pushdown'), gambe = DI('Leg Extension');
  assert.ok(Math.abs(Motore.sovrapposizione(panca, panca) - 1) < 1e-9);
  assert.equal(Motore.sovrapposizione(panca, null), 0);
  assert.equal(Motore.sovrapposizione(panca, gambe), 0);
  const vicina = Motore.sovrapposizione(panca, inclinata);
  const lontana = Motore.sovrapposizione(panca, spinta);
  assert.ok(vicina > lontana && lontana > 0, vicina + ' ' + lontana);
});

test('con meno di tre sedute non si pronuncia: valgono le regole', () => {
  const rng = sempre(7, 9);
  const due = storia([[28, [8, 8, 7]], [28, [9, 8, 7]]]);
  assert.equal(Motore.consiglia(richiesta(due, rng, PASSO.manubri)), null);
});

test('senza carico non si pronuncia', () => {
  const rng = sempre(6, 10);
  const trazioni = storia([[null, [8, 6, 7]], [null, [8, 7, 7]], [null, [9, 7, 7]], [null, [9, 8, 7]]]);
  assert.equal(Motore.consiglia(richiesta(trazioni, rng, PASSO.bilanciere)), null);
});

test('dentro l\'intervallo resta al carico e punta a una rep sopra il solito, senza uscire dall\'intervallo', () => {
  const rng = sempre(7, 9);
  const passate = storia([[28, [8, 8, 7]], [28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  assert.equal(c.tipo, 'resta');
  assert.equal(c.kg, 28);
  assert.equal(c.sedute, 4);
  assert.equal(c.scarto, 0);
  assert.deepEqual(c.piano, [{ kg: 28, reps: 9 }, { kg: 28, reps: 9 }, { kg: 28, reps: 8 }]);
});

test('al massimo in tutte le serie con un gradino piccolo: alza', () => {
  const rng = sempre(5, 8);
  const passate = storia([[60, [7, 6, 6]], [60, [8, 7, 6]], [60, [8, 8, 7]], [60, [8, 8, 8]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.bilanciere));
  assert.equal(c.tipo, 'su');
  assert.equal(c.kg, 62.5);
  assert.equal(c.oltre, false);
  c.reps.forEach((r) => assert.ok(r >= 5 && r <= 8));
});

test('al massimo ma il gradino dopo e\' troppo: resta e chiede di andare oltre il massimo', () => {
  const rng = sempre(9, 11);
  const passate = storia([[10, [10, 10, 9]], [10, [11, 10, 10]], [10, [11, 11, 10]], [10, [11, 11, 11]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  assert.equal(c.tipo, 'resta');
  assert.equal(c.kg, 10);
  assert.equal(c.oltre, true);
  assert.deepEqual(c.reps, [12, 12, 12]);
});

test('oltre il massimo le reps chieste non scendono sotto quelle attese', () => {
  const rng = sempre(9, 11);
  const passate = storia([[10, [11, 11, 11]], [10, [14, 13, 12]], [10, [15, 14, 13]], [10, [15, 14, 13]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  assert.equal(c.oltre, true);
  assert.ok(c.reps[0] >= 14, 'reps ' + c.reps);
});

test('dopo aver superato il massimo di parecchio il gradino grande si puo\' fare', () => {
  const rng = sempre(9, 11);
  const passate = storia([[10, [11, 11, 11]], [10, [16, 15, 14]], [10, [19, 18, 17]], [10, [20, 19, 18]], [10, [20, 19, 18]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  assert.equal(c.tipo, 'su');
  assert.equal(c.kg, 12);
  assert.equal(c.oltre, false);
});

test('con un numero fisso di reps sale senza chiedere di superarlo', () => {
  const rng = sempre(8, 8);
  const passate = storia([[110, [8, 8, 7]], [110, [8, 8, 8]], [110, [8, 8, 8]], [110, [8, 8, 8]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.macchina));
  assert.equal(c.tipo, 'su');
  assert.equal(c.kg, 115);
  assert.deepEqual(c.reps, [8, 8, 8]);
});

test('se la prima serie non arriva al minimo scende', () => {
  const rng = sempre(7, 9);
  const passate = storia([[30, [5, 4, 4]], [30, [5, 5, 3]], [30, [4, 4, 4]], [30, [5, 4, 3]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  assert.equal(c.tipo, 'giu');
  assert.ok(c.kg < 30 && c.kg >= 22);
});

test('le serie dopo la prima possono calare sotto il minimo senza far scendere il carico', () => {
  const rng = sempre(7, 9);
  const passate = storia([[30, [8, 6, 5]], [30, [8, 6, 5]], [30, [8, 7, 5]], [30, [8, 6, 5]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  assert.equal(c.tipo, 'resta');
  assert.equal(c.kg, 30);
});

test('una prima serie storta abbassa le attese per quelle che restano', () => {
  const rng = sempre(6, 12);
  const passate = storia([[50, [10, 9, 8]], [50, [10, 9, 8]], [50, [10, 9, 8]], [50, [10, 9, 8]]]);
  const prima = Motore.consiglia(richiesta(passate, rng, PASSO.bilanciere));
  const dopo = Motore.consiglia(richiesta(passate, rng, PASSO.bilanciere, [{ kg: 50, reps: 6 }]));
  assert.equal(prima.scarto, 0);
  assert.ok(dopo.scarto < -0.02);
  assert.equal(dopo.piano[0], null);
  assert.ok(dopo.piano[1].reps < prima.piano[1].reps);
  assert.ok(dopo.piano[2].reps < prima.piano[2].reps);
});

test('una prima serie molto sopra il solito alza le attese', () => {
  const rng = sempre(6, 12);
  const passate = storia([[50, [9, 8, 7]], [50, [9, 8, 7]], [50, [9, 8, 7]], [50, [9, 8, 7]]]);
  const dopo = Motore.consiglia(richiesta(passate, rng, PASSO.bilanciere, [{ kg: 50, reps: 11 }]));
  assert.ok(dopo.scarto > 0);
  assert.ok(dopo.piano[1].reps > 8);
});

test('una giornata molto storta fa scendere il carico delle serie che restano', () => {
  const rng = sempre(7, 9);
  const passate = storia([[30, [8, 7, 6]], [30, [8, 7, 6]], [30, [8, 7, 6]], [30, [8, 7, 6]], [30, [8, 7, 6]]]);
  const dopo = Motore.consiglia(richiesta(passate, rng, PASSO.manubri, [{ kg: 30, reps: 4 }, { kg: 30, reps: 3 }]));
  assert.equal(dopo.tipo, 'giu');
  assert.ok(dopo.piano[2].kg < 30);
});

test('il consiglio parte dal carico montato oggi, non da quello dell\'ultima volta', () => {
  const rng = sempre(7, 9);
  const passate = storia([[28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 8]], [28, [9, 9, 8]]]);
  const dopo = Motore.consiglia(richiesta(passate, rng, PASSO.manubri, [{ kg: 30, reps: 7 }]));
  assert.equal(dopo.tipo, 'resta');
  assert.equal(dopo.kg, 30);
});

test('a serie finite non resta niente da consigliare', () => {
  const rng = sempre(7, 9);
  const passate = storia([[28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 8]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.manubri, [{ kg: 28, reps: 9 }, { kg: 28, reps: 8 }, { kg: 28, reps: 8 }]));
  assert.equal(c.kg, null);
  assert.deepEqual(c.piano, [null, null, null]);
});

test('carichi e intervalli diversi nella stessa seduta restano gruppi separati', () => {
  const rng = (j) => (j < 2 ? [7, 9] : [10, 12]);
  const passate = storia([[[28, 28, 22], [8, 7, 11]], [[28, 28, 22], [8, 8, 11]], [[28, 28, 22], [9, 8, 11]], [[28, 28, 22], [9, 8, 11]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  assert.equal(c.kg, 28);
  assert.equal(c.reps.length, 2);
  assert.deepEqual(c.reps, [9, 8]);
  // La serie di scarico ha la sua stima: con la curva delle serie pesanti a 22 kg ne uscirebbero 17.
  assert.deepEqual(c.piano[2], { kg: 22, reps: 12 });
});

test('una serie al carico delle pesanti resta nel loro gruppo anche se lo schema le da\' un altro intervallo', () => {
  // "2x7-9 + 1x10-12" su quattro serie: la terza, a 28 kg, non va giudicata sul 10-12.
  const rng = (j) => (j < 2 ? [7, 9] : [10, 12]);
  const passate = storia([[[28, 28, 28, 22], [9, 8, 7, 11]], [[28, 28, 28, 22], [9, 8, 7, 11]], [[28, 28, 28, 22], [9, 8, 7, 11]], [[28, 28, 28, 22], [9, 8, 7, 11]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  assert.deepEqual(c.piano, [{ kg: 28, reps: 9 }, { kg: 28, reps: 9 }, { kg: 28, reps: 8 }, { kg: 22, reps: 12 }]);
});

test('la serie di avvicinamento resta com\'era e il consiglio parla delle serie pesanti', () => {
  // 55 kg prima dei 60: fare 8 reps facili a 55 non e' un motivo per alzarla.
  const rng = (j) => (j < 3 ? [5, 8] : [9, 11]);
  const una = [[55, 60, 60, 50], [8, 7, 6, 10]];
  const passate = storia([una, una, una, una]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.bilanciere));
  assert.deepEqual(c.piano[0], { kg: 55, reps: 8 });
  assert.equal(c.tipo, 'resta');
  assert.equal(c.kg, 60);
  assert.deepEqual(c.reps, [8, 7]);
  assert.deepEqual(c.piano[3], { kg: 50, reps: 11 });
  const dopo = Motore.consiglia(richiesta(passate, rng, PASSO.bilanciere, [{ kg: 55, reps: 3 }]));
  assert.equal(dopo.scarto, 0, 'la serie di avvicinamento non dice come va la giornata');
  assert.deepEqual(dopo.reps, [8, 7]);
});

test('a gruppo cominciato il carico non si alza', () => {
  const rng = sempre(5, 8);
  const passate = storia([[60, [7, 6, 6]], [60, [7, 7, 6]], [60, [8, 7, 6]], [60, [8, 7, 7]]]);
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.bilanciere, [{ kg: 60, reps: 12 }]));
  assert.equal(c.tipo, 'resta');
  assert.equal(c.kg, 60);
  assert.equal(c.reps[0], 8);
});

test('una serie saltata in una seduta passata lascia il posto vuoto', () => {
  const rng = sempre(7, 9);
  const passate = storia([[28, [9, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]]]);
  passate[2].serie[0] = null;
  passate[3].serie[2] = null;
  const c = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  assert.equal(c.kg, 28);
  assert.deepEqual(c.reps, [9, 9, 8]);
});

test('una giornata storta nelle serie pesanti vale anche per la serie di scarico', () => {
  const rng = (j) => (j < 2 ? [7, 9] : [10, 12]);
  const passate = storia([[[28, 28, 22], [9, 8, 12]], [[28, 28, 22], [9, 8, 12]], [[28, 28, 22], [9, 8, 12]], [[28, 28, 22], [9, 8, 12]]]);
  const normale = Motore.consiglia(richiesta(passate, rng, PASSO.manubri, [{ kg: 28, reps: 9 }, { kg: 28, reps: 8 }]));
  const storta = Motore.consiglia(richiesta(passate, rng, PASSO.manubri, [{ kg: 28, reps: 5 }, { kg: 28, reps: 4 }]));
  assert.equal(normale.kg, 22);
  assert.ok(storta.scarto < -0.015);
  assert.ok(storta.piano[2].kg < 22 || storta.piano[2].reps < normale.piano[2].reps);
});

test('un errore di battitura nello storico non sposta il consiglio', () => {
  const rng = sempre(7, 9);
  const pulita = [[28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]]];
  const sporca = pulita.map((s, i) => (i === 3 ? [[280, 28, 28], s[1]] : s));
  const a = Motore.consiglia(richiesta(storia(pulita), rng, PASSO.manubri));
  const b = Motore.consiglia(richiesta(storia(sporca), rng, PASSO.manubri));
  assert.deepEqual(b.piano, a.piano);
});

test('le sedute contano in ordine di data, comunque arrivino', () => {
  const rng = sempre(7, 9);
  const passate = storia([[26, [9, 9, 9]], [28, [8, 7, 6]], [28, [8, 8, 7]], [28, [9, 8, 7]]]);
  const r = richiesta(passate, rng, PASSO.manubri);
  const dritta = Motore.consiglia(r);
  const rovescia = Motore.consiglia(Object.assign({}, r, { storia: passate.slice().reverse() }));
  assert.deepEqual(rovescia, dritta);
});

// Una scheda con un solo esercizio, per la verifica.
function schedaUnica(passate, intervallo, muscoli) {
  return passate.map((s) => ({ data: s.data, esercizi: [{ chiave: 'a', muscoli: muscoli || null, serie: s.serie, intervallo }] }));
}
// Un esercizio gia' fatto oggi, con la sua storia, da mettere prima di quello che si consiglia.
function fattoPrima(muscoli, passate, intervallo, fatte) {
  const ultima = passate[passate.length - 1];
  return {
    muscoli, storia: passate, intervallo, riferimento: ultima.serie,
    righe: ultima.serie.map((x, j) => (fatte && fatte[j] ? Object.assign({ fatta: true }, fatte[j]) : { kg: x.kg, reps: x.reps, fatta: false }))
  };
}

// ---------- Un atleta finto ----------
// La forza cresce piano, ogni giorno e' un po' diverso, ogni serie costa fatica. Si ferma al massimo
// dell'intervallo, come fa chi segue la doppia progressione, a meno che il consiglio chieda di superarlo.
function casuale(seme) {
  let a = seme >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(r) {
  return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}
// La regola dell'app (suggerimento in app.js): il carico per la seduta dopo.
function regola(ultima, [minimo, massimo], passo) {
  const kg = ultima[0].kg;
  if (ultima.every((x) => x.reps >= massimo)) return mezzo(kg + passo(kg));
  if (ultima.every((x) => x.reps < minimo)) return mezzo(kg - passo(kg));
  return kg;
}
function allena({ seme, kg, massimale, intervallo, passo, conStima, sedute = 60, nSerie = 3 }) {
  const r = casuale(seme);
  const rng = () => intervallo;
  const passate = [];
  let forza = Math.log(massimale);
  let ultima = Array.from({ length: nSerie }, () => ({ kg, reps: intervallo[0] }));
  for (let s = 0; s < sedute; s++) {
    forza += 0.003 + gauss(r) * 0.004;
    const giornata = gauss(r) * 0.03;
    const righe = ultima.map((x) => ({ kg: x.kg, reps: x.reps, fatta: false }));
    const ora = INIZIO + s * 3.5 * GIORNO;
    const carico = regola(ultima, intervallo, passo);
    for (let j = 0; j < nSerie; j++) {
      const c = conStima ? Motore.consiglia({ storia: passate, intervallo: rng, passo, riferimento: ultima, righe, ora }) : null;
      const peso = c ? c.piano[j].kg : carico;
      const aCedimento = 30 * (Math.exp(forza + giornata - 0.035 * j + gauss(r) * 0.02) / peso - 1);
      const tetto = c && c.oltre ? Infinity : intervallo[1];
      righe[j] = { kg: peso, reps: Math.max(0, Math.min(tetto, Math.floor(aCedimento - (r() < 0.5 ? 1 : 2)))), fatta: true };
    }
    ultima = righe.map((x) => ({ kg: x.kg, reps: x.reps }));
    passate.push({ data: ora, serie: ultima });
  }
  return passate;
}
// Quante volte il carico della prima serie cambia verso (su e poi giu', o il contrario).
function altalene(passate) {
  let verso = 0, n = 0;
  for (let i = 1; i < passate.length; i++) {
    const d = Math.sign(passate[i].serie[0].kg - passate[i - 1].serie[0].kg);
    if (d && verso && d !== verso) n++;
    if (d) verso = d;
  }
  return n;
}
const ATLETI = [
  { nome: 'manubri 28 kg, 7-9', kg: 28, massimale: 38, intervallo: [7, 9], passo: PASSO.manubri },
  { nome: 'bilanciere 60 kg, 5-8', kg: 60, massimale: 76, intervallo: [5, 8], passo: PASSO.bilanciere },
  { nome: 'macchina 40 kg, 8-12', kg: 40, massimale: 56, intervallo: [8, 12], passo: PASSO.macchina },
  { nome: 'manubri 10 kg, 9-11', kg: 10, massimale: 14.5, intervallo: [9, 11], passo: PASSO.manubri },
  { nome: 'macchina 110 kg, 8 fisse', kg: 110, massimale: 150, intervallo: [8, 8], passo: PASSO.macchina }
];
const SEMI = Array.from({ length: 20 }, (_, i) => i + 1);
const media = (v) => v.reduce((a, b) => a + b, 0) / v.length;

for (const atleta of ATLETI) {
  test('atleta finto, ' + atleta.nome + ': il carico sale con la forza senza fare l\'altalena', () => {
    const corse = (conStima) => SEMI.map((seme) => allena(Object.assign({ seme, conStima }, atleta)));
    const stima = corse(true), regole = corse(false);
    const finale = (v) => media(v.map((p) => p[p.length - 1].serie[0].kg));
    const sopraMinimo = (v) => media(v.map((p) => media(p.flatMap((x) => x.serie.map((y) => (y.reps >= atleta.intervallo[0] ? 1 : 0))))));
    // In sessanta sedute la forza cresce del 18% circa: il carico deve seguirla, senza restare inchiodato.
    assert.ok(finale(stima) >= atleta.kg * 1.05, 'carico finale ' + finale(stima));
    assert.ok(media(stima.map(altalene)) <= Math.max(3, media(regole.map(altalene)) / 2), 'altalene ' + media(stima.map(altalene)));
    assert.ok(sopraMinimo(stima) >= sopraMinimo(regole) - 0.03, 'serie sopra il minimo ' + sopraMinimo(stima) + ' contro ' + sopraMinimo(regole));
  });
}

test('atleta finto: la stima prevede le reps almeno bene quanto "come l\'ultima volta"', () => {
  const errori = ATLETI.flatMap((atleta) => SEMI.flatMap((seme) =>
    Motore.verifica(schedaUnica(allena(Object.assign({ seme, conStima: true }, atleta)), () => atleta.intervallo))));
  const stima = media(errori.map((e) => e.stima));
  const sola = media(errori.map((e) => e.sola));
  const ultima = media(errori.map((e) => e.ultimaVolta));
  assert.ok(errori.length > 5000);
  assert.ok(stima <= ultima, 'stima ' + stima + ', ultima volta ' + ultima);
  assert.ok(Math.abs(stima - sola) < 1e-9, 'senza altri esercizi le due stime coincidono');
});

test('la verifica salta un esercizio che l\'ultima volta non aveva pesi, e misura gli altri', () => {
  const rng = sempre(7, 9);
  const passate = storia([[28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]], [28, [8, 8, 7]]]);
  const sedute = schedaUnica(passate, rng);
  const senzaPeso = { chiave: 'tibiale', muscoli: { Tibiali: 1 }, serie: serie(null, [15, 15]), intervallo: rng };
  sedute.forEach((sed) => sed.esercizi.push(senzaPeso));
  assert.deepEqual(Motore.verifica(sedute), Motore.verifica(schedaUnica(passate, rng)));
});

test('la verifica non misura niente finche\' la stima non e\' attiva', () => {
  const rng = sempre(7, 9);
  assert.deepEqual(Motore.verifica([]), []);
  assert.deepEqual(Motore.verifica(schedaUnica(storia([[28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]]]), rng)), []);
  const quattro = Motore.verifica(schedaUnica(storia([[28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]], [28, [8, 8, 7]]]), rng));
  assert.equal(quattro.length, 3);
  quattro.forEach((e) => assert.ok(e.stima < 1.5 && e.ultimaVolta <= 1));
});

test('senza muscoli gli esercizi fatti prima non contano', () => {
  const rng = sempre(7, 9);
  const passate = storia([[28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]]]);
  const base = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  const r = richiesta(passate, rng, PASSO.manubri);
  r.prima = [{ muscoli: null, righe: [{ kg: 40, reps: 4, fatta: true }, { kg: 40, reps: 4, fatta: true }, { kg: 40, reps: 4, fatta: true }] }];
  assert.deepEqual(Motore.consiglia(r).piano, base.piano);
});

test('una seduta sempre uguale non sposta il consiglio', () => {
  const rng = sempre(7, 9);
  const croci = { 'Petto basso': 1, 'Petto alto': 0.5, 'Deltoidi anteriori': 0.5 };
  const passate = storia([[28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]]]);
  const base = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  const prima = fattoPrima(croci, storia([[15, [10, 10]], [15, [10, 10]], [15, [10, 10]], [15, [10, 10]]]), sempre(8, 12));
  const r = richiesta(passate, rng, PASSO.manubri);
  r.muscoli = DI('Barbell Bench Press');
  r.prima = [prima];
  r.storia.forEach((s) => { s.prima = [{ muscoli: croci, serie: 2 }]; });
  const c = Motore.consiglia(r);
  assert.deepEqual(c.piano, base.piano);
  assert.equal(c.scarto, 0);
});

test('un esercizio con gli stessi muscoli andato male abbassa il consiglio, uno lontano no', () => {
  const rng = sempre(7, 9);
  const passate = storia([[28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]], [28, [9, 9, 8]]]);
  const base = Motore.consiglia(richiesta(passate, rng, PASSO.manubri));
  const storiaCroci = storia([[15, [10, 10]], [15, [10, 10]], [15, [11, 10]], [15, [11, 10]]]);
  const chiedi = (muscoli, prima) => {
    const r = richiesta(passate, rng, PASSO.manubri);
    r.muscoli = DI('Incline Dumbbell Press');
    r.prima = [fattoPrima(muscoli, storiaCroci, sempre(8, 12), [{ kg: 15, reps: 5 }, { kg: 15, reps: 4 }])];
    return Motore.consiglia(r);
  };
  const vicino = chiedi(DI('Pec Deck Fly'));
  const lontano = chiedi(DI('Leg Extension'));
  assert.ok(vicino.scarto < -0.015, 'scarto ' + vicino.scarto);
  assert.ok(vicino.reps[0] < base.reps[0] || vicino.kg < base.kg, JSON.stringify(vicino.piano));
  assert.ok(lontano.reps[0] >= vicino.reps[0], 'lontano ' + lontano.reps + ' vicino ' + vicino.reps);
  assert.ok(Math.abs(lontano.scarto) < Math.abs(vicino.scarto));
});

test('saltare un esercizio che usa gli stessi muscoli alza le reps attese', () => {
  const rng = sempre(7, 9);
  const croci = DI('Pec Deck Fly');
  const passate = storia([[28, [8, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]], [28, [9, 8, 7]]]);
  passate.forEach((s) => { s.prima = [{ muscoli: croci, serie: 2 }]; });
  const r = richiesta(passate, rng, PASSO.manubri);
  r.muscoli = DI('Incline Dumbbell Press');
  r.prima = [fattoPrima(croci, storia([[15, [10, 10]], [15, [10, 10]], [15, [10, 10]], [15, [10, 10]]]), sempre(8, 12))];
  r.prima[0].righe.forEach((x) => { x.fatta = false; });
  const salta = Motore.consiglia(r);
  r.prima[0].righe.forEach((x) => { x.fatta = true; });
  const fa = Motore.consiglia(Object.assign({}, r, { righe: r.righe.map((x) => Object.assign({}, x, { fatta: x === r.righe[0] ? false : x.fatta })) }));
  // La prima serie della panca non e' fatta: si confronta "le croci sono da fare" con "le croci sono fatte".
  const previste = Motore.consiglia(r);
  assert.ok(salta.reps[0] >= previste.reps[0], salta.reps + ' contro ' + previste.reps);
});

test('28 per 5 e 22 per 11 sono vicini, e il consiglio della serie leggera non sale a 17', () => {
  const diff = Math.abs(Motore.normalizza(28, 5, 28) - Motore.normalizza(22, 11, 28));
  assert.ok(diff < 0.12, 'scarto ' + diff);
  const intervallo = (j) => (j < 3 ? [7, 9] : [10, 12]);
  const passate = storia(Array.from({ length: 6 }, () => [[28, 28, 28, 22], [9, 8, 8, 11]])).map((s) => Object.assign(s, { solito: 28 }));
  const c = Motore.consiglia(Object.assign(richiesta(passate, intervallo, PASSO.manubri), { solito: 28 }));
  assert.equal(c.piano[3].kg, 22);
  assert.ok(c.piano[3].reps >= 10 && c.piano[3].reps <= 13, 'reps ' + c.piano[3].reps);
  assert.equal(c.piano[0].kg, 28);
});

test('sedute buone a 110 kg alzano il consiglio dei 60 della stessa percentuale', () => {
  const mezzo = (x) => Math.round(x * 2) / 2;
  const passo = (kg) => mezzo(kg * 0.05);
  const mk = (kg, reps, solito, n, shift) => Array.from({ length: n }, (_, i) => ({
    data: INIZIO + ((shift || 0) + i * 4) * GIORNO,
    serie: serie(kg, reps),
    solito
  }));
  const tutte = mk([110, 110, 110], [8, 8, 8], 110, 3)
    .concat(mk([60, 60], [8, 8], 60, 4, 1))
    .concat(mk([110, 110, 110], [12, 12, 12], 110, 5, 20))
    .sort((a, b) => a.data - b.data);
  const rng = sempre(8, 10);
  const chiedi = (rif, solito, storia, ora) => Motore.consiglia({
    storia, intervallo: rng, passo, riferimento: rif, solito, ora,
    righe: rif.map((x) => ({ kg: x.kg, reps: x.reps, fatta: false }))
  });
  const fine = tutte[tutte.length - 1].data;
  const ora = fine + 4 * GIORNO;
  const alto = chiedi([{ kg: 110, reps: 12 }, { kg: 110, reps: 12 }, { kg: 110, reps: 12 }], 110, tutte, ora);
  const basso = chiedi([{ kg: 60, reps: 8 }, { kg: 60, reps: 8 }], 60, tutte, ora);
  assert.ok(Math.abs(alto.kg / 110 - basso.kg / 60) < 0.02, alto.kg + ' e ' + basso.kg);
  assert.ok(basso.kg < 80, 'i 60 non diventano ' + basso.kg);
  assert.ok(alto.kg > 110 && basso.kg > 60);
  const dopo = tutte.concat([{ data: ora, serie: serie(60, [4, 4]), solito: 60 }]);
  const fermo = chiedi([{ kg: 110, reps: 12 }, { kg: 110, reps: 12 }, { kg: 110, reps: 12 }], 110, dopo, ora + 4 * GIORNO);
  assert.equal(fermo.kg, alto.kg);
  assert.ok(fermo.scarto > -0.015);
});

test('una seduta col nome inglese trova ancora l\'esercizio', () => {
  const panca = catalogo.esercizi.find((e) => e.nome === 'Panca inclinata con manubri');
  const pressa = catalogo.esercizi.find((e) => e.nome === 'Pressa');
  assert.ok(panca && pressa);
  assert.equal(panca.alias[0], 'Incline Dumbbell Press');
  assert.equal(pressa.alias[0], 'Leg Press');
  const stesso = (x, ex) => x.nome === ex.nome || (ex.alias || []).includes(x.nome);
  assert.equal(stesso({ nome: 'Incline Dumbbell Press' }, panca), true);
  assert.equal(stesso({ nome: 'Leg Press' }, pressa), true);
  const schede = require('../schede.json');
  schede.schede.forEach((sc) => sc.esercizi.forEach((ex) => {
    const c = catalogo.esercizi.find((e) => e.nome === ex.nome);
    assert.ok(c, sc.id + ' ' + ex.nome);
    assert.equal(ex.alias[0], c.alias[0]);
  }));
});
