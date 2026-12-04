import Foundation
import Testing
@testable import Motore

private func stato(dopo storia: [SedutaEsercizio]) -> StatoForza {
    var s = StatoForza()
    for seduta in storia { s.osserva(seduta: seduta) }
    return s
}

@Test func ritrovaLaForzaDiUnAtletaCostante() throws {
    // 80 kg per 6, 5, 4 con 1,5 reps in riserva: per Epley un massimale intorno a 100 kg.
    let s = stato(dopo: sedute(8, kg: 80, reps: [6, 5, 4]))
    let massimale = try #require(s.massimaleStimato)
    #expect(abs(massimale - 100) < 3)

    let prima = try #require(s.previsione(kg: 80, posizione: 0))
    let terza = try #require(s.previsione(kg: 80, posizione: 2))
    #expect(abs(prima.reps - 6) < 0.6)
    #expect(abs(terza.reps - 4) < 0.6)
    #expect(prima.basso < prima.reps && prima.reps < prima.alto)
}

@Test func piuCaricoMenoRipetizioni() throws {
    let s = stato(dopo: sedute(6, kg: 80, reps: [8, 7, 6]))
    let leggero = try #require(s.previsione(kg: 75, posizione: 0))
    let pesante = try #require(s.previsione(kg: 85, posizione: 0))
    #expect(leggero.reps > pesante.reps + 2)
    let facile = try #require(s.probabilita(almeno: 6, kg: 80, posizione: 0))
    let difficile = try #require(s.probabilita(almeno: 11, kg: 80, posizione: 0))
    #expect(facile > 0.8)
    #expect(difficile < 0.2)
}

@Test func dopoUnaPausaLungaLaStimaEPiuIncerta() throws {
    let storia = sedute(6, kg: 80, reps: [8, 7, 6])
    var breve = stato(dopo: storia)
    var lunga = breve
    breve.apriSeduta(giorno(18))
    lunga.apriSeduta(giorno(140))
    let a = try #require(breve.previsione(kg: 80, posizione: 0))
    let b = try #require(lunga.previsione(kg: 80, posizione: 0))
    #expect(b.alto - b.basso > (a.alto - a.basso) * 1.3)

    // Con più incertezza, la prima serie al rientro pesa di più sulla stima.
    breve.osserva(kg: 80, reps: 5, rir: nil, posizione: 0)
    lunga.osserva(kg: 80, reps: 5, rir: nil, posizione: 0)
    #expect(try #require(lunga.massimaleStimato) < (try #require(breve.massimaleStimato)))
}

@Test func unaSerieDiRiscaldamentoNonAbbassaLaStima() throws {
    var s = stato(dopo: sedute(6, kg: 80, reps: [8, 7, 6]))
    let prima = try #require(s.massimaleStimato)
    s.apriSeduta(giorno(18))
    s.osserva(kg: 40, reps: 8, rir: nil, posizione: 0)
    #expect(abs(try #require(s.massimaleStimato) - prima) / prima < 0.02)
}

@Test func unaPrimaSerieStortaAbbassaLeAtteseDelGiorno() throws {
    var s = stato(dopo: sedute(6, kg: 80, reps: [8, 7, 6]))
    s.apriSeduta(giorno(18))
    let attesa = try #require(s.previsione(kg: 80, posizione: 1))
    s.osserva(kg: 80, reps: 6, rir: nil, posizione: 0)
    let corretta = try #require(s.previsione(kg: 80, posizione: 1))
    #expect(corretta.reps < attesa.reps - 0.5)
    #expect(s.scartoDiOggi < 0)

    // La giornata storta non si porta dietro: alla seduta dopo lo scarto riparte da zero.
    s.apriSeduta(giorno(21))
    #expect(s.scartoDiOggi == 0)
    let dopo = try #require(s.previsione(kg: 80, posizione: 1))
    #expect(dopo.reps > corretta.reps)
}

@Test func ilRirDichiaratoSpostaLaStima() throws {
    var conMargine = stato(dopo: sedute(4, kg: 80, reps: [8, 7, 6]))
    var alLimite = conMargine
    conMargine.apriSeduta(giorno(12))
    alLimite.apriSeduta(giorno(12))
    conMargine.osserva(kg: 80, reps: 8, rir: 4, posizione: 0)
    alLimite.osserva(kg: 80, reps: 8, rir: 0, posizione: 0)
    #expect(try #require(conMargine.massimaleStimato) > (try #require(alLimite.massimaleStimato)) * 1.03)
}

@Test func unaSerieFermataAlMassimoValeSoloComeMinimo() throws {
    let base = stato(dopo: sedute(6, kg: 80, reps: [8, 7, 6]))
    let prima = try #require(base.massimaleStimato)

    var sotto = base
    sotto.apriSeduta(giorno(18))
    sotto.osserva(kg: 80, reps: 7, rir: nil, posizione: 0, limiteInferiore: true)
    #expect(try #require(sotto.massimaleStimato) == prima)

    var sopra = base
    sopra.apriSeduta(giorno(18))
    sopra.osserva(kg: 80, reps: 10, rir: nil, posizione: 0, limiteInferiore: true)
    #expect(try #require(sopra.massimaleStimato) > prima)
}

@Test func ignoraLeSerieSenzaCaricoOSenzaRipetizioni() {
    var s = StatoForza()
    s.apriSeduta(giorno(0))
    s.osserva(kg: nil, reps: 8, rir: nil, posizione: 0)
    s.osserva(kg: 60, reps: nil, rir: nil, posizione: 1)
    s.osserva(kg: 0, reps: 8, rir: nil, posizione: 2)
    #expect(s.serieOsservate == 0)
    #expect(s.massimaleStimato == nil)
    #expect(s.previsione(kg: 60, posizione: 0) == nil)
}
