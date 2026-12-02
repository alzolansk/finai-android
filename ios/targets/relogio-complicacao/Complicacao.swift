import SwiftUI
import WidgetKit

private struct Resumo: Decodable {
  struct Livre: Decodable {
    let texto: String
    let salario: String
    let dias: Int
  }

  let livre: Livre?
}

struct ComplicacaoEntrada: TimelineEntry {
  let date: Date
  let dias: Int?
  let livre: String?
}

struct ComplicacaoProvedor: TimelineProvider {
  private func ler(_ now: Date) -> ComplicacaoEntrada {
    let raw = UserDefaults(suiteName: "group.com.finai.app.ios")?.string(forKey: "finai.estado")
    guard let data = raw?.data(using: .utf8), let resumo = try? JSONDecoder().decode(Resumo.self, from: data), let livre = resumo.livre else {
      return ComplicacaoEntrada(date: now, dias: nil, livre: nil)
    }
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    var dias = livre.dias
    if let salario = f.date(from: livre.salario) {
      let cal = Calendar.current
      dias = max(0, cal.dateComponents([.day], from: cal.startOfDay(for: now), to: cal.startOfDay(for: salario)).day ?? livre.dias)
    }
    return ComplicacaoEntrada(date: now, dias: dias, livre: livre.texto)
  }

  func placeholder(in context: Context) -> ComplicacaoEntrada { ComplicacaoEntrada(date: Date(), dias: 5, livre: nil) }

  func getSnapshot(in context: Context, completion: @escaping (ComplicacaoEntrada) -> Void) { completion(ler(Date())) }

  func getTimeline(in context: Context, completion: @escaping (Timeline<ComplicacaoEntrada>) -> Void) {
    let now = Date()
    let midnight = Calendar.current.nextDate(after: now, matching: DateComponents(hour: 0, minute: 5), matchingPolicy: .nextTime) ?? now.addingTimeInterval(6 * 3600)
    completion(Timeline(entries: [ler(now)], policy: .after(midnight)))
  }
}

struct ComplicacaoView: View {
  @Environment(\.widgetFamily) var family
  let entry: ComplicacaoEntrada

  var body: some View {
    switch family {
    case .accessoryInline:
      Text(entry.dias.map { $0 == 1 ? "1 dia até o salário" : "\($0) dias até o salário" } ?? "FinAI")
    case .accessoryRectangular:
      VStack(alignment: .leading) {
        Text("Até o salário").font(.caption2)
        Text(entry.livre ?? "--").font(.headline).widgetAccentable()
        Text(entry.dias.map { "\($0) dias" } ?? "Abra o FinAI").font(.caption2)
      }
    default:
      ZStack {
        AccessoryWidgetBackground()
        VStack(spacing: -2) {
          Text(entry.dias.map(String.init) ?? "--").font(.title3.weight(.bold)).widgetAccentable()
          Text("dias").font(.caption2)
        }
      }
    }
  }
}

@main
struct FinaiComplicacao: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "dias-ate-salario", provider: ComplicacaoProvedor()) { entry in
      ComplicacaoView(entry: entry).containerBackground(for: .widget) { Color.clear }
    }
    .configurationDisplayName("Dias até o salário")
    .description("Quantos dias faltam para o salário e o livre até lá.")
    .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}
