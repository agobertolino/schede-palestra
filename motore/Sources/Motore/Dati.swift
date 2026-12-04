import Foundation

// Tipi dei file descritti in DATI.md. Il motore li legge soltanto.

public struct Serie: Decodable, Equatable, Sendable {
    public var n: Int
    public var kg: Double?
    public var reps: Double?
    /// Ripetizioni in riserva dichiarate dopo la serie. Facoltativo.
    public var rir: Double?

    public init(n: Int, kg: Double? = nil, reps: Double? = nil, rir: Double? = nil) {
        self.n = n
        self.kg = kg
        self.reps = reps
        self.rir = rir
    }
}

public struct EsercizioSvolto: Decodable, Equatable, Sendable {
    public var nome: String
    public var serie: [Serie]

    public init(nome: String, serie: [Serie]) {
        self.nome = nome
        self.serie = serie
    }
}

public struct Seduta: Decodable, Equatable, Sendable {
    public var id: String
    public var data: Date
    public var aggiornata: Date?
    public var scheda: String
    public var nomeScheda: String?
    public var esercizi: [EsercizioSvolto]

    public init(id: String, data: Date, aggiornata: Date? = nil, scheda: String, nomeScheda: String? = nil, esercizi: [EsercizioSvolto]) {
        self.id = id
        self.data = data
        self.aggiornata = aggiornata
        self.scheda = scheda
        self.nomeScheda = nomeScheda
        self.esercizi = esercizi
    }
}

public struct FileSedute: Decodable, Sendable {
    public var sedute: [Seduta]
    public var eliminate: [String]?
}

public struct EsercizioScheda: Decodable, Equatable, Sendable {
    public var nome: String
    public var serie: Int
    public var reps: String
    public var ultimo: [Double?]
    public var ultimoReps: [Double?]
    public var alias: [String]

    public init(nome: String, serie: Int, reps: String, ultimo: [Double?] = [], ultimoReps: [Double?] = [], alias: [String] = []) {
        self.nome = nome
        self.serie = max(1, serie)
        self.reps = reps
        self.ultimo = ultimo
        self.ultimoReps = ultimoReps
        self.alias = alias
    }

    enum Chiavi: String, CodingKey { case nome, serie, reps, ultimo, ultimoReps, alias }

    // I file scritti a mano possono avere "serie" come testo e "reps" come numero.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Chiavi.self)
        nome = try c.decode(String.self, forKey: .nome)
        if let n = try? c.decode(Int.self, forKey: .serie) {
            serie = max(1, n)
        } else if let t = try? c.decode(String.self, forKey: .serie), let n = Int(t.trimmingCharacters(in: .whitespaces)) {
            serie = max(1, n)
        } else {
            serie = 1
        }
        if let t = try? c.decode(String.self, forKey: .reps) {
            reps = t
        } else if let n = try? c.decode(Double.self, forKey: .reps) {
            reps = Formato.numero(n, virgola: false)
        } else {
            reps = ""
        }
        ultimo = (try? c.decode([Double?].self, forKey: .ultimo)) ?? []
        ultimoReps = (try? c.decode([Double?].self, forKey: .ultimoReps)) ?? []
        alias = (try? c.decode([String].self, forKey: .alias)) ?? []
    }

    /// Gli ultimi carichi noti scritti nella scheda, usati finché non c'è una seduta nello storico.
    public var semi: [Serie] {
        let n = max(ultimo.count, ultimoReps.count)
        return (0..<n).map { j in
            Serie(n: j + 1, kg: j < ultimo.count ? ultimo[j] : nil, reps: j < ultimoReps.count ? ultimoReps[j] : nil)
        }
    }
}

public struct Scheda: Decodable, Equatable, Sendable {
    public var id: String
    public var nome: String
    public var esercizi: [EsercizioScheda]

    public init(id: String, nome: String, esercizi: [EsercizioScheda]) {
        self.id = id
        self.nome = nome
        self.esercizi = esercizi
    }
}

public struct FileSchede: Decodable, Sendable {
    public var schede: [Scheda]
}

public struct VoceCatalogo: Decodable, Equatable, Sendable {
    public var nome: String
    public var attrezzo: String?
    public var alias: [String]?

