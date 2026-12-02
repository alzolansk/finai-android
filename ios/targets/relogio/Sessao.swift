import Foundation
import WatchConnectivity
import WidgetKit

/// O resumo que o iPhone manda (o mesmo JSON dos widgets, já formatado) e o envio dos lançamentos
/// confirmados aqui. Nenhuma conta é feita no relógio.
struct EstadoRelogio: Decodable {
  struct Livre: Decodable {
    let texto: String
    let ate: String
    let salario: String
    let dias: Int
    let porDia: String
    let falta: Bool
  }

  let oculto: Bool
  let livre: Livre?
}

let categoriasRelogio = ["Alimentação", "Transporte", "Compras", "Lazer", "Saúde", "Moradia", "Serviços", "Assinaturas", "Educação", "Outros"]

func reais(_ centavos: Int) -> String {
  let f = NumberFormatter()
  f.numberStyle = .currency
  f.locale = Locale(identifier: "pt_BR")
  return f.string(from: NSNumber(value: Double(centavos) / 100)) ?? "R$ \(centavos / 100)"
}

final class Sessao: NSObject, ObservableObject, WCSessionDelegate {
  static let shared = Sessao()
  static let chave = "finai.estado"
  static var grupo: String { "group.com.finai.app.ios" }

  @Published var estado: EstadoRelogio?
  @Published var enviados = 0

  override init() {
    super.init()
    carregar()
    if WCSession.isSupported() {
      WCSession.default.delegate = self
      WCSession.default.activate()
    }
  }

  private func carregar() {
    let raw = UserDefaults(suiteName: Sessao.grupo)?.string(forKey: Sessao.chave) ?? UserDefaults.standard.string(forKey: Sessao.chave)
    guard let data = raw?.data(using: .utf8) else { return }
    estado = try? JSONDecoder().decode(EstadoRelogio.self, from: data)
  }

  private func aplicar(_ contexto: [String: Any]) {
    guard let json = contexto["estado"] as? String else { return }
    UserDefaults.standard.set(json, forKey: Sessao.chave)
    UserDefaults(suiteName: Sessao.grupo)?.set(json, forKey: Sessao.chave)
    DispatchQueue.main.async {
      self.carregar()
      WidgetCenter.shared.reloadAllTimelines()
    }
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    aplicar(session.receivedApplicationContext)
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    aplicar(applicationContext)
  }

  /// O sim foi dado aqui: o iPhone grava quando o FinAI abrir, com desfazer.
  func lancar(centavos: Int, categoria: String) {
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    let item: [String: Any] = ["lancamento": ["valorCentavos": centavos, "categoria": categoria, "data": f.string(from: Date())]]
    WCSession.default.transferUserInfo(item)
    enviados += 1
  }
}
