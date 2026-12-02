import SwiftUI
import WidgetKit

// Fase 13: os widgets do FinAI. Pequeno (livre), médio (livre, próximas contas e "+ Gasto"),
// meta, grande (o mês e o orçamento) e os da tela bloqueada (livre, dias até o salário, próximo
// compromisso). Com valores ocultos no app, o resumo já chega com "••••".

struct Entrada: TimelineEntry {
  let date: Date
  let estado: Estado?
}

struct Provedor: TimelineProvider {
  func placeholder(in context: Context) -> Entrada { Entrada(date: Date(), estado: nil) }

  func getSnapshot(in context: Context, completion: @escaping (Entrada) -> Void) {
    completion(Entrada(date: Date(), estado: Estado.load()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Entrada>) -> Void) {
    let now = Date()
    let entry = Entrada(date: now, estado: Estado.load())
    // Recarrega depois da meia-noite (os dias até o salário mudam); o app recarrega ao gravar.
    let midnight = Calendar.current.nextDate(after: now, matching: DateComponents(hour: 0, minute: 5), matchingPolicy: .nextTime) ?? now.addingTimeInterval(6 * 3600)
    completion(Timeline(entries: [entry], policy: .after(midnight)))
  }
}

private struct SemDados: View {
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text("FinAI").font(.caption.weight(.semibold)).foregroundStyle(Color("iris"))
      Spacer(minLength: 0)
      Text("Abra o FinAI para ver o seu livre").font(.footnote).foregroundStyle(Color("secundario"))
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}

private struct Barra: View {
  let progresso: Double
  var cor: Color = Color("iris")
  var body: some View {
    GeometryReader { geo in
      ZStack(alignment: .leading) {
        Capsule().fill(Color("trilho"))
        Capsule().fill(progresso > 1 ? Color("alerta") : cor).frame(width: geo.size.width * min(1, max(0, progresso)))
      }
    }
    .frame(height: 6)
    .accessibilityHidden(true)
  }
}

// ── Livre até o salário ────────────────────────────────────────────────

struct LivreView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entrada

  var body: some View {
    if let estado = entry.estado, let livre = estado.livre {
      switch family {
      case .systemMedium: medio(estado, livre)
      case .accessoryRectangular: retangular(estado, livre)
      case .accessoryCircular: circular(estado)
      case .accessoryInline: inline(estado)
      default: pequeno(estado, livre)
      }
    } else if family == .accessoryInline {
      Text("FinAI")
    } else if family == .accessoryCircular || family == .accessoryRectangular {
      Text("Abra o FinAI").font(.caption)
    } else {
      SemDados()
    }
  }

  private func pequeno(_ estado: Estado, _ livre: Estado.Livre) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text("Livre até \(livre.ate)").font(.caption.weight(.semibold)).foregroundStyle(Color("secundario"))
      Text(livre.texto).font(.system(size: 26, weight: .bold, design: .rounded)).minimumScaleFactor(0.5).lineLimit(1)
        .foregroundStyle(livre.falta ? Color("alerta") : Color.primary)
      Spacer(minLength: 0)
      if let dias = estado.diasAteSalario() {
        Text(dias == 0 ? "Salário hoje" : dias == 1 ? "Salário amanhã" : "\(dias) dias até o salário").font(.caption2).foregroundStyle(Color("secundario"))
      }
      if !estado.oculto && !livre.falta {
        Text("\(livre.porDia) por dia").font(.caption2.weight(.semibold)).foregroundStyle(Color("iris"))
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }

  private func medio(_ estado: Estado, _ livre: Estado.Livre) -> some View {
    HStack(alignment: .top, spacing: 14) {
      pequeno(estado, livre)
      VStack(alignment: .leading, spacing: 6) {
        Text("Próximas").font(.caption.weight(.semibold)).foregroundStyle(Color("secundario"))
        if estado.proximas.isEmpty {
          Text("Nada a vencer nas próximas semanas").font(.caption2).foregroundStyle(Color("secundario"))
        }
        ForEach(estado.proximas.prefix(2), id: \.self) { p in
          VStack(alignment: .leading, spacing: 0) {
            Text(p.nome).font(.caption.weight(.semibold)).lineLimit(1)
            Text("\(p.valor) · \(p.hoje ? "hoje" : p.dia)").font(.caption2).foregroundStyle(p.hoje ? Color("alerta") : Color("secundario"))
          }
        }
        Spacer(minLength: 0)
        Link(destination: novoLancamentoURL) {
          Label("Gasto", systemImage: "plus")
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 10).padding(.vertical, 5)
            .background(Capsule().fill(Color("irisSoft")))
            .foregroundStyle(Color("iris"))
        }
        .accessibilityLabel("Lançar gasto")
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  private func retangular(_ estado: Estado, _ livre: Estado.Livre) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      Text("Livre até \(livre.ate)").font(.caption2)
      Text(livre.texto).font(.headline).widgetAccentable()
      if let dias = estado.diasAteSalario() {
        Text(dias <= 1 ? "Salário \(dias == 0 ? "hoje" : "amanhã")" : "\(dias) dias até o salário").font(.caption2)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func circular(_ estado: Estado) -> some View {
    let dias = estado.diasAteSalario() ?? 0
    return ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: -2) {
        Text("\(dias)").font(.title3.weight(.bold)).widgetAccentable()
        Text(dias == 1 ? "dia" : "dias").font(.caption2)
      }
    }
    .accessibilityLabel(dias == 1 ? "1 dia até o salário" : "\(dias) dias até o salário")
  }

  private func inline(_ estado: Estado) -> some View {
    if let p = estado.proximas.first {
      return Text("\(p.nome) · \(p.hoje ? "hoje" : p.dia)")
    }
    return Text("Livre: \(estado.livre?.texto ?? "--")")
  }
}

struct LivreWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "livre", provider: Provedor()) { entry in
      LivreView(entry: entry)
        .containerBackground(for: .widget) { Color("fundo") }
        .widgetURL(abrirURL)
    }
    .configurationDisplayName("Livre até o salário")
    .description("Quanto dá para gastar até o próximo salário, já com a margem de segurança.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular, .accessoryInline])
  }
}

