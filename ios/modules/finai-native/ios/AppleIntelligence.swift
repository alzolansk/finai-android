import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Fase 12: o modelo da Apple no aparelho, sem rede. Só escolhe a ferramenta e redige: os números
/// vêm do motor, e nenhuma escrita acontece sem o sim (as mesmas travas dos provedores).
enum FinaiAppleAI {
  /// "available", "deviceNotEligible", "notEnabled", "modelNotReady", "unavailable" ou "unsupported"
  /// (sistema anterior ao iOS 26 ou compilado sem o SDK).
  static func status() -> String {
    #if canImport(FoundationModels)
    if #available(iOS 26.0, *) {
      switch SystemLanguageModel.default.availability {
      case .available:
        return "available"
      case .unavailable(let reason):
        switch reason {
        case .deviceNotEligible: return "deviceNotEligible"
        case .appleIntelligenceNotEnabled: return "notEnabled"
        case .modelNotReady: return "modelNotReady"
        @unknown default: return "unavailable"
        }
      @unknown default:
        return "unavailable"
      }
    }
    #endif
    return "unsupported"
  }

  static func respond(instructions: String, prompt: String) async throws -> String {
    #if canImport(FoundationModels)
    if #available(iOS 26.0, *) {
      guard case .available = SystemLanguageModel.default.availability else {
        throw FinaiError(message: "O modelo do aparelho não está disponível agora.")
      }
      let session = LanguageModelSession(instructions: instructions)
      do {
        let response = try await session.respond(to: prompt)
        return response.content
      } catch {
        throw FinaiError(message: "O modelo do aparelho não respondeu a este pedido.")
      }
    }
    #endif
    throw FinaiError(message: "Este iPhone não tem o modelo da Apple.")
  }
}
