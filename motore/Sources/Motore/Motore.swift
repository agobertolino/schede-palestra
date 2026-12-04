import Foundation

public struct Richiesta: Sendable {
    /// Lo schema di ripetizioni della scheda: "8-12", "2x7-9 + 1x10-12".
    public var reps: String
    public var numeroSerie: Int
    public var attrezzo: String?
    /// La scheda di oggi. I carichi di partenza vengono dall'ultima seduta di questa scheda.
    public var scheda: String?
    /// Tutte le sedute passate con questo esercizio, di qualsiasi scheda.
    public var storia: [SedutaEsercizio]
    /// Gli ultimi carichi scritti nella scheda, usati se lo storico è vuoto.
    public var semi: [Serie]
    public var oggi: Date
    /// Le serie già fatte oggi: il consiglio riguarda quelle che restano.
    public var fatteOggi: [Serie]
    /// Ripetizioni da lasciare in riserva. Nil: come al solito.
    public var rirObiettivo: Double?

    public init(
        reps: String, numeroSerie: Int, attrezzo: String? = nil, scheda: String? = nil,
        storia: [SedutaEsercizio], semi: [Serie] = [], oggi: Date, fatteOggi: [Serie] = [], rirObiettivo: Double? = nil
    ) {
        self.reps = reps
        self.numeroSerie = numeroSerie
        self.attrezzo = attrezzo
        self.scheda = scheda
        self.storia = storia
        self.semi = semi
        self.oggi = oggi
        self.fatteOggi = fatteOggi
        self.rirObiettivo = rirObiettivo
    }
}

/// Propone carico e ripetizioni per le serie di un esercizio.
///
/// Tre fasi, scelte da quanti dati ci sono:
/// 1. nessuna seduta e nessun carico nella scheda: nessun consiglio;
/// 2. meno di `seduteMinime` sedute utili, oppure esercizio a corpo libero: doppia progressione;
/// 3. poi il modello: stima la forza, sceglie il carico che tiene le ripetizioni previste dentro
///    l'intervallo e lo corregge dopo ogni serie fatta.
public struct Motore: Sendable {
    public var parametri: Parametri

    public init(parametri: Parametri = Parametri()) { self.parametri = parametri }

    public func stato(storia: [SedutaEsercizio], prima oggi: Date, schema: SchemaReps? = nil, scheda: String? = nil) -> StatoForza {
        var stato = StatoForza(parametri: parametri)
        for seduta in storia.filter({ $0.data < oggi }).sorted(by: { $0.data < $1.data }) {
            // L'intervallo di oggi vale solo per le sedute della stessa scheda: altrove può essere diverso.
            let stessa = schema != nil && (scheda == nil || seduta.scheda == scheda)
            stato.osserva(seduta: seduta, massimi: stessa ? { schema!.intervallo(serie: $0).massimo } : nil)
        }
        return stato
    }

