import Foundation

/// O App Group que esta instalação recebeu de verdade. Quem assina (Sideloadly, com o Apple ID
/// grátis) pode trocar o nome do grupo ou não assinar nenhum: o nome lido do perfil embutido no
/// pacote (`embedded.mobileprovision`) vale mais que o do `app.json`.
enum FinaiGroup {
  static let preferred = "group.com.finai.app.ios"

  static func signedGroups() -> [String] {
    guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
          let data = try? Data(contentsOf: url),
          let text = String(data: data, encoding: .isoLatin1),
          let start = text.range(of: "<?xml"),
          let end = text.range(of: "</plist>", range: start.upperBound..<text.endIndex),
          let xml = String(text[start.lowerBound..<end.upperBound]).data(using: .isoLatin1),
          let plist = (try? PropertyListSerialization.propertyList(from: xml, options: [], format: nil)) as? [String: Any],
          let entitlements = plist["Entitlements"] as? [String: Any]
    else { return [] }
    return entitlements["com.apple.security.application-groups"] as? [String] ?? []
  }

  /// O primeiro grupo com contêiner: o do `app.json`, depois os do perfil (os que falam em FinAI antes).
  static let current: String? = {
    let signed = signedGroups()
    let ordered = [preferred] + signed.filter { $0.lowercased().contains("finai") } + signed
    for group in ordered where FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) != nil {
      return group
    }
    return nil
  }()

  static var defaults: UserDefaults? { current.flatMap { UserDefaults(suiteName: $0) } }
}
