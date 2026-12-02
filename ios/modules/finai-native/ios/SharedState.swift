import Foundation
import WidgetKit

/// Fase 13: o resumo já calculado e formatado pelo app (livre, próximas contas, meta, mês), em JSON,
/// no App Group. Widgets, Siri e o relógio só leem e mostram: nenhuma conta acontece fora do motor.
/// Com "ocultar valores" ou o bloqueio ligado, o app grava os valores já trocados por "••••".
enum FinaiShared {
  static let stateKey = "finai.estado"

  static let savedAtKey = "finai.estado.em"

  static func write(_ json: String) {
    // Também no padrão do app: os App Intents rodam no processo do app e leem mesmo sem App Group.
    let now = Date().timeIntervalSince1970 * 1000
    UserDefaults.standard.set(json, forKey: stateKey)
    UserDefaults.standard.set(now, forKey: savedAtKey)
    if let shared = FinaiGroup.defaults {
      shared.set(json, forKey: stateKey)
      shared.set(now, forKey: savedAtKey)
    }
    WidgetCenter.shared.reloadAllTimelines()
  }

  static func clear() {
    UserDefaults.standard.removeObject(forKey: stateKey)
    FinaiGroup.defaults?.removeObject(forKey: stateKey)
    WidgetCenter.shared.reloadAllTimelines()
  }

  /// O App Group foi assinado junto (a conta grátis às vezes não assina): o widget só funciona com ele.
  static func groupAvailable() -> Bool {
    FinaiGroup.current != nil
  }

  /// Para a tela de diagnóstico: o grupo em uso, os assinados e quando o resumo foi gravado.
  static func info() -> [String: Any] {
    var out: [String: Any] = ["assinados": FinaiGroup.signedGroups()]
    if let group = FinaiGroup.current { out["grupo"] = group }
    if let at = UserDefaults.standard.object(forKey: savedAtKey) as? Double { out["gravadoEm"] = at }
    out["temResumo"] = UserDefaults.standard.string(forKey: stateKey) != nil
    return out
  }
}
