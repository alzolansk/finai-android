import ActivityKit
import SwiftUI
import WidgetKit

// Fase 13: "Até o salário" e a fatura que vence hoje, na tela bloqueada e na Dynamic Island.
// O conteúdo vem do app (já formatado); sem push, só muda com o app aberto.

struct FinaiLiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: FinaiActivityAttributes.self) { context in
      HStack(spacing: 14) {
        Image(systemName: context.attributes.tipo == "fatura" ? "creditcard" : "banknote")
          .font(.title2)
          .foregroundStyle(Color("iris"))
        VStack(alignment: .leading, spacing: 2) {
          Text(context.state.titulo).font(.subheadline.weight(.semibold))
          Text(context.state.detalhe).font(.caption).foregroundStyle(Color("secundario"))
          if context.attributes.tipo == "salario" {
            ProgressView(value: context.state.progresso).tint(Color("iris"))
          }
        }
        Spacer()
        Text(context.state.valor).font(.title3.weight(.bold)).monospacedDigit()
      }
      .padding(16)
      .activityBackgroundTint(Color("fundo"))
      .activitySystemActionForegroundColor(Color("iris"))
      .widgetURL(URL(string: "finai://"))
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Label(context.state.titulo, systemImage: context.attributes.tipo == "fatura" ? "creditcard" : "banknote")
            .font(.caption.weight(.semibold))
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text(context.state.valor).font(.headline).monospacedDigit()
        }
        DynamicIslandExpandedRegion(.bottom) {
          Text(context.state.detalhe).font(.caption).foregroundStyle(.secondary)
        }
      } compactLeading: {
        Image(systemName: context.attributes.tipo == "fatura" ? "creditcard" : "banknote").foregroundStyle(Color("iris"))
      } compactTrailing: {
        Text(context.state.valor).font(.caption2.weight(.semibold)).monospacedDigit()
      } minimal: {
        Image(systemName: context.attributes.tipo == "fatura" ? "creditcard" : "banknote").foregroundStyle(Color("iris"))
      }
      .widgetURL(URL(string: "finai://"))
    }
  }
}
