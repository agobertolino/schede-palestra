import Foundation
import Testing
@testable import Motore

private let mese = """
{
  "sedute": [
    {
      "id": "m4k2x9ab1",
      "data": "2026-12-01T17:32:10.000Z",
      "aggiornata": "2026-12-01T18:41:55Z",
      "scheda": "upper",
      "nomeScheda": "Upper",
      "esercizi": [
        { "nome": "Panca inclinata con manubri", "serie": [ { "n": 1, "kg": 32.5, "reps": 8, "rir": 2 }, { "n": 2, "kg": 32.5, "reps": null } ] },
        { "nome": "Pull-ups", "serie": [ { "n": 1, "kg": null, "reps": 8 } ] }
      ]
    }
  ],
  "eliminate": []
}
"""

private let schede = """
{
  "schede": [
    {
      "id": "upper", "nome": "Upper", "nota": "",
      "esercizi": [
        { "nome": "Incline Dumbbell Press", "serie": 3, "reps": "2x7-9 + 1x10-12", "nota": "",
          "ultimo": [30, 30, 24], "ultimoReps": [9, 8, 11], "alias": ["Panca inclinata con manubri"] },
        { "nome": "Cable Rear Delt Fly", "serie": "2", "reps": 12 }
      ]
    }
  ]
}
"""

@Test func leggeIFileDelRepositoryDati() throws {
    let file = try Formato.decodificatore().decode(FileSedute.self, from: Data(mese.utf8))
    let seduta = try #require(file.sedute.first)
    #expect(seduta.data == Formato.data("2026-12-01T17:32:10Z"))
    #expect(seduta.aggiornata != nil)
    #expect(seduta.esercizi[0].serie[0] == Serie(n: 1, kg: 32.5, reps: 8, rir: 2))
    #expect(seduta.esercizi[0].serie[1].reps == nil)
    #expect(seduta.esercizi[1].serie[0].rir == nil)

    let scheda = try #require(Formato.decodificatore().decode(FileSchede.self, from: Data(schede.utf8)).schede.first)
    #expect(scheda.esercizi[0].semi.map(\.kg) == [30, 30, 24])
    #expect(scheda.esercizi[0].semi.map(\.reps) == [9, 8, 11])
    #expect(scheda.esercizi[1].serie == 2)
    #expect(scheda.esercizi[1].reps == "12")
    #expect(scheda.esercizi[1].semi.isEmpty)
}

@Test func unDataSbagliataBloccaLaLettura() {
    let rotto = mese.replacingOccurrences(of: "2026-12-01T17:32:10.000Z", with: "ieri")
    #expect(throws: DecodingError.self) {
        try Formato.decodificatore().decode(FileSedute.self, from: Data(rotto.utf8))
    }
}

@Test func riconosceLoStessoEsercizioConIlNomeVecchio() throws {
    let file = try Formato.decodificatore().decode(FileSedute.self, from: Data(mese.utf8))
    let tutte = try Formato.decodificatore().decode(FileSchede.self, from: Data(schede.utf8)).schede
    let nomi = Nomi(schede: tutte, catalogo: [VoceCatalogo(nome: "Pull-ups", attrezzo: "Corpo libero", alias: ["Trazioni"])])

    #expect(Nomi.normalizza("  Stacco   rumeno, con manubrì ") == "stacco rumeno con manubri")
    #expect(nomi.chiave("Panca inclinata con manubri") == nomi.chiave("incline dumbbell press"))
    #expect(nomi.attrezzo("trazioni") == "Corpo libero")

    let storia = Storia.perEsercizio(file.sedute, nomi: nomi)
    let panca = try #require(storia[nomi.chiave("Incline Dumbbell Press")])
    #expect(panca.count == 1)
    #expect(panca[0].svolte.count == 1)
    #expect(panca[0].scheda == "upper")
}

@Test func scriveINumeriAllItaliana() {
    #expect(Formato.numero(28) == "28")
    #expect(Formato.numero(27.5) == "27,5")
}