// ── Meta ───────────────────────────────────────────────────────────────

struct MetaView: View {
  let entry: Entrada

  var body: some View {
    if let meta = entry.estado?.meta {
      VStack(alignment: .leading, spacing: 4) {
        Label("Meta", systemImage: "target").font(.caption.weight(.semibold)).foregroundStyle(Color("secundario"))
        Text(meta.nome).font(.headline).lineLimit(2)
        Spacer(minLength: 0)
        Text(meta.guardado).font(.system(size: 20, weight: .bold, design: .rounded)).minimumScaleFactor(0.5).lineLimit(1)
        Text("de \(meta.alvo)").font(.caption2).foregroundStyle(Color("secundario"))
        Barra(progresso: meta.progresso, cor: Color("income"))
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
      .accessibilityElement(children: .combine)
    } else if entry.estado == nil {
      SemDados()
    } else {
      VStack(alignment: .leading) {
        Label("Meta", systemImage: "target").font(.caption.weight(.semibold)).foregroundStyle(Color("secundario"))
        Spacer()
        Text("Crie uma meta em Planejar").font(.footnote).foregroundStyle(Color("secundario"))
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
  }
}

struct MetaWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "meta", provider: Provedor()) { entry in
      MetaView(entry: entry)
        .containerBackground(for: .widget) { Color("fundo") }
        .widgetURL(URL(string: "finai://planejar"))
    }
    .configurationDisplayName("Objetivo")
    .description("Quanto já foi guardado na meta mais importante.")
    .supportedFamilies([.systemSmall])
  }
}

// ── O mês ──────────────────────────────────────────────────────────────

struct MesView: View {
  let entry: Entrada

  var body: some View {
    if let estado = entry.estado {
      VStack(alignment: .leading, spacing: 10) {
        if let livre = estado.livre {
          HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: 0) {
              Text("Livre até \(livre.ate)").font(.caption.weight(.semibold)).foregroundStyle(Color("secundario"))
              Text(livre.texto).font(.system(size: 28, weight: .bold, design: .rounded)).foregroundStyle(livre.falta ? Color("alerta") : Color.primary)
            }
            Spacer()
            Link(destination: novoLancamentoURL) {
              Image(systemName: "plus.circle.fill").font(.title2).foregroundStyle(Color("iris"))
            }
            .accessibilityLabel("Lançar gasto")
          }
        }
        if let mes = estado.mes {
          VStack(alignment: .leading, spacing: 4) {
            Text(mes.limite != nil ? "Gasto do mês: \(mes.gasto) de \(mes.limite!)" : "Gasto do mês: \(mes.gasto)").font(.caption.weight(.semibold))
            if let p = mes.progresso { Barra(progresso: p) }
          }
          ForEach(mes.categorias, id: \.self) { c in
            VStack(alignment: .leading, spacing: 2) {
              HStack {
                Text(c.nome).font(.caption)
                Spacer()
                Text(c.gasto).font(.caption.weight(.semibold))
              }
              if let p = c.progresso { Barra(progresso: p) }
            }
          }
        }
        if !estado.proximas.isEmpty {
          Divider()
          ForEach(estado.proximas.prefix(2), id: \.self) { p in
            HStack {
              Text(p.nome).font(.caption).lineLimit(1)
              Spacer()
              Text("\(p.valor) · \(p.hoje ? "hoje" : p.dia)").font(.caption2).foregroundStyle(p.hoje ? Color("alerta") : Color("secundario"))
            }
          }
        }
        Spacer(minLength: 0)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    } else {
      SemDados()
    }
  }
}

struct MesWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "mes", provider: Provedor()) { entry in
      MesView(entry: entry)
        .containerBackground(for: .widget) { Color("fundo") }
        .widgetURL(abrirURL)
    }
    .configurationDisplayName("Resumo do mês")
    .description("O livre, o gasto do mês contra o orçamento e as próximas contas.")
    .supportedFamilies([.systemLarge])
  }
}

@main
struct FinaiWidgets: WidgetBundle {
  var body: some Widget {
    LivreWidget()
    MetaWidget()
    MesWidget()
    FinaiLiveActivityWidget()
  }
}
