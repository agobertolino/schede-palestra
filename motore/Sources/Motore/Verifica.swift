import Foundation

/// Una serie dello storico messa a confronto con quello che il motore avrebbe previsto prima di farla.
public struct Confronto: Equatable, Sendable {
    public var data: Date
    public var posizione: Int
    public var kg: Double
    public var reps: Double
    /// Sedute utili che il modello aveva già visto.
    public var sedutePrima: Int
    /// Previsione del modello a inizio seduta.
    public var modello: Double
    /// Previsione del modello dopo le serie già fatte quel giorno.
    public var inSeduta: Double
    public var dentroIntervallo: Bool
    /// "Come l'ultima volta": le ripetizioni della stessa serie nella seduta precedente.
    public var ultimaVolta: Double?
    /// Come l'ultima volta, corretto con la curva di Epley se il carico è cambiato.
    public var ultimaVoltaCorretta: Double?
}

public struct Riepilogo: Equatable, Sendable {
    public var serie: Int
    /// Errori medi in ripetizioni.
    public var modello: Double
    public var inSeduta: Double
    public var ultimaVolta: Double
    public var ultimaVoltaCorretta: Double
    /// Quota di serie finite dentro l'intervallo all'80%.
    public var copertura: Double
}

/// Ripercorre lo storico in ordine e, prima di ogni serie, chiede al modello quante ripetizioni si aspetta
/// usando solo quello che era successo fino a quel momento. Dice se il modello prevede meglio di "come l'ultima volta".
public enum Verifica {
    public static func confronti(storia: [SedutaEsercizio], parametri: Parametri = Parametri()) -> [Confronto] {
        var stato = StatoForza(parametri: parametri)
        var precedenti: [[Serie]] = []
        var esiti: [Confronto] = []
        for seduta in storia.sorted(by: { $0.data < $1.data }) {
            let svolte = seduta.svolte
            var prima = stato
            prima.apriSeduta(seduta.data)
            var corrente = prima
            for (j, x) in svolte.enumerated() {
                guard let kg = x.kg, let reps = x.reps, kg > 0, reps >= 1 else { continue }
                if stato.sedute >= 1,
                   let a = prima.previsione(kg: kg, posizione: j, rir: x.rir),
                   let b = corrente.previsione(kg: kg, posizione: j, rir: x.rir) {
                    let scorsa = precedenti.last { j < $0.count && ($0[j].reps ?? 0) >= 1 }?[j]
                    var corretta: Double?
                    if let scorsa, let kgScorso = scorsa.kg, kgScorso > 0, let repsScorse = scorsa.reps {
                        let massimale = kgScorso * (1 + (repsScorse + 0.5 + (scorsa.rir ?? parametri.rirPresunto)) / parametri.curva)
                        corretta = parametri.curva * (massimale / kg - 1) - (x.rir ?? parametri.rirPresunto) - 0.5
                    }
                    esiti.append(Confronto(
                        data: seduta.data, posizione: j, kg: kg, reps: reps, sedutePrima: stato.sedute,
                        modello: a.reps, inSeduta: b.reps,
                        dentroIntervallo: reps >= (a.basso + 0.5).rounded(.down) && reps <= (a.alto + 0.5).rounded(.down),
                        ultimaVolta: scorsa?.reps, ultimaVoltaCorretta: corretta
                    ))
                }
                corrente.osserva(kg: kg, reps: reps, rir: x.rir, posizione: j)
            }
            stato = corrente
            precedenti.append(svolte)
        }
        return esiti
    }

    /// Solo le serie per cui esistono tutti i termini di confronto, da quando il modello ha visto abbastanza sedute.
    public static func riepilogo(_ confronti: [Confronto], seduteMinime: Int = 3) -> Riepilogo? {
        let utili = confronti.filter { $0.sedutePrima >= seduteMinime && $0.ultimaVolta != nil && $0.ultimaVoltaCorretta != nil }
        guard !utili.isEmpty else { return nil }
        let n = Double(utili.count)
        let medio = { (errore: (Confronto) -> Double) in utili.reduce(0) { $0 + abs(errore($1)) } / n }
        return Riepilogo(
            serie: utili.count,
            modello: medio { $0.modello - $0.reps },
            inSeduta: medio { $0.inSeduta - $0.reps },
            ultimaVolta: medio { $0.ultimaVolta! - $0.reps },
            ultimaVoltaCorretta: medio { $0.ultimaVoltaCorretta! - $0.reps },
            copertura: Double(utili.filter(\.dentroIntervallo).count) / n
        )
    }
}
