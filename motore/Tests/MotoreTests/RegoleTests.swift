import Foundation
import Testing
@testable import Motore

@Test func schemaLeggeGliIntervalli() {
    #expect(SchemaReps("8-12")?.intervallo(serie: 3) == Intervallo(minimo: 8, massimo: 12))
    #expect(SchemaReps("12 per lato")?.intervallo(serie: 0) == Intervallo(minimo: 12, massimo: 12))

    let misto = SchemaReps("2x7-9 + 1x10-12")
    #expect(misto?.intervallo(serie: 1) == Intervallo(minimo: 7, massimo: 9))
    #expect(misto?.intervallo(serie: 2) == Intervallo(minimo: 10, massimo: 12))
    #expect(misto?.intervallo(serie: 5) == Intervallo(minimo: 10, massimo: 12))

    #expect(SchemaReps("2-3x5-8 + 1x9-11")?.intervallo(serie: 1) == Intervallo(minimo: 5, massimo: 8))
}

@Test func schemaRifiutaTenuteATempoETestoVuoto() {
    #expect(SchemaReps("30\"") == nil)
    #expect(SchemaReps("  ") == nil)
    #expect(SchemaReps("a sensazione") == nil)
}

/// I casi in Casi/regole.json sono prodotti eseguendo `suggerimento` di app.js: le due versioni devono coincidere.
@Test func doppiaProgressioneUgualeAllaWebApp() throws {
    struct Caso: Decodable {
        struct Riga: Decodable { var kg: Double?; var reps: Double }
        struct Atteso: Decodable { var direzione: String; var testo: String; var serie: [Riga] }
        var reps: String
        var numeroSerie: Int
        var attrezzo: String?
        var precedente: [Serie]
        var atteso: Atteso?
    }
    let url = try #require(Bundle.module.url(forResource: "regole", withExtension: "json", subdirectory: "Casi"))
    let casi = try JSONDecoder().decode([Caso].self, from: Data(contentsOf: url))
    #expect(casi.count >= 50)

    for (i, caso) in casi.enumerated() {
        let ottenuto = SchemaReps(caso.reps).flatMap {
            Regole.doppiaProgressione(precedente: caso.precedente, schema: $0, numeroSerie: caso.numeroSerie, attrezzo: caso.attrezzo)
        }
        guard let atteso = caso.atteso else {
            #expect(ottenuto == nil, "caso \(i)")
            continue
        }
        let consiglio = try #require(ottenuto, "caso \(i)")
        #expect(consiglio.origine == .regole)
        #expect(consiglio.direzione.rawValue == atteso.direzione, "caso \(i)")
        #expect(consiglio.testo == atteso.testo, "caso \(i)")
        #expect(consiglio.serie.map(\.kg) == atteso.serie.map(\.kg), "caso \(i)")
        #expect(consiglio.serie.map { Double($0.reps) } == atteso.serie.map(\.reps), "caso \(i)")
    }
}
