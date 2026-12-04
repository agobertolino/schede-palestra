import Foundation

/// La doppia progressione della web app (`suggerimento` in app.js), riga per riga.
/// Serve quando lo storico è troppo corto per il modello e come termine di confronto.
public enum Regole {
    /// Di quanto alzare il carico, in base all'attrezzo e al peso attuale.
    public static func passoCarico(attrezzo: String?, kg: Double) -> Double {
        if attrezzo == "Manubri" { return 2 }
        if kg < 10 { return 1 }
        if attrezzo == "Macchina" { return 5 }
        return 2.5
    }

    static func mezzo(_ x: Double) -> Double { (x * 2).rounded(.toNearestOrAwayFromZero) / 2 }

    /// Finché non raggiungi il massimo dell'intervallo in tutte le serie col carico più alto resti a quel peso
    /// e aggiungi ripetizioni; poi alzi il peso e riparti dal minimo.
    public static func doppiaProgressione(
        precedente: [Serie],
        schema: SchemaReps,
        numeroSerie: Int,
        attrezzo: String?
    ) -> Consiglio? {
        struct Riga { var j: Int; var kg: Double?; var reps: Double }
        let righe = precedente.enumerated().compactMap { j, x in x.reps.map { Riga(j: j, kg: x.kg, reps: $0) } }
        guard let ultima = righe.last else { return nil }
        let pesi = righe.compactMap(\.kg)
        let top = pesi.max()
        let alTop = righe.filter { top == nil || $0.kg == top }
        let alMassimo = alTop.allSatisfy { $0.reps >= Double(schema.intervallo(serie: $0.j).massimo) }
        let sotto = top != nil && alTop.allSatisfy { $0.reps < Double(schema.intervallo(serie: $0.j).minimo) }
        let primo = schema.intervallo(serie: 0)
        let kgTesto = { (k: Double) in Formato.numero(k) + " kg" }
        let serie = { (piano: (Int) -> (Double?, Int)) in
            (0..<max(1, numeroSerie)).map { j -> SerieConsigliata in
                let (kg, reps) = piano(j)
                return SerieConsigliata(n: j + 1, kg: kg, reps: reps)
            }
        }

        if alMassimo {
            let nuovo = top.map { mezzo($0 + passoCarico(attrezzo: attrezzo, kg: $0)) } ?? 2.5
            let testo = top != nil
                ? "Alza a \(kgTesto(nuovo)) e riparti da \(primo.minimo) reps"
                : "Massimo del range raggiunto: aggiungi zavorra (\(kgTesto(nuovo))) e riparti da \(primo.minimo) reps"
            return Consiglio(origine: .regole, direzione: .su, testo: testo,
                             serie: serie { j in (nuovo, schema.intervallo(serie: j).minimo) })
        }
        if sotto, let top {
            let nuovo = max(0, mezzo(top - passoCarico(attrezzo: attrezzo, kg: top)))
            return Consiglio(origine: .regole, direzione: .giu,
                             testo: "Troppo pesante: scendi a \(kgTesto(nuovo)) e punta a \(primo.minimo) reps",
                             serie: serie { j in (nuovo, schema.intervallo(serie: j).minimo) })
        }
        let dellaSerie = { (j: Int) in righe.first { $0.j == j } ?? ultima }
        let testo = (top.map { "Resta a \(kgTesto($0)): " } ?? "Obiettivo: ") + "+1 rep per serie (fino a \(primo.massimo))"
        return Consiglio(origine: .regole, direzione: .reps, testo: testo, serie: serie { j in
            let riga = dellaSerie(j)
            let obiettivo = min(Double(schema.intervallo(serie: j).massimo), riga.reps + 1)
            return (top != nil ? (riga.kg ?? top) : nil, Int(obiettivo.rounded()))
        })
    }
}
