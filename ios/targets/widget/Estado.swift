import Foundation

/// O resumo que o app grava (`ios/src/state/glance.ts`), já calculado e formatado.
struct Estado: Decodable {
  struct Livre: Decodable {
    let texto: String
    let ate: String
    let salario: String
    let dias: Int
    let porDia: String
    let falta: Bool
  }

  struct Proxima: Decodable, Hashable {
    let nome: String
    let valor: String
    let dia: String
    let hoje: Bool
  }

  struct Meta: Decodable {
    let nome: String
    let guardado: String
    let alvo: String
    let progresso: Double
  }

  struct Categoria: Decodable, Hashable {
    let nome: String
    let gasto: String
    let progresso: Double?
  }

  struct Mes: Decodable {
    let gasto: String
    let limite: String?
    let progresso: Double?
    let categorias: [Categoria]
  }

  let em: Double
  let hoje: String
  let oculto: Bool
  let livre: Livre?
  let proximas: [Proxima]
  let meta: Meta?
  let mes: Mes?

  static var appGroup: String {
    (Bundle.main.object(forInfoDictionaryKey: "FinAIAppGroup") as? String) ?? "group.com.finai.app.ios"
  }

  static func load() -> Estado? {
    guard let raw = UserDefaults(suiteName: appGroup)?.string(forKey: "finai.estado"), let data = raw.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(Estado.self, from: data)
  }

  /// Dias até o salário contados de hoje (o resumo pode ter sido gravado ontem).
  func diasAteSalario(_ now: Date = Date()) -> Int? {
    guard let livre else { return nil }
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    guard let salario = f.date(from: livre.salario) else { return livre.dias }
    let cal = Calendar.current
    let d = cal.dateComponents([.day], from: cal.startOfDay(for: now), to: cal.startOfDay(for: salario)).day ?? livre.dias
    return max(0, d)
  }

  /// O resumo é de outro dia: o livre pode ter mudado, o widget pede para abrir o app.
  func antigo(_ now: Date = Date()) -> Bool {
    now.timeIntervalSince1970 * 1000 - em > 36 * 60 * 60 * 1000
  }
}

let novoLancamentoURL = URL(string: "finai://lancar")!
let abrirURL = URL(string: "finai://")!
