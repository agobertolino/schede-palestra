import Foundation

/// I numeri che regolano il modello. I valori predefiniti sono ipotesi ragionevoli,
/// da correggere quando ci sono abbastanza sedute reali per misurarli.
public struct Parametri: Equatable, Sendable {
    /// Curva carico-ripetizioni di Epley: massimale = kg × (1 + reps a cedimento / 30).
    public var curva = 30.0
    /// Ripetizioni in riserva presunte quando la serie non le dichiara.
    public var rirPresunto = 1.5
    /// Scarto tra una serie e l'altra, in frazione del carico, con il RIR dichiarato.
    public var sigmaSerie = 0.03
    /// Lo stesso scarto senza RIR: una ripetizione vale circa il 2,5% del massimale.
    public var sigmaSerieSenzaRir = 0.05
    /// Quanto cambia la forza da un giorno all'altro a parità di allenamento (3-5% in letteratura).
    public var sigmaGiorno = 0.035
    /// Quanto può spostarsi la forza vera in un giorno (deviazione standard, cresce con la radice dei giorni).
    public var derivaForza = 0.006
    public var faticaIniziale = 0.03
    public var sigmaFatica = 0.03
    public var derivaFatica = 0.002
    public var sigmaIniziale = 0.3
    /// Sedute con dati utili prima che il modello sostituisca le regole.
    public var seduteMinime = 3
    /// Probabilità minima di arrivare al minimo dell'intervallo nella prima serie per alzare il carico.
    public var prudenza = 0.6
    /// Di quante ripetizioni complessive deve migliorare la previsione per cambiare carico.
    public var isteresi = 0.5

    public init() {}
}

public struct Previsione: Equatable, Sendable {
    /// Ripetizioni attese, numero reale: 8,4 vuol dire "8, forse 9".
    public var reps: Double
    public var basso: Double
    public var alto: Double
}

/// Stima della forza su un esercizio, aggiornata serie dopo serie (filtro di Kalman a tre stati).
///
/// Ogni serie è letta come una misura del massimale di quel momento:
/// `ln(kg × (1 + (reps + RIR) / 30)) = forza − fatica × posizione + scarto di oggi + rumore`.
/// - `forza`: logaritmo del massimale a muscolo fresco. Cambia piano tra una seduta e l'altra.
/// - `fatica`: quanto si perde a ogni serie successiva dello stesso esercizio.
/// - `scarto di oggi`: giornata buona o storta. Riparte da zero a ogni seduta, ed è quello che
///   permette di correggere le serie che restano dopo aver visto la prima.
public struct StatoForza: Equatable, Sendable {
    public private(set) var media: [Double] = [0, 0, 0]
    public private(set) var cov: [[Double]] = Array(repeating: [0, 0, 0], count: 3)
    public private(set) var serieOsservate = 0
    public private(set) var sedute = 0
    public private(set) var ultimaSeduta: Date?
    public private(set) var rirNoto = false
    private var avviato = false
    private var sedutaVuota = true
    private let p: Parametri

    public init(parametri: Parametri = Parametri()) { p = parametri }

    public var massimaleStimato: Double? { avviato ? exp(media[0]) : nil }
    /// Scarto di oggi rispetto al solito, in frazione: -0.03 è una giornata sotto del 3%.
    public var scartoDiOggi: Double { media[2] }

    public mutating func apriSeduta(_ data: Date) {
        if avviato {
            let giorni = max(0, data.timeIntervalSince(ultimaSeduta ?? data) / 86_400)
            cov[0][0] += p.derivaForza * p.derivaForza * giorni
            cov[1][1] += p.derivaFatica * p.derivaFatica * giorni
            azzeraScarto()
        }
        ultimaSeduta = data
        sedutaVuota = true
    }

    private mutating func azzeraScarto() {
        media[2] = 0
        for i in 0..<3 {
            cov[i][2] = 0
            cov[2][i] = 0
        }
        cov[2][2] = p.sigmaGiorno * p.sigmaGiorno
    }

