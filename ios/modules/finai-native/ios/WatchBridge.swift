import Foundation
import WatchConnectivity

/// Fase 13: a ponte com o Apple Watch. O iPhone manda o resumo (o mesmo JSON dos widgets) pelo
/// contexto da sessão; o relógio manda os lançamentos confirmados lá (valor, categoria e o sim),
/// que ficam guardados aqui até o app abrir e gravar.
final class FinaiWatchBridge: NSObject, WCSessionDelegate {
  static let shared = FinaiWatchBridge()
  static let pendingKey = "finai.relogio.pendentes"

  var onEntry: (() -> Void)?

  func activate() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    if session.delegate == nil {
      session.delegate = self
    }
    if session.activationState != .activated {
      session.activate()
    }
  }

  func send(state json: String) {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return }
    try? session.updateApplicationContext(["estado": json])
  }

  func status() -> [String: Bool] {
    guard WCSession.isSupported() else { return ["suportado": false, "pareado": false, "instalado": false] }
    let session = WCSession.default
    return ["suportado": true, "pareado": session.isPaired, "instalado": session.isWatchAppInstalled]
  }

  /// Os lançamentos que chegaram do relógio e ainda não foram gravados; esvazia a fila.
  func takePending() -> [String] {
    let defaults = UserDefaults.standard
    let list = defaults.stringArray(forKey: Self.pendingKey) ?? []
    defaults.removeObject(forKey: Self.pendingKey)
    return list
  }

  private func store(_ entry: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: entry), let json = String(data: data, encoding: .utf8) else { return }
    let defaults = UserDefaults.standard
    var list = defaults.stringArray(forKey: Self.pendingKey) ?? []
    list.append(json)
    defaults.set(list, forKey: Self.pendingKey)
    DispatchQueue.main.async { self.onEntry?() }
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}

  func sessionDidBecomeInactive(_ session: WCSession) {}

  func sessionDidDeactivate(_ session: WCSession) {
    session.activate()
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    if userInfo["lancamento"] != nil { store(userInfo) }
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    if message["lancamento"] != nil { store(message) }
  }
}