    public init(nome: String, attrezzo: String? = nil, alias: [String]? = nil) {
        self.nome = nome
        self.attrezzo = attrezzo
        self.alias = alias
    }
}

public struct FileCatalogo: Decodable, Sendable {
    public var esercizi: [VoceCatalogo]
}

public enum Formato {
    /// Date ISO 8601 in UTC, con o senza millisecondi.
    public static func data(_ testo: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: testo) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: testo)
    }

    public static func decodificatore() -> JSONDecoder {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .custom { decoder in
            let c = try decoder.singleValueContainer()
            let testo = try c.decode(String.self)
            guard let data = Formato.data(testo) else {
                throw DecodingError.dataCorruptedError(in: c, debugDescription: "Data non valida: \(testo)")
            }
            return data
        }
        return d
    }

    /// 28 -> "28", 27.5 -> "27,5".
    public static func numero(_ x: Double, virgola: Bool = true) -> String {
        if x == x.rounded(), abs(x) < 1e15 { return String(Int(x)) }
        let t = String(x)
        return virgola ? t.replacingOccurrences(of: ".", with: ",") : t
    }
}

/// Le serie di un esercizio in una seduta.
public struct SedutaEsercizio: Equatable, Sendable {
    public var data: Date
    public var scheda: String
    public var serie: [Serie]

    public init(data: Date, scheda: String, serie: [Serie]) {
        self.data = data
        self.scheda = scheda
        self.serie = serie
    }

    /// Le serie con ripetizioni segnate, nell'ordine in cui sono state fatte.
    public var svolte: [Serie] { serie.filter { $0.reps != nil } }
}

/// Riconosce lo stesso esercizio comunque sia scritto, anche con un nome vecchio.
public struct Nomi: Sendable {
    private var canonici: [String: String] = [:]
    private var attrezzi: [String: String] = [:]

    public init(schede: [Scheda] = [], catalogo: [VoceCatalogo] = []) {
        for voce in catalogo {
            let nome = Nomi.normalizza(voce.nome)
            for a in voce.alias ?? [] { canonici[Nomi.normalizza(a)] = nome }
            if let attrezzo = voce.attrezzo, !attrezzo.isEmpty { attrezzi[nome] = attrezzo }
        }
        for scheda in schede {
            for esercizio in scheda.esercizi {
                let nome = Nomi.normalizza(esercizio.nome)
                for a in esercizio.alias where Nomi.normalizza(a) != nome { canonici[Nomi.normalizza(a)] = nome }
            }
        }
    }

    public func chiave(_ nome: String) -> String {
        var k = Nomi.normalizza(nome)
        var passi = 0
        while let prossimo = canonici[k], prossimo != k, passi < 4 {
            k = prossimo
            passi += 1
        }
        return k
    }

    public func attrezzo(_ nome: String) -> String? { attrezzi[chiave(nome)] }

    /// Senza maiuscole, accenti e punteggiatura: "Stacco rumeno" = "stacco  rumeno".
    public static func normalizza(_ testo: String) -> String {
        let piatto = testo.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).lowercased()
        var parole: [String] = []
        var corrente = ""
        for c in piatto.unicodeScalars {
            let lettera = (c.value >= 97 && c.value <= 122) || (c.value >= 48 && c.value <= 57)
            if lettera {
                corrente.unicodeScalars.append(c)
            } else if !corrente.isEmpty {
                parole.append(corrente)
                corrente = ""
            }
        }
        if !corrente.isEmpty { parole.append(corrente) }
        return parole.joined(separator: " ")
    }
}

public enum Storia {
    /// Raggruppa lo storico per esercizio, dalla seduta più vecchia alla più recente.
    public static func perEsercizio(_ sedute: [Seduta], nomi: Nomi = Nomi()) -> [String: [SedutaEsercizio]] {
        var per: [String: [SedutaEsercizio]] = [:]
        for seduta in sedute.sorted(by: { $0.data < $1.data }) {
            for esercizio in seduta.esercizi where !esercizio.serie.isEmpty {
                per[nomi.chiave(esercizio.nome), default: []]
                    .append(SedutaEsercizio(data: seduta.data, scheda: seduta.scheda, serie: esercizio.serie))
            }
        }
        return per
    }
}
