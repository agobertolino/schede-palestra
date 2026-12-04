import Foundation
import Testing
@testable import Motore

@Test func nonGuardaNelFuturo() {
    // Cambiare l'ultima seduta non deve cambiare le previsioni fatte prima.
    var atleta = Atleta(seme: 7)
    var storia = atleta.storia(sedute: 12)
    let prima = Verifica.confronti(storia: storia)
    let ultime = storia[11].serie.count
    storia[11].serie = storia[11].serie.map { Serie(n: $0.n, kg: $0.kg, reps: 1) }
    let dopo = Verifica.confronti(storia: storia)
    #expect(prima.dropLast(ultime).map(\.modello) == dopo.dropLast(ultime).map(\.modello))
    #expect(prima.first?.sedutePrima == 1)
}

@Test func troppoPocoStoricoNessunRiepilogo() {
    #expect(Verifica.riepilogo(Verifica.confronti(storia: sedute(3, kg: 60, reps: [10, 9, 8]))) == nil)
}

/// Su atleti finti il modello deve battere "come l'ultima volta". Dice che il codice fa quello che deve,
/// non che funzioni sulle persone vere: quello si misura solo sullo storico reale.
@Test(arguments: [1, 2, 3, 4, 5] as [UInt64])
func suUnAtletaFintoPrevedeMeglioDellUltimaVolta(seme: UInt64) throws {
    var atleta = Atleta(seme: seme)
    let r = try #require(Verifica.riepilogo(Verifica.confronti(storia: atleta.storia(sedute: 60))))
    #expect(r.serie > 150)
    #expect(r.modello < r.ultimaVolta)
    #expect(r.modello < r.ultimaVoltaCorretta)
    #expect(r.inSeduta < r.modello)
    // L'intervallo dichiarato è all'80%: non deve essere più stretto di così.
    #expect(r.copertura >= 0.8)
}

/// Chi si ferma sempre lontano dal cedimento viene stimato più debole di quanto è, ma le sue ripetizioni
/// si prevedono lo stesso: l'errore sul RIR presunto si compensa tra stima e previsione.
@Test func ilRirPresuntoSbagliatoNonRovinaLaPrevisione() throws {
    var atleta = Atleta(seme: 11)
    atleta.riserva = 3...4
    let r = try #require(Verifica.riepilogo(Verifica.confronti(storia: atleta.storia(sedute: 60))))
    #expect(r.modello < r.ultimaVolta)
    #expect(r.copertura >= 0.8)
}
