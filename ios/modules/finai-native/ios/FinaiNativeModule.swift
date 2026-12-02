import ExpoModulesCore

/// O módulo nativo do FinAI. Cada função é pequena e devolve dados simples: as regras e os
/// números continuam no motor compartilhado em TypeScript.
public class FinaiNativeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FinaiNative")

    Events("onWatchEntry")

    OnCreate {
      FinaiWatchBridge.shared.onEntry = { [weak self] in
        self?.sendEvent("onWatchEntry", [:])
      }
      FinaiWatchBridge.shared.activate()
    }

    // Fase 11: leitura local de arquivos.
    AsyncFunction("readPdf") { (uri: String, maxOcrPages: Int) throws -> [String: Any] in
      try FinaiReader.pdf(uri: uri, maxOcrPages: maxOcrPages)
    }

    AsyncFunction("recognizeImage") { (uri: String) throws -> [[String: Any]] in
      try FinaiReader.image(uri: uri)
    }

    AsyncFunction("copyIn") { (uri: String) throws -> String in
      try FinaiReader.copyIn(uri: uri)
    }

    // Fase 12: Foundation Models.
    AsyncFunction("appleAiStatus") { () -> String in
      FinaiAppleAI.status()
    }

    AsyncFunction("appleAiRespond") { (instructions: String, prompt: String) async throws -> String in
      try await FinaiAppleAI.respond(instructions: instructions, prompt: prompt)
    }

    // Fase 13: resumo para widgets, Siri e relógio.
    Function("setSharedState") { (json: String) in
      FinaiShared.write(json)
      FinaiWatchBridge.shared.send(state: json)
    }

    Function("clearSharedState") {
      FinaiShared.clear()
    }

    Function("appGroupAvailable") { () -> Bool in
      FinaiShared.groupAvailable()
    }

    Function("sharedStateInfo") { () -> [String: Any] in
      FinaiShared.info()
    }

    Function("liveActivitiesEnabled") { () -> Bool in
      FinaiLiveActivity.enabled()
    }

    AsyncFunction("showLiveActivity") { (tipo: String, titulo: String, valor: String, detalhe: String, progresso: Double) async throws -> String in
      try await FinaiLiveActivity.show(tipo: tipo, titulo: titulo, valor: valor, detalhe: detalhe, progresso: progresso)
    }

    AsyncFunction("endLiveActivity") { (tipo: String?) async -> Void in
      await FinaiLiveActivity.end(tipo: tipo)
    }

    Function("activeLiveActivities") { () -> [String] in
      FinaiLiveActivity.active()
    }

    Function("watchStatus") { () -> [String: Bool] in
      FinaiWatchBridge.shared.status()
    }

    Function("takeWatchEntries") { () -> [String] in
      FinaiWatchBridge.shared.takePending()
    }
  }
}
