import ActivityKit
import Foundation

/// A mesma definição está em `modules/finai-native/ios/LiveActivity.swift`: mudou aqui, mude lá.
struct FinaiActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var titulo: String
    var valor: String
    var detalhe: String
    var progresso: Double
  }

  var tipo: String
}
