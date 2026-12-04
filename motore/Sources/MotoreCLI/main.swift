import Foundation
import Motore

// Prova il motore su una cartella di dati nel formato di DATI.md (schede.json e sedute/AAAA-MM.json).
//   motore verifica <cartella>
//   motore consiglia <cartella> <id scheda> [catalogo.json]

func esci(_ messaggio: String) -> Never {
    FileHandle.standardError.write(Data((messaggio + "\n").utf8))
    exit(1)
}

func leggi<T: Decodable>(_ tipo: T.Type, _ percorso: String) -> T? {
    guard let dati = FileManager.default.contents(atPath: percorso) else { return nil }
    do {
        return try Formato.decodificatore().decode(tipo, from: dati)
    } catch {
        esci("\(percorso) non è valido: \(error)")
    }
}

func carica(_ cartella: String, catalogo: String?) -> (schede: [Scheda], sedute: [Seduta], nomi: Nomi) {
    let schede = leggi(FileSchede.self, cartella + "/schede.json")?.schede ?? []
    let voci = catalogo.flatMap { leggi(FileCatalogo.self, $0)?.esercizi } ?? []
    let mesi = ((try? FileManager.default.contentsOfDirectory(atPath: cartella + "/sedute")) ?? []).filter { $0.hasSuffix(".json") }.sorted()
    let sedute = mesi.flatMap { leggi(FileSedute.self, cartella + "/sedute/" + $0)?.sedute ?? [] }
    return (schede, sedute, Nomi(schede: schede, catalogo: voci))
}

func cifra(_ x: Double) -> String { String(format: "%.2f", x) }

let argomenti = Array(CommandLine.arguments.dropFirst())
guard argomenti.count >= 2 else { esci("Uso: motore verifica <cartella> | motore consiglia <cartella> <id scheda> [catalogo.json]") }

switch argomenti[0] {
case "verifica":
    let dati = carica(argomenti[1], catalogo: nil)
    let confronti = Storia.perEsercizio(dati.sedute, nomi: dati.nomi).values.flatMap { Verifica.confronti(storia: $0) }
    print("Sedute: \(dati.sedute.count). Serie con una previsione: \(confronti.count).")
    guard let r = Verifica.riepilogo(confronti) else {
        print("Troppo poco storico per un confronto: servono almeno 4 sedute dello stesso esercizio.")
        break
    }
    print("Serie confrontate: \(r.serie)")
    print("Errore medio in ripetizioni")
    print("  modello, a inizio seduta:        \(cifra(r.modello))")
    print("  modello, serie dopo serie:       \(cifra(r.inSeduta))")
    print("  come l'ultima volta:             \(cifra(r.ultimaVolta))")
    print("  ultima volta corretta col carico: \(cifra(r.ultimaVoltaCorretta))")
    print("Dentro l'intervallo all'80%: \(Int((r.copertura * 100).rounded()))%")

case "consiglia":
    guard argomenti.count >= 3 else { esci("Manca l'id della scheda.") }
    let dati = carica(argomenti[1], catalogo: argomenti.count > 3 ? argomenti[3] : nil)
    guard let scheda = dati.schede.first(where: { $0.id == argomenti[2] }) else {
        esci("Scheda non trovata. Disponibili: " + dati.schede.map(\.id).joined(separator: ", "))
    }
    let storia = Storia.perEsercizio(dati.sedute, nomi: dati.nomi)
    let motore = Motore()
    for esercizio in scheda.esercizi {
        let consiglio = motore.consiglia(Richiesta(
            reps: esercizio.reps, numeroSerie: esercizio.serie, attrezzo: dati.nomi.attrezzo(esercizio.nome),
            scheda: scheda.id, storia: storia[dati.nomi.chiave(esercizio.nome)] ?? [], semi: esercizio.semi, oggi: Date()
        ))
        print("\(esercizio.nome) (\(esercizio.serie) × \(esercizio.reps))")
        guard let consiglio else {
            print("  nessun consiglio")
            continue
        }
        print("  [\(consiglio.origine.rawValue)] \(consiglio.testo)")
        for s in consiglio.serie {
            let kg = s.kg.map { Formato.numero($0) + " kg" } ?? "corpo libero"
            let attese = s.previste.map { "  (attese \($0.lowerBound)-\($0.upperBound))" } ?? ""
            print("    \(s.n). \(kg) × \(s.reps)\(attese)")
        }
    }

default:
    esci("Comando sconosciuto: \(argomenti[0])")
}
