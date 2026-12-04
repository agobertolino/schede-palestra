import Foundation
import Testing
@testable import Motore

private let motore = Motore()

private func richiesta(
    _ storia: [SedutaEsercizio], reps: String = "8-10", serie: Int = 3, attrezzo: String? = "Bilanciere",
    semi: [Serie] = [], oggi: Date = giorno(40), fatte: [Serie] = []
) -> Richiesta {
    Richiesta(reps: reps, numeroSerie: serie, attrezzo: attrezzo, scheda: "a", storia: storia, semi: semi, oggi: oggi, fatteOggi: fatte)
}

@Test func senzaStoricoNessunConsiglio() {
    #expect(motore.consiglia(richiesta([])) == nil)
    #expect(motore.consiglia(richiesta(sedute(6, kg: 60, reps: [40, 40]), reps: "30\"")) == nil)
}

@Test func conPocoStoricoValgonoLeRegole() throws {
    let dueSedute = try #require(motore.consiglia(richiesta(sedute(2, kg: 60, reps: [10, 10, 10]))))
    #expect(dueSedute.origine == .regole)
    #expect(dueSedute.direzione == .su)
    #expect(dueSedute.serie.map(\.kg) == [62.5, 62.5, 62.5])

    let soloScheda = try #require(motore.consiglia(richiesta([], serie: 2, semi: [Serie(n: 1, kg: 60, reps: 9), Serie(n: 2, kg: 60, reps: 8)])))
    #expect(soloScheda.origine == .regole)
    #expect(soloScheda.serie.map(\.reps) == [10, 9])
}

@Test func aCorpoLiberoValgonoSempreLeRegole() throws {
    let trazioni = (0..<6).map { t in
        SedutaEsercizio(data: giorno(Double(t) * 3), scheda: "a", serie: [Serie(n: 1, reps: 8), Serie(n: 2, reps: 7)])
    }
    let c = try #require(motore.consiglia(richiesta(trazioni, reps: "6-10", serie: 2)))
    #expect(c.origine == .regole)
    #expect(c.serie.map(\.kg) == [nil, nil])
}

@Test func dentroLIntervalloRestaAlCarico() throws {
    let c = try #require(motore.consiglia(richiesta(sedute(6, kg: 60, reps: [10, 9, 8]))))
    #expect(c.origine == .modello)
    #expect(c.direzione == .resta)
    #expect(c.serie.map(\.kg) == [60, 60, 60])
    #expect(c.serie.map(\.reps) == [10, 9, 8])
    #expect(c.testo == "Resta a 60 kg e punta a 10, 9, 8 reps")
    let attese = try #require(c.serie[0].previste)
    #expect(attese.contains(10) && attese.lowerBound < 10 && attese.upperBound > 10)
}

@Test func sopraLIntervalloAlzaDiUnGradino() throws {
    let c = try #require(motore.consiglia(richiesta(sedute(6, kg: 60, reps: [14, 13, 12]))))
    #expect(c.direzione == .su)
    #expect(c.serie.map(\.kg) == [62.5, 62.5, 62.5])
    #expect(c.serie.allSatisfy { (8...10).contains($0.reps) })

    let manubri = try #require(motore.consiglia(richiesta(sedute(6, kg: 20, reps: [14, 13, 12]), attrezzo: "Manubri")))
    #expect(manubri.serie.map(\.kg) == [22, 22, 22])
}

@Test func sottoLIntervalloScende() throws {
    let c = try #require(motore.consiglia(richiesta(sedute(6, kg: 60, reps: [6, 5, 4]))))
    #expect(c.direzione == .giu)
    #expect(c.serie.allSatisfy { ($0.kg ?? 0) < 60 })
    #expect(c.testo.hasPrefix("Scendi a"))
}

/// Chi si ferma al massimo dell'intervallo in tutte le serie ha ancora margine: come nella doppia progressione, si sale.
@Test func tutteLeSerieAlMassimoFannoSalire() throws {
    let c = try #require(motore.consiglia(richiesta(sedute(6, kg: 60, reps: [10, 10, 10]))))
    #expect(c.origine == .modello)
    #expect(c.direzione == .su)
    #expect(c.serie.map(\.kg) == [62.5, 62.5, 62.5])
}

@Test func dopoUnaPrimaSerieStortaCorreggeLeAltre() throws {
    let storia = sedute(6, kg: 60, reps: [10, 9, 8])
    let piano = try #require(motore.consiglia(richiesta(storia)))
    let corretto = try #require(motore.consiglia(richiesta(storia, fatte: [Serie(n: 1, kg: 60, reps: 6)])))

    #expect(corretto.serie.map(\.n) == [2, 3])
    #expect(corretto.testo.hasPrefix("Oggi sei sotto il tuo solito. "))
    let previsto = piano.serie[1]
    let nuovo = corretto.serie[0]
    #expect((nuovo.kg ?? 0) < (previsto.kg ?? 0) || nuovo.reps < previsto.reps)
    #expect(try #require(nuovo.previste).upperBound <= (try #require(previsto.previste)).upperBound)

    // Finite le serie previste, o fatta una in più, non resta niente da consigliare.
    #expect(motore.consiglia(richiesta(storia, fatte: sedute(1, kg: 60, reps: [10, 9, 8])[0].serie)) == nil)
    #expect(motore.consiglia(richiesta(storia, fatte: sedute(1, kg: 60, reps: [10, 9, 8, 7])[0].serie)) == nil)
}

@Test func tieneSeparataLaSerieDiScarico() throws {
    let storia = (0..<6).map { t in
        SedutaEsercizio(data: giorno(Double(t) * 3), scheda: "a", serie: [
            Serie(n: 1, kg: 30, reps: 9), Serie(n: 2, kg: 30, reps: 8), Serie(n: 3, kg: 24, reps: 11),
        ])
    }
    let c = try #require(motore.consiglia(richiesta(storia, reps: "2x7-9 + 1x10-12", attrezzo: "Manubri")))
    #expect(c.serie.map(\.kg) == [30, 30, 24])
    #expect((7...9).contains(c.serie[0].reps))
    #expect((10...12).contains(c.serie[2].reps))
}

@Test func iCarichiDiPartenzaVengonoDallaStessaScheda() throws {
    var storia = sedute(6, kg: 60, reps: [10, 9, 8])
    storia.append(SedutaEsercizio(data: giorno(30), scheda: "altra", serie: [Serie(n: 1, kg: 40, reps: 15)]))
    let c = try #require(motore.consiglia(richiesta(storia)))
    #expect(c.serie.map(\.kg) == [60, 60, 60])
}
