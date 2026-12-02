import AppIntents
import Foundation
import UIKit

// Fase 13: Siri, Atalhos e a automação da Carteira. As respostas usam o resumo que o app grava
// (`finai.estado`, já calculado e formatado pelo motor). Nenhum atalho grava nada sozinho: lançar,
// guardar e "posso comprar?" abrem a tela do FinAI preenchida, e o sim é o Salvar de lá.

private struct FinaiEstado: Decodable {
  struct Livre: Decodable {
    let texto: String
    let ate: String?
    let salario: String?
    let porDia: String?
    let dias: Int?
  }
  struct Proxima: Decodable {
    let nome: String
    let valor: String
    let dia: String
  }
  let oculto: Bool
  let livre: Livre?
  let proximas: [Proxima]?

  static func load() -> FinaiEstado? {
    // O app grava no padrão dele e no App Group; o intent roda no processo do app e lê os dois.
    let raw = UserDefaults.standard.string(forKey: "finai.estado") ?? FinaiGroup.defaults?.string(forKey: "finai.estado")
    guard let data = raw?.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(FinaiEstado.self, from: data)
  }
}

private func centsText(_ value: Double?) -> String? {
  guard let value, value > 0, value < 100_000_000 else { return nil }
  return String(Int((value * 100).rounded()))
}

@MainActor
private func openFinai(_ path: String, _ query: [String: String?]) async {
  var components = URLComponents()
  components.scheme = "finai"
  components.host = path
  let items = query.compactMap { key, value -> URLQueryItem? in
    guard let value, !value.isEmpty else { return nil }
    return URLQueryItem(name: key, value: value)
  }
  components.queryItems = items.isEmpty ? nil : items.sorted { $0.name < $1.name }
  if let url = components.url {
    await UIApplication.shared.open(url)
  }
}

struct LivreIntent: AppIntent {
  static var title: LocalizedStringResource = "Quanto posso gastar até o salário"
  static var description = IntentDescription("Diz o livre até o próximo salário, já com a margem de segurança.")

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let estado = FinaiEstado.load(), let livre = estado.livre else {
      return .result(dialog: "Ainda não tenho o seu livre. Abra o FinAI, espere a tela Início carregar e pergunte de novo.")
    }
    if estado.oculto {
      return .result(dialog: "Os valores do FinAI estão ocultos. Abra o app para ver o seu livre.")
    }
    var frase = "Você pode gastar \(livre.texto)"
    if let ate = livre.ate { frase += " até \(ate)" }
    frase += ", já com a margem de segurança."
    if let porDia = livre.porDia, let dias = livre.dias, dias > 1 { frase += " Dá \(porDia) por dia nos próximos \(dias) dias." }
    return .result(dialog: IntentDialog(stringLiteral: frase))
  }
}

struct ProximasContasIntent: AppIntent {
  static var title: LocalizedStringResource = "Próximas contas"
  static var description = IntentDescription("Lista as próximas contas e faturas a vencer.")

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let estado = FinaiEstado.load() else {
      return .result(dialog: "Ainda não tenho as suas contas. Abra o FinAI, espere a tela Início carregar e pergunte de novo.")
    }
    let lista = estado.proximas ?? []
    if lista.isEmpty { return .result(dialog: "Nenhuma conta a vencer nos próximos dias.") }
    let partes = lista.prefix(3).map { estado.oculto ? "\($0.nome) em \($0.dia)" : "\($0.nome), \($0.valor), em \($0.dia)" }
    return .result(dialog: IntentDialog(stringLiteral: "Próximas: " + partes.joined(separator: "; ") + "."))
  }
}

struct LancarGastoIntent: AppIntent {
  static var title: LocalizedStringResource = "Lançar gasto"
  static var description = IntentDescription("Abre o lançamento do FinAI preenchido. Você confere e salva lá.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Valor")
  var valor: Double?

  @Parameter(title: "Descrição")
  var descricao: String?

  @Parameter(title: "Cartão ou conta")
  var conta: String?

  func perform() async throws -> some IntentResult {
    await openFinai("lancar", ["valor": centsText(valor), "descricao": descricao, "conta": conta, "origem": "atalho"])
    return .result()
  }
}

struct GuardarIntent: AppIntent {
  static var title: LocalizedStringResource = "Guardar para uma meta"
  static var description = IntentDescription("Abre o aporte da meta preenchido, por exemplo R$ 500 para a Reserva.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Valor")
  var valor: Double?

  @Parameter(title: "Meta")
  var meta: String?

  func perform() async throws -> some IntentResult {
    await openFinai("guardar", ["valor": centsText(valor), "meta": meta])
    return .result()
  }
}

struct PossoComprarIntent: AppIntent {
  static var title: LocalizedStringResource = "Posso comprar?"
  static var description = IntentDescription("Abre o simulador com o valor: à vista ou parcelado, e o efeito no livre.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Valor")
  var valor: Double?

  @Parameter(title: "O que é")
  var descricao: String?

  func perform() async throws -> some IntentResult {
    await openFinai("simular", ["valor": centsText(valor), "descricao": descricao])
    return .result()
  }
}

struct FinaiShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: LivreIntent(),
      phrases: [
        "Quanto posso gastar no \(.applicationName)",
        "Quanto eu posso gastar até o salário no \(.applicationName)",
        "Meu livre no \(.applicationName)",
      ],
      shortTitle: "Livre até o salário",
      systemImageName: "banknote"
    )
    AppShortcut(
      intent: LancarGastoIntent(),
      phrases: [
        "Lançar gasto no \(.applicationName)",
        "Anotar gasto no \(.applicationName)",
      ],
      shortTitle: "Lançar gasto",
      systemImageName: "plus.circle"
    )
    AppShortcut(
      intent: PossoComprarIntent(),
      phrases: [
        "Posso comprar no \(.applicationName)",
        "Simular compra no \(.applicationName)",
      ],
      shortTitle: "Posso comprar?",
      systemImageName: "bag"
    )
    AppShortcut(
      intent: GuardarIntent(),
      phrases: [
        "Guardar dinheiro no \(.applicationName)",
        "Aporte na meta no \(.applicationName)",
      ],
      shortTitle: "Guardar para meta",
      systemImageName: "target"
    )
    AppShortcut(
      intent: ProximasContasIntent(),
      phrases: [
        "Próximas contas no \(.applicationName)",
      ],
      shortTitle: "Próximas contas",
      systemImageName: "calendar"
    )
  }
}
