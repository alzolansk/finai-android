import SwiftUI

enum Passo: Hashable {
  case valor
  case categoria(Int)
  case confirmar(Int, String)
}

struct InicioView: View {
  @ObservedObject private var sessao = Sessao.shared
  @State private var caminho: [Passo] = []

  var body: some View {
    NavigationStack(path: $caminho) {
      ScrollView {
        VStack(alignment: .leading, spacing: 8) {
          if let livre = sessao.estado?.livre {
            Text("Livre até \(livre.ate)").font(.footnote).foregroundStyle(.secondary)
            Text(livre.texto).font(.system(size: 30, weight: .bold, design: .rounded)).minimumScaleFactor(0.5).lineLimit(1)
              .foregroundStyle(livre.falta ? Color("alerta") : Color.primary)
            if sessao.estado?.oculto == false && !livre.falta {
              Text("\(livre.porDia) por dia").font(.footnote).foregroundStyle(Color("iris"))
            }
            Text(livre.dias == 1 ? "1 dia até o salário" : "\(livre.dias) dias até o salário").font(.footnote).foregroundStyle(.secondary)
          } else {
            Text("Abra o FinAI no iPhone para ver o seu livre aqui.").font(.footnote).foregroundStyle(.secondary)
          }
          NavigationLink(value: Passo.valor) {
            Label("Lançar gasto", systemImage: "plus")
          }
          .buttonStyle(.borderedProminent)
          .tint(Color("iris"))
          if sessao.enviados > 0 {
            Text(sessao.enviados == 1 ? "1 lançamento vai entrar ao abrir o FinAI no iPhone." : "\(sessao.enviados) lançamentos vão entrar ao abrir o FinAI no iPhone.")
              .font(.footnote).foregroundStyle(.secondary)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .navigationTitle("FinAI")
      .navigationDestination(for: Passo.self) { passo in
        switch passo {
        case .valor: ValorView(caminho: $caminho)
        case .categoria(let centavos): CategoriaView(centavos: centavos, caminho: $caminho)
        case .confirmar(let centavos, let categoria): ConfirmarView(centavos: centavos, categoria: categoria, caminho: $caminho)
        }
      }
    }
  }
}

/// Toque 1: o valor, em centavos primeiro (como o teclado de valor do iPhone).
struct ValorView: View {
  @Binding var caminho: [Passo]
  @State private var digitos = ""

  private var centavos: Int { Int(digitos) ?? 0 }
  private let teclas = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "ok"]

  var body: some View {
    VStack(spacing: 4) {
      Text(reais(centavos)).font(.title3.weight(.semibold)).monospacedDigit().minimumScaleFactor(0.6)
      LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 3), count: 3), spacing: 3) {
        ForEach(teclas, id: \.self) { tecla in
          Button {
            toque(tecla)
          } label: {
            if tecla == "ok" {
              Image(systemName: "arrow.right")
            } else if tecla == "⌫" {
              Image(systemName: "delete.left")
            } else {
              Text(tecla)
            }
          }
          .buttonStyle(.bordered)
          .tint(tecla == "ok" ? Color("iris") : nil)
          .disabled(tecla == "ok" && centavos == 0)
          .accessibilityLabel(tecla == "ok" ? "Continuar" : tecla == "⌫" ? "Apagar" : tecla)
        }
      }
    }
    .navigationTitle("Valor")
  }

  private func toque(_ tecla: String) {
    switch tecla {
    case "⌫": digitos = String(digitos.dropLast())
    case "ok": if centavos > 0 { caminho.append(.categoria(centavos)) }
    default: if digitos.count < 8 { digitos = digitos == "0" ? tecla : digitos + tecla }
    }
  }
}

/// Toque 2: a categoria.
struct CategoriaView: View {
  let centavos: Int
  @Binding var caminho: [Passo]

  var body: some View {
    List(categoriasRelogio, id: \.self) { categoria in
      Button(categoria) { caminho.append(.confirmar(centavos, categoria)) }
    }
    .navigationTitle(reais(centavos))
  }
}

/// Toque 3: o sim.
struct ConfirmarView: View {
  let centavos: Int
  let categoria: String
  @Binding var caminho: [Passo]

  var body: some View {
    VStack(spacing: 10) {
      Text(reais(centavos)).font(.title2.weight(.bold)).monospacedDigit()
      Text("em \(categoria), hoje").font(.footnote).foregroundStyle(.secondary)
      Button {
        Sessao.shared.lancar(centavos: centavos, categoria: categoria)
        caminho.removeAll()
      } label: {
        Label("Lançar", systemImage: "checkmark")
      }
      .buttonStyle(.borderedProminent)
      .tint(Color("iris"))
    }
    .navigationTitle("Confirmar")
  }
}
