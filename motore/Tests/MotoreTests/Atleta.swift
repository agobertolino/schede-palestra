import Foundation
@testable import Motore

/// Numeri casuali ripetibili (SplitMix64), così le prove danno sempre lo stesso risultato.
struct Caso {
    var stato: UInt64

    mutating func uniforme() -> Double {
        stato &+= 0x9E37_79B9_7F4A_7C15
        var z = stato
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        z ^= z >> 31
        return Double(z >> 11) / Double(1 << 53)
    }

    mutating func normale() -> Double {
        let u = max(uniforme(), 1e-12)
        return (-2 * log(u)).squareRoot() * cos(2 * .pi * uniforme())
    }
}

let inizio = Date(timeIntervalSince1970: 1_780_000_000)
func giorno(_ n: Double) -> Date { inizio.addingTimeInterval(n * 86_400) }

/// Un atleta finto con una forza vera nota: cresce piano, ha giornate buone e storte, si stanca serie dopo serie
/// e non segna il RIR (si ferma a caso tra `riserva.lowerBound` e `riserva.upperBound` ripetizioni dal cedimento).
/// Segue la doppia progressione su 8-10 con gradini da 2,5 kg.
struct Atleta {
    var forza = log(80.0)
    var crescita = 0.004
    var fatica = 0.035
    var sigmaGiorno = 0.035
    var sigmaSerie = 0.02
    var kg = 55.0
    var riserva = 0...3
    var caso: Caso

    init(seme: UInt64) { caso = Caso(stato: seme) }

    mutating func reps(kg: Double, posizione: Int, scarto: Double) -> Double {
        let capacita = forza - fatica * Double(posizione) + scarto + sigmaSerie * caso.normale()
        let lasciate = Double(riserva.lowerBound + Int(caso.uniforme() * Double(riserva.count)))
        return max(0, (30 * (exp(capacita) / kg - 1) - lasciate).rounded(.down))
    }

    mutating func storia(sedute: Int, serie: Int = 3, ogniGiorni: Double = 3.5) -> [SedutaEsercizio] {
        var esito: [SedutaEsercizio] = []
        for t in 0..<sedute {
            let scarto = sigmaGiorno * caso.normale()
            var righe: [Serie] = []
            for j in 0..<serie { righe.append(Serie(n: j + 1, kg: kg, reps: reps(kg: kg, posizione: j, scarto: scarto))) }
            esito.append(SedutaEsercizio(data: giorno(Double(t) * ogniGiorni), scheda: "a", serie: righe))
            if righe.allSatisfy({ ($0.reps ?? 0) >= 10 }) { kg += 2.5 }
            if righe.allSatisfy({ ($0.reps ?? 0) < 8 }) { kg -= 2.5 }
            forza += crescita + 0.004 * caso.normale()
        }
        return esito
    }
}

/// Sedute tutte uguali: stesso carico, stesse ripetizioni per ogni serie.
func sedute(_ quante: Int, kg: Double, reps: [Double], ogniGiorni: Double = 3, scheda: String = "a") -> [SedutaEsercizio] {
    (0..<quante).map { t in
        SedutaEsercizio(
            data: giorno(Double(t) * ogniGiorni), scheda: scheda,
            serie: reps.enumerated().map { Serie(n: $0.offset + 1, kg: kg, reps: $0.element) }
        )
    }
}
