import Foundation
import WidgetKit

/// Fase 13: o resumo já calculado e formatado pelo app (livre, próximas contas, meta, mês), em JSON,
/// no App Group. Widgets, Siri e o relógio só leem e mostram: nenhuma conta acontece fora do motor.
/// Com "ocultar valores" ou o bloqueio ligado, o app grava os valores já trocados por "••••".
enum FinaiShared {
  static let stateKey = "finai.estado"

  static var appGroup: String {
    (Bundle.main.object(forInfoDictionaryKey: "FinAIAppGroup") as? String) ?? "group.com.finai.app.ios"
  }

  static func write(_ json: String) {
    // Também no padrão do app: os App Intents rodam no processo do app e leem mesmo sem App Group.
    UserDefaults.standard.set(json, forKey: stateKey)
    if let shared = UserDefaults(suiteName: appGroup) {
      shared.set(json, forKey: stateKey)
    }
    WidgetCenter.shared.reloadAllTimelines()
  }

  static func clear() {
    UserDefaults.standard.removeObject(forKey: stateKey)
    UserDefaults(suiteName: appGroup)?.removeObject(forKey: stateKey)
    WidgetCenter.shared.reloadAllTimelines()
  }

  /// O App Group foi assinado junto (a conta grátis às vezes não assina): o widget só funciona com ele.
  static func groupAvailable() -> Bool {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) != nil
  }
}
