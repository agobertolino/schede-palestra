import Foundation

public struct SerieConsigliata: Equatable, Sendable {
    public var n: Int
    public var kg: Double?
    public var reps: Int
    /// Ripetizioni attese con l'80% di probabilità. Solo dal modello.
    public var previste: ClosedRange<Int>?

    public init(n: Int, kg: Double?, reps: Int, previste: ClosedRange<Int>? = nil) {
        self.n = n
        self.kg = kg
        self.reps = reps
        self.previste = previste
    }
}

public struct Consiglio: Equatable, Sendable {
    public enum Origine: String, Sendable { case regole, modello }
    public enum Direzione: String, Sendable { case su, giu, resta, reps }

    public var origine: Origine
    public var direzione: Direzione
    public var testo: String
    public var serie: [SerieConsigliata]

    public init(origine: Origine, direzione: Direzione, testo: String, serie: [SerieConsigliata]) {
        self.origine = origine
        self.direzione = direzione
        self.testo = testo
        self.serie = serie
    }
}
