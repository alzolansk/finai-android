import Foundation
import PDFKit
import UIKit
import Vision

/// Erro com a mensagem que a tela mostra (em português, sem detalhes técnicos).
struct FinaiError: LocalizedError {
  let message: String
  var errorDescription: String? { message }
}

/// Fase 11: o texto de PDF (PDFKit) e de foto (Vision), sem rede. Devolve trechos com a posição
/// na página (`x`, `y` com origem embaixo à esquerda); quem junta em linhas é o motor
/// compartilhado (`linesFromRuns` em `web/src/domain/importer/read.ts`).
enum FinaiReader {
  static func fileURL(_ uri: String) -> URL {
    if let url = URL(string: uri), url.scheme != nil { return url }
    return URL(fileURLWithPath: uri)
  }

  static func pdf(uri: String, maxOcrPages: Int) throws -> [String: Any] {
    let url = fileURL(uri)
    guard let doc = PDFDocument(url: url) else {
      throw FinaiError(message: "O PDF não abriu: o arquivo pode estar corrompido. Baixe de novo no site do banco.")
    }
    if doc.isLocked {
      throw FinaiError(message: "Este PDF é protegido por senha. Abra-o com a senha, use Imprimir › Salvar como PDF para gerar uma cópia sem proteção e traga a cópia.")
    }
    var pages: [[[String: Any]]] = []
    var chars = 0
    for index in 0..<doc.pageCount {
      guard let page = doc.page(at: index) else { continue }
      var runs: [[String: Any]] = []
      let box = page.bounds(for: .mediaBox)
      if let selection = page.selection(for: box) {
        for line in selection.selectionsByLine() {
          guard let raw = line.string else { continue }
          let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
          if text.isEmpty { continue }
          let bounds = line.bounds(for: page)
          runs.append(["x": Double(bounds.minX), "y": Double(bounds.midY), "s": text])
          chars += text.count
        }
      }
      pages.append(runs)
    }
    if chars >= 40 * max(doc.pageCount, 1) {
      return ["pages": pages, "ocr": false]
    }
    // Sem camada de texto: PDF digitalizado. Cada página vira imagem e passa pelo Vision.
    var ocrPages: [[[String: Any]]] = []
    let limit = min(doc.pageCount, max(maxOcrPages, 1))
    for index in 0..<limit {
      guard let page = doc.page(at: index) else { continue }
      let box = page.bounds(for: .mediaBox)
      let size = CGSize(width: box.width * 2, height: box.height * 2)
      let image = page.thumbnail(of: size, for: .mediaBox)
      guard let cgImage = image.cgImage else { continue }
      ocrPages.append(try recognize(cgImage, orientation: .up))
    }
    return ["pages": ocrPages, "ocr": true]
  }

  static func image(uri: String) throws -> [[String: Any]] {
    let url = fileURL(uri)
    guard let data = try? Data(contentsOf: url), let image = UIImage(data: data), let cgImage = image.cgImage else {
      throw FinaiError(message: "A foto não abriu. Tente de novo com uma imagem PNG, JPG ou HEIC.")
    }
    return try recognize(cgImage, orientation: orientation(of: image))
  }

  /// Linhas de texto reconhecidas, com a posição numa escala de 0 a 1000.
  static func recognize(_ cgImage: CGImage, orientation: CGImagePropertyOrientation) throws -> [[String: Any]] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    request.recognitionLanguages = ["pt-BR", "en-US"]
    let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])
    try handler.perform([request])
    let observations = request.results ?? []
    var runs: [[String: Any]] = []
    for observation in observations {
      guard let candidate = observation.topCandidates(1).first else { continue }
      let box = observation.boundingBox
      runs.append(["x": Double(box.minX * 1000), "y": Double(box.midY * 1000), "s": candidate.string])
    }
    return runs
  }

  static func orientation(of image: UIImage) -> CGImagePropertyOrientation {
    switch image.imageOrientation {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }

  /// Arquivo vindo de outro app ("Abrir com o FinAI") fica fora da área do app: copia para o
  /// temporário com o acesso de segurança aberto só durante a cópia.
  static func copyIn(uri: String) throws -> String {
    let url = fileURL(uri)
    let scoped = url.startAccessingSecurityScopedResource()
    defer { if scoped { url.stopAccessingSecurityScopedResource() } }
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("finai-import", isDirectory: true)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let name = url.lastPathComponent.isEmpty ? "arquivo" : url.lastPathComponent
    let dest = dir.appendingPathComponent(UUID().uuidString + "-" + name)
    var coordinationError: NSError?
    var copyError: Error?
    NSFileCoordinator().coordinate(readingItemAt: url, options: .withoutChanges, error: &coordinationError) { readURL in
      do {
        try FileManager.default.copyItem(at: readURL, to: dest)
      } catch {
        copyError = error
      }
    }
    if coordinationError != nil || copyError != nil {
      throw FinaiError(message: "Não consegui abrir o arquivo que veio do outro app. Salve em Arquivos e importe por lá.")
    }
    return dest.absoluteString
  }
}
