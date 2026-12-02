import Foundation

public struct Intervallo: Equatable, Sendable {
    public let minimo: Int
    public let massimo: Int

    public init(minimo: Int, massimo: Int) {
        self.minimo = min(minimo, massimo)
        self.massimo = max(minimo, massimo)
    }
}

/// Lo schema di ripetizioni di un esercizio: "8-12", "2x7-9 + 1x10-12", "12 per lato".
public struct SchemaReps: Equatable, Sendable {
    struct Segmento: Equatable, Sendable {
        var conta: Int?
        var intervallo: Intervallo
    }

    let segmenti: [Segmento]

    /// Nil se il testo è vuoto, se è una tenuta a tempo o se non contiene numeri.
    public init?(_ testo: String) {
        guard !testo.trimmingCharacters(in: .whitespaces).isEmpty, !SchemaReps.aTempo(testo) else { return nil }
        let forma = /(?:(\d+)(?:\s*-\s*\d+)?\s*x\s*)?(\d+)(?:\s*-\s*(\d+))?/.ignoresCase()
        var trovati: [Segmento] = []
        for parte in testo.split(separator: "+", omittingEmptySubsequences: false) {
            guard let m = parte.firstMatch(of: forma), let minimo = Int(m.output.2) else { continue }
            let massimo = m.output.3.flatMap { Int($0) } ?? minimo
            trovati.append(Segmento(conta: m.output.1.flatMap { Int($0) }, intervallo: Intervallo(minimo: minimo, massimo: massimo)))
        }
        guard !trovati.isEmpty else { return nil }
        segmenti = trovati
    }

    /// L'intervallo della serie j (da 0). Oltre l'ultimo segmento vale l'ultimo.
    public func intervallo(serie j: Int) -> Intervallo {
        var resto = j
        for s in segmenti {
            guard let conta = s.conta else { return s.intervallo }
            if resto < conta { return s.intervallo }
            resto -= conta
        }
        return segmenti[segmenti.count - 1].intervallo
    }

    /// Tenute a tempo (plank e simili): le "reps" sono secondi.
    public static func aTempo(_ testo: String) -> Bool {
        testo.contains { "\"”″'".contains($0) }
    }
}
