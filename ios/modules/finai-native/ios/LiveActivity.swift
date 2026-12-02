import ActivityKit
import Foundation

/// Fase 13: a mesma definição está em `targets/widget/FinaiActivityAttributes.swift`. O ActivityKit
/// casa as duas pelo nome e pelo formato: mudou aqui, mude lá.
struct FinaiActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var titulo: String
    var valor: String
    var detalhe: String
    var progresso: Double
  }

  var tipo: String
}

/// Live Activity e Dynamic Island. Sem push remoto (conta grátis), só muda com o app aberto.
enum FinaiLiveActivity {
  static func enabled() -> Bool {
    ActivityAuthorizationInfo().areActivitiesEnabled
  }

  static func show(tipo: String, titulo: String, valor: String, detalhe: String, progresso: Double) async throws -> String {
    let state = FinaiActivityAttributes.ContentState(titulo: titulo, valor: valor, detalhe: detalhe, progresso: progresso)
    let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(12 * 60 * 60))
    if let existing = Activity<FinaiActivityAttributes>.activities.first(where: { $0.attributes.tipo == tipo }) {
      await existing.update(content)
      return existing.id
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else {
      throw FinaiError(message: "As Atividades ao Vivo estão desligadas para o FinAI nos Ajustes.")
    }
    let activity = try Activity.request(attributes: FinaiActivityAttributes(tipo: tipo), content: content, pushType: nil)
    return activity.id
  }

  static func end(tipo: String?) async {
    for activity in Activity<FinaiActivityAttributes>.activities where tipo == nil || activity.attributes.tipo == tipo {
      await activity.end(nil, dismissalPolicy: .immediate)
    }
  }

  static func active() -> [String] {
    Activity<FinaiActivityAttributes>.activities.map { $0.attributes.tipo }
  }
}