    public func consiglia(_ r: Richiesta) -> Consiglio? {
        guard let schema = SchemaReps(r.reps) else { return nil }
        let passate = r.storia.filter { $0.data < r.oggi && !$0.svolte.isEmpty }.sorted { $0.data < $1.data }
        let stessaScheda = r.scheda.flatMap { s in s == "libera" ? nil : passate.last { $0.scheda == s } }
        guard let riferimento = (stessaScheda ?? passate.last)?.svolte ?? (r.semi.isEmpty ? nil : r.semi) else { return nil }

        var stato = self.stato(storia: passate, prima: r.oggi, schema: schema, scheda: r.scheda)
        let pesi = riferimento.compactMap(\.kg).filter { $0 > 0 }
        guard stato.sedute >= parametri.seduteMinime, let top = pesi.max() else {
            return Regole.doppiaProgressione(precedente: riferimento, schema: schema, numeroSerie: r.numeroSerie, attrezzo: r.attrezzo)
        }

        let fatte = r.fatteOggi.filter { $0.reps != nil }
        stato.apriSeduta(r.oggi)
        for (j, x) in fatte.enumerated() {
            let alMassimo = Double(schema.intervallo(serie: j).massimo) == x.reps
            stato.osserva(kg: x.kg, reps: x.reps, rir: x.rir, posizione: j, limiteInferiore: alMassimo)
        }
        let totale = max(1, r.numeroSerie)
        guard fatte.count < totale else { return nil }
        let restanti = Array(fatte.count..<totale)

        // Le serie vicine che l'ultima volta avevano lo stesso carico e oggi hanno lo stesso intervallo restano insieme:
        // la forma della seduta la decide chi si allena.
        var carichi: [Int: Double] = [:]
        var ultimo = top
        for j in 0..<totale {
            if j < riferimento.count, let kg = riferimento[j].kg, kg > 0 { ultimo = kg }
            carichi[j] = ultimo
        }
        var gruppi: [(kg: Double, serie: [Int])] = []
        for j in restanti {
            let kg = carichi[j] ?? top
            if let i = gruppi.indices.last, gruppi[i].kg == kg,
               schema.intervallo(serie: gruppi[i].serie[0]) == schema.intervallo(serie: j) {
                gruppi[i].serie.append(j)
            } else {
                gruppi.append((kg, [j]))
            }
        }

        var serie: [SerieConsigliata] = []
        // Il testo parla del carico da mettere adesso, cioè del primo gruppo che resta.
        var principale: (prima: Double, dopo: Double, reps: [Int])?
        for gruppo in gruppi {
            let scelto = scegli(gruppo.kg, per: gruppo.serie, schema: schema, stato: stato, r: r)
            var reps: [Int] = []
            for j in gruppo.serie {
                let intervallo = schema.intervallo(serie: j)
                let p = stato.previsione(kg: scelto, posizione: j, rir: r.rirObiettivo)
                let attese = p.map { Int(($0.reps + 0.5).rounded(.down)) } ?? intervallo.minimo
                let obiettivo = min(intervallo.massimo, max(intervallo.minimo, attese))
                let previste = p.map { max(0, Int(($0.basso + 0.5).rounded(.down)))...max(0, Int(($0.alto + 0.5).rounded(.down))) }
                serie.append(SerieConsigliata(n: j + 1, kg: scelto, reps: obiettivo, previste: previste))
                reps.append(obiettivo)
            }
            if principale == nil { principale = (gruppo.kg, scelto, reps) }
        }
        guard let principale else { return nil }

        let direzione: Consiglio.Direzione = principale.dopo > principale.prima ? .su : principale.dopo < principale.prima ? .giu : .resta
        let verbo = direzione == .su ? "Alza a" : direzione == .giu ? "Scendi a" : "Resta a"
        let elenco = Set(principale.reps).count == 1 ? String(principale.reps[0]) : principale.reps.map(String.init).joined(separator: ", ")
        var testo = "\(verbo) \(Formato.numero(principale.dopo)) kg e punta a \(elenco) reps"
        if !fatte.isEmpty {
            if stato.scartoDiOggi < -0.02 { testo = "Oggi sei sotto il tuo solito. " + testo }
            if stato.scartoDiOggi > 0.02 { testo = "Oggi sei sopra il tuo solito. " + testo }
        }
        return Consiglio(origine: .modello, direzione: direzione, testo: testo, serie: serie)
    }

    /// Il carico che tiene le ripetizioni previste più vicine all'intervallo, partendo da quello dell'ultima volta.
    /// In salita al massimo un gradino, e solo se la prima serie arriva al minimo con buona probabilità.
    /// In discesa fino a quattro gradini: scendere non fa danni.
    private func scegli(_ kg: Double, per serie: [Int], schema: SchemaReps, stato: StatoForza, r: Richiesta) -> Double {
        let passo = Regole.passoCarico(attrezzo: r.attrezzo, kg: kg)
        let fuori = { (w: Double) -> Double in
            serie.reduce(0) { somma, j in
                guard let p = stato.previsione(kg: w, posizione: j, rir: r.rirObiettivo) else { return somma }
                let intervallo = schema.intervallo(serie: j)
                let reali = p.reps + 0.5
                return somma + max(0, Double(intervallo.minimo) - reali) + max(0, reali - Double(intervallo.massimo + 1))
            }
        }
        let fermo = fuori(kg)
        let sopra = Regole.mezzo(kg + passo)
        if fuori(sopra) < fermo - parametri.isteresi,
           let prima = serie.first,
           let probabilita = stato.probabilita(almeno: schema.intervallo(serie: prima).minimo, kg: sopra, posizione: prima, rir: r.rirObiettivo),
           probabilita >= parametri.prudenza {
            return sopra
        }
        var scelto = kg
        var migliore = fermo
        for gradino in 1...4 {
            let sotto = Regole.mezzo(kg - passo * Double(gradino))
            guard sotto > 0, fuori(sotto) < migliore - parametri.isteresi else { break }
            scelto = sotto
            migliore = fuori(sotto)
        }
        return scelto
    }
}