    /// - Parameter limiteInferiore: la serie si è fermata al numero di ripetizioni richiesto, quindi dice
    ///   solo "almeno questo". Conta se supera la stima, altrimenti non insegna nulla.
    public mutating func osserva(kg: Double?, reps: Double?, rir: Double?, posizione: Int, limiteInferiore: Bool = false) {
        guard let kg, let reps, kg > 0, reps >= 1 else { return }
        // +0,5: chi segna 8 reps aveva tra 8 e 9 nelle braccia.
        let aCedimento = reps + 0.5 + (rir ?? p.rirPresunto)
        guard aCedimento <= 40 else { return }
        let y = log(kg * (1 + aCedimento / p.curva))
        let h = [1.0, -Double(posizione), 1.0]
        // Oltre le 12 ripetizioni la curva di Epley è meno affidabile.
        var sigma = (rir != nil ? p.sigmaSerie : p.sigmaSerieSenzaRir) * (1 + max(0, aCedimento - 12) / 12)

        if !avviato {
            media = [y + p.faticaIniziale * Double(posizione), p.faticaIniziale, 0]
            cov = [[p.sigmaIniziale * p.sigmaIniziale, 0, 0], [0, p.sigmaFatica * p.sigmaFatica, 0], [0, 0, p.sigmaGiorno * p.sigmaGiorno]]
            avviato = true
        }

        let ph = prodotto(cov, h)
        let scarto = y - punto(h, media)
        var s = punto(h, ph) + sigma * sigma
        if limiteInferiore, rir == nil, scarto <= 0 { return }
        if serieOsservate >= 3 {
            let z = scarto / s.squareRoot()
            // Una serie molto sotto la stima di solito non era vicina al cedimento (riscaldamento, scarico);
            // una molto sopra è più spesso un errore di battitura che un miracolo.
            if z < -2.5 || z > 4 {
                sigma *= 5
                s = punto(h, ph) + sigma * sigma
            }
        }
        let guadagno = ph.map { $0 / s }
        for i in 0..<3 { media[i] += guadagno[i] * scarto }
        for i in 0..<3 {
            for j in 0..<3 { cov[i][j] -= guadagno[i] * ph[j] }
        }
        for i in 0..<3 {
            for j in (i + 1)..<3 {
                let m = (cov[i][j] + cov[j][i]) / 2
                cov[i][j] = m
                cov[j][i] = m
            }
        }

        serieOsservate += 1
        rirNoto = rir != nil
        if sedutaVuota {
            sedute += 1
            sedutaVuota = false
        }
    }

    /// Aggiorna la stima con tutte le serie di una seduta.
    public mutating func osserva(seduta: SedutaEsercizio, massimi: ((Int) -> Int)? = nil) {
        apriSeduta(seduta.data)
        for (j, x) in seduta.svolte.enumerated() {
            let alMassimo = massimi.map { Double($0(j)) == x.reps } ?? false
            osserva(kg: x.kg, reps: x.reps, rir: x.rir, posizione: j, limiteInferiore: alMassimo)
        }
    }

    private func capacita(posizione: Int) -> (media: Double, sigma: Double)? {
        guard avviato else { return nil }
        let h = [1.0, -Double(posizione), 1.0]
        let rumore = rirNoto ? p.sigmaSerie : p.sigmaSerieSenzaRir
        return (punto(h, media), (punto(h, prodotto(cov, h)) + rumore * rumore).squareRoot())
    }

    /// Ripetizioni attese a quel carico, in quella posizione, fermandosi al RIR indicato.
    public func previsione(kg: Double, posizione: Int, rir: Double? = nil) -> Previsione? {
        guard kg > 0, let c = capacita(posizione: posizione) else { return nil }
        let riserva = rir ?? p.rirPresunto
        // Il -0,5 riporta dal valore continuo al numero intero che si segna.
        let reps = { (x: Double) in p.curva * (exp(x) / kg - 1) - riserva - 0.5 }
        let z = 1.2816
        return Previsione(reps: reps(c.media), basso: reps(c.media - z * c.sigma), alto: reps(c.media + z * c.sigma))
    }

    /// Probabilità di fare almeno quelle ripetizioni.
    public func probabilita(almeno reps: Int, kg: Double, posizione: Int, rir: Double? = nil) -> Double? {
        guard kg > 0, let c = capacita(posizione: posizione) else { return nil }
        let soglia = log(kg * (1 + (Double(reps) + (rir ?? p.rirPresunto)) / p.curva))
        return 0.5 * erfc((soglia - c.media) / (c.sigma * 2.0.squareRoot()))
    }
}

private func punto(_ a: [Double], _ b: [Double]) -> Double {
    zip(a, b).reduce(0) { $0 + $1.0 * $1.1 }
}

private func prodotto(_ m: [[Double]], _ v: [Double]) -> [Double] {
    m.map { punto($0, v) }
}
